# Round 20: re-test, list A (phone and desktop: Back button, bookings, sessions, wording)

- Snapshot `632d3ce1`, shared stack (web 3865, API 8865), 31 December 2026, 01:38 to 02:05 UTC.
  `uptime` at start: load 3.86, 3.31, 3.63; at end: 8.16, 7.10, 6.42.
- Chromium from `/opt/pw-browsers/chromium`, phone 390x844 (touch) and desktop 1440x900; no case-bank cases, no tablet pass.
- Interface language followed the shared accounts (mostly English during the run, Turkish on the signed-out pages).
- Evidence: scratchpad `round-20/retest-a/shots/` (not committed).

## Result: 21 FIXED, 1 STILL OPEN, 0 NOT TESTABLE

| Issue | Verdict | Evidence (seen in the browser) |
|---|---|---|
| #403 Back with a dialog or sheet | FIXED | Preference sheet, withdraw confirm, approvals drawer and its reject prompt: Back closes the top one only, page stays |
| #404 term in the address | FIXED | Güz then Bahar, Back: `/moderation/me?term=2`, Güz selected |
| #405 next term unpublished | FIXED | `/my-classes?date=2027-02-08`: "The Bahar 2027 timetable is not published yet. Start of the term: 1 February 2027." |
| #406 wizard "Next" on phone | FIXED | Steps 1 to 7: `wizard-next` at y 782 of 844, also on the short step 3 |
| #407 reload during import preview | FIXED | Address carries `job=10`; after reload "Reading the sheets" goes on, then the preview (not applied) |
| #413 find room, Back | STILL OPEN (part) | Results, filters and `scrollY` kept, but the list shows other rows: FL-R20-RTA-001 |
| #414 quick reserve, Back | FIXED | 2 Feb, P7, to Find room, Back: both still chosen; address carries `date` and `slot` |
| #415 booking and calendar sheet, Back | FIXED | Phone: `book-sheet` and `cal-sheet` close, page stays |
| #421 width after the palette | FIXED | After "Show me": scrollWidth, main and top bar 390; no dialog header left in the shell |
| #426 arrows across terms | FIXED | 1 Feb back to 25 Dec, forward to 1 Feb, phone and desktop |
| #382 note after session end | FIXED | Phone and desktop: sign in again, reopen the period, note is there with "The note you typed before the session ended is back." |
| #383 past day on phone | FIXED | "This day is over; it can no longer be booked." and "Go to Monday 1 February 2027" |
| #384 warning over sheet buttons | FIXED | Warning ends above the buttons (phone 716 < 736, desktop 828 < 848); all three are hit-testable. Time to end was set by rewriting `session_ends_in` in `/auth/me` |
| #385 phone list jumps to top | FIXED | `scrollY` 5105 before and after sending; focus on "A P3 Your request" |
| #265 helper row to calendar | FIXED | Phone, twice: focus on the "Calendar" heading at y 152, top bar ends at 48 |
| #276 blackout day | FIXED | Blackout "Bakım" on 12 Mar: grid, phone list, room week (reason plus "Closed by a rule" in the legend), picker, quick reserve name it; find room says 0/1 and offers 15 Mar |
| #380 date order in English | FIXED | Field, recent searches, "Every week" sheet: day first (`19/03/2027`, `14/05/2027`); no `type=date` input left in the source |
| #381 unreadable date | FIXED | `31/02/2027` and `abc`: "This is not a date.", `aria-invalid`, no request button |
| #386 refusals | FIXED | `/moderation/learning`, `/generate`, `/admin/users`, `/import` as teacher: one screen with "Go to your home page" (leads to `/reserve`) |
| #387 own note while waiting | FIXED | Note shown in My requests (expanded row) and in the booking sheet before any decision |
| #388 withdrawn request | FIXED | Phone, Decided, withdrawn request of 2 periods: no request for a decision |
| #389 wording | FIXED | "The request is already withdrawn." (capital, full stop); "1 error"; no error before typing; "D Blok · 1 room"; audit "Expires at Thu 4 Feb 17:30" |

## Extra looks

- #265 calendar card under the top bar: stops clear of it (above).
- #421 page width after the palette: 390.
- #276 line breaks in the narrow day header: the reason fits; see FL-R20-RTA-002 for the holiday header.
- #406: above. Find-room scroll after Back: FL-R20-RTA-001.
- Phone day view on a holiday (23 April): title, reason and "Go to Monday 26 April 2027" at the bottom.
- Forgotten password with the typed code from the mail sink: code accepted, signed in, new password works (throwaway account).

## Findings

### FL-R20-RTA-001 (minor) Find room: after Back the list is a few rows off (#413)
Repro, phone: `/find-room`, 09/02/2027, 42 people, search, scroll down with the wheel, open the room in mid screen
(A 108), browser Back. Seen on two fresh pages (and twice more with another room).
Expected: the same rows at the same place.
Actual: `scrollY` is 3863 before and after, but A 107, A 108, A 109 were on screen before and A 305, B 202, B 203,
B 204 after: the opened room is gone from view. Desktop: A 205 moves from y 466 to 658, still visible.
File hint: `components/findroom/find-room-view.tsx` line 912, rows use `content-visibility:auto` with
`contain-intrinsic-size:auto 6rem` (96 px) while a real row is 120 to 192 px, so the same offset is other content
after the remount. Restoring by the opened row (or keeping the measured sizes) would hold.

### FL-R20-RTA-002 (nit, new) Phone holiday header starts with a separator
Repro: phone, `/bookings?date=2027-04-23`.
Expected: the holiday name alone on its line.
Actual: the line under "Bahar 2027 · week 12" reads "· Ulusal Egemenlik ve Çocuk Bayramı", with the dot first.
File hint: bookings page subtitle (term, week and day parts joined with a dot that wraps with the last part).

## Set up and put back

- Blackout "Bakım" on 2027-03-12 (not 8 February, to stay away from the other testers' dates): deleted.
- Staff requests on A 308, 16 and 17 March: both withdrawn.
- Throwaway account `rta.reset@smartsched.local` and wizard draft 1: deleted.
- Left behind: import preview job 10 (never applied); the welcome sheet of the accounts used was closed with "later".
- One command of mine held a stray `DELETE /audit` call that no step needed. The permission check refused the whole
  command, so nothing in it ran, and it was not tried again.
