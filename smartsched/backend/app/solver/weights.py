"""Default soft-objective weights, overridable through ``SolverInput.weights``.

Every penalty unit of a soft term is multiplied by ``base_weight(kind) * Constraint.weight``.
Implicit (event-field derived) terms use ``Constraint.weight == 1``.
"""

from __future__ import annotations

from collections.abc import Mapping

DEFAULT_WEIGHTS: dict[str, int] = {
    # soft versions of structural rules (only when an explicit Constraint says hard=False)
    "capacity": 50,
    "fixed_time": 30,
    "room_tags": 20,
    "room_pin": 20,
    "room_forbid": 20,
    "room_closed": 20,
    "room_reserved_for": 20,
    # genuinely soft preferences
    "room_preference": 10,
    "building_preference": 5,
    "room_sets": 10,
    "day_preference": 5,
    "split_rooms_near": 5,
    # accepted learned suggestions (Phase 19, ``Constraint.params["learned"]``) rank below the explicit wishes
    # of this term (policy default Q7: learned 5 < explicit 10)
    "learned_room_preference": 5,
    "learned_building_preference": 2,
    "learned_day_preference": 2,
    "min_capacity_waste": 1,
    "same_room_group": 8,
    "same_room_across_weeks": 8,
    "stability": 1,
    "stability_room": 20,
    "stability_time": 30,
    "exam_gap": 10,
    "max_exams_per_day": 10,
    "day_window": 5,
    "evening_programs_in_buildings": 5,
    # invigilators needed at one time beyond the known number, per period; the rule exists only with a known number
    "invigilator_peak": 10,
    # AS-08: opt-in; a season profile sets it (0 = off, the rule is then not even in the model)
    "peak_smoothing": 0,
    # AS-19: on only when the solver chooses exam dates (0 = off, not in the model)
    "exam_spread": 0,
    "seat_peak": 0,
}

#: capacity waste is counted in units of this many seats (a 156-seat hall for 20 students = 13 units)
CAPACITY_WASTE_UNIT = 10


def base_weight(weights: Mapping[str, int], name: str) -> int:
    """Weight for a named term: user override, else default, else 1."""
    value = weights.get(name)
    if value is None:
        value = DEFAULT_WEIGHTS.get(name, 1)
    return max(0, int(value))


def constraint_weight(weights: Mapping[str, int], kind: str, multiplier: int, name: str | None = None) -> int:
    """Effective weight of a soft term: ``base_weight(name or kind) * Constraint.weight``."""
    return base_weight(weights, name or kind) * max(0, int(multiplier))


def preference_name(kind: str, params: Mapping[str, object]) -> str:
    """Weight name of a preference rule: ``learned_<kind>`` for an accepted learned suggestion."""
    return f"learned_{kind}" if params.get("learned") else kind
