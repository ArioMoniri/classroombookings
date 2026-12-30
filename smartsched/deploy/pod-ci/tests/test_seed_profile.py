"""Deploy seed profiles (smartsched/deploy/profile.env + seed/seed.py + deploy.sh): parsing, the idempotent
marker, the branch-specific merge attribute, both profiles planned against the repo's seed files."""

from __future__ import annotations

import importlib.util
import subprocess
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import pytest
from podfakes import REPO

DEPLOY = REPO / "smartsched/deploy"
_spec = importlib.util.spec_from_file_location("deploy_seed", DEPLOY / "seed/seed.py")
assert _spec and _spec.loader
seed = importlib.util.module_from_spec(_spec)
sys.modules["deploy_seed"] = seed
_spec.loader.exec_module(seed)

ALL = [s.name for s in seed.INSTITUTION]
IMPORTS = [s.name for s in seed.INSTITUTION if not s.optional_cli]  # the required steps (approval-mode + imports)
STAFF_FREE = ["approval-mode", "room-master"]  # what runs without the operator's own workbooks
WAITING = [s.name for s in seed.INSTITUTION if s.name not in STAFF_FREE]
CLI = {"import", "set-setting"}  # the app.cli commands the required steps use
BACKEND = REPO / "smartsched/backend"


@pytest.mark.parametrize(
    ("text", "want"),
    [
        (None, "empty"),
        ("", "empty"),
        ("# only a comment\n", "empty"),
        ("SEED_PROFILE=institution\n", "institution"),
        ("SEED_PROFILE='empty'  # universal\n", "empty"),
        ('export SEED_PROFILE="institution"\n', "institution"),
        ("SEED_PROFILE=empty\nSEED_PROFILE=institution\n", "institution"),  # last wins, like deploy.sh
        ("SEED_PROFILE=\n", "empty"),
    ],
)
def test_parse_profile(text: str | None, want: str) -> None:
    assert seed.parse_profile(text) == want


def test_unknown_profile_is_refused() -> None:
    with pytest.raises(ValueError, match="expected one of"):
        seed.parse_profile("SEED_PROFILE=demo\n")


def _deploy_profile(tmp_path: Path, text: str | None, env: str = "") -> subprocess.CompletedProcess[str]:
    f = tmp_path / "profile.env"
    if text is not None:
        f.write_text(text)
    fn = subprocess.run(["sed", "-n", "/^seed_profile()/,/^}/p", str(DEPLOY / "deploy.sh")], capture_output=True,
                        text=True, check=True).stdout
    script = f'die() {{ echo "$*" >&2; exit 1; }}\nPROFILE_FILE={f}\n{fn}\nseed_profile\n'
    return subprocess.run(["bash", "-c", script], capture_output=True, text=True,
                          env={"PATH": "/usr/bin:/bin", "SEED_PROFILE": env})


@pytest.mark.parametrize("text", [None, "SEED_PROFILE=institution\n", "SEED_PROFILE='empty'  # x\n",
                                  "export SEED_PROFILE=institution\n", "SEED_PROFILE=\n"])
def test_deploy_sh_reads_the_profile_like_seed_py(tmp_path: Path, text: str | None) -> None:
    r = _deploy_profile(tmp_path, text)
    assert r.returncode == 0, r.stderr
    assert r.stdout.strip() == seed.parse_profile(text)


def test_deploy_sh_env_override_and_refusal(tmp_path: Path) -> None:
    assert _deploy_profile(tmp_path, "SEED_PROFILE=institution\n", env="empty").stdout.strip() == "empty"
    bad = _deploy_profile(tmp_path, "SEED_PROFILE=demo\n")
    assert bad.returncode == 1 and "expected empty or institution" in bad.stderr


def test_deploy_sh_seeds_after_up_and_update() -> None:
    text = (DEPLOY / "deploy.sh").read_text()
    up, update = text.split("\n  up)\n")[1], text.split("\n  update)\n")[1].split("\n  up)\n")[0]
    for body in (up, update):
        assert body.index("wait_healthy") < body.index("run_seed") < body.index("print_summary")
    assert "-v \"$SEED_FILES_DIR:/seed/files:ro\"" in text and "RUN_MIGRATIONS=0" in text


# ---- the idempotent marker --------------------------------------------------------------------------------------
class FakeStore:
    def __init__(self, marker: dict[str, Any] | None = None, terms: bool = False) -> None:
        self.marker, self.terms, self.puts = marker, terms, 0

    def get(self) -> dict[str, Any] | None:
        return self.marker

    def put(self, marker: dict[str, Any]) -> None:
        self.marker, self.puts = marker, self.puts + 1

    def has_terms(self) -> bool:
        return self.terms or self.marker is not None


class FakeCli:
    def __init__(self, commands: set[str], fail: str | None = None) -> None:
        self.commands, self.fail, self.calls = commands, fail, []  # type: ignore[var-annotated]

    def __call__(self, argv: Sequence[str]) -> int:
        self.calls.append(list(argv))
        if argv[0] not in self.commands:
            return seed.MISSING_CLI
        if self.fail and self.fail in " ".join(argv):
            return 1
        return 0

    def imports(self) -> list[list[str]]:
        return [c for c in self.calls if c[0] == "import"]


def test_institution_seed_runs_once_and_resumes_only_missing_steps() -> None:
    store, cli = FakeStore(), FakeCli(CLI)
    out = seed.run("institution", store, cli, "/seed/files", own=True, log=lambda _m: None)
    assert out.ran == IMPORTS and out.skipped == ["publish-boards", "learning"]
    assert len(cli.imports()) == 7 and cli.imports()[0][2] == "/seed/files/bahar_derslikler_takvimi_2026.xlsx"
    assert store.marker and set(store.marker["steps"]) == set(IMPORTS) and store.marker["profile"] == "institution"
    # a second deploy: nothing is imported again
    cli2 = FakeCli(CLI)
    out2 = seed.run("institution", store, cli2, "/seed/files", own=True, log=lambda _m: None)
    assert out2.ran == [] and out2.already == IMPORTS and cli2.imports() == []
    assert not [c for c in cli2.calls if c[0] == "set-setting"]
    # the learning and publish CLIs land later: only those steps run
    cli3 = FakeCli(CLI | {"learning-refresh", "publish-imported-boards"})
    out3 = seed.run("institution", store, cli3, "/seed/files", own=True, log=lambda _m: None)
    assert out3.ran == ["publish-boards", "learning"] and cli3.imports() == []
    assert set(store.marker["steps"]) == set(ALL)


# ---- owner report 2026-11-02 item 1: an edited room_master.csv reaches an existing database ----------------------
def _files(tmp_path: Path, master: str) -> Path:
    for s in seed.INSTITUTION:
        for f in s.files:
            (tmp_path / f).write_text(master if f == "room_master.csv" else "workbook", encoding="utf-8")
    return tmp_path


def test_room_master_reruns_when_its_file_changes_and_only_then(tmp_path: Path) -> None:
    files = _files(tmp_path, "code,capacity\nB 406,30\n")
    every = CLI | {"learning-refresh", "publish-imported-boards"}
    store = FakeStore()
    seed.run("institution", store, FakeCli(every), str(files), own=True, log=lambda _m: None)
    assert store.marker and set(store.marker["hashes"]) == {"room-master"}
    # unchanged file: nothing runs
    cli = FakeCli(every)
    out = seed.run("institution", store, cli, str(files), own=True, log=lambda _m: None)
    assert out.ran == [] and cli.calls == []
    # the owner edits the master: only the room-master step runs again (no workbook is re-imported)
    (files / "room_master.csv").write_text("code,capacity\nB 406,80\n", encoding="utf-8")
    cli2 = FakeCli(every)
    out2 = seed.run("institution", store, cli2, str(files), own=True, log=lambda _m: None)
    assert out2.ran == ["room-master"] and out2.rerun == ["room-master"]
    assert [c[1] for c in cli2.imports()] == ["room-master"]
    # and once only
    out3 = seed.run("institution", store, FakeCli(every), str(files), own=True, log=lambda _m: None)
    assert out3.ran == []


def test_marker_without_hashes_reruns_the_room_master_once(tmp_path: Path) -> None:
    """A database seeded before hashes existed (the live pod): the room master runs once more, then never again."""
    files = _files(tmp_path, "code,capacity\nD 106,60\n")
    legacy = {"profile": "institution", "version": 1, "steps": {s.name: "2026-10-20T00:00:00Z"
                                                                  for s in seed.INSTITUTION
                                                                  if s.name != "publish-boards"}}
    store = FakeStore(legacy)
    every = CLI | {"learning-refresh", "publish-imported-boards"}
    cli = FakeCli(every)
    out = seed.run("institution", store, cli, str(files), own=True, log=lambda _m: None)
    assert out.ran == ["room-master", "publish-boards"] and [c[1] for c in cli.imports()] == ["room-master"]
    assert seed.run("institution", store, FakeCli(every), str(files), own=True, log=lambda _m: None).ran == []


def test_empty_profile_never_runs_the_room_master(tmp_path: Path) -> None:
    files = _files(tmp_path, "code\nA 101\n")
    store, cli = FakeStore(), FakeCli(CLI | {"learning-refresh", "publish-imported-boards"})
    assert seed.run("empty", store, cli, str(files), log=lambda _m: None).ran == [] and cli.calls == []
    assert store.marker is None


# ---- the repository's workbooks are test data (KVKK, PR #166): a new server does not load them --------------------
EVERY = CLI | {"learning-refresh", "publish-imported-boards"}


def _run(store: FakeStore, cli: FakeCli, files: str = "/f", **kw: Any) -> tuple[Any, list[str]]:
    lines: list[str] = []
    return seed.run("institution", store, cli, files, log=lines.append, **kw), lines


def test_new_server_runs_only_the_steps_without_staff_data() -> None:
    store, cli = FakeStore(), FakeCli(EVERY)
    out, lines = _run(store, cli)
    assert out.ran == STAFF_FREE and out.waiting == WAITING and out.skipped == []
    assert [c[1] for c in cli.imports()] == ["room-master"]
    assert not [c for c in cli.calls if c[0] in {"learning-refresh", "publish-imported-boards"}]
    # a step that waits is not recorded as done, and the operator is told what to do
    assert store.marker and list(store.marker["steps"]) == STAFF_FREE
    assert "Veri > İçe aktar" in lines[-1] and "SEED_FILES_DIR=" in lines[-1]
    out2, _ = _run(store, FakeCli(EVERY))
    assert out2.ran == [] and out2.waiting == WAITING


def test_own_folder_given_later_loads_the_waiting_steps() -> None:
    store = FakeStore()
    _run(store, FakeCli(EVERY))
    store.has_terms = lambda: False  # type: ignore[method-assign]
    out, _ = _run(store, FakeCli(EVERY), own=True)
    # the room master goes over the rooms the workbooks added, although its file is the same
    assert out.ran == [n for n in ALL if n != "approval-mode"] and out.rerun == ["room-master"] and not out.waiting
    assert store.marker and set(store.marker["steps"]) == set(ALL)
    assert _run(store, FakeCli(EVERY), own=True)[0].ran == []


def test_own_folder_does_not_import_over_uploaded_terms() -> None:
    store = FakeStore()
    _run(store, FakeCli(EVERY))
    store.terms = True  # an administrator used the import page
    hint = _run(store, FakeCli(EVERY))[1]
    assert not any("Veri > İçe aktar" in line for line in hint)
    cli = FakeCli(EVERY)
    out, lines = _run(store, cli, own=True)
    assert out.ran == [] and cli.imports() == [] and out.waiting == WAITING and "SEED_FORCE=1" in lines[-1]
    assert _run(store, FakeCli(EVERY), own=True, force=True)[0].waiting == []


@pytest.mark.parametrize("missing", [[], ["learning"], ["publish-boards", "learning"], ["approval-mode"]])
def test_existing_server_is_the_same_with_and_without_an_own_folder(missing: list[str]) -> None:
    """Every workbook is in the marker (the live pod): the default folder changes nothing for it."""
    seen = []
    for own in (False, True):
        steps = {n: "2026-10-20T00:00:00Z" for n in ALL if n not in missing}
        store = FakeStore({"profile": "institution", "version": 1, "steps": steps,
                           "hashes": {"room-master": "an older file"}}, terms=True)
        cli = FakeCli(EVERY)
        out, lines = _run(store, cli, own=own)
        assert set(out.ran) == {*missing, "room-master"} and out.waiting == [] and not out.note
        seen.append((out, cli.calls, lines))
    assert seen[0] == seen[1]


def test_a_copy_of_the_test_data_is_never_an_own_folder(tmp_path: Path) -> None:
    fixtures = REPO / "smartsched/backend/tests/fixtures"
    assert not seed.own_files(fixtures, True) and not seed.own_files(tmp_path, False)
    assert seed.own_files(tmp_path, True)
    (tmp_path / seed.TEST_DATA_FILE).write_text("{}")
    assert not seed.own_files(tmp_path, True)


def test_plan_names_the_waiting_steps(tmp_path: Path, capsys: pytest.CaptureFixture[str],
                                      monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SEED_OWN_FILES", raising=False)
    fixtures = str(REPO / "smartsched/backend/tests/fixtures")
    assert seed.main(["plan", "--profile", "institution", "--files-dir", fixtures]) == 0
    text = capsys.readouterr().out
    assert "2 step(s): approval-mode, room-master;" in text and ", ".join(WAITING) in text
    own = str(_files(tmp_path, "code\nA 101\n"))
    assert seed.main(["plan", "--profile", "institution", "--files-dir", own, "--own-files"]) == 0
    assert f"{len(ALL)} step(s)" in capsys.readouterr().out


def test_failed_step_keeps_finished_steps_for_the_next_deploy() -> None:
    store = FakeStore()
    with pytest.raises(RuntimeError, match="guz-planning failed"):
        seed.run("institution", store, FakeCli(CLI, fail="guz_derslik_planlama"), "/f", own=True, log=lambda _m: None)
    assert store.marker and list(store.marker["steps"]) == ["approval-mode", "bahar-grid", "bahar-planning", "guz-grid"]
    cli = FakeCli(CLI)
    out = seed.run("institution", store, cli, "/f", own=True, log=lambda _m: None)
    assert out.ran[0] == "guz-planning" and len(cli.imports()) == 4


def test_hand_loaded_data_and_other_profiles_are_left_alone() -> None:
    cli = FakeCli(CLI)
    out = seed.run("institution", FakeStore(terms=True), cli, "/f", own=True, log=lambda _m: None)
    assert cli.calls == [] and "loaded by hand" in out.note
    assert seed.run("institution", FakeStore(terms=True), FakeCli(CLI), "/f", own=True, force=True,
                    log=lambda _m: None).ran == IMPORTS
    other = FakeStore({"profile": "empty", "version": 1, "steps": {}})
    out = seed.run("institution", other, cli, "/f", own=True, log=lambda _m: None)
    assert "not changing" in out.note and cli.calls == []


def test_empty_profile_touches_nothing() -> None:
    store, cli = FakeStore(), FakeCli(CLI)
    out = seed.run("empty", store, cli, "/f", log=lambda _m: None)
    assert out.ran == [] and cli.calls == [] and store.puts == 0 and store.marker is None


# ---- approval mode (owner 2026-10-15: institution = every request goes to the administrators first) -------------
def test_institution_sets_approval_mode_all_first_and_once() -> None:
    store, cli = FakeStore(), FakeCli(CLI)
    seed.run("institution", store, cli, "/seed/files", own=True, log=lambda _m: None)
    assert cli.calls[0] == ["set-setting", "bookings.approval_mode", "all"]
    assert [c for c in cli.calls if c[0] == "set-setting"] == [["set-setting", "bookings.approval_mode", "all"]]
    assert store.marker and "approval-mode" in store.marker["steps"]
    # a database seeded before this step existed gets only the new step on the next deploy
    master = next(s for s in seed.INSTITUTION if s.name == "room-master")
    old = FakeStore({"profile": "institution", "version": 1, "steps": dict.fromkeys(ALL[1:], "2026-10-15T20:00:00Z"),
                     "hashes": {"room-master": seed.files_hash(master, "/seed/files")}})
    cli2 = FakeCli(CLI)
    out = seed.run("institution", old, cli2, "/seed/files", own=True, log=lambda _m: None)
    assert out.ran == ["approval-mode"] and cli2.calls == [["set-setting", "bookings.approval_mode", "all"]]
    # an administrator who switched back to "rules" afterwards is not overridden by later deploys
    cli3 = FakeCli(CLI)
    out3 = seed.run("institution", old, cli3, "/seed/files", own=True, log=lambda _m: None)
    assert out3.ran == [] and cli3.calls == []


def test_empty_profile_keeps_rules() -> None:
    cli = FakeCli(CLI)
    seed.run("empty", FakeStore(), cli, "/f", log=lambda _m: None)
    assert not any(c[0] == "set-setting" for c in cli.calls)
    assert all(s.name != "approval-mode" for s in seed.steps_for("empty"))


def _backend_python() -> bool:
    probe = "import aiosqlite, fastapi, sqlalchemy"
    return subprocess.run([sys.executable, "-c", probe], capture_output=True).returncode == 0


@pytest.mark.skipif(not _backend_python(), reason="backend dependencies not installed (the backend gate covers it)")
def test_approval_mode_step_through_the_real_cli(tmp_path: Path) -> None:
    """The seed's approval-mode step runs the real ``app.cli set-setting`` (imports faked: they are slow and covered
    elsewhere); the institution database stores ``all``, an empty-profile database keeps the default ``rules``."""
    import sqlite3

    def real(db: Path) -> seed.Runner:
        def runner(argv: Sequence[str]) -> int:
            if argv[0] != "set-setting":
                return 0
            url = f"sqlite+aiosqlite:///{db}"
            return subprocess.run([sys.executable, "-m", "app.cli", "--database-url", url, *argv], cwd=BACKEND,
                                  capture_output=True, text=True, timeout=180).returncode
        return runner

    inst = tmp_path / "institution.db"
    out = seed.run("institution", FakeStore(), real(inst), "/f", own=True, log=lambda _m: None)
    assert "approval-mode" in out.ran
    with sqlite3.connect(inst) as c:
        assert c.execute("SELECT value FROM settings WHERE key = 'bookings.approval_mode'").fetchall() == [("all",)]
    empty = tmp_path / "empty.db"
    assert seed.run("empty", FakeStore(), real(empty), "/f", log=lambda _m: None).ran == []
    assert not empty.exists()  # nothing ran, so nothing was written: the backend default applies
    default = subprocess.run(
        [sys.executable, "-c", "from app.services.bookings_settings import BOOKINGS_SPECS as S; "
                               "print(S['approval_mode'].default)"],
        cwd=BACKEND, capture_output=True, text=True, check=True).stdout.strip()
    assert default == "rules"


# ---- repository wiring ------------------------------------------------------------------------------------------
def test_both_profiles_plan_against_the_repo_seed_files(tmp_path: Path) -> None:
    fixtures = REPO / "smartsched/backend/tests/fixtures"
    assert seed.plan("institution", fixtures, own=True) == [] and seed.plan("empty", fixtures) == []
    assert seed.plan("institution", tmp_path) == [f"missing seed file {tmp_path / 'room_master.csv'}"]
    assert len(seed.plan("institution", tmp_path, own=True)) == 7 and seed.plan("empty", tmp_path) == []


def test_profile_file_is_valid_and_merge_ours() -> None:
    assert seed.read_profile(DEPLOY / "profile.env") in seed.PROFILES
    assert seed.read_profile(DEPLOY / "does-not-exist.env") == "empty"
    attrs = (REPO / ".gitattributes").read_text().splitlines()
    assert "smartsched/deploy/profile.env merge=ours" in attrs
    r = subprocess.run(["git", "-C", str(REPO), "check-attr", "merge", "smartsched/deploy/profile.env"],
                       capture_output=True, text=True)
    if r.returncode == 0:  # a git checkout (the pod's workspace is a git archive)
        assert r.stdout.strip().endswith("merge: ours")


def test_seed_steps_match_the_record_stack() -> None:
    """The seed loads exactly the files the e2e / record stacks import (scripts/record/stack.sh)."""
    stack = (REPO / "scripts/record/stack.sh").read_text()
    for s in seed.INSTITUTION:
        for f in s.files:
            assert f in stack, f
