"""The soft scores of two runs on one scale (roadmap "A comparable soft score in diffs").

A run's own soft score is worked out with its own weights, and a re-solve adds the cost of leaving the previous
timetable (``stability``, raised for a moderation draft), so ``82 -> 97`` can mean "the same timetable, other weights".
Every run stores its soft terms at weight 1 (``stats.soft_terms``, ``app.solver.scoring.soft_terms``); both runs are
scored here with the base run's weights and without the stability terms. Runs solved before the terms were kept, and
imported timetables, show their own scores (``rescored: false``).
"""

from __future__ import annotations

from typing import Any

from app.models import ScheduleRun
from app.solver.scoring import rescore


def rescored(
    base: ScheduleRun, other: ScheduleRun
) -> tuple[tuple[int, dict[str, int]], tuple[int, dict[str, int]]] | None:
    """``((score, penalty per rule) of base, the same of other)`` under the base run's weights, or ``None``."""
    a, b = (base.stats or {}).get("soft_terms"), (other.stats or {}).get("soft_terms")
    weights = (a or {}).get("weights")
    left, right = rescore(a, weights), rescore(b, weights)
    return None if left is None or right is None else (left, right)


def comparable_soft(base: ScheduleRun, other: ScheduleRun) -> dict[str, Any]:
    """``{"before", "after", "rescored", "own_after"}``: ``own_after`` is the score ``other`` shows for itself."""
    both = rescored(base, other)
    if both is None:
        return {
            "before": base.soft_score,
            "after": other.soft_score,
            "rescored": False,
            "own_after": other.soft_score,
        }
    return {"before": both[0][0], "after": both[1][0], "rescored": True, "own_after": other.soft_score}


__all__ = ["comparable_soft", "rescored"]
