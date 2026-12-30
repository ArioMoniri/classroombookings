#!/usr/bin/env bash
# The fast checks of the pod's first gates (pod-ci/gates/validate.sh, the lint step of backend.sh) before a push to a deploy branch: one stale
# generated file or type error there stops the whole run after half a minute. Regenerates, then checks. About 2 minutes.
#   scripts/dev/prepush.sh          regenerate and check; exit 1 when something is left to commit or red
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 2
py="smartsched/backend/.venv/bin/python"
rc=0
step() { echo "== $1"; shift; "$@" > /tmp/prepush.$$ 2>&1 || { rc=1; tail -n 15 /tmp/prepush.$$; echo "RED: $1"; }; }
[ -x "$py" ] && step "CRBS language files" env -C smartsched/backend PYTHONPATH=. .venv/bin/python -m tools.crbs_lang_import
# only when stale: every sync stamps the current commit, so syncing each time would never leave a clean tree
python3 -I scripts/docs/sync_docs.py --check >/dev/null 2>&1 || step "generated docs" python3 -I scripts/docs/sync_docs.py
step "generated docs, check" python3 -I scripts/docs/sync_docs.py --check
step "docs generator tests" python3 -I -m unittest discover -s scripts/docs/tests
# the pod's own command: `mypy app` checks other files together and misses errors that `make type` finds
[ -x "$py" ] && step "backend lint and types (make lint type)" env PATH="$PWD/smartsched/backend/.venv/bin:$PATH" make -C smartsched/backend lint type
# gates/infra.sh: one long line in infra/aws or pod-ci stops the run after 20 seconds
lint_infra() {
  local ruff="$PWD/smartsched/backend/.venv/bin/ruff"
  "$ruff" check infra/aws smartsched/deploy/pod-ci && "$ruff" check --config smartsched/deploy/pod-ci/ruff.toml smartsched/deploy/seed
}
[ -x "$py" ] && step "infra and pod CI lint" lint_infra
# their tests too: a change in scripts/ or tests/parity can break them (2026-12-30, runs #271 and #272)
test_infra() {
  local v="${TMPDIR:-/tmp}/smartsched-infra-venv" req=smartsched/deploy/pod-ci/requirements-test.txt
  cmp -s "$req" "$v/installed" || { rm -rf "${v:?}" && python3 -m venv "$v" && "$v/bin/pip" install -q -r "$req" && cp "$req" "$v/installed"; } || return 1
  "$v/bin/python" -m pytest -q -p no:cacheprovider infra/aws/tests smartsched/deploy/pod-ci/tests
}
step "infra and pod CI tests" test_infra
# a menu entry whose permission changed must change in the helper's index too (tests/helper/test_hb_01_index.py)
[ -x "$py" ] && step "helper index matches the menu, every refusal has a Turkish sentence" env -C smartsched/backend PYTHONPATH=. "$PWD/smartsched/backend/.venv/bin/python" -m pytest -q -p no:cacheprovider tests/helper/test_hb_01_index.py tests/test_error_texts.py
step "README links and media" python3 -I scripts/record/check_readme.py
step "deploy/validate.sh" bash smartsched/deploy/validate.sh
rm -f /tmp/prepush.$$
left="$(git status --porcelain --untracked-files=no)"
if [ -n "$left" ]; then echo "commit these first:"; echo "$left"; rc=1; fi
[ "$rc" = 0 ] && echo "ready to push"
exit "$rc"
