# R15 · academician · persona round (English interface; holidays, closed days, two tabs, session expiry)

Snapshot: 9a693cb7 · web :3851 · API :8851 · TTL copy :3852/:8852 · 2026-12-30 · load 10.0 at start, 0.2 at end (4 cores; machine restarted mid-round, stacks restored) · Chromium 1243
Conditions: EN (re-tests in TR, as the issues name them), light, normal motion; desktop 1440x900 and phone 390x844 (touch).
Dates: booking term 2027-BAHAR, holiday 23 Apr 2027; 2026-GUZ holiday 29 Oct 2026. For ACA-1 a temporary Güz holiday on Mon 7 Dec 2026 was added and deleted again.
Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-15/academician/shots/` (initials only); scripts in `../scripts/`.

## Re-tests

| Issue | Result | What was checked |
|---|---|---|
| #298 | PASS | TOTP on: change on /profile and forced change both stay signed in; the other session gets 401 |
| #299 | PASS | focus inside the recovery-codes dialog, then on the passkey name field. This stack has no public URL, so `passkeys_available` was rewritten to true in the browser (localhost, virtual authenticator) |
| #300 | PASS | list holds Psikoloji and Psikoloji (İngilizce); of ids 1-146 only those two feeds answer 200 |
| #302 | PASS | wrong, used code and used link each have their own sentence; limit answers 429 after 20 (by API with a forwarded address; loopback is exempt), and the page shows its own sentence (429 mocked in the browser) |
| #304 | PASS | focus on the next "Oturumu kapat", then on "Aç" |
| #305 | PASS | focus on the answer, the code field, the e-mail field |
| #307 | PASS | "Çıkış yap" lands on /login "Çıkış yaptınız", desktop and phone |
| #309 | PASS | left = right at 768 (160) and 1024 (288); full width at 390 |

## Cases

| Case | Viewport | Result | Note |
|---|---|---|---|
| R15-ACA-1 | desktop, phone | FAIL | no holiday mark; classes are drawn on a holiday (FL-R15-ACA-001) |
| R15-ACA-2 | desktop, phone | PASS | no cell on 23 Apr; holiday name and "Go to Monday 26 April 2027"; forced POST (B 201) answers 409 `holiday` (the case bank expects 422 `closed_day`) |
| R15-ACA-3 | desktop, phone | PASS | second tab: "This preference was already sent and is waiting for the coordinator."; 5 taps; focus on `wish-sent` / `wish-error` |
| R15-ACA-4 | desktop, phone (TTL) | PASS | warning 1 min before; at expiry both go to /login?reason=expired before Withdraw can be pressed; no withdraw request sent, the wish is still there after sign-in |
| R15-ACA-5 | desktop, phone | PASS | /bookings shows "Holiday: Ulusal Egemenlik ve Çocuk Bayramı", stored name with English label |
| R15-ACA-6 | desktop, phone | FAIL | past the term end: no "term ends" sentence, Next stays enabled (FL-R15-ACA-002); Next is 44x44 on the phone |
| R15-ACA-7 | API | PASS (recorded) | mine.ics has 0 events (no bookings); room feeds have no all-day holiday event and no duplicate UID; nothing on 29 Oct, but classes stay on 7 Dec (see 001) |

## Issues

### FL-R15-ACA-001 (major) A holiday does not take the classes off Derslerim, the export or the room feeds
- Repro: admin adds a holiday on Monday 7 Dec 2026 (Güz); academician opens `/my-classes?date=2026-12-07`.
- Expected: the day is marked as a holiday with its name and no classes are drawn on it.
- Actual: "Monday 7 December" lists PSY 277 twice, no mention of the holiday. `GET /calendar/export/classes.ics?term_id=2` keeps the two events of that day; the A-block and B-block room feeds keep theirs. The week of 23 April 2027 (no published classes there) also names no holiday.
- Note: the seeded 29 Oct holiday has no events in the room feeds, so only a holiday added later is shown to be affected.
- Evidence: shots/ACA1-holiday-monday-desktop.png, shots/ACA1-holiday-monday-phone.png, shots/ACA1-2027-04-23-phone.png
- Hint: `services/bookings.py::timetable_occupancy` never reads holidays; `api/v1/my_classes.py` and `components/my-classes/my-classes-view.tsx` have no holiday field.

### FL-R15-ACA-002 (minor) Derslerim does not say that the term has ended
- Repro: `/my-classes?date=2026-12-23`, press "Next week" twice (Güz ends 27 Dec).
- Expected: a "term ends" sentence, Next disabled.
- Actual: "You have no classes in the published timetable this week." week after week, Next enabled.
- Evidence: shots/ACA6-desktop.png, shots/ACA6-phone.png

## Friction and language (minor)
- A closed day on `/bookings` still says "Click a free period to request it", shows the full legend and warns "No timetable is published for this week", with no grid below.
- "D Blok · 1 rooms" in the Add a preference sheet (plural).
- Turkish in the English interface, all stored names: room types "Derslik", "Bilgisayar Laboratuvarı (JASP)" (My requests, preference sheet), room groups "A Blok".
- Three different room preferences for the same class can wait at the same time without a hint.

## Shared stack
- Accounts `aca.r*` created for the re-tests (left in place). Temporary holiday added twice and deleted. Calendar consent given by academician and withdrawn; three wishes no longer pending at the end; profile language back to TR.

```jsonl
{"case": "R15-ACA-1", "result": "FAIL", "severity": "major", "viewport": "desktop+phone", "title": "classes drawn on a holiday, no mark", "hint": "FL-R15-ACA-001"}
{"case": "R15-ACA-2", "result": "PASS", "severity": null, "viewport": "desktop+phone", "title": "holiday not bookable; 409 holiday", "hint": null}
{"case": "R15-ACA-3", "result": "PASS", "severity": null, "viewport": "desktop+phone", "title": "one wish from two tabs", "hint": null}
{"case": "R15-ACA-4", "result": "PASS", "severity": null, "viewport": "desktop+phone", "title": "expiry: no silent withdraw", "hint": null}
{"case": "R15-ACA-5", "result": "PASS", "severity": null, "viewport": "desktop+phone", "title": "stored holiday name with Holiday label", "hint": null}
{"case": "R15-ACA-6", "result": "FAIL", "severity": "minor", "viewport": "desktop+phone", "title": "no term-end sentence, Next enabled", "hint": "FL-R15-ACA-002"}
{"case": "R15-ACA-7", "result": "PASS", "severity": null, "viewport": "api", "title": "feeds recorded; no all-day holiday event", "hint": "FL-R15-ACA-001"}
{"issue": 298, "result": "PASS", "note": "both ways stay signed in, other session 401"}
{"issue": 299, "result": "PASS", "note": "focus in codes dialog; availability flag rewritten in the browser"}
{"issue": 300, "result": "PASS", "note": "only the two departments that answer 200"}
{"issue": 302, "result": "PASS", "note": "separate sentences; limit sentence shown"}
{"issue": 304, "result": "PASS", "note": "focus on the named controls"}
{"issue": 305, "result": "PASS", "note": "focus moves through the three steps"}
{"issue": 307, "result": "PASS", "note": "sign out works"}
{"issue": 309, "result": "PASS", "note": "sheet centred at 768 and 1024"}
```
