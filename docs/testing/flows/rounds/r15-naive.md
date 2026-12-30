# Round R15, naive user (staff, "P. T."), English interface

- Snapshot `9a693cb7`, web 3851 / API 8851; TTL copy 3852 / 8852. 30 Dec 2026, term Bahar 2027. Load 10-19 during most of the run; the host restarted once (stacks restored, TTL steps re-run afterwards).
- Desktop 1440x900 and phone 390x844 (touch). Tablet not run (the round does not ask). Light theme, normal motion.
- Dates: D1 2027-02-04, D4 2027-02-25 (admin's "Deneme" holiday), D5 2027-03-04.
- Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-15/naive/` (not committed).

## Re-tests

| Issue | Result | Note |
|---|---|---|
| 276 | **FAIL** | Grid, phone list, phone week and find-room name "Bakım"; quick reserve on that date does not (NAI-001) |
| 277 | PASS | Phone list: "P10-P18 closed: No bookings on Thursday between 15:50 and 23:00"; find-room gives the rule, earlier hours, no wait button |
| 279 | PASS | "Tıp Fakültesi" on one line, lock cells fill the row (rows with it are about 6 px taller) |
| 280 | PASS | Phone week names the holiday (23 Apr) and the blackout (10 Mar) |
| 281 | PASS | "Tercihler" / "Preferences" |
| 282 | PASS | Partial decision mail: "The other requests you sent with it still await approval: ... P2-P3" (last-decision mail not checked) |
| 303 | PASS | Warning at about 1 min; `/profile` extension and `/reserve` box are back after sign-in. The booking sheet is not covered (NAI-002) |
| 306 | PASS | Tab title follows the save on `/profile` and `/settings`, both ways |

## Cases

| Case | Desktop | Phone | Clicks/taps after opening the page | Focus after main action | Note |
|---|---|---|---|---|---|
| R15-USR-1 | PASS | PASS | 1 | not recorded | "1 date is closed, Holiday: ...", offers 26 April |
| R15-USR-2 | PASS | PASS | 0 | - | "Holiday: Deneme", offers 1 March. Series row list not applicable: the series is the admin's, and A 202 is closed to staff |
| R15-USR-3 | PASS | PASS | 2 per tab | Send request button | Run on A 108 / A 109 (A 202 closed to staff). "This request already exists and is waiting for approval", no duplicate. Same account in both tabs |
| R15-USR-4 | PASS | PASS | 1 + 2 | not recorded | Tab B stays English (sheet and toast) until reload, then Turkish; no mixed toast seen |
| R15-USR-5 | **FAIL** | **FAIL** | 1 + sign-in | - | Note lost without a word (NAI-002). Submit after expiry is impossible: the page goes to sign-in by itself; it returns to the same date |
| R15-USR-6 | PASS | PASS | 1 | not recorded | "Saturday is closed for bookings", "Go to Monday 8 February 2027"; Back works |
| R15-USR-7 | PASS | **FAIL** | 2 | - | Picker stops at the current term; a link to 8 Oct 2026 books nothing, but the phone does not say the day is past (NAI-004) |

Phone readings (bookings 4 Feb and 25 Feb, find-room, my-bookings, quick reserve): coarse pointer, no hover, control height 44px; M-01 no sideways scroll; M-02 no visible target under 44px; M-03 no visible input under 16px. M-05 not run.

Turkish in the English interface (all stored data, not interface strings): "Bilgisayar laboratuvarı", "Tıp Fakültesi dersliği" (quick reserve filter chips), "Tıp Fakültesi" (grid rows), "A Blok" (building tabs), holiday and blackout names.

## Findings

### FL-R15-NAI-001 (major) Quick reserve does not say why a picked day is closed (issue 276)
- Repro: admin blackout "Bakım" on 2027-03-10; staff opens `/reserve?date=2027-03-10`.
- Expected: the day is named as closed, with "Bakım" and the next open day.
- Actual: 18 chips "Closed" and "Pick a time first."; no reason, no date chip selected, so the page does not even show which day it is. Desktop (screenshot) and phone (text).
- Hint: `quick-reserve-view.tsx` builds the closed reason only from the date chips (`closedChips`); a date outside them has none. Reached by link; the "Pick a date" dialog was not tried.
- Evidence: `r276-desktop-reserve.png`.

### FL-R15-NAI-002 (major) The booking sheet's note is lost at session end, although the warning promises it is kept
- Repro: TTL copy; open a free period on 4 March, type a note, wait 2 minutes, sign in again, open the same period.
- Expected: the note is back, or the app says it was discarded.
- Actual: warning "What you typed is kept on this device"; after sign-in the sheet is closed, no message, and the reopened sheet has an empty note. Both viewports.
- Evidence: `usr5-warn-phone.png`, `usr5-warn-desktop.png`, `usr5-back-*.png`, `usr5-reopen-*.png`.

### FL-R15-NAI-003 (major) Find a room shows the date month-first beside a day-first history
- Repro: English interface, `/find-room?date=2027-02-04` on the phone, search.
- Expected: one date format; 4 February cannot be read as 2 April.
- Actual: the Date field says `02/04/2027`, "Recent searches" says `04/02/2027`, the closed-date result uses day-first too.
- Hint: the `fr-date` input's English format. Evidence: `r277-phone-find.png`.

### FL-R15-NAI-004 (minor) A past day on the phone does not say it is past
- Repro: phone, `/bookings?date=2026-10-08`.
- Expected: "This day is past", with a way to the next open day.
- Actual: "No free periods you can reserve on this day." and the line about rooms closed to you. Desktop shows clock icons that the legend does not explain.
- Evidence: `usr7-oct-phone.png`, `usr7-oct-desktop.png`.

### FL-R15-NAI-005 (minor, ux) The session warning covers the sheet's buttons
- Actual: on the phone it hides "Other available rooms" and "Cancel"; on desktop it overlaps the bottom row, partly over "Send request". It can be closed.
- Evidence: `usr5-warn-phone.png`, `usr5-warn-desktop.png`.

### FL-R15-NAI-006 (minor, ux) The phone list jumps to the top after a request is sent
- Actual: after "Send request" on A 105 the list first stays at A 105, then within about 2 s shows A 101; the person must scroll back to see "Your request". Seen once (timed screenshots).
- Evidence: `after-700.png`, `after-2500.png`.

## Results (jsonl)

```jsonl
{"case":"RETEST-276","issue":276,"result":"FAIL","severity":"major","viewport":"desktop+phone","title":"Quick reserve gives no reason for a closed day","hint":"quick-reserve-view.tsx closedChips"}
{"case":"RETEST-277","issue":277,"result":"PASS","viewport":"phone","title":"Rule-blocked hours are named, no wait offered"}
{"case":"RETEST-279","issue":279,"result":"PASS","viewport":"desktop","title":"Faculty label on one line"}
{"case":"RETEST-280","issue":280,"result":"PASS","viewport":"phone","title":"Week view names closed days"}
{"case":"RETEST-281","issue":281,"result":"PASS","viewport":"phone","title":"Preferences header"}
{"case":"RETEST-282","issue":282,"result":"PASS","viewport":"mail","title":"Partial decision names the waiting periods"}
{"case":"RETEST-303","issue":303,"result":"PASS","viewport":"desktop+phone","title":"Warning and text restored on profile and reserve"}
{"case":"RETEST-306","issue":306,"result":"PASS","viewport":"desktop","title":"Tab title follows the language"}
{"case":"R15-USR-1","result":"PASS","viewport":"desktop+phone","title":"Find-room on a holiday"}
{"case":"R15-USR-2","result":"PASS","viewport":"desktop+phone","title":"Holiday day is closed and named; series list not applicable"}
{"case":"R15-USR-3","result":"PASS","viewport":"desktop+phone","title":"Second tab gets 'already exists'"}
{"case":"R15-USR-4","result":"PASS","viewport":"desktop+phone","title":"Other tab stays consistent until reload"}
{"case":"R15-USR-5","result":"FAIL","severity":"major","viewport":"desktop+phone","title":"Booking note lost at session end despite the promise","hint":"booking sheet not wired to kept text"}
{"case":"R15-USR-6","result":"PASS","viewport":"desktop+phone","title":"Weekend is closed with a next-day link"}
{"case":"R15-USR-7","result":"FAIL","severity":"minor","viewport":"phone","title":"Past day not called past"}
{"case":"FL-R15-NAI-003","result":"FAIL","severity":"major","viewport":"phone","title":"Month-first date field beside day-first history","hint":"fr-date"}
{"case":"FL-R15-NAI-005","result":"FAIL","severity":"minor","viewport":"desktop+phone","title":"Session warning covers sheet buttons"}
{"case":"FL-R15-NAI-006","result":"FAIL","severity":"minor","viewport":"phone","title":"List jumps to the top after a request"}
```
