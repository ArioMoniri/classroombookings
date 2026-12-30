# R15 · admin · holidays, closed days, two tabs, session expiry (EN, light)

Snapshot 9a693cb7 (shared web :3851 / API :8851; short-session copy :3852 / :8852) · 2026-12-30 · load 10 at start, up to 17 on 4 cores, 0.2 after the restart · Chromium `/opt/pw-browsers/chromium` (1243; the 1194 headless shell is not installed).
Desktop 1440x900 (all cases) and phone 390x844 with `touch.mjs` (ADM-1, 2, 4, 6, 7, 8). No tablet in this round.
The session paused about two hours and the machine restarted. Afterwards :8851 no longer held the rows created before it (holiday "Deneme", series, bookings), so ADM-3 ran on a re-made holiday and series.
Dates: BT = 2027-BAHAR, D4 = Thu 25 Feb 2027. Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-15/admin/shots/`.

## Cases

| Case | Result | What happened | Main action / focus after |
|---|---|---|---|
| R15-ADM-1 | PASS | Preview "5 to book · 0 skipped · 1 holiday(s)"; 25 Feb "Holiday · Deneme / Skipped". 4 Mar skipped by hand for R15-USR-3, then 4 booked. Phone preview M-07 ok | 6 clicks to preview; focus on the booked cell |
| R15-ADM-2 | FAIL | Holiday widened to 25-26 Feb over a booking on 26 Feb: "Saved", no warning, conflicts page empty (001) | 3 taps; focus on "Edit Deneme" |
| R15-ADM-3 | PASS | After delete the day is open (A 202 P5 free); the series has no 25 Feb booking, nothing auto-created | 2 clicks |
| R15-ADM-4 | PASS | Second tab: "the request is already approved", drawer updates; one `approval.approve` (006) | 2 clicks per tab; focus on next list row, second tab on the drawer |
| R15-ADM-5 | PASS | After 131 s idle: `/login?...&reason=expired` with one sentence; sign-in returns to the same step with the name kept; "Continue the latest draft" present | focus on `main` |
| R15-ADM-6 | FAIL | Holiday 29 Oct (Güz; no run exists for BT): day is empty with no holiday word; a move onto it is accepted (002) | - |
| R15-ADM-7 | PASS | BT had no weeks ("Advanced" › add week 7 as Holiday, 3 clicks). 16 Mar: "This day is closed for booking." Preview drops 16 Mar silently; week restored to Lectures (004, 005) | 5 clicks |
| R15-ADM-8 | FAIL | dd/mm/yyyy and mm/dd/yyyy side by side (003). No Turkish month names | - |

Phone readings (ADM-1, 2, 4, 6, 7, closed day): `coarse`, `hoverNone` true, `maxTouchPoints` 1, `--control-h-md` 44px; scrollWidth 390 = viewport; no target under 44 px; no input under 16 px. M-05 was not measured separately.

## Re-test (fixed-pending-retest), Turkish interface, desktop

| Issue | Result | Note |
|---|---|---|
| #232 | PASS | screen and CSV name the missing tables and wishes; 10 rows "KVKK officer must confirm"; 198 related backend tests pass |
| #233 | PASS | dialog lists each open rule with its count; all 0 gives "Silinecek kayıt yok" and only "Kapat". Non-zero counts not producible in the UI (covered by backend tests) |
| #234 | PASS | "Şimdi sil" disabled until SİL; API without the word 422 `erase_word_mismatch` (own account, :3852) |
| #235 | PASS | erasure result and last-run lines are Turkish words |
| #236 | PASS | type and action filters are words, "Silinmiş kullanıcı #5", approval fields labelled. The value of "Son geçerlilik" is raw ISO (007) |
| #237 | PASS | search result and old `calendar.push` link open without the warning |
| #238 | PASS | own card; its sheet shows only the public view |
| #239 | PASS | one sentence, Turkish role, rooms sorted, empty-search sentence, erased account not offered |
| #240 | PASS | step 2 has the address field and save button in place; values appear after saving (:3852) |
| #241 | PASS | focus on "Sertifikayı indir", after confirmed removal on "Sertifika oluştur" (:3852) |

## Issues

### FL-R15-ADM-001 (major) A holiday added over existing bookings warns nobody
Repro: book A 202 P5 on Fri 26 Feb 2027; `/admin/holidays` › edit the 25 Feb holiday › last day 26 Feb › Save; open `/admin/conflicts` (Bahar 2027).
Expected: the booking is warned about or listed as a conflict.
Actual: "Saved"; "No booking clashes with the published timetable."; booking stays BOOKED and in "Upcoming" with no mark, while `/bookings` for that day says it is closed.
Hints: `api/v1/holidays.py` update/create, `api/v1/booking_conflicts.py`. Evidence: `ADM2-after-save.png`, `ADM2-conflicts.png`, `ADM2-mybookings.png`, `ADM2-closed-day.png`.

### FL-R15-ADM-002 (major) The timetable ignores one-day holidays and lets a class be moved onto one
Repro (:3852): `/timetable?week=6&view=week&day=4` (Thu 29 Oct, "Cumhuriyet Bayramı"); then `POST /runs/7/assignments/{id}/move {"day":4,"week":6}`.
Expected: the column is marked with the holiday; the move is refused.
Actual: an empty day with "drag on empty space creates" (phone: "No classes on this day."); the move answers 200 `ok: true`, `date: 2026-10-29`, no conflicts (two assignments, 15865 and 15919).
Hints: `components/timetable/calendar-view.tsx` only knows `HOLIDAY` weeks; `api/v1/runs.py` move. UI drag was not tried. Evidence: `ADM6-thu29.png`, `ADM6-phone.png`, scratch `move3.json`.

### FL-R15-ADM-003 (major) Two date orders in the English interface
Repro: A 202 cell › "Every week": "This date (04/02/2027)" above an input "05/14/2027" (mm/dd/yyyy). `/admin/sessions` shows 01/02/2027; `/admin/holidays` and `/admin/audit` inputs are mm/dd/yyyy.
Expected: one EN date format. Actual: 04/02/2027 and 01/02/2027 read as April 2 and January 2 to a reader of the inputs.
Evidence: `ADM1-repeat.png`, `ADM8-admin-sessions.png`, `ADM8-admin-holidays.png`.

### FL-R15-ADM-004 (minor) Turkish "Tatil" in the English closed-day sentence
A hand-added Holiday week without a label reads "Holiday: Tatil" and "week 7 · Tatil". Expected: "Holiday". Evidence: `ADM7-bookings.png`.

### FL-R15-ADM-005 (minor, ux) The series preview drops a non-teaching week without saying so
With week 7 = Holiday, `POST /bookings/recurring/preview` from 9 Mar lists 9 Mar then 23 Mar; a one-day holiday gets a "Skipped" row, the week gets none.

### FL-R15-ADM-006 (minor, ux) Wording
"the request is already approved" (no capital, no full stop); the programme wizard says "1 errors" and shows "Choose the unit" errors before anything is typed; the closed day still shows "Click a free period to reserve it". Evidence: `ADM4-second.png`, `ADM5-step1.png`, `ADM7-bookings.png`.

### FL-R15-ADM-007 (minor) Raw timestamp in the audit detail
"Son geçerlilik: 2027-02-09T11:50:00+03:00". Expected: a formatted date. Evidence: text of `/admin/audit` approval event.

## Left on the stack
:8851: holiday "Deneme" deleted; one A 202 P5 series (18 Feb - 13 May request, re-made after the restart, not listed for other testers as needed); admin language `en`.
:3852: account "R. S." erased; three retention rules on; public address `https://r15.example.test`; a Microsoft provider draft; one programme draft; one pending booking by P. T.; two run 7 assignments moved to 29 Oct.
No tickets created.

```jsonl
{"case":"R15-ADM-1","result":"PASS","severity":"","viewport":"desktop,phone","title":"Series preview skips the holiday with right counts","hint":""}
{"case":"R15-ADM-2","result":"FAIL","severity":"major","viewport":"desktop,phone","title":"Holiday over a booking warns nobody","hint":"api/v1/holidays.py"}
{"case":"R15-ADM-3","result":"PASS","severity":"","viewport":"desktop","title":"Deleted holiday reopens the day, no auto-create","hint":""}
{"case":"R15-ADM-4","result":"PASS","severity":"minor","viewport":"desktop,phone","title":"Second approval says already approved","hint":""}
{"case":"R15-ADM-5","result":"PASS","severity":"","viewport":"desktop","title":"Wizard draft resumes after session expiry","hint":""}
{"case":"R15-ADM-6","result":"FAIL","severity":"major","viewport":"desktop,phone","title":"Timetable ignores one-day holiday, move accepted","hint":"api/v1/runs.py move; calendar-view.tsx"}
{"case":"R15-ADM-7","result":"PASS","severity":"minor","viewport":"desktop,phone","title":"Holiday week is closed for booking","hint":""}
{"case":"R15-ADM-8","result":"FAIL","severity":"major","viewport":"desktop","title":"Mixed EN date formats","hint":"date formatting in book dialog and sessions"}
{"case":"RETEST","issue":232,"result":"PASS","note":"inventory and CSV complete"}
{"case":"RETEST","issue":233,"result":"PASS","note":"preview dialog; zero counts in UI, non-zero by backend test"}
{"case":"RETEST","issue":234,"result":"PASS","note":"typed word needed, 422 without"}
{"case":"RETEST","issue":235,"result":"PASS","note":"words, no table names"}
{"case":"RETEST","issue":236,"result":"PASS","note":"labels; one raw ISO value"}
{"case":"RETEST","issue":237,"result":"PASS","note":"no warning"}
{"case":"RETEST","issue":238,"result":"PASS","note":"own card"}
{"case":"RETEST","issue":239,"result":"PASS","note":"answer sentence, sorted, empty state"}
{"case":"RETEST","issue":240,"result":"PASS","note":"address field in step"}
{"case":"RETEST","issue":241,"result":"PASS","note":"focus and confirm"}
```
