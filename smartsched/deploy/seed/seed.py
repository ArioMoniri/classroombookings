"""Deploy seed profile: what a one-click deploy loads on first boot (smartsched/deploy/profile.env).

    SEED_PROFILE=empty         nothing; the setup wizard + /onboarding (claude/smartsched-universal)
    SEED_PROFILE=institution   bookings.approval_mode=all (every request is approved first) and the room master. The
                               Bahar / Güz / Final workbooks carry staff names, so they come from the operator only
                               (SEED_FILES_DIR=<own folder> ./deploy.sh) or from an administrator, who uploads them
                               under Veri > İçe aktar. With the operator's own folder: the workbooks, the preference
                               rules the planning / exam importers derive from their free-text columns, the published
                               boards, then the learning extraction (claude/gracious-cerf-w1598m)

Both branches carry the same code; only profile.env differs (.gitattributes: merge=ours). A missing file or key
means ``empty``.

Run by deploy.sh inside the backend image (same Python, same DATABASE_URL), after the stack is healthy:

    python /seed/tool/seed.py run      # files bind-mounted read-only at /seed/files
    python seed.py plan --profile institution --files-dir smartsched/backend/tests/fixtures   # validate.sh
    python seed.py plan --profile institution --files-dir /srv/our-files --own-files

The default files folder is the repository's test data (public, invented staff names): from it only the steps without
staff data run. deploy.sh sets SEED_OWN_FILES=1 when SEED_FILES_DIR names another folder; a folder with the test
data's ``invented_names.json`` in it never counts as one's own. A step that waits for its files is not recorded and
does not fail the deploy; steps an existing database has recorded already stay done.

Idempotent: every finished step is recorded in the settings row ``deploy.seed_profile`` (JSON). A later deploy runs
only the steps not recorded yet (e.g. the learning step once its CLI exists) and never re-imports a workbook. A
step marked ``rerun_on_change`` (the room master: an idempotent upsert) also runs again when the SHA-256 of its
seed files differs from the one recorded (``hashes`` in the marker; a step recorded before hashes existed counts
as changed), so an edited room_master.csv reaches an existing database on the next deploy (owner report
2026-11-02 item 1). A database that already holds terms but has no marker (someone imported by hand) is left alone
unless SEED_FORCE=1. Only existing CLI commands are used (``python -m app.cli ...``); a missing command is reported and
retried on the next deploy, it does not fail the deploy.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
from collections.abc import Callable, Collection, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Protocol

PROFILES = ("empty", "institution")
DEFAULT_PROFILE = "empty"
MARKER_KEY = "deploy.seed_profile"
MARKER_VERSION = 1


@dataclass(frozen=True)
class Step:
    name: str
    argv: tuple[str, ...]  # app.cli arguments; "{files}" is replaced by the files directory
    files: tuple[str, ...] = ()  # seed files the step reads (checked by `plan`)
    optional_cli: bool = False  # the CLI command may not exist yet: skip + retry later instead of failing
    rerun_on_change: bool = False  # run again when its files' content changed (an idempotent upsert only)
    staff: bool = False  # its workbook names staff: runs from the operator's own folder only, never from the repository
    after_staff: bool = False  # works on what the staff workbooks loaded: waits until all of them are recorded


# The owner's policy for the institution (2026-10-15): every booking request goes to the administrators first.
# Written through the PUT /org/settings validation (app.cli set-setting); first, so the policy holds even if an
# import below fails. Recorded in the marker like every step: an administrator who later switches the mode back
# in Ayarlar is not overridden by the next deploy. The empty profile sets nothing (the default stays "rules").
APPROVAL_MODE = Step("approval-mode", ("set-setting", "bookings.approval_mode", "all"))

# RF-08: every seed import is recorded as an import job (actor system, source seed) with its report and file, so
# /import lists the seeded workbooks; ``--source`` only labels the job (the marker below keeps the step names)
SEED_SOURCE = ("--source", "seed")

# Same files and order as scripts/record/stack.sh (the e2e / record stacks).
INSTITUTION: tuple[Step, ...] = (
    APPROVAL_MODE,
    Step("bahar-grid", ("import", "weekly-grid", "{files}/bahar_derslikler_takvimi_2026.xlsx", "--term", "2026-BAHAR",
                        "--year", "2026", *SEED_SOURCE), ("bahar_derslikler_takvimi_2026.xlsx",),
         staff=True),
    Step("bahar-planning", ("import", "planning-list", "{files}/bahar_derslik_planlama_listesi_v5.xlsx", "--term",
                            "2026-BAHAR", *SEED_SOURCE), ("bahar_derslik_planlama_listesi_v5.xlsx",), staff=True),
    Step("guz-grid", ("import", "weekly-grid", "{files}/guz_derslikler_takvimi_2026_2027.xlsx", "--term", "2026-GUZ",
                      "--year", "2026", *SEED_SOURCE), ("guz_derslikler_takvimi_2026_2027.xlsx",), staff=True),
    Step("guz-planning", ("import", "planning-list", "{files}/guz_derslik_planlama_2026_2027_v2.xlsx", "--term",
                          "2026-GUZ", *SEED_SOURCE), ("guz_derslik_planlama_2026_2027_v2.xlsx",), staff=True),
    Step("final-grid", ("import", "weekly-grid", "{files}/final_derslikler_takvimi_2026_v2.xlsx", "--term",
                        "2026-FINAL", "--year", "2026", *SEED_SOURCE), ("final_derslikler_takvimi_2026_v2.xlsx",),
         staff=True),
    Step("final-exams", ("import", "exam-list", "{files}/final_planlama_listesi_2026_v2.xlsx", "--term", "2026-FINAL",
                         *SEED_SOURCE),
         ("final_planlama_listesi_2026_v2.xlsx",), staff=True),
    # an idempotent upsert (the complete list: retires rooms it no longer lists, files rooms into building groups):
    # re-run whenever room_master.csv changes (owner report 2026-11-02 item 1)
    Step("room-master", ("import", "room-master", "{files}/room_master.csv", "--retire-unlisted", *SEED_SOURCE),
         ("room_master.csv",), rerun_on_change=True),
    # the imported boards become the published timetable where a term has none (owner report 2026-11-02 item 4: the
    # heatmap and the booking occupancy read published runs only; the e2e / record stacks always did this)
    Step("publish-boards", ("publish-imported-boards",), optional_cli=True, after_staff=True),
    # app.services.learning.refresh over every term (app.cli learning-refresh)
    Step("learning", ("learning-refresh",), optional_cli=True, after_staff=True),
)


def steps_for(profile: str) -> tuple[Step, ...]:
    return INSTITUTION if profile == "institution" else ()


#: only the repository's test data has this file (tests/test_fixture_names_guard.py)
TEST_DATA_FILE = "invented_names.json"
HOW_TO_LOAD = (
    "The timetable workbooks were not loaded: they name staff, and the repository only has test copies with invented "
    "names. Sign in as administrator and upload your own files under Veri > İçe aktar (/import), then publish the "
    "imported board (Yayınla); or run "  # noqa: RUF001 (the button's Turkish name)
    "SEED_FILES_DIR=/path/to/your/files ./deploy.sh --no-build"
)


def own_files(files_dir: Path, requested: bool) -> bool:
    """The operator named a folder of their own, and it is not a copy of the repository's test data."""
    return requested and not (files_dir / TEST_DATA_FILE).is_file()


def waiting(steps: Sequence[Step], done: Collection[str], own: bool) -> list[str]:
    """The steps that wait for the operator's workbooks; [] with an own folder and once every workbook is recorded."""
    if own or all(s.name in done for s in steps if s.staff):
        return []
    return [s.name for s in steps if (s.staff or s.after_staff) and s.name not in done]


def parse_profile(text: str | None) -> str:
    """SEED_PROFILE from profile.env text (KEY=VALUE lines, # comments, optional quotes). Missing -> empty."""
    value = None
    for raw in (text or "").splitlines():
        line = raw.split("#", 1)[0].strip()
        if line.startswith("export "):
            line = line[len("export "):].strip()
        if line.startswith("SEED_PROFILE="):
            value = line.split("=", 1)[1].strip().strip("'\"")
    value = value or DEFAULT_PROFILE
    if value not in PROFILES:
        raise ValueError(f"SEED_PROFILE={value!r}: expected one of {', '.join(PROFILES)}")
    return value


def read_profile(path: Path) -> str:
    return parse_profile(path.read_text(encoding="utf-8") if path.is_file() else None)


# ---- marker store ----------------------------------------------------------------------------------------------
class Store(Protocol):
    def get(self) -> dict[str, Any] | None: ...
    def put(self, marker: dict[str, Any]) -> None: ...
    def has_terms(self) -> bool: ...


class DbStore:
    """The ``settings`` row ``deploy.seed_profile`` (key/value table, no migration needed)."""

    def __init__(self, url: str) -> None:
        from sqlalchemy import create_engine  # backend image only

        sync = url.replace("+aiosqlite", "").replace("+asyncpg", "+psycopg")
        self.engine = create_engine(sync, pool_pre_ping=True)

    def get(self) -> dict[str, Any] | None:
        from sqlalchemy import text

        with self.engine.connect() as c:
            row = c.execute(text("SELECT value FROM settings WHERE key = :k"), {"k": MARKER_KEY}).first()
        return json.loads(row[0]) if row and row[0] else None

    def put(self, marker: dict[str, Any]) -> None:
        from sqlalchemy import text

        value, now = json.dumps(marker, ensure_ascii=False, sort_keys=True), datetime.now(UTC).replace(tzinfo=None)
        with self.engine.begin() as c:
            done = c.execute(text("UPDATE settings SET value = :v, updated_at = :t WHERE key = :k"),
                             {"k": MARKER_KEY, "v": value, "t": now}).rowcount
            if not done:
                c.execute(text("INSERT INTO settings (key, value, is_secret, updated_at) VALUES (:k, :v, :s, :t)"),
                          {"k": MARKER_KEY, "v": value, "s": False, "t": now})

    def has_terms(self) -> bool:
        from sqlalchemy import text

        with self.engine.connect() as c:
            return c.execute(text("SELECT 1 FROM terms LIMIT 1")).first() is not None


# ---- runner ----------------------------------------------------------------------------------------------------
Runner = Callable[[Sequence[str]], int]
MISSING_CLI = 2  # argparse: invalid choice


def cli_runner(argv: Sequence[str]) -> int:
    return subprocess.run([sys.executable, "-m", "app.cli", *argv], check=False).returncode


def cli_has(runner: Runner, command: str) -> bool:
    return runner([command, "--help"]) == 0


@dataclass
class Outcome:
    profile: str
    ran: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)  # optional CLI missing: retried on the next deploy
    already: list[str] = field(default_factory=list)
    waiting: list[str] = field(default_factory=list)  # staff workbooks not given: not recorded, not an error
    rerun: list[str] = field(default_factory=list)  # rerun_on_change steps whose files changed (also in ran)
    note: str = ""


def files_hash(step: Step, files_dir: str) -> str:
    """SHA-256 over the step's seed files (name + content), so a changed file re-runs a ``rerun_on_change`` step."""
    h = hashlib.sha256()
    for name in step.files:
        path = Path(files_dir) / name
        h.update(name.encode("utf-8") + b"\0")
        h.update(path.read_bytes() if path.is_file() else b"<missing>")
    return h.hexdigest()


def run(profile: str, store: Store, runner: Runner, files_dir: str, *, own: bool = False,
        force: bool = False, log: Callable[[str], None] = print) -> Outcome:
    out = Outcome(profile)
    steps = steps_for(profile)
    if not steps:
        out.note = "empty profile: nothing to load (setup wizard / onboarding)"
        log(f"[seed] {out.note}")
        return out
    marker = store.get()
    has_terms = store.has_terms()
    if marker is None and has_terms and not force:
        out.note = "terms exist but no seed marker: data was loaded by hand; not importing (SEED_FORCE=1 overrides)"
        log(f"[seed] {out.note}")
        return out
    marker = marker or {"profile": profile, "version": MARKER_VERSION, "steps": {}}
    if marker.get("profile") != profile:
        out.note = f"database was seeded with profile {marker.get('profile')!r}; not changing it to {profile!r}"
        log(f"[seed] {out.note}")
        return out
    done: dict[str, str] = marker.setdefault("steps", {})
    hashes: dict[str, str] = marker.setdefault("hashes", {})
    # seeded without the workbooks, then filled on the import page: an own folder given later must not import over it
    by_hand = own and has_terms and not force and not any(s.staff and s.name in done for s in steps)
    out.waiting = waiting(steps, done, own and not by_hand)
    loaded = False
    for step in steps:
        if step.name in out.waiting:
            continue
        digest = files_hash(step, files_dir) if step.rerun_on_change else None
        # workbooks loaded in this run may add rooms the master does not list: it goes over them again
        if step.name in done and (digest is None or (hashes.get(step.name) == digest and not loaded)):
            out.already.append(step.name)
            continue
        if step.name in done:
            why = "workbooks were loaded" if loaded else "its seed files changed"
            log(f"[seed] {step.name}: {why} since {done[step.name]}; running it again")
            out.rerun.append(step.name)
        if step.optional_cli and not cli_has(runner, step.argv[0]):
            out.skipped.append(step.name)
            log(f"[seed] {step.name}: `app.cli {step.argv[0]}` does not exist yet; skipped (retried next deploy)")
            continue
        argv = [a.replace("{files}", files_dir) for a in step.argv]
        log(f"[seed] {step.name}: app.cli {' '.join(argv)}")
        code = runner(argv)
        if code != 0:
            raise RuntimeError(f"seed step {step.name} failed (exit {code}); finished steps are kept, rerun deploy")
        done[step.name] = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        if digest is not None:
            hashes[step.name] = digest
        store.put(marker)  # after every step: a failed deploy resumes where it stopped
        out.ran.append(step.name)
        loaded = loaded or step.staff
    log(f"[seed] profile {profile}: ran {out.ran or '-'} (re-run: {out.rerun or '-'}), already {out.already or '-'}, "
        f"skipped {out.skipped or '-'}, waiting for your files {out.waiting or '-'}")
    if out.waiting and by_hand:
        out.note = ("terms exist that this seed did not load (uploaded by hand); your workbooks are not imported over "
                    "them (SEED_FORCE=1 overrides)")
    elif out.waiting and not has_terms:  # an administrator who uploaded files already needs no hint
        out.note = HOW_TO_LOAD
    if out.note:
        log(f"[seed] {out.note}")
    return out


def plan(profile: str, files_dir: Path, *, own: bool = False) -> list[str]:
    """Problems with the seed files of the steps that would run (validate.sh); [] = ready."""
    return [f"missing seed file {files_dir / f}" for s in steps_for(profile) if own or not s.staff for f in s.files
            if not (files_dir / f).is_file()]


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    ap.add_argument("command", choices=["run", "plan", "profile"])
    ap.add_argument("--profile", default=None, help="default: SEED_PROFILE env, else profile.env, else empty")
    ap.add_argument("--profile-file", default=str(Path(__file__).resolve().parent.parent / "profile.env"))
    ap.add_argument("--files-dir", default=os.environ.get("SEED_FILES_DIR", "/seed/files"))
    ap.add_argument("--own-files", action="store_true", default=os.environ.get("SEED_OWN_FILES") == "1",
                    help="the files folder is the operator's own: load its staff workbooks too")
    a = ap.parse_args(argv)
    explicit = a.profile or os.environ.get("SEED_PROFILE")
    try:
        profile = parse_profile(f"SEED_PROFILE={explicit}") if explicit else read_profile(Path(a.profile_file))
    except ValueError as exc:
        print(f"[seed] {exc}", file=sys.stderr)
        return 2
    if a.command == "profile":
        print(profile)
        return 0
    own = own_files(Path(a.files_dir), a.own_files)
    problems = plan(profile, Path(a.files_dir), own=own)
    if a.command == "plan":
        for p in problems:
            print(f"[seed] {p}", file=sys.stderr)
        held = waiting(steps_for(profile), (), own)
        ready = [s.name for s in steps_for(profile) if s.name not in held]
        print(f"[seed] profile {profile}: {len(ready)} step(s): {', '.join(ready) or 'none'}"
              + (f"; {len(held)} wait for the operator's own files: {', '.join(held)}" if held else ""))
        return 1 if problems else 0
    if problems:
        print("\n".join(f"[seed] {p}" for p in problems), file=sys.stderr)
        return 1
    try:
        run(profile, DbStore(os.environ["DATABASE_URL"]) if steps_for(profile) else _NoStore(), cli_runner,
            a.files_dir, own=own, force=os.environ.get("SEED_FORCE") == "1")
    except RuntimeError as exc:
        print(f"[seed] {exc}", file=sys.stderr)
        return 1
    return 0


class _NoStore:
    def get(self) -> dict[str, Any] | None:
        return None

    def put(self, marker: dict[str, Any]) -> None:
        return None

    def has_terms(self) -> bool:
        return False


if __name__ == "__main__":
    raise SystemExit(main())
