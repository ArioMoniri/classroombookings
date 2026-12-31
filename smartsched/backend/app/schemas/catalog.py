from __future__ import annotations

from datetime import date
from typing import Any

from pydantic import BaseModel, Field, ValidationInfo, field_validator, model_validator

from app.schemas import messages
from app.schemas.common import ORMModel
from app.schemas.names import BuildingCode, BuildingName, OptionalRoomName, OptionalTermName, RoomCode, TermCode

TERM_KIND = "^(REGULAR|FINAL|BUT|SUMMER)$"


def _check_dates(start: date | None, end: date | None) -> None:
    if start and end and end < start:
        raise ValueError("end_date is before start_date")


class TermIn(BaseModel):
    code: TermCode
    name: OptionalTermName = None
    kind: str = Field(default="REGULAR", pattern=TERM_KIND)
    start_date: date | None = None
    end_date: date | None = None
    week_count: int = Field(default=14, ge=1, le=60)
    periods_json: list[Any] | None = None
    is_active: bool = False

    @model_validator(mode="after")
    def _dates(self) -> TermIn:
        _check_dates(self.start_date, self.end_date)
        return self


class TermUpdate(BaseModel):
    name: OptionalTermName = None
    kind: str | None = Field(default=None, pattern=TERM_KIND)
    start_date: date | None = None
    end_date: date | None = None
    week_count: int | None = Field(default=None, ge=1, le=60)
    periods_json: list[Any] | None = None
    is_active: bool | None = None

    @model_validator(mode="after")
    def _dates(self) -> TermUpdate:
        _check_dates(self.start_date, self.end_date)
        return self


class TermOut(ORMModel):
    id: int
    code: str
    name: str
    kind: str
    start_date: date | None
    end_date: date | None
    week_count: int
    periods_json: list[Any] | None
    is_active: bool
    is_current: bool = False  # the term the app should open (app/services/terms.py)
    #: the term the caller last planned (their newest Studio draft or run): a new browser opens there
    is_last_worked: bool = False


#: kinds of a term week (``weeks.kind``) and the Turkish words admins type for them (RF-09)
WEEK_KINDS = ("LECTURE", "EXAM", "HOLIDAY", "MAKEUP")
_WEEK_KIND_WORDS = {
    "ders": "LECTURE",
    "ders haftası": "LECTURE",
    "sınav": "EXAM",
    "sınav haftası": "EXAM",
    "final": "EXAM",
    "tatil": "HOLIDAY",
    "bütünleme": "MAKEUP",
    "büt": "MAKEUP",
}


def parse_week_kind(value: Any) -> str:
    """``"Tatil"`` / ``"TATİL"`` / ``"holiday"`` -> ``HOLIDAY`` (Turkish case folding, NBSP); else :class:`Refusal`."""
    from app.importers import normalize as n
    from app.schemas.messages import Refusal

    text = " ".join((n.tr_casefold(n.clean_text(value) or "")).split())
    kind = _WEEK_KIND_WORDS.get(text) or next((k for k in WEEK_KINDS if text in (k.lower(), n.tr_casefold(k))), None)
    if kind is None:
        raise Refusal(
            "week_kind_invalid",
            f"Hafta türü anlaşılamadı ({n.clean_text(value) or 'boş'}): Ders, Sınav, Tatil ya da Bütünleme yazın.",
            f"unknown week kind {value!r}; use one of {', '.join(WEEK_KINDS)}",
        )
    return kind


def clean_week_label(value: str | None) -> str | None:
    from app.importers import normalize as n

    return n.clean_text(value) or None


class WeekIn(BaseModel):
    index: int = Field(ge=1, le=60)
    start_date: date | None = None
    kind: str = "LECTURE"
    label: str | None = Field(default=None, max_length=128)

    @field_validator("kind", mode="before")
    @classmethod
    def _kind(cls, v: Any) -> str:
        from app.schemas.messages import validated

        return validated(parse_week_kind, v, code="week_kind_invalid")

    @field_validator("label")
    @classmethod
    def _label(cls, v: str | None) -> str | None:
        return clean_week_label(v)


class WeekPatch(BaseModel):
    """RF-09: one week of the term calendar (``PATCH /terms/{id}/weeks/{index}``); unset fields stay."""

    kind: str | None = None
    label: str | None = Field(default=None, max_length=128)
    start_date: date | None = None


class WeekOut(ORMModel):
    id: int
    term_id: int
    index: int
    start_date: date | None
    kind: str
    label: str | None
    #: an admin changed the week; a board re-import keeps it (RF-06)
    edited: bool = False
    #: the imported board has no sheet for this week: it was added for the term's length (#191)
    no_sheet: bool = False


class BuildingIn(BaseModel):
    code: BuildingCode
    name: BuildingName


class BuildingOut(ORMModel):
    id: int
    code: str
    name: str


class RoomIn(BaseModel):
    #: M-46: a code of an unknown block creates that building too, only once the person has said so
    create_building: bool = False
    #: the group the room will be filed into: "A Blok" also decides the building, whatever letter the code starts
    #: with (#288). Only the building is taken from it; ``PUT /room-admin/rooms/{id}`` sets the group itself.
    room_group_id: int | None = None
    code: RoomCode
    display_name: OptionalRoomName = None
    building_id: int | None = None
    floor: str | None = Field(default=None, max_length=8)
    capacity: int = 0
    exam_capacity: int = 0
    tags: list[str] = []
    is_bookable: bool = True
    notes: str | None = None
    room_group: str | None = Field(default=None, max_length=64)
    custom_fields: dict[str, Any] = {}


class RoomUpdate(BaseModel):
    display_name: OptionalRoomName = None
    building_id: int | None = None
    floor: str | None = Field(default=None, max_length=8)
    capacity: int | None = None
    exam_capacity: int | None = None
    tags: list[str] | None = None
    is_bookable: bool | None = None
    notes: str | None = None
    room_group: str | None = Field(default=None, max_length=64)
    custom_fields: dict[str, Any] | None = None

    @field_validator("capacity", "exam_capacity", "tags", "is_bookable", "custom_fields")
    @classmethod
    def _not_empty(cls, v: Any, info: ValidationInfo) -> Any:
        """FL-R19-NAI-003: leaving a field out keeps it; an explicit ``null`` in a column that always has a value
        was a 500."""
        return messages.never_empty(v, str(info.field_name))


class RoomOut(ORMModel):
    id: int
    building_id: int | None
    #: the block every view names (#288): the room's building, or the first letter of the code without one
    building_code: str | None = None
    code: str
    display_name: str
    floor: str | None
    capacity: int
    exam_capacity: int
    tags: list[Any]
    is_bookable: bool
    notes: str | None
    photo_url: str | None
    legacy_crbs_room_id: int | None
    room_group: str | None
    custom_fields: dict[str, Any]
    #: owner report 2026-11-02 item 2: the faculty that alone may book the room (null = every faculty)
    owner_faculty_id: int | None = None


class FacultyOut(ORMModel):
    id: int
    name: str
    canonical_name: str


class ProgramOut(ORMModel):
    id: int
    faculty_id: int | None
    name: str
    canonical_name: str
    is_evening: bool


class InstructorOut(ORMModel):
    id: int
    full_name: str
    canonical_name: str
    title: str | None
    email: str | None


class CourseOut(ORMModel):
    id: int
    code: str
    display_code: str
    name: str | None
    t_hours: int | None
    u_hours: int | None
    l_hours: int | None
    credits: float | None
    ects: float | None


class SectionOut(ORMModel):
    id: int
    term_id: int
    course_id: int
    program_id: int | None
    label: str | None
    class_year: int | None
    class_years: list[Any]
    semester_no: int | None
    enrolment: int | None
    mode: str
    remote_pct: int | None
    whole_term_in_room: bool | None
    notes: str | None
    archived: bool
    course_code: str | None = None
    course_name: str | None = None
    program_name: str | None = None
