"""Start-up completion of imported boards (#329, FL-R13-ADM-002) on PostgreSQL, where the app runs: two processes of one
start at the same time write each row once, and the next start does nothing."""

from __future__ import annotations

import asyncio
from collections import Counter

from app.models import Assignment, ScheduleRun
from app.services import board_exams, board_requests
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from tests.pg_support import pg_server, pg_url  # noqa: F401
from tests.test_board_exams import _board
from tests.test_board_requests import _joint_board


async def test_two_processes_complete_the_same_boards_at_once(pg_url: str) -> None:  # noqa: F811
    engines = [create_async_engine(pg_url) for _ in range(2)]  # one engine per process
    makers = [async_sessionmaker(e, expire_on_commit=False) for e in engines]
    try:
        async with makers[0]() as s:
            joint = {"course_code": "BME 102", "merge_key": "T:BME102:1:0900"}
            cells = [("BME 102", "A101", 2, 2), ("BME 102", "A101", 3, 3)]
            exam = (await _board(s, [{**joint, "rooms": ["A101"]}, joint], cells, link=False))["run"].id
            course = (await _joint_board(s))["run"]
            # as imported before the boards were completed
            course.stats = {}
            for a in (await s.execute(select(Assignment).where(Assignment.run_id == course.id))).scalars():
                if board_requests.is_partner(a):
                    await s.delete(a)
            await s.commit()
            course_id = course.id

        async def start(i: int) -> int:
            async with makers[i]() as s:
                return await board_requests.complete_boards(s)

        added = await asyncio.gather(start(0), start(1))
        assert sum(added) == 2 + 6  # the second programme in the two exam cells and in the six cells of the lecture
        async with makers[0]() as s:
            rows = list((await s.execute(select(Assignment).where(Assignment.archived.is_(False)))).scalars())
            assert Counter(a.run_id for a in rows) == {exam: 4, course_id: 12}
            assert len({a.source_key for a in rows}) == len(rows)
            for rid, key in ((exam, board_exams.STATS_KEY), (course_id, board_requests.STATS_KEY)):
                run = await s.get(ScheduleRun, rid)
                assert run is not None and run.stats[key] == 1 and run.stats["planner_check"]["requests_placed"] == 2
        assert await asyncio.gather(start(0), start(1)) == [0, 0]
    finally:
        for e in engines:
            await e.dispose()
