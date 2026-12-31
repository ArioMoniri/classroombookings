"""Shared fixtures: in-memory SQLite engine per test, cached parsed workbooks per session."""

from __future__ import annotations

import asyncio
import io
import os
import sys
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

os.environ.setdefault("ENVIRONMENT", "test")
os.environ.setdefault("APP_SECRET", "test-secret-test-secret-test-secret-0000")
os.environ.setdefault("ADMIN_EMAIL", "admin@example.com")
os.environ.setdefault("ADMIN_PASSWORD", "admin1234")
os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///:memory:")

from app.core import db as dbmod  # noqa: E402

pytest_plugins = ["tests.api_fixtures"]
from app.models import Base  # noqa: E402

FIXTURES = Path(__file__).parent / "fixtures"


_STUCK_TASKS: list[str] = []


def _bounded_cancel_all_tasks(
    loop: asyncio.AbstractEventLoop, grace: float = float(os.environ.get("TEST_TASK_CANCEL_GRACE_S", "30"))
) -> None:
    """``asyncio.runners._cancel_all_tasks`` with a time limit. pytest-asyncio closes each test's loop through it,
    and the stdlib waits forever for every leftover task to finish cancelling: one task that swallows its
    ``CancelledError`` hung a whole pytest shard until the pod CI killed it after 3600 s (pod runs #100, #103,
    #105; never seen locally). After ``grace`` seconds the stuck tasks are left behind with their stacks and the
    test's name in the terminal summary, so the shard keeps going and the log names the culprit."""
    to_cancel = asyncio.all_tasks(loop)
    if not to_cancel:
        return
    for task in to_cancel:
        task.cancel()
    _done, pending = loop.run_until_complete(asyncio.wait(to_cancel, timeout=grace))
    for task in pending:
        buf = io.StringIO()
        task.print_stack(file=buf)
        _STUCK_TASKS.append(
            f"task ignored cancel for {grace:.0f} s after {os.environ.get('PYTEST_CURRENT_TEST', '?')}: {task!r}\n"
            + buf.getvalue()
        )
        asyncio.tasks._unregister_task(task)  # type: ignore[attr-defined]
    for task in to_cancel - pending:
        if not task.cancelled() and task.exception() is not None:
            loop.call_exception_handler(
                {
                    "message": "unhandled exception during asyncio.run() shutdown",
                    "exception": task.exception(),
                    "task": task,
                }
            )


asyncio.runners._cancel_all_tasks = _bounded_cancel_all_tasks  # type: ignore[attr-defined]


def pytest_terminal_summary(terminalreporter):  # type: ignore[no-untyped-def]
    for text in _STUCK_TASKS:
        terminalreporter.write_sep("-", "stuck asyncio task (left behind at loop close)")
        terminalreporter.write_line(text)


BAHAR_LIST = FIXTURES / "bahar_derslik_planlama_listesi_v5.xlsx"
GUZ_LIST = FIXTURES / "guz_derslik_planlama_2026_2027_v2.xlsx"
EXAM_LIST = FIXTURES / "final_planlama_listesi_2026_v2.xlsx"
BAHAR_GRID = FIXTURES / "bahar_derslikler_takvimi_2026.xlsx"
GUZ_GRID = FIXTURES / "guz_derslikler_takvimi_2026_2027.xlsx"
FINAL_GRID = FIXTURES / "final_derslikler_takvimi_2026_v2.xlsx"


@pytest.fixture
async def engine():
    eng = dbmod.configure_engine("sqlite+aiosqlite:///:memory:")
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield eng
    await dbmod.dispose_engine()


@pytest.fixture
async def session(engine) -> AsyncIterator[AsyncSession]:
    async with dbmod.get_session_factory()() as s:
        yield s


@pytest.fixture(scope="session")
def parsed_bahar_list():
    from app.importers.planning_list import parse_planning_list

    return parse_planning_list(BAHAR_LIST)


@pytest.fixture(scope="session")
def parsed_guz_list():
    from app.importers.planning_list import parse_planning_list

    return parse_planning_list(GUZ_LIST)


@pytest.fixture(scope="session")
def parsed_exam_list():
    from app.importers.exam_list import parse_exam_list

    return parse_exam_list(EXAM_LIST)


@pytest.fixture(scope="session")
def parsed_bahar_grid():
    from app.importers.weekly_grid import parse_weekly_grid

    return parse_weekly_grid(BAHAR_GRID, year=2026)


@pytest.fixture(scope="session")
def parsed_guz_grid():
    from app.importers.weekly_grid import parse_weekly_grid

    return parse_weekly_grid(GUZ_GRID, year=2026)


@pytest.fixture(scope="session")
def parsed_final_grid():
    from app.importers.weekly_grid import parse_weekly_grid

    return parse_weekly_grid(FINAL_GRID, year=2026)


@pytest.fixture
def stub_solver(monkeypatch):  # type: ignore[no-untyped-def]
    """Fast greedy runs for API tests: the bridge's CP-SAT entry points at ``app.solver.stub``.  The stub is
    no run option in production (audit M1: ``params.solver="stub"`` answers 422); call ``.undo()`` on the
    returned monkeypatch to switch back to CP-SAT inside a test."""
    from app.services import solver_bridge

    monkeypatch.setitem(solver_bridge.SOLVER_MODULES, "cpsat", "app.solver.stub")
    return monkeypatch


@pytest.fixture(autouse=True)
def _fresh_channel_registry():
    """``app.services.notify_dispatch`` keeps its channels in a process-wide list. ``app.main.lifespan`` (the start-up
    hook, run by tests/test_api_ops_fixes.py) registers the Apprise/web-push adapters there for the life of the
    process, so every later test would dispatch to eight channels instead of the two built-ins. Each test gets the
    registry it started with back."""
    from app.services import notify_dispatch as nd

    before = list(nd._CHANNELS)
    yield
    nd._CHANNELS[:] = before


@pytest.fixture(autouse=True)
def _fresh_worker_state():
    """The in-process workers keep module-level state that, in production, lives as long as the one event loop of
    the process. Every test runs on its own loop (pytest-asyncio), and the API fixtures never run
    ``app.main.lifespan``'s shutdown, so after a test:

    * a drain of ``app.workers.integrations`` that was still running when the test's loop closed stays ``RUNNING``
      in the module queue: the next test's ``schedule_drain`` sees "already running", only sets ``_again`` and never
      sends (tests/test_kvkk_signoff.py, then the queued e-mail of tests/test_mail_queue.py stayed ``PENDING``);
    * the integrations and channels-outbox retry timers belong to the closed loop;
    * ``app.workers.cancel`` keeps the tokens of runs whose job never released them, keyed by run id, which the
      next test's fresh database hands out again (a cancelled token would cancel that test's run);
    * the main job queue keeps ``run:<id>`` states ``QUEUED`` whose task died with the loop
      (tests/test_run_partial_status.py), again keyed by ids the next database reuses.

    Each test starts with what a fresh process has (timers cancelled, no queues, no tokens), as
    ``integrations.shutdown()`` leaves it in production."""
    yield
    from app.services.channels import outbox
    from app.workers import cancel, integrations
    from app.workers import queue as qmod

    for mod in (integrations, outbox):
        if mod._timer is not None:
            mod._timer.cancel()
            mod._timer = None
    integrations._queue = None
    integrations._again = False
    qmod.reset_queue()
    with cancel._lock:
        cancel._tokens.clear()
    # the helper counts tries per user id in the process, and every test's first user has the same id: on a fast host
    # the tries of the tests before it refused a test's own
    if (registry := sys.modules.get("app.ai.helper.actions.registry")) is not None:
        registry.RATE.reset()


#: the heaviest tests (each >~15 s on the real workbooks, ~4.5 min together). ``make check`` runs
#: ``-m "not slow"``; ``make test-slow`` (a separate CI step) runs exactly these, so CI keeps full coverage.
SLOW_TESTS = frozenset(
    {
        "tests/test_real_feasibility.py::test_real_final_locked_plan_validates",
        "tests/test_real_feasibility.py::test_real_bahar_week3_static_check_has_no_blockers_from_locks_or_fixed_clashes",
        "tests/test_api_diagnosis_apply.py::test_apply_unlock_on_real_cpsat_diagnosis",
        "tests/test_import_weekly_grid.py::test_import_bahar_grid_links_requests",
        "tests/test_import_room_master.py::test_real_bahar_import_room_master_end_to_end",
        "tests/test_api_exam_share.py::test_final_fixture_locked_single_room_exams_no_longer_clash",
        "tests/test_review_import.py::test_m4_reimport_keeps_identity_edits_and_remaps",
        "tests/test_review_import.py::test_m4_unchanged_reimport_writes_nothing_and_legacy_keys_migrate",
        "tests/test_import_planning_list.py::test_import_bahar_into_db_is_idempotent",
        "tests/test_import_planning_list.py::test_import_guz_then_bahar_share_catalog",
        # planner-level regression tests of the strict solver review (B1, B2, M1, M2; orchestrator R2)
        "tests/test_planner_level_real.py::test_bahar_week3_is_valid_at_planner_level",
        "tests/test_planner_level_real.py::test_bahar_week3_is_deterministic",
        "tests/test_planner_level_real.py::test_final_is_valid_at_planner_level",
        "tests/test_planner_level_real.py::test_the_planners_rooms_are_reproduced[bahar_w3]",
        "tests/test_planner_level_real.py::test_the_planners_rooms_are_reproduced[final]",
        "tests/test_planner_level_real.py::test_fix_button_cases_leave_planner_valid_runs",
        "tests/test_planner_level_real.py::test_bahar_term_is_valid_at_planner_level",
    }
)


def pytest_collection_modifyitems(config, items):  # noqa: ARG001
    for item in items:
        if item.nodeid in SLOW_TESTS:
            item.add_marker(pytest.mark.slow)
    # order-independence check (no pytest-randomly in the image): SMARTSCHED_TEST_ORDER=reverse runs the collected
    # tests back to front, =shuffle:<seed> in a seeded random order; unset (CI, make test) keeps collection order
    order = os.environ.get("SMARTSCHED_TEST_ORDER", "")
    if order == "reverse":
        items.reverse()
    elif order.startswith("shuffle:"):
        import random

        random.Random(order.removeprefix("shuffle:")).shuffle(items)
    elif order:
        raise pytest.UsageError(f"SMARTSCHED_TEST_ORDER={order!r}: use 'reverse' or 'shuffle:<seed>'")
