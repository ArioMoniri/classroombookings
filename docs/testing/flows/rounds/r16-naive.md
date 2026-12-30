# Round 16: naive user (staff account, TR, light)

Stack: web :3816, API :8816, snapshot ff67dabe, approval_mode=all. Run 2026-12-30, `uptime` load 9 to 15 (shared host).
Term BT = Bahar 2027; D1 = 2027-02-04; closed day = 2027-04-23. Order run: USR-7, 6, 3, 1, 4, 5, 2. Re-test duty skipped (by instruction).
Evidence folder (EV): `/tmp/claude-0/s/763982244560/scratchpad/round-16/naive/shots/`. Chromium build 1243.

## Steps

| Case | Viewport | Result | Taps / focus | Note |
|---|---|---|---|---|
| R16-USR-1 (request at 200 %) | 720x450 dsf 2 | PASS | cell + note + submit; focus on the booked cell | No sideways scroll; sheet fits, "Talep et" visible and reachable. A 202 is locked to Tıp Fakültesi for this account (the sheet says so), so the request was made on A 101 |
| R16-USR-1 `M-all@/bookings` | 768 | PASS | - | No sideways scroll; no control under 44 px on the out-of-term screen (the day grid at 768 was not re-measured) |
| R16-USR-2 (find room, 42, P7-P8, PC lab) | 768 | PASS | focus on the result summary | A 103, A 105, B 207; `fr-search` 44 px; periods in two columns; no control under 44 px |
| R16-USR-3 (200 %) | 720x450 dsf 2 | PASS, finding 002 | - | No sideways scroll on `/find-room` or `/reserve` |
| R16-USR-4 (quick reservation) | 768 | PASS | 5 taps; focus on the receipt title | Chips 44 px; "Talebi geri çek" works (checked with a second and third run) |
| R16-USR-5 (cancel with undo) | 768, desktop | PASS, finding 001 | focus: button after "Vazgeç", page title after cancel | "Vazgeç" changes nothing; "Geri al" restores. Set-up: own A 101 request approved with the admin API. The toast was gone after 12 s |
| R16-USR-6 (closed day, 200 %) | 720x450 dsf 2 | PASS | - | Banner wraps; "Pazartesi 26 Nisan 2027 gününe git" reachable |
| R16-USR-7 (tab bar at 320) | 320x568 | PASS | - | Six routes; every tab label `scrollWidth == clientWidth`, 11 px, 48 px high |

Not run: viewports beyond those listed above.

## Findings

### FL-R16-NAI-001 (minor) Taleplerim still says "Onaylandı" after the booking was cancelled
Repro: staff requests A 101, D1, P5 in approval mode "all"; admin approves; staff opens `/my-bookings`, ticks the booking, "İptal", then "İptal et"; reload; open the A 101 row under "Taleplerim". Done twice (768 and desktop).
Expected: the request row says the booking was cancelled, or its history has a cancel line.
Actual: "Yaklaşan 0" and "Yaklaşan rezervasyonunuz yok", but the row above still shows a green "Onaylandı" with history ending at "Onaylandı". A naive user reads that the room is still theirs.
Evidence: EV `USR-5d-tablet.png`, `USR-5f-cancelled-still-approved.png`. Hint: my-requests list on `/my-bookings`.

### FL-R16-NAI-002 (minor) At 200 % keyboard focus goes fully behind the fixed action bar
Repro: viewport 720x450, dsf 2; open `/reserve`; press Tab until "Tarih seç…" has focus (within 40 presses). Done twice. Same on `/find-room` with a "Son aramalar" entry behind the "Ara" bar.
Expected: the page scrolls so the focused control is visible (WCAG 2.4.11).
Actual: all three probe points of the focused control hit the fixed bar ("Bir derslik seçin / Rezerve et"); only the edge of the focus ring shows.
Evidence: EV `USR-3k-reserve.png`, `USR-3k-find-room.png`. Hint: `scroll-padding-bottom` for the capsule plus tab bar.

### FL-R16-NAI-003 (minor, ux) On a day outside every term the date bar is blank
Repro: with the stack date 30.12.2026, open `/bookings`. Seen at 320, 390, 768 and desktop.
Expected: the date is shown in the bar and another date can be picked.
Actual: an empty capsule with two disabled arrows; no date and no date picker. Only the two buttons in the warning lead elsewhere, and the legend still explains how to click a free slot although there is no grid.
Evidence: EV `USR-blankdate-tablet.png`, `USR-blankdate-desk.png`, `USR-7-bookings.png`.

## Friction
- `/find-room` at 768: six "Son aramalar" rows sit between the form and the results.

```jsonl
{"case":"R16-USR-1","result":"PASS","severity":null,"viewport":"200%","title":"request sheet usable; A 202 locked for staff, used A 101","hint":""}
{"case":"R16-USR-2","result":"PASS","severity":null,"viewport":"tablet","title":"find room at 768","hint":""}
{"case":"R16-USR-3","result":"PASS","severity":"minor","viewport":"200%","title":"focus hidden behind fixed bar","hint":"scroll-padding-bottom"}
{"case":"R16-USR-4","result":"PASS","severity":null,"viewport":"tablet","title":"quick reservation 5 taps","hint":""}
{"case":"R16-USR-5","result":"PASS","severity":"minor","viewport":"tablet","title":"Taleplerim says Onaylandı after cancel","hint":"my-requests list"}
{"case":"R16-USR-6","result":"PASS","severity":null,"viewport":"200%","title":"closed day","hint":""}
{"case":"R16-USR-7","result":"PASS","severity":null,"viewport":"320","title":"tab labels not clipped","hint":""}
```
