# R11 · naive user (staff P. T.) · 2026-12-30

Snapshot: ecfab292 · web :3811 API :8811 · shared stack · load 10-21 on 4 cores · TR · desktop 1440x900 and phone 390x844 (touch; controlHmd 44px)
Dates: D1 = 2027-02-04, D2 = 2027-02-08 (from the admin hand-over; today is in no term). Re-test duty skipped.
Evidence root (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-11/naive/`

| Case | Desktop | Phone | Note |
|---|---|---|---|
| R11-USR-1 quiet hours | PASS | FAIL | A 202 is closed to P. T. (Tıp only), so A 101 was used. Desktop: cell and "Neden?" name the rule. Phone: FL-R11-NAI-002 |
| R11-USR-2 blackout D2 | FAIL | FAIL | FL-R11-NAI-001 |
| R11-USR-3 30-minute blocks | PASS / FAIL | PASS | Blocks drawn, booking still per period; no own switch back to period rows: FL-R11-NAI-003 |
| R11-USR-4 role change | PASS | PASS | 401, then login with `login-session-notice`, on a click and on reload |
| R11-USR-5 room Z 999 | PASS | PASS | In list, palette and find-room; request sent from desktop (phone: not submitted) |
| R11-USR-6 "Akıllı tahta" | PASS | PASS | Only A 105; the card names the feature (the reason line and "Neden?" do not) |
| R11-USR-7 decision mail | PASS | PASS | New subject, text + HTML, no personal name; rendered without sideways scroll |

M-01 and a sampled M-02 (controls in the first screen) passed on `/bookings` (D1, D2), `/find-room`, `/rooms`, `/my-bookings`. M-04, M-08, M-11 as separate criteria: not run.
Clicks: find a room by feature 3 (desktop, Gelişmiş > chip > Ara), phone 4 (Filtreler > chip > Uygula > Ara). Request from a result: 2.

## Issues

### FL-R11-NAI-001 (major) A blackout day is not shown as closed and its reason is invisible
- Steps: as admin add a blackout "Bakım" for 2027-02-08 (all rooms). As `personel.test` open `/bookings?date=2027-02-08`; then `/find-room?date=2027-02-08` > Ara.
- Expected: the day says it is closed, names "Bakım" and offers the next open day (`grid-closed-day`, `grid-closed-day-next`).
- Actual: desktop draws the whole grid of shield icons; the word "Bakım" is only in each cell's label and in the sheet after a click. Phone says only "Bu gün rezerve edebileceğiniz boş ders saati yok." Find-room says "0 boş derslik · 1/1 tarih açık" and offers "Boşalırsa haber ver". No `grid-closed-day*` element. Seen twice.
- Evidence: `shots/usr2-closed-desktop.png`, `shots/usr2-closed-phone.png`, `shots/usr2-repeat-phone.png`, `shots/usr2-findroom-phone.png`
- Hint: `components/bookings/closed-day.tsx` `CLOSED_REASONS` holds only `holiday`, `closed`; find-room's open-date count ignores blackouts. With the P10+ quiet-hours rule also on, the day's cells carry two different reasons, so an "all slots blacked out" check must allow for that.

### FL-R11-NAI-002 (major) On the phone a quiet-hours rule makes the evening vanish with no explanation
- Steps: rule "no bookings Mon-Fri 15:50-23:00" for TEACHER. Phone: `/bookings?date=2027-02-04`; then `/find-room`, same date, 16:00-16:40 > Ara.
- Expected: the user is told that a booking rule blocks these hours.
- Actual: every room's free list stops at P9, no note. Find-room: "0 boş derslik · 1/1 tarih açık · Bu arama için boş derslik yok" plus "Boşalırsa haber ver", which a rule will never free. Seen twice.
- Evidence: `shots/usr1-grid-phone.png`, `shots/usr1-find-evening-phone.png`, `shots/usr1-phone-find16.png`

### FL-R11-NAI-003 (minor) A user cannot turn the 30-minute blocks off for themselves
- Steps: admin sets "Zaman blokları 30 dk". As staff open `/bookings` > Diğer, then `/settings?tab=gorunum`.
- Expected (case bank): the user can switch back for their own account.
- Actual: `/bookings` has no display control for staff; Tercihler offers row height and opening view only. Seen twice (two pages). May be intended: then the case bank is wrong.
- Evidence: `shots/usr3-view-desktop.png`, `shots/usr3-settings-gorunum.png`

### FL-R11-NAI-004 (minor) Rows of faculty-restricted rooms are drawn broken
- Steps: desktop `/bookings?date=2027-02-04`, A Blok, look at A 201 / A 202.
- Expected: locked cells fill the row.
- Actual: the lock text "Yalnızca Tıp Fakültesi rezerve edebilir" wraps to six lines and the cells keep the normal height, leaving white bands above and below. Seen on several loads.
- Evidence: `shots/usr3-30min-desktop.png`, `shots/usr2-closed-desktop.png`

## Friction (not filed as issues)
- The decision mail for one period of a three-period request does not say the other two are still waiting (Rezervasyonlarım does).
- The mail footer reads "SmartSched · SmartSched".
- "Son aramalar" shows "P10–P10".
- The sign-out sentence after a role change says the session expired; it does not say the role changed.

## Shared-stack notes
- I used the admin account to watch the stack state, and to switch `personel.test` PLANNER/TEACHER at 12:54-12:56 UTC for a clean repeat of USR-4 (left TEACHER).
- One request of mine stays on Z 999, 2027-02-04: P3 approved, P4-P5 pending.

```jsonl
{"case": "R11-USR-1", "result": "PASS", "severity": null, "viewport": "desktop", "title": "quiet hours explained", "hint": ""}
{"case": "R11-USR-1", "result": "FAIL", "severity": "major", "viewport": "phone", "title": "evening periods vanish without reason", "hint": "FL-R11-NAI-002"}
{"case": "R11-USR-2", "result": "FAIL", "severity": "major", "viewport": "desktop", "title": "blackout day not shown closed", "hint": "FL-R11-NAI-001"}
{"case": "R11-USR-2", "result": "FAIL", "severity": "major", "viewport": "phone", "title": "blackout day no reason", "hint": "FL-R11-NAI-001"}
{"case": "R11-USR-3", "result": "FAIL", "severity": "minor", "viewport": "desktop", "title": "no own switch back to period rows", "hint": "FL-R11-NAI-003"}
{"case": "R11-USR-3", "result": "PASS", "severity": null, "viewport": "phone", "title": "list per period", "hint": ""}
{"case": "R11-USR-3", "result": "FAIL", "severity": "minor", "viewport": "desktop", "title": "restricted room rows broken", "hint": "FL-R11-NAI-004"}
{"case": "R11-USR-4", "result": "PASS", "severity": null, "viewport": "desktop", "title": "as expected", "hint": ""}
{"case": "R11-USR-4", "result": "PASS", "severity": null, "viewport": "phone", "title": "as expected", "hint": ""}
{"case": "R11-USR-5", "result": "PASS", "severity": null, "viewport": "desktop", "title": "as expected", "hint": ""}
{"case": "R11-USR-5", "result": "PASS", "severity": null, "viewport": "phone", "title": "as expected", "hint": ""}
{"case": "R11-USR-6", "result": "PASS", "severity": null, "viewport": "desktop", "title": "as expected", "hint": ""}
{"case": "R11-USR-6", "result": "PASS", "severity": null, "viewport": "phone", "title": "as expected", "hint": ""}
{"case": "R11-USR-7", "result": "PASS", "severity": null, "viewport": "desktop", "title": "as expected", "hint": ""}
{"case": "R11-USR-7", "result": "PASS", "severity": null, "viewport": "phone", "title": "as expected", "hint": ""}
```
