"""What the server is doing with an uploaded preference file right now (roadmap L177).

The browser names its upload (``upload_id``) and asks while the request runs. Kept in this process only, for a few
minutes: another worker, or an id nobody knows, answers 404 and the page keeps its general "reading" line.
"""

from __future__ import annotations

import time
from typing import Any, Literal

Stage = Literal["file", "rules"]
TTL_S = 900.0
MAX_ENTRIES = 500

_now: dict[tuple[int, str], tuple[float, dict[str, Any]]] = {}


def report(user_id: int, upload_id: str | None, stage: Stage, part: int = 0, parts: int = 0) -> None:
    if not upload_id:
        return
    t = time.monotonic()
    for k in [k for k, (at, _) in _now.items() if t - at > TTL_S]:
        del _now[k]
    _now.pop((user_id, upload_id), None)
    while len(_now) >= MAX_ENTRIES:
        del _now[next(iter(_now))]
    _now[(user_id, upload_id)] = (t, {"stage": stage, "part": part, "parts": parts})


def read(user_id: int, upload_id: str) -> dict[str, Any] | None:
    """The person's own upload only."""
    hit = _now.get((user_id, upload_id))
    return hit[1] if hit else None


def finish(user_id: int, upload_id: str | None) -> None:
    if upload_id:
        _now.pop((user_id, upload_id), None)
