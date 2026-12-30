"""``GET /runs/{id}/data-issues``: the planner-facing report of the problems in their own data (grouped
warnings and unplaced reasons with the classes involved); ``?format=xlsx`` gives one sheet per group
with Turkish / English columns.  See ``app/services/data_issues.py``."""

from __future__ import annotations

import asyncio
from typing import Any

from fastapi import APIRouter, HTTPException, Query, Response

from app.api.deps import DB, Planner, Viewer
from app.models import ScheduleRun
from app.schemas.runs import BoardLinkIn, BoardLinksOut, DataIssuesOut
from app.services import board_links
from app.services.data_issues import data_issues_report, to_xlsx

router = APIRouter(prefix="/runs", tags=["runs"])

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@router.get("/{run_id}/data-issues", response_model=DataIssuesOut)
async def run_data_issues(
    run_id: int,
    db: DB,
    _: Viewer,
    format: str = Query("json", pattern="^(json|xlsx)$"),
) -> Any:
    run = await db.get(ScheduleRun, run_id)
    if run is None:
        raise HTTPException(404, "run not found")
    report = await data_issues_report(db, run.id)
    if format == "xlsx":
        return Response(
            await asyncio.to_thread(to_xlsx, report),
            media_type=XLSX,
            headers={"Content-Disposition": f'attachment; filename="smartsched-run{run.id}-data-issues.xlsx"'},
        )
    return report


async def _run(db: DB, run_id: int) -> ScheduleRun:
    run = await db.get(ScheduleRun, run_id)
    if run is None:
        raise HTTPException(404, "run not found")
    return run


@router.get("/{run_id}/board-links", response_model=BoardLinksOut)
async def board_link_options(
    run_id: int,
    db: DB,
    _: Viewer,
    assignment_ids: str = Query(pattern=r"^\d+(,\d+)*$", max_length=8000),
    code: str | None = Query(None, max_length=40),
) -> Any:
    """The board cells of a data issue (``params.assignment_ids``) and the list rows they can be linked to: those of
    the cell's course, or of ``code``."""
    run = await _run(db, run_id)
    try:
        return await board_links.describe(db, run, [int(x) for x in assignment_ids.split(",")], code)
    except board_links.BoardLinkError as exc:
        raise HTTPException(exc.status, exc.detail) from exc


@router.post("/{run_id}/board-links")
async def link_board_cells(run_id: int, body: BoardLinkIn, db: DB, user: Planner) -> dict[str, int]:
    """Say which list row the board cells are; ``request_id: null`` returns them to the automatic match. Audited."""
    run = await _run(db, run_id)
    try:
        linked = await board_links.link(db, run, body.assignment_ids, body.request_id, actor=user)
    except board_links.BoardLinkError as exc:
        await db.rollback()
        raise HTTPException(exc.status, exc.detail) from exc
    await db.commit()
    return {"linked": linked}
