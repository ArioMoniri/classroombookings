"""Bodies of the waiting list of full slots (W3E-23, ``/bookings/waits``)."""

from __future__ import annotations

import datetime as dt

from pydantic import BaseModel, Field, model_validator

from app.importers import normalize as n
from app.schemas.find_room import FeatureFilter


class WaitIn(BaseModel):
    date: dt.date
    #: 1..18 on the teaching day's grid
    start_period: int = Field(ge=1, le=n.PERIODS_PER_DAY)
    end_period: int = Field(ge=1, le=n.PERIODS_PER_DAY)
    term_id: int | None = None
    #: this room; empty = any room that fits the search below
    room_id: int | None = None
    headcount: int = Field(default=0, ge=0, le=5000)
    features: list[FeatureFilter] = Field(default_factory=list, max_length=20)
    buildings: list[str] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def _span(self) -> WaitIn:
        if self.end_period < self.start_period:
            raise ValueError("the end is before the start")
        return self


class WaitOffer(BaseModel):
    room_id: int
    room_name: str | None
    #: local wall time; the room is not held until then
    until: str
    #: book | request | none (taken meanwhile, or no longer allowed)
    action: str | None = None


class WaitOut(BaseModel):
    id: int
    term_id: int
    date: dt.date
    start_period: int
    end_period: int
    time_start: str
    time_end: str
    room_id: int | None
    room_name: str | None
    headcount: int
    offer: WaitOffer | None = None


class TakeIn(BaseModel):
    #: A-24: book although the term's timetable is not published yet
    confirm_unpublished: bool = False


class TakeOut(BaseModel):
    #: BOOKED, or PENDING when the room needs approval
    status: str
    booking_ids: list[int]
