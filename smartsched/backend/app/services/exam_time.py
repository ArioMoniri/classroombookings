"""The university sets the day and hour of an exam (owner decision; FL-R14-ADM-001).

The solver, suggestions and the assistant never change them. A planner may change the ROOM of an exam freely; another
day or hour is refused with the code ``exam_time`` unless an administrator forces it with a written reason, which the
audit and the run report keep. Every way of moving asks here: the move check of the timetable
(``calendar_views.check_candidate``), the single move (``api/v1/runs``), the assistant (``ai/chat``), a run's fix button
(``diagnosis_fixes``) and the exam advisor (``exam_advisor``).

An exam the run itself had to date (``app/services/exam_windows.py``: the exam list gives it no fixed time) has no time
set by the university yet: it moves freely until its run is published.
"""

from __future__ import annotations

from typing import Any

CODE = "exam_time"
MESSAGE_TR = (
    "Bu sınavın gününü ve saatini üniversite belirledi. Değiştirirseniz öğrencilere ve gözetmenlere haber verilmesi "
    "gerekir."
)
MESSAGE_EN = (
    "The university set the day and hour of this exam. If you change them, the students and the invigilators have to "
    "be told."
)
#: the assistant has no force: it may only propose another room
ASSISTANT_TR = "Sınavın gününü ve saatini üniversite belirler; buradan yalnız dersliği değiştirilebilir."
ASSISTANT_EN = "The university sets the day and hour of an exam; only its room can be changed here."


def open_ids(run: Any) -> frozenset[int]:
    """The exam requests of ``run`` whose date or start the run chose itself (nobody was told a time yet)."""
    if run.is_active:
        return frozenset()
    from app.services.exam_windows import STATS_KEY

    raw = (run.stats or {}).get(STATS_KEY)
    return frozenset(int(k) for k in raw if str(k).isdigit()) if isinstance(raw, dict) else frozenset()


def is_set(run: Any, exam_request_id: int | None) -> bool:
    """``run`` is an exam plan and the time of this exam is not the planner's to choose."""
    return run.kind == "EXAM" and (exam_request_id is None or int(exam_request_id) not in open_ids(run))


def changes(run: Any, a: Any, day: int, start: int, end: int) -> bool:
    """Would placing the exam ``a`` at ``day`` / ``start`` / ``end`` change a time the university set?"""
    return is_set(run, a.exam_request_id) and (day, start, end) != (a.day, a.start_period, a.end_period)


__all__ = ["ASSISTANT_EN", "ASSISTANT_TR", "CODE", "MESSAGE_EN", "MESSAGE_TR", "changes", "is_set", "open_ids"]
