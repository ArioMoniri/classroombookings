"""Cells that say "no classroom needed" (real wordings of the Bahar, Güz and Final 2026 lists) plan no room."""

from __future__ import annotations

import pytest
from app.importers import normalize as n
from app.importers.planning_list import parse_planning_list

from tests.conftest import BAHAR_LIST

NO_ROOM = [
    "derslik talebi bulunmamaktadır.",  # Final list rows 504-508
    "Sınıf gerekli değil",  # Final row 497
    "SINIF GEREKLİ DEĞİL",
    "Sınıf ihtiyacı bulunmamaktadır.",  # Güz row 941
    "Derslik gerekmemektedir.",  # Bahar rows 1466-1472
    "Derslik\xa0İhtiyacı Yoktur",  # Bahar rows 1445-1458
    "ASG Hastanelerinde yapılacak, derslik ihtiyacı bulunmamakta",  # Bahar row 905
    "Ders kampüs dışı kurumlarda yapılacağı için dersliğe ihtiyaç yoktur.",
    "Ders Optisyenlik Laboratuvarında yapılacaktır. Dersliğe ihtiyaç yoktur.",
    "Sadece 2024 öncesi müfredata tabi öğrencilere açılacaktır. Ayrı bir dersliğe ihtiyacı yoktur.",  # Güz 1008
    "Ders online yapılacaktır, derslik ihtiyacı bulunmamaktadır.",
    "Derslik talep edilmemektedir",
    "Dersliğe gerek bulunmamaktadır",
    "Hayır",  # Bahar: the planner answered 72 of these with "Derslik talebi yok"
    "HAYIR",
]
#: the same words, but a room is (still) wanted, or something else is not needed
STILL_A_ROOM = [
    "Derslik gerekmektedir.",
    "Derslik istenmektedir",
    "Dersliğe ihtiyaç bulunmaktadır",
    "Derslik (4 dersliğe ihtiyaç bulunuyor)",  # Final list
    "Derslik için ekipman ihtiyacım yoktur.",
    "Derslik; dersin kontenjan kotası yoktur.",
    "Dersliğin büyük olmasına gerek yok, 1 derslik olacak",  # Final row 105
    "Ek bir derslik gerekmemektedir, 1 derslik yeterli",
    "Bilgisayarlı sınıf gerekli değil, 40 kişilik derslik yeterli",
    "1. hafta derslik gerekmemektedir, diğer haftalar derslik gerekmektedir",
    "3. hafta derslik ihtiyacı yoktur",
    "Derslik gerekmektedir, yoklama alınacaktır",
    "EVET(%30 ONLİNE)",  # Bahar row 214
]


@pytest.mark.parametrize("raw", NO_ROOM)
def test_no_room_needed(raw):
    v = n.parse_venue_request(raw)
    assert (v.needs_room, v.confidence) == (False, "medium")


@pytest.mark.parametrize("raw", STILL_A_ROOM)
def test_a_room_is_still_needed(raw):
    assert n.parse_venue_request(raw).needs_room is True


def test_a_building_refused_is_not_a_room_refused():
    v = n.parse_venue_request("B blokta derslik istemiyoruz")
    assert v.avoid_buildings == ["B"] and v.needs_room is True


@pytest.mark.parametrize("raw", ["Derslik gerekmemektedir.", "Sınıf ihtiyacı bulunmamaktadır."])
def test_the_planners_own_cell_reads_the_same_words(raw):
    assert n.parse_definitive_rooms(raw).status == "NO_ROOM"


def test_the_notes_column_says_it_too_unless_a_room_is_asked_or_given():
    rows = {r.row: r for r in parse_planning_list(BAHAR_LIST).rows}
    assert rows[1466].notes == "Derslik gerekmemektedir." and rows[1466].needs_room is False  # no request cell
    assert rows[1445].venue.raw == "Hayır" and rows[1445].needs_room is False
    # SOS 482: "no separate room" in the notes, but the request says "Derslik" and the planner gave D 107
    assert "gerek yoktur" in (rows[468].notes or "") and rows[468].needs_room is True
