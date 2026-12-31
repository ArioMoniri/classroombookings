#!/usr/bin/env bash
# The REAL backend for the browser e2e stack: fresh SQLite, the real Bahar 2026 workbooks + the Güz 2026-27 workbooks
# (board published, no solver run) + room master + the Final 2026 board and exam list, the seeded admin, the analytics
# runs, one full-term CP-SAT run for Bahar, then serve with the booking clock inside Bahar (e2e-backend-serve.py).
#
# pod CI (e2e-real.sh): runs INSIDE the python CI container, cwd /w/src/smartsched/backend, gates at /ci.
# Locally (no Docker), from smartsched/backend with the backend deps installed:
#   E2E_WORKDIR=/tmp/e2e E2E_VENV=none E2E_PORT=8000 bash ../deploy/pod-ci/gates/e2e-backend-entry.sh
#
# Env: E2E_WORKDIR (default /w: DB, uploads, venv), E2E_VENV (default $E2E_WORKDIR/venv; "none" = the
# current python), E2E_HOST/E2E_PORT (0.0.0.0:8000), E2E_BOOKING_CLOCK (default 2026-02-16T08:00, empty =
# wall clock), E2E_SOLVE_TIME_LIMIT (seconds for the full-term run, default 120).
# E2E_EMPTY=1: the second, EMPTY backend (installer / requirements step, B-SETUP-02): migrations only, no
# imports, no users and no ADMIN_* (seed_admin skips), so the first-run installer is reachable.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
W="${E2E_WORKDIR:-/w}"
VENV="${E2E_VENV:-$W/venv}"
mkdir -p "$W"
if [ "$VENV" != "none" ]; then
  if [ ! -x "$VENV/bin/python" ]; then
    python -m venv "$VENV" && "$VENV/bin/pip" install -q -e "$PWD[dev]"
  fi
  # shellcheck disable=SC1091
  . "$VENV/bin/activate"
fi
PY="$(command -v python || command -v python3)"
export ENVIRONMENT=dev DATABASE_URL="sqlite+aiosqlite:///$W/e2e.db" UPLOAD_DIR="$W/e2e-uploads" \
       ADMIN_EMAIL="${E2E_ADMIN_EMAIL:-admin@smartsched.local}" ADMIN_PASSWORD="${E2E_ADMIN_PASSWORD:-Admin-2026!}" \
       APP_SECRET=pod-ci-e2e-secret-0123456789abcdef0123456789 JWT_SECRET=pod-ci-e2e-jwt-0123456789abcdef0123456789ab
# SQLite has one writer at a time for the whole database (PostgreSQL, which every install uses, has not): on a busy host
# a background job held it for longer than the default 15 s and an unrelated click answered 500.
export SQLITE_BUSY_TIMEOUT_MS="${SQLITE_BUSY_TIMEOUT_MS:-60000}"
export E2E_BOOKING_CLOCK="${E2E_BOOKING_CLOCK-2026-02-16T08:00}"
rm -f "$W/e2e.db"
if [ "${E2E_EMPTY:-0}" = "1" ]; then
  export ADMIN_EMAIL="" ADMIN_PASSWORD=""
  alembic upgrade head
  exec "$PY" "$HERE/e2e-backend-serve.py" --host "${E2E_HOST:-0.0.0.0}" --port "${E2E_PORT:-8000}"
fi
alembic upgrade head
"$PY" -m app.cli import weekly-grid --source seed tests/fixtures/bahar_derslikler_takvimi_2026.xlsx --term 2026-BAHAR --year 2026
"$PY" -m app.cli import planning-list --source seed tests/fixtures/bahar_derslik_planlama_listesi_v5.xlsx --term 2026-BAHAR
# the Güz 2026-27 workbooks (grid + planning list) like the recording stack (scripts/record/stack.sh up): the round-1
# lane specs read the Güz term with its imported board published (e2e-seed-analytics.py publishes it; no solver run
# for Güz, the board is an import). Imported between Bahar and Final so Final keeps the newest term id
# (GET /terms lists newest first) and the clock stays inside Bahar (e2e-gate-seed 2026-10-17)
"$PY" -m app.cli import weekly-grid --source seed tests/fixtures/guz_derslikler_takvimi_2026_2027.xlsx --term 2026-GUZ --year 2026
"$PY" -m app.cli import planning-list --source seed tests/fixtures/guz_derslik_planlama_2026_2027_v2.xlsx --term 2026-GUZ
# the room master (capacities, exam capacities, buildings, features) like every real install: without it the grid's
# rooms have no capacity, the full-term run is solved against none, and a spec applying room_master.csv
# (shell-admin-sweep 2) changed the rooms under that run for every spec after it (e2e-stabilisation 2026-10-16)
"$PY" -m app.cli import room-master --source seed tests/fixtures/room_master.csv
"$PY" -m app.cli seed-admin
# the planning-analytics specs (e2e/analytics.spec.ts): the 2026 Final board + exam list, the labelled week-3 runs
# A / B (A's busiest Wednesday room closed), calendar.spec's editable week-3 run and the Final exam run; the board is
# published (e2e-seed-analytics.py). Before the full-term solve: the screens open the term's LATEST usable run.
"$PY" -m app.cli import weekly-grid --source seed tests/fixtures/final_derslikler_takvimi_2026_v2.xlsx --term 2026-FINAL --year 2026
"$PY" -m app.cli import exam-list --source seed tests/fixtures/final_planlama_listesi_2026_v2.xlsx --term 2026-FINAL
"$PY" "$HERE/e2e-seed-analytics.py"
# a solver run for the whole term (the calendar and motion specs need one besides the imported boards)
"$PY" -m app.cli solve --term 2026-BAHAR --kind COURSE --horizon TERM --solver cpsat \
  --time-limit "${E2E_SOLVE_TIME_LIMIT:-120}" --label "e2e: Bahar full term"
exec "$PY" "$HERE/e2e-backend-serve.py" --host "${E2E_HOST:-0.0.0.0}" --port "${E2E_PORT:-8000}"
