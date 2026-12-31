# R20 · naive user (staff, "P. T.") · release candidate sweep

Snapshot: 632d3ce1 · stack API :8865 web :3865 (shared by three testers) · load 4.2 at start, 8.5 near the end (4 cores) · 2026-12-31
Variant: EN interface (switched once in Profile), light theme, mouse on desktop 1440x900, touch on tablet 768x1024 and phone 390x844.
Preconditions: approval_mode=all. Today is after the Güz term (ended 2026-12-27), so booking flows used Bahar 2027 (from 2027-02-01).
Rooms used: C 301, C 303 to C 306, C 403; dates 2027-02-02 to 2027-02-19. A temporary account "N. T." was used for F-12 and left disabled.
Staff profile language was put back to tr, calendar consent withdrawn, own pending requests on those rooms withdrawn.
Evidence root: `$SCR/round-20/naive/` (`shots/`, `scripts/` hold the screenshots and Playwright scripts; console/HTTP findings are in the script output, quoted below).

## Results

| Case | Flow | Desktop | Tablet | Phone | Result | Taps / focus | Issue |
|---|---|---|---|---|---|---|---|
| R20-USR-1 | F-01 acceptance (staff) | PASS | PASS | PASS | PASS | grid to sent: 5 (desktop), 8 (tablet); focus on the pending cell | - |
| R20-USR-2 | F-03 acceptance | FAIL | FAIL | PASS (line 3 not run) | FAIL | focus on the result count | 001, 002 |
| R20-USR-3 | F-04 acceptance | PASS | PASS | PASS | INCONCLUSIVE | focus on the new link | line 1 global switch not run |
| R20-USR-4 | /reserve + /rooms | PASS | FAIL | PASS | FAIL | quick reserve 5 taps; focus on the receipt title | 004 |
| R20-USR-5 | F-12 acceptance (staff) | PASS | - | PASS | PASS | see 005 (not an acceptance line) | 005 |
| R20-USR-6 | F-13 acceptance (staff) | FAIL | - | - | FAIL | keyboard-only reserve and withdraw work | 003 |
| R20-USR-7 | §0.5 re-check | PASS | - | PASS | PASS | - | table below |

### What was checked per case

- **USR-1.** Request sent with "Sending the request…" and aria-busy; pending cell says "Request pending · You". Duplicate 409. Rejection without code, unknown code and "other" with blank text: 422 (API; the admin dialog is the admin lane). Requester sees "Rejected", the reason and "Decided by Administrator" in My bookings, bell and mail. Another account gets 404 on the request and 403 on withdraw; second withdraw 409. With "approval.approved" e-mail off no approval mail went out; with it on, it did. Approval of a two-period group in one click (A-12 UI) is an admin screen and was not run.
- **USR-2.** UI list equals API order (A 103, A 105, B 207 for 42 seats + computer lab); text match and no-match messages fine; 5000 people and a holiday explain themselves; "Needs approval" shown before the tap. Fails on the taken room (001).
- **USR-3.** Consent step before any link; feed 200 `text/calendar`, Europe/Istanbul, CONFIRMED / TENTATIVE / CANCELLED; reset makes the old URL 404 and focuses the new one; withdrawing consent 404s it; room feed (C 303) has course codes and no initials-like names. CSV export has a BOM and English headers. Not run: switching the institution sign-off off (shared stack), `icalendar` library parse (checked by text), department feed.
- **USR-4.** Receipt says "Request sent"; withdraw works with a toast. Rooms search "c 303" works, nonsense gives "No room matches these filters." with "Clear filters"; back button keeps the search.
- **USR-5.** Wrong password and disabled account give the same message; `next` honoured, three off-site values land on /reserve; logout, back and direct URL lead to login; password change accepted; reset code by mail works once, reuse refused. Not run: session expiry (needs the TTL stack), SSO, /login/change-password.
- **USR-6.** No Turkish on 11 routes apart from data names and 003; Esc closes the bell and focus returns to it; no moving animation seen under reduced motion (bell open only). Reduced transparency not run.

### MOBILE readings

`touchState` on every touch reading: coarse, `--control-h-md` 44px. M-01 (side scroll 0), M-02 (no target under 44 px) and M-05/input 16 px passed on: /bookings, book sheet, filters sheet, /my-bookings (with links and consent), /find-room (form, results, sheet), /reserve (390, 320, 768), room detail, /login, /reset-password, /profile, bell panel, /rooms on phone. The one failure is /rooms on tablet (004).

### §0.5 re-check

| Item | Verdict | Evidence |
|---|---|---|
| RF-M #5 | verified (no lens menu on the phone any more; Day/Week sit in the Filters sheet, which stays open until "Show", by design) | o.mjs, z.mjs |
| F-RF2-2 | verified, weak: 5 loads of /my-bookings?series=1 with no errors, but this user has no series | o.mjs |
| F-MA-1 | verified: no side scroll at 720x450 dsf 2 on find-room, reserve, my-bookings | shots/z200-* |
| F-MA-2 | verified: tab labels whole at 390 and 320 | shots/tabs320-phone.png |
| PER-F10 | verified: past cells read "Past day", banner "This day is over" | o.mjs |
| PER-F11 | verified: one period control (chips) in the book sheet | shots/F03-taken-desktop.png |
| PER-F12 | verified: "Needs approval" before the tap | f2.mjs |
| PER-F15 | verified: /reserve chips at least 44 px | q.mjs |
| PER-F16 | verified: bell is named "Notifications, N unread" | s9.mjs |
| PER-F22 | verified: own CSV downloads from My bookings | s11.mjs |

## Issues

### FL-R20-NAI-001 (major) A room taken meanwhile gives a vague error and a dead end
- Step: R20-USR-2 (F-03 line 3) · desktop, tablet (run once each, fresh page)
- Repro: /find-room, date, 42 people, Search, Request on the first room (three periods P3-P5); book P4 of that room as admin; press "Request 3 periods".
- Expected: "This room was just taken. The list is refreshed." (the text exists for quick reserve, `quickReserve`, and F-03 requires it).
- Actual: "Some slots cannot be booked, so nothing was booked." The sheet stays, does not say which period, the same button stays, the result list is not refreshed. `POST /bookings/multi/{id}/create` 409.
- Evidence: shots/F03-taken-desktop.png, shots/F03-taken-tablet.png
- File hints: components/bookings/book-sheet.tsx (multiCreate error path), `errors.slots_unavailable` in messages/en.json and tr.json.

### FL-R20-NAI-002 (minor) Find a room keeps old results under a refused date
- Repro: search, then type 31/12/2026 and Search. Expected: results cleared. Actual: "No open term covers 31.12.2026" under Date while the 53 rooms of the previous date stay, each with a Request button. The same error writes the date with dots; the rest of the form uses slashes.
- Evidence: shots/F03-stale-desktop.png · hint: components/find-room

### FL-R20-NAI-003 (minor) Turkish left in the English interface
- Personal calendar feed titles: "C 306 – 9. ders" (app/services/calendar_feeds.py takes the organisation language even for one person's feed; logs/mine.ics).
- Calendar building tabs "A Blok (20)" while /rooms says "A building" (room group names).
- CSV column "Schedule" holds "Ders saatleri" (stored schedule name).
- The bell still shows "Yeni bir cihazdan giriş yapıldı", written before the language switch (stored text; arguably by design).

### FL-R20-NAI-004 (minor) Rooms table sort headers are 16 px tall on tablet
- /rooms at 768x1024 touch: Code, Building, Floor, Capacity, Exam seats, Bookable, Weekly occupancy are 30-111 x 16 px; a hit test 12 px above or below the centre misses the button. Expected 44 px (M-02).
- Evidence: shots/R-rooms-tablet.png · hint: the table header sort button

### FL-R20-NAI-005 (minor) Focus falls to the page body after "Change password"
- Repro (twice): Profile, Password, Change, valid new password. Toast "Password changed"; `document.activeElement` is BODY (README §4.7). Evidence: a.mjs, z.mjs

### FL-R20-NAI-006 (minor, ux) Calendar opens on an empty day between terms
- On 31 Dec /bookings shows today, "No term covers 31.12.2026." and two buttons, and logs a 409 on `bookings/grid`. /reserve and /find-room already start on 1 Feb. Enhancement: open the next term's first day.

### FL-R20-NAI-007 (minor, ux) Two date styles in one card
- "Suggested instead" under a rejected request reads "C 405 04/02/2027 · P7"; the card above says "Thu 4 Feb · P7". Evidence: shots/F01-reason-desktop.png

### FL-R20-NAI-008 (minor, ux) Small things that made me stop
- Quick reserve day chips read "Mon 1" over "1 Feb" (the day number twice).
- The room page says "Book this room" and the disabled quick-reserve button says "Reserve", although every request needs approval.
- Profile is one very long page (some 25 blocks); changing the language is near the top, everything else needs a lot of scrolling.
- A calendar link made on another device cannot be shown again; the only way is "Reset private link", which breaks the old subscription.

## Rows

```jsonl
{"case":"R20-USR-1","result":"PASS","severity":null,"viewport":"desktop,tablet,phone","title":"F-01 acceptance, staff","hint":""}
{"case":"R20-USR-2","result":"FAIL","severity":"major","viewport":"desktop,tablet","title":"Taken room: vague error, list not refreshed","hint":"book-sheet.tsx multiCreate 409"}
{"case":"R20-USR-3","result":"INCONCLUSIVE","severity":null,"viewport":"desktop,tablet,phone","title":"F-04 lines hold; institution switch-off not run","hint":""}
{"case":"R20-USR-4","result":"FAIL","severity":"minor","viewport":"tablet","title":"Rooms sort headers 16px","hint":"rooms table header"}
{"case":"R20-USR-5","result":"PASS","severity":null,"viewport":"desktop,phone","title":"F-12 staff lines; expiry not run","hint":""}
{"case":"R20-USR-6","result":"FAIL","severity":"minor","viewport":"desktop","title":"Turkish left in EN (feed titles and data names)","hint":"calendar_feeds.py slot language"}
{"case":"R20-USR-7","result":"PASS","severity":null,"viewport":"desktop,phone","title":"Open items verified","hint":""}
```
