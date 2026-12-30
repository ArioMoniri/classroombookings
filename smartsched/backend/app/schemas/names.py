"""One rule for the codes and names people type (FL-R17-ADM-001): rooms, buildings, room groups, departments,
programmes, faculties, room features and terms.

The database columns have a length (``String(32)`` ...) that SQLite ignores and PostgreSQL answers with a server error,
and nothing kept markup or control characters out: ``<b>Z 998</b>`` became a room of block "<". Every schema that takes
such a text uses one of the types below; the refusal names the field and says in Turkish and English what is wrong.

Whitespace (NBSP, tabs, line breaks) is collapsed and invisible format characters are dropped, as they come with a copy
from Excel and nobody can see them. An importer never fails on a name: :func:`fit` gives the nearest stored form and
says what it changed, for a named row warning."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Annotated, Any

from pydantic import AfterValidator

from app.importers import normalize as n
from app.schemas.messages import Refusal, validated


@dataclass(frozen=True)
class NameRule:
    tr: str
    en: str
    #: the length of the column
    limit: int
    #: a code: letters, digits, spaces and a few signs only
    code: bool = False


ROOM_CODE = NameRule("Derslik kodu", "The room code", 32, code=True)
ROOM_NAME = NameRule("Derslik adı", "The room name", 64)
BUILDING_CODE = NameRule("Bina kodu", "The building code", 16, code=True)
BUILDING_NAME = NameRule("Bina adı", "The building name", 128)
GROUP_NAME = NameRule("Grup adı", "The group name", 32)
FEATURE_NAME = NameRule("Özellik adı", "The feature name", 64)
DEPARTMENT_NAME = NameRule("Bölüm adı", "The department name", 255)
PROGRAM_NAME = NameRule("Program adı", "The programme name", 255)
FACULTY_NAME = NameRule("Fakülte adı", "The faculty name", 255)
TERM_CODE = NameRule("Dönem kodu", "The term code", 32)
TERM_NAME = NameRule("Dönem adı", "The term name", 128)
#: the other named records of the set-up pages (roles, schedules, periods ...); their length stays on the field
ANY_NAME = NameRule("Bu ad", "This name", 255)

#: signs a code may hold besides letters, digits and spaces
CODE_SIGNS = ". , - _ / ( ) & + #"
_CODE_SIGNS = frozenset(CODE_SIGNS)
_MARKUP = re.compile(r"[<>]")


def tidy(value: Any) -> str:
    """The text without surrounding or doubled whitespace and without invisible format characters (category Cf)."""
    text = "".join(c for c in str(value or "") if unicodedata.category(c) != "Cf")
    return n.clean_text(text) or ""


def _is_control(c: str) -> bool:
    return unicodedata.category(c) in ("Cc", "Cs", "Co", "Cn")


def clean_name(value: Any, rule: NameRule) -> str:
    """The stored form of a typed code or name; :class:`Refusal` with both sentences when it cannot be stored."""
    text = tidy(value)
    if not text:
        raise Refusal("name_empty", f"{rule.tr} boş olamaz.", f"{rule.en} must not be empty.")
    if _MARKUP.search(text) or any(_is_control(c) for c in text):
        raise Refusal(
            "name_characters",
            f"{rule.tr} içinde < ve > işaretleri ya da denetim karakterleri kullanılamaz.",
            f"{rule.en} cannot contain < or > or control characters.",
        )
    if rule.code and not (text[0].isalnum() and all(c.isalnum() or c in _CODE_SIGNS or _is_mark(c) for c in text)):
        raise Refusal(
            "code_characters",
            f"{rule.tr} harf ya da rakamla başlamalı; harf, rakam, boşluk ve {CODE_SIGNS} kullanılabilir.",
            f"{rule.en} starts with a letter or digit and holds letters, digits, spaces and {CODE_SIGNS} only.",
        )
    if len(text) > rule.limit:
        raise Refusal(
            "name_too_long",
            f"{rule.tr} en çok {rule.limit} karakter olabilir; bu {len(text)} karakter.",
            f"{rule.en} may have at most {rule.limit} characters; this one has {len(text)}.",
        )
    return text


def _is_mark(c: str) -> bool:
    return unicodedata.category(c) == "Mn"  # the dot of a decomposed İ


def fit(value: Any, rule: NameRule) -> tuple[str, str | None]:
    """For importers: (the storable text, what was changed or ``None``). Markup and control characters are dropped and a
    long text is cut; an empty result means that the row has no usable name."""
    try:
        return clean_name(value, rule), None
    except Refusal as exc:
        kept = "".join(c for c in tidy(value) if c not in "<>" and not _is_control(c))
        if rule.code:
            kept = "".join(c for c in kept if c.isalnum() or c in _CODE_SIGNS).lstrip(CODE_SIGNS)
        return tidy(kept)[: rule.limit].strip(), exc.en


def _required(rule: NameRule) -> AfterValidator:
    return AfterValidator(lambda v: validated(lambda x: clean_name(x, rule), v))


def _optional(rule: NameRule) -> AfterValidator:
    """Blank means "no name of its own" (the caller has a default)."""
    return AfterValidator(lambda v: validated(lambda x: clean_name(x, rule), v) if v and tidy(v) else None)


RoomCode = Annotated[str, _required(ROOM_CODE)]
OptionalRoomName = Annotated[str | None, _optional(ROOM_NAME)]
BuildingCode = Annotated[str, _required(BUILDING_CODE)]
BuildingName = Annotated[str, _required(BUILDING_NAME)]
GroupName = Annotated[str, _required(GROUP_NAME)]
FeatureName = Annotated[str, _required(FEATURE_NAME)]
DepartmentName = Annotated[str, _required(DEPARTMENT_NAME)]
ProgramName = Annotated[str, _required(PROGRAM_NAME)]
FacultyName = Annotated[str, _required(FACULTY_NAME)]
TermCode = Annotated[str, _required(TERM_CODE)]
OptionalTermName = Annotated[str | None, _optional(TERM_NAME)]


__all__ = [
    "ANY_NAME",
    "BUILDING_CODE",
    "BUILDING_NAME",
    "GROUP_NAME",
    "ROOM_CODE",
    "ROOM_NAME",
    "TERM_CODE",
    "TERM_NAME",
    "BuildingCode",
    "BuildingName",
    "DepartmentName",
    "FacultyName",
    "FeatureName",
    "GroupName",
    "NameRule",
    "OptionalRoomName",
    "OptionalTermName",
    "ProgramName",
    "RoomCode",
    "TermCode",
    "clean_name",
    "fit",
    "tidy",
]
