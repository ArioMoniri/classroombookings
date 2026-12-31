"""#440: the holidays of an academic calendar file (.xlsx with "Başlangıç / Bitiş", .ics) become questions, and a file
nothing came of says so in one sentence. Every calendar below is invented."""

from __future__ import annotations

import io

import pytest
from app.council import i18n
from app.council import text as tx
from app.council.formats_ics import ics_records
from app.council.read_note import NO_HOLIDAY, NOTHING_IN_CALENDAR, NOTHING_IN_FILE, READ_NOTES, read_note
from openpyxl import Workbook

from tests.api_fixtures import login
from tests.council.test_calendar_holidays import GUZ, add_term, commit, decide, review, stored
from tests.council.test_formats_api import upload

SHEET = [
    ("Deneme Akademik Takvimi",),
    ("Başlangıç", "Bitiş", "Etkinlik"),
    ("13.10.2026", "13.10.2026", "Deneme Bayramı (resmî tatil)"),
    ("20.10.2026", "21.10.2026", "Deneme Ara Tatili"),
    ("25.10.2026", "29.10.2026", "Deneme Ara Sınavları"),
]


def xlsx(rows: list[tuple]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Sayfa1"
    for r in rows:
        ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def ics(*events: tuple[str, ...]) -> bytes:
    """``(summary, line, line, ...)`` per event."""
    out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//deneme//tr"]
    for i, (summary, *lines) in enumerate(events):
        out += ["BEGIN:VEVENT", f"UID:e{i}@deneme", "DTSTAMP:20260901T000000Z", *lines, f"SUMMARY:{summary}"]
        out.append("END:VEVENT")
    return "\r\n".join([*out, "END:VCALENDAR", ""]).encode()


DAYS = ics(
    ("Deneme Bayramı", "DTSTART;VALUE=DATE:20261013", "DTEND;VALUE=DATE:20261014"),
    ("Deneme Ara Tatili", "DTSTART;VALUE=DATE:20261020", "DTEND;VALUE=DATE:20261022"),
    ("Derslerin başlaması", "DTSTART;VALUE=DATE:20260921"),
)


@pytest.mark.parametrize(
    ("value", "clock"),
    [("13.01.2027", None), ("20/01/2027", None), ("2027-01-13", None), ("13.01", "13:01"), ("09.00", "09:00")],
)
def test_a_full_date_is_not_a_clock_time(value, clock):
    t = tx.parse_clock(value)
    assert (t.strftime("%H:%M") if t else None) == clock


@pytest.mark.parametrize(("name", "data"), [("takvim.xlsx", xlsx(SHEET)), ("takvim.ics", DAYS)], ids=["xlsx", "ics"])
async def test_the_holidays_of_both_files_are_asked_and_added_when_accepted(client, name, data):
    h = await login(client)
    await add_term()
    job = await upload(client, h, (name, data))
    assert job["files"][0]["counts"] == {"calendar": 3} and not job["files"][0].get("message")
    items = await review(client, h, job)
    cur = [(i["current"]["name"], i["current"]["start_date"], i["current"]["end_date"]) for i in items.values()]
    assert [(n.split(" (")[0], a, b) for n, a, b in cur] == [
        ("Deneme Bayramı", "2026-10-13", "2026-10-13"),
        ("Deneme Ara Tatili", "2026-10-20", "2026-10-21"),
    ]
    assert await stored() == []  # asked, not added
    await decide(client, h, job, *((i, "accept") for i in items))
    await commit(client, h, job, GUZ)
    assert [d for _, _, d in await stored()] == ["2026-10-13", "2026-10-20"]


def test_which_events_are_days_of_a_calendar():
    records, _ = ics_records(
        ics(
            ("Deneme Bayramı", "DTSTART;VALUE=DATE:20261013", "LOCATION:Türkiye"),
            ("Deneme Bayramı arifesi", "DTSTART:20261012T130000", "DTEND:20261012T170000"),
            ("Deneme tatili", "DTSTART:20261020T000000", "DTEND:20261022T000000"),
            ("PSI 101", "DTSTART:20261014T090000", "DTEND:20261014T105000", "LOCATION:A101"),
            ("Bölüm toplantısı", "DTSTART:20261015T090000", "DTEND:20261015T100000"),
            ("Gelecek yılın bayramı", "DTSTART;VALUE=DATE:20281029"),
        ),
        "takvim.ics",
    )
    calendar = [(r["label"], r["start_date"], r["end_date"], r["flags"]) for r in records if r["type"] == "calendar"]
    assert sorted(calendar, key=lambda r: r[1]) == [
        ("Deneme Bayramı arifesi", "2026-10-12", "2026-10-12", ["half_day"]),
        ("Deneme Bayramı", "2026-10-13", "2026-10-13", []),
        ("Deneme tatili", "2026-10-20", "2026-10-21", []),
        ("Gelecek yılın bayramı", "2028-10-29", "2028-10-29", []),
    ]
    assert [r["type"] for r in records].count("booking") == 1  # a lesson in a room stays a booking


async def files_of(client, h, job: dict, lang: str) -> list[dict]:
    r = await client.get(f"/api/v1/council/jobs/{job['id']}", headers=h, params={"lang": lang})
    return r.json()["files"]


@pytest.mark.parametrize(
    ("name", "data"),
    [
        ("takvim.xlsx", xlsx([("Etkinlik", "Ne zaman"), ("Deneme Bayramı", "ekimde"), ("Ara tatil", "sonra")])),
        ("takvim.ics", ics(("Bölüm toplantısı", "DTSTART:20261015T090000", "DTEND:20261015T100000"))),
    ],
)
async def test_a_file_nothing_came_of_says_what_a_calendar_needs_and_offers_no_term(client, name, data):
    h = await login(client)
    job = await upload(client, h, (name, data))
    assert not (job["plan"] or {}).get("groups")
    said = (await files_of(client, h, job, "tr"))[0]["message"]
    assert "kullanılabilir bir satır bulunamadı" in said and "29.10.2026 Cumhuriyet Bayramı" in said


def test_the_sentence_of_a_file_nothing_came_of():
    meeting, exam = {"type": "meeting_request"}, {"type": "calendar", "kind": "EXAM"}
    assert read_note([], ["other"], None, 0) == read_note([], [], "ics", 0) == NOTHING_IN_CALENDAR
    assert read_note([], ["room_list"], None, 0) == NOTHING_IN_FILE
    assert read_note([], ["rules"], None, 2) is None and read_note([meeting], ["other"], None, 0) is None
    assert read_note([exam], ["calendar"], None, 0) == NO_HOLIDAY
    assert read_note([exam, {"type": "calendar", "kind": "HOLIDAY"}], ["calendar"], None, 0) is None
    for note in READ_NOTES:
        assert i18n.localize(note, "tr") != note and i18n.localize(note, "en") == note
