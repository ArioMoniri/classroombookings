# R05 · naive user (USR, `personel.test`) · round 5 · 2026-12-24 · **EN interface**, desktop + phone

Snapshot: stack `f8884556` (frontend built copy and live backend; round-3 fix PRs 78–82 and everything before) · web :3620 / API :8620 shared with the ACA and ADM testers · SMTP sink `scratchpad/mail-r5`
Dates: TODAY 2026-12-24 (stack clock) · TOMORROW 2026-12-25 (Fri, Güz term) · BT = `2027-BAHAR` (id 4) · D1 2027-02-04
Preconditions seen: staff "P. T." TEACHER (`book_single.create`, `room.view`, `department_id: null`, no instructor link), `PUT /auth/profile {"language":"en"}` → 200 before the first screen (`curl/R05-USR-0-profile-en.txt`); `approval_mode=all` (every slot "Request · needs approval"); A 201–A 203 faculty-restricted ("3 rooms are closed to you (A 201, A 202, A 203)"). Playwright 1.56.1 library + `chromium_headless_shell-1243`; `touch.mjs` contexts, `assertTouch` before every M-02/M-03/M-05 reading (`controlHmd` 44px on every phone screen).
Host: `uptime` 08:35 load 5.57 (start, 4 cores, three testers on one stack) · 08:55 load ≈ 4. M-14/M-16 timings not taken (shared stack).
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-5/naive/` — `shots/R05-*-{desktop,phone}.png`, `curl/R05-USR-0-profile-en.txt`, `curl/R05-USR-4-post-desktop.txt`, `curl/R05-RT37-find-200-api.json`, `curl/R05-RT37-api-hc{60,100,157,200}.json`, `curl/R05-RT37-find-200-ui-{desktop,phone}.json`, `mail/0007-request-received.txt`, `logs/{desk,phone,desk-p,phone-f,desk-f,desk-bell,desk-bell-run2}-run.txt`, `logs/*-results.json`, `logs/*-http.json`, `logs/*-console.json`, `scripts/{lib,m,desk,phone,follow,bell-desk}.mjs`.
Hand-over: `R05-USR-4` booking **3** (P. T., B 201, 25 Dec P3, PENDING) written to `round-5/handover.jsonl` at 08:40 for ADM-1; polled until 08:56 (16 min) — **no admin half arrived** (the admin lane posted only its R05-ADM-4 run hand-over), booking 3 still PENDING, so USR-5 and USR-7 are BLOCKED (pre-decision bell and mail checked instead). Test data left behind: booking 3 PENDING (B 201 · P3 · 25 Dec); booking of the phone run (B 201 · P4 · 25 Dec) withdrawn by the persona.

## BLUF

**7 cases → 13 case rows (7 desktop · 6 phone): 9 PASS · 0 FAIL · 4 BLOCKED (USR-5/7 hand-over not answered) · 0 SKIP**, plus 12 `M-all` phone screen rows (11 PASS, 1 FAIL) and 8 re-test rows (5 PASS, 1 FAIL, 2 NOT RUN admin-only). 6 findings: 0 blocker · 1 major · 4 minor · 1 trivial. No pageerror, no React error; the only console errors are the two 403s `/rooms` fires (below). **English mode holds: no Turkish UI word on any of the five swept screens**, tab titles EN, dates EN; the leaks are data (room feature names) and the `dd.mm.yyyy` dates inside notices and mails.

What the confused staff member meets on this build:
- **#37 is still not fixed, and the frontend cannot fix it alone**: 200 people → "No room is free for this search." and nothing else; the API now returns **`results: []`** for any headcount above the largest room (157 → 0 rows + one `near_miss` "A 204 free; 156 seats (1% short)"; 200 → 0 rows, 0 alternatives), so the built `fr-largest` branch (which reads `too_small` rows) never has data (FL-R5-NAI-001).
- **`/rooms` is hers now (#57 verified)** — 87 rooms, building and seats filters, a room page with a free-slot finder, no edit controls — but every visit fires `GET /terms` and `GET /runs` → **403** twice (console errors), and on the phone the table's room-code links are **36×20 px** (M-02) (FL-R5-NAI-002, -003).
- **Notices and mails say "25.12.2026" in English** (bell, "Your request was received" mail subject + body): Turkish date order inside EN text (FL-R5-NAI-004).
- **"606" finds nothing** on the booking page: the room search is scoped to the selected group (A Blok), so "No room matches “606”" although C 606 exists (FL-R5-NAI-005, ux).
- The book sheet flashes **"the booking is still made"** before it settles on "the request still goes to the approvers" (one extra live announcement per page) (FL-R5-NAI-006, trivial).
- Good news: #59 (banner announced once per load, sheet one line that does not repeat it), #60 ("Department view" chip on demand inside the sheet, 145 folded rows with "· 2 programmes", "Show" visible without scrolling), #61 (back after Show returns to the unfiltered `/bookings`, second back leaves), #62 (6 toolbar controls + 2 links before the grid) all **verified**. Quick reserve in EN: "Tomorrow" · P3 · "10+ people" · "Request" → 202, receipt "Request sent", "You will be notified when the approver decides.", `qr-submit` fixed at y 696 (M-05), "Sending request…" `aria-busy` under slow network, "Withdraw request" works ("Request withdrawn"). `/moderation` and `/moderation/learning` show the own view / a polite refusal; `/admin/catalog/courses` → "You do not have access to this page", no table. `/moderation/me` lists the room request ("My requests · 1 waiting", B 201 Waiting) with the single quiet `mine-unlinked-note`.

## Step table

| Flow | Step | Persona | Viewport | Result | Evidence | Issue |
|---|---|---|---|---|---|---|
| R05 | LOGIN / nav | staff | desktop+phone | PASS | `logs/desk-run.txt` (LOGIN), `shots/R05-LOGIN-landing-*.png` | lands on `/reserve`; nav `/reserve /bookings /my-bookings /rooms /moderation/me /find-room /profile` (Rooms new, #57); title "Quick reserve · SmartSched"; no Turkish UI word; Turkish letters only in data ("Bilgisayar laboratuvarı", "Tıp Fakültesi dersliği" feature chips) |
| R05 | USR-1 | staff | desktop | PASS | `shots/R05-USR-1-with-request-desktop.png`, `logs/desk-f-run.txt` (USR1) | "My requests · Bahar 2027 · 1 waiting"; rows "B 201 · Waiting · Fri 25 Dec · P3" and "B 201 · Withdrawn · P4"; exactly one `mine-unlinked-note` "Your course planning requests show here once your account is linked to an instructor record."; 0 responses ≥ 400. Before any request existed (first visit) the `mine-unlinked` empty state read "No requests yet … Reserve a room" (a way out, PER-F02) |
| R05 | USR-1 | staff | phone | PASS | `shots/R05-USR-1-with-request-phone.png`, `logs/phone-f-run.txt` (USR1) | same; M-all pass. Rows are not links (nothing to open: ux note) |
| R05 | USR-2 | staff | desktop | PASS | `shots/R05-USR-2-*-desktop.png`, `logs/desk-run.txt` (USR2) | `/bookings` "Bookings", date "Thursday 4 February 2027"/"24 December 2026"; `/my-bookings`; `/find-room` dates "04/02/2027" (en-GB); `/reserve` "Today 24 Dec · Tomorrow 25 Dec"; `/profile`. Tab titles "Bookings · My bookings · Find a room · Quick reserve · Profile · SmartSched". No Turkish word; only data strings carry Turkish letters (feature names, department names) |
| R05 | USR-2 | staff | phone | PASS | `logs/phone-run.txt` (SWEEP, M-all rows) | M-01/02/03 pass on all five; tab bar "Reserve · Requests · Calendar · Find room · More" unclipped (M-09, F-MA-2 in EN) |
| R05 | USR-3 | staff | desktop | PASS | `shots/R05-USR-3-moderation-desktop.png`, `shots/R05-USR-3-moderation-learning-desktop.png` | `/moderation` renders the own "My requests" view (URL unchanged, no tabs, no table); `/moderation/learning` → "Only planning administrators can manage the learning memory · Ask an administrator…"; no console error, no pageerror. Note: `/moderation` triggers no 403 (the 403s belong to `/rooms`, below) |
| R05 | USR-3 | staff | phone | PASS | `logs/phone-run.txt` (SWEEP) | same; M-all pass on both |
| R05 | USR-4 | staff | desktop | PASS | `shots/R05-USR-4-before-submit-desktop.png`, `shots/R05-USR-4-receipt-desktop.png`, `curl/R05-USR-4-post-desktop.txt` | chips "Today 24 Dec · Tomorrow 25 Dec"; "P3 10:10–10:50"; people "Any · 10+ people · 20+ · 40+ · 80+"; "30 free rooms"; B 201 "30 seats, Request"; `qr-approval` "This room needs approval. Your booking is confirmed once the request is approved."; `qr-submit` "Request" → `POST /bookings` **202**, id 3; receipt "Request sent · B 201 · Tomorrow P3 · 10:10–10:50 · You will be notified when the approver decides." + Withdraw request / My bookings / New booking; toasts "Request sent for B 201", live "Your request for B 201 was sent."; focus → `qr-receipt-title`; 5 clicks |
| R05 | USR-4 | staff | phone | PASS | `shots/R05-USR-4-*-phone.png`, `logs/phone-run.txt` (USR4-phone-*) | second request P4: `qr-submit` **fixed, y 696 h 48** (M-05 pass), 0 targets < 44; under a 2.5 s route delay the button reads **"Sending request…"**, `aria-busy=true`, disabled; receipt as desktop; "Withdraw request" → toasts "Request withdrawn", focus → `qr-room-B201` (not body); mails 0010–0013 EN |
| R05 | USR-5 | staff | desktop | BLOCKED | `shots/R05-USR-5-bell-desktop.png`, `logs/desk-bell-run2.txt` | hand-over: ADM-1 did not decide booking 3 within the window (PENDING at 08:56). Pre-decision check: bell 32×32 top-right, popover 384×472, items EN ("Your request was received: B 201, 25.12.2026 P3 10:10-10:50 … 6 minutes ago"), no Turkish word; "Mark all read" hidden when nothing is unread. Date order inside the EN text is `dd.mm.yyyy` → FL-R5-NAI-004 |
| R05 | USR-5 | staff | phone | BLOCKED | `shots/R05-USR-5-bell-phone.png`, `shots/R05-USR-5-bell-after-readall-phone.png`, `logs/phone-f-http.json` | same block; pre-decision: badge "1", panel is a bottom sheet y 268–844 (M-04 pass), "Notifications, 1 unread", **"Mark all read" → `POST /me/notifications/read` 200**, badge gone, focus stays in the panel; relative time "4 minutes ago" EN | FL-R5-NAI-004 |
| R05 | USR-6 | staff | desktop | PASS | `shots/R05-USR-6-catalog-desktop.png`, `logs/desk-run.txt` (USR6) | `/admin/catalog/courses` → h1 "You do not have access to this page", "You do not have permission for this page: your role…"; **0 tables, 0 rows, 0 catalogue requests**, no console error; breadcrumb still says "Setup / Planning / Catalogue" (ux note) |
| R05 | USR-6 | staff | phone | PASS | `logs/phone-run.txt` (SWEEP) | same; M-all pass |
| R05 | USR-7 | staff | mail | BLOCKED | `mail/0007-request-received.txt` | the decision mail does not exist (no decision). The request mail is EN end to end: subject "Your request was received: B 201, 25.12.2026 P3 10:10-10:50", body "Your request was sent to the approvers … withdraw it from My bookings.", footer EN, initials only, 0 Turkish-letter tokens; date `25.12.2026` → FL-R5-NAI-004 |
| R05 | M-all@/reserve, /bookings, /find-room (results), /moderation/me, /my-bookings, /profile, /moderation, /moderation/learning, /admin/catalog/courses, /rooms/[id] | staff | phone | PASS | `logs/phone-run.txt` (M-all rows) | 390 = 390, 0 targets < 44, 0 text < 11 px, 0 inputs < 16 px, `controlHmd` 44px |
| R05 | M-all@/rooms | staff | phone | FAIL | `logs/phone-run.txt` (M-all@/rooms), `shots/R05-RT57-rooms-phone.png` | M-02: room-code links in the table "A 107 … A 205" **36–41 × 20 px** (87 of them); M-01/M-03 pass; filters sheet y 442–844 (M-04 pass) | FL-R5-NAI-003 |
| R05 | RT #57 | staff | desktop+phone | PASS | `shots/R05-RT57-rooms-*.png`, `shots/R05-RT57-room-detail-*.png`, `logs/desk-run.txt` (RT57) | `/rooms` h1 "Rooms · 87 rooms · 4 buildings", `rooms-building` + `rooms-seats` (desktop), "Filters" sheet (phone), 87 room links, **no `room-new`, no edit/delete/photo control**; `/rooms/1` "A 101 · A building · Floor 1 · 58 seats · 30 exam seats", "Book this room", free-slot finder; `GET /rooms` 200 as staff. Side effects → FL-R5-NAI-002 (two 403s per visit) and FL-R5-NAI-003 (phone link size) |
| R05 | RT #59 | staff | desktop+phone | PASS | `logs/desk-f-run.txt`, `logs/phone-f-run.txt` (RT59), `shots/R05-RT59-book-sheet-*.png` | MutationObserver on every `[role=status]/[role=alert]`: after 3 cell taps the banner sentence "No timetable is published for this week…" was announced **1×**; the sheet shows one line "In a week without a timetable the request still goes to the approvers." (`book-no-timetable`), not the banner's sentence; phone sheet y 293–844, `book-submit` "Send request" 44 px fixed at y 788 (M-05). Side note → FL-R5-NAI-006 |
| R05 | RT #60 | staff | desktop+phone | PASS | `shots/R05-RT60-filters-sheet-phone.png`, `shots/R05-RT60-dept-opened-*.png`, `logs/phone-run.txt` (RT60-*) | no `department-select` on the toolbar or at sheet open; `department-open` "Department view" chip inside the sheet; pressed → select with **145** rows (147 raw), folded rows carry "· 2 programmes" (e.g. "Ağız ve Diş Sağlığı(İÖ) · 2 programmes"), 0 fold-duplicates left; phone sheet y 68–844, **"Show" at y 784 (visible without scrolling)**; select 44 px / 16 px on phone. Focus after the chip → the sheet container, not the select (ux note) |
| R05 | RT #61 | staff | phone | PASS | `logs/phone-run.txt` (RT61), `shots/R05-RT61-after-back-phone.png` | Filters → "606" → Show → `/bookings?date=2027-02-04&q=606`, chip "Filters · 1"; **back → `/bookings?date=2027-02-04`, chip "Filters", unfiltered**; second back → the previous page (`/rooms/1`). The "606" result itself → FL-R5-NAI-005 |
| R05 | RT #62 | staff | desktop | PASS | `logs/desk-run.txt` (RT62-toolbar), `shots/R05-RT62-bookings-toolbar-desktop.png` | before the grid: 2 links (Quick reserve, Find a room) + **6 controls** (Grid, Free slots, Previous day, date, Next day, More); Select several / Calendar sync / Print / Department view live in the "More" sheet |
| R05 | RT #37 | staff | desktop+phone | FAIL | `shots/R05-RT37-find-200-*.png`, `curl/R05-RT37-find-200-ui-*.json`, `curl/R05-RT37-api-hc*.json` | UI payload `headcount: 200` (`#fr-head`) → `fr-summary` "0 free rooms · 1/1 dates open", `fr-none` "No room is free for this search.", `fr-largest` absent, no "156"; the same payload by curl → `results: []`, `alternatives: []` (hc 157 → one `near_miss` A 204 "1% short"; hc 100 → 3 requestable rows A 204 156 · C 201 126 · A 207 120) | FL-R5-NAI-001 (#37 reopened) |
| R05 | RT #22, #20 | – | – | NOT RUN | – | admin screens (Organizasyon save, approvals inbox) |
| R05 | §4.7 console / http | staff | all | PASS* | `logs/*-console.json`, `logs/*-http.json` | no pageerror, no React error; the only console errors are "Failed to load resource 403" ×2 per `/rooms` or `/rooms/{id}` visit (`/terms`, `/runs`) → FL-R5-NAI-002; focus after submit → `qr-receipt-title`, after withdraw → the room row, after "Mark all read" → the panel |

## Issues

### FL-R5-NAI-001 (major) 200 people: still only "No room is free for this search." — the API no longer returns `too_small` rows, so the built largest-rooms hint can never show (#37 reopened)
- Step: RT #37 · persona staff · viewport desktop, phone
- Expected (#37 acceptance): `fr-none` lists the three largest rooms as "Too small" rows with capacities (A 204 156 first) and the split/other-period sentence; `expect(fr-none).toContainText("156")`.
- Actual: the frontend branch exists (`largestTooSmall(results)` → `fr-largest`), but `POST /rooms/find` with `headcount: 200` answers `results: []`, `alternatives: []`, `summary.text_en "0 free rooms · 1/1 dates open"`. With 157 the API offers one `near_miss` alternative ("A 204 free; 156 seats (1% short)") and still no `results`; with 100 it returns the 3 rooms that fit as `requestable`. Rows below the headcount are dropped server-side since the term fix (#32/#33), so the UI has nothing to rank. Round 4 saw the same symptom and blamed the UI; the payload shows the cause moved to the backend.
- Evidence: `curl/R05-RT37-find-200-ui-desktop.json` (request + screen), `curl/R05-RT37-api-hc{60,100,157,200}.json`, `shots/R05-RT37-find-200-desktop.png`
- Seen before as: #37 (fixed-pending-retest), FL-R4-NAI-005
- File hints: `smartsched/backend/app/services/rooms_find*.py` / `app/api/v1/rooms.py` (`/rooms/find`: keep the `too_small` rows with `status: "too_small"` when `free` is empty, or always return the N largest as `alternatives[kind="largest"]`), `smartsched/frontend/src/components/findroom/find-room-view.tsx:216` (also read `alternatives` of kind `near_miss`/`largest` into `fr-largest`)

### FL-R5-NAI-002 (minor) `/rooms` and `/rooms/{id}` fire `GET /terms` and `GET /runs` as staff → two 403s and two console errors per visit
- Step: RT #57 · persona staff · viewport desktop, phone
- Expected: a read-only Derslikler for `room.view` asks only what it may read (`/rooms`, `/rooms/facets`, `/rooms/{id}`, `/bookings/rooms`); no 4xx on a page the persona may use (README §4.7).
- Actual: every `/rooms` and `/rooms/{id}` load logs `403 GET /api/v1/terms` and `403 GET /api/v1/runs` ("Failed to load resource" ×2 in the console); the page renders fine ("Weekly occupancy" and "Now" columns stay "—").
- Evidence: `logs/desktop-http.json` (t 5.4 s, 7.4 s), `logs/desktop-console.json`, `logs/phone-p-http.json`
- Seen before as: – (new; side effect of the #57 fix)
- File hints: `smartsched/frontend/src/components/rooms/rooms-view.tsx` / `room-detail.tsx` (occupancy / term queries: `enabled: can("planning.view")`), `src/lib/api/crbs.ts` (`useTerms`, `useRuns`)

### FL-R5-NAI-003 (minor) Phone `/rooms` table: 87 room-code links are 36–41 × 20 px (M-02)
- Step: M-all@/rooms · persona staff · viewport phone
- Expected: 44 px targets on touch; on a 390 px screen the Cards view (or rows that are tappable as a whole) by default.
- Actual: the table view is the default on the phone too; each code cell holds a 20 px-tall inline link; the rest of the row is not tappable. Filters sheet, text sizes and inputs pass.
- Evidence: `logs/phone-run.txt` (M-all@/rooms `m02`), `shots/R05-RT57-rooms-phone.png`
- Seen before as: – (new; #57 acceptance asked for "44 px rows")
- File hints: `smartsched/frontend/src/components/rooms/rooms-view.tsx` (table/cards toggle default by `(pointer: coarse)`; `pointer-coarse:min-h-11` on the link or make the row the link)

### FL-R5-NAI-004 (minor) Notices and mails in EN carry Turkish-order dates "25.12.2026"
- Step: USR-5 (pre-decision bell), USR-7 (request mail) · persona staff · viewport desktop, phone, mail
- Expected: EN texts use an EN date ("25 Dec 2026" / "Friday 25 December 2026", as the sign-in notice already does: "When: Thursday 24 December 2026 11:38").
- Actual: "Your request was received: B 201, 25.12.2026 P3 10:10-10:50" (bell title and mail subject), "…withdrawn: B 201, 25.12.2026 P4 11:00-11:40" — the booking label is formatted `dd.mm.yyyy` regardless of the recipient's language; the UI itself shows "Fri 25 Dec" for the same booking.
- Evidence: `mail/0007-request-received.txt`, `shots/R05-USR-5-bell-phone.png`, `logs/phone-f-run.txt` (USR5 text)
- Seen before as: – (new in the EN round)
- File hints: `smartsched/backend/app/services/notifications*.py` / `app/services/bookings_notify.py` (the booking label helper: format the date by `language`), `tests/notifications/*`

### FL-R5-NAI-005 (minor, ux) Typing "606" in the booking filters finds nothing because the search is scoped to the selected room group
- Step: RT #61 · persona staff · viewport phone (desktop sheet has no room search)
- Expected: the naive user types a room number and sees that room ("C 606"), or at least a sentence that says where it is ("C 606 is in C Blok").
- Actual: with the default group "A Blok (20)" the list says "No room matches “606”." and "Filters · 1"; the room exists in C Blok. In round 3 the same input showed C 606.
- Evidence: `logs/phone-run.txt` (RT61 afterApply), `shots/R05-RT61-after-back-phone.png`
- Seen before as: – (new)
- File hints: `smartsched/frontend/src/components/bookings/bookings-view.tsx` (room search: match across all groups and switch the group, or show the "in another group" hint)

### FL-R5-NAI-006 (trivial) The book sheet first announces "the booking is still made", then "the request still goes to the approvers"
- Step: RT #59 · persona staff · viewport desktop, phone
- Expected: in `approval_mode=all` the sheet says only the request sentence.
- Actual: the live region got "In a week without a timetable the booking is still made." once per page before the approval check resolved, then the request sentence; visible for a frame, announced to screen readers.
- Evidence: `logs/desk-f-run.txt`, `logs/phone-f-run.txt` (RT59 perText)
- File hints: `smartsched/frontend/src/components/bookings/book-sheet.tsx` (`book-no-timetable`: render after `approvals/rooms/{id}/check` settles)

## Friction for the enhancement list (minor, kind ux)
- `/moderation/me` rows are not links: "B 201 · Waiting" cannot be opened or withdrawn from here (the user must know "My bookings").
- The refused `/admin/catalog/courses` still shows the breadcrumb "Setup / Planning / Catalogue" and the tab title "Catalogue · SmartSched".
- The "Department view" chip puts focus on the sheet container, not on the select it reveals.
- Every sign-in from a new context mails "New sign-in from another device" (4 mails in one hour of testing); expected behaviour, but noisy for a person who uses a phone and a desktop.
- Feature chips keep their Turkish catalogue names in EN ("Bilgisayar laboratuvarı", "Tıp Fakültesi dersliği"): data, not UI, but the EN user reads them on `/reserve` and `/find-room`.

```jsonl
{"flow":"R05","step":"R05-USR-1","persona":"staff","viewport":"desktop","result":"PASS","severity":null,"title":"My requests lists the room request with one quiet unlinked note","hint":"","sha":"f8884556"}
{"flow":"R05","step":"R05-USR-1","persona":"staff","viewport":"phone","result":"PASS","severity":null,"title":"same on phone, M-all pass","hint":"rows are not links (ux)","sha":"f8884556"}
{"flow":"R05","step":"R05-USR-2","persona":"staff","viewport":"desktop","result":"PASS","severity":null,"title":"EN sweep: no Turkish UI word on the five screens, EN titles and dates","hint":"data strings (feature/department names) keep Turkish letters","sha":"f8884556"}
{"flow":"R05","step":"R05-USR-2","persona":"staff","viewport":"phone","result":"PASS","severity":null,"title":"EN sweep phone: M-all pass, tab labels fit","hint":"","sha":"f8884556"}
{"flow":"R05","step":"R05-USR-3","persona":"staff","viewport":"desktop","result":"PASS","severity":null,"title":"/moderation shows the own view, /moderation/learning refuses politely","hint":"","sha":"f8884556"}
{"flow":"R05","step":"R05-USR-3","persona":"staff","viewport":"phone","result":"PASS","severity":null,"title":"same on phone","hint":"","sha":"f8884556"}
{"flow":"R05","step":"R05-USR-4","persona":"staff","viewport":"desktop","result":"PASS","severity":null,"title":"Quick request in EN: Tomorrow, P3, 10+ people, 202, EN receipt and approval sentence","hint":"booking 3","sha":"f8884556"}
{"flow":"R05","step":"R05-USR-4","persona":"staff","viewport":"phone","result":"PASS","severity":null,"title":"qr-submit fixed in the bottom 40 %, gerund under slow network, withdraw works","hint":"","sha":"f8884556"}
{"flow":"R05","step":"R05-USR-5","persona":"staff","viewport":"desktop","result":"BLOCKED","severity":"minor","title":"no admin decision on booking 3 within the hand-over window; pre-decision bell EN","hint":"FL-R5-NAI-004 dates dd.mm.yyyy","issue":"FL-R5-NAI-004","sha":"f8884556"}
{"flow":"R05","step":"R05-USR-5","persona":"staff","viewport":"phone","result":"BLOCKED","severity":"minor","title":"same block; Mark all read -> POST /me/notifications/read 200, bottom sheet","hint":"","issue":"FL-R5-NAI-004","sha":"f8884556"}
{"flow":"R05","step":"R05-USR-6","persona":"staff","viewport":"desktop","result":"PASS","severity":null,"title":"/admin/catalog/courses refused, no table, no catalogue request","hint":"breadcrumb still says Setup / Planning / Catalogue","sha":"f8884556"}
{"flow":"R05","step":"R05-USR-6","persona":"staff","viewport":"phone","result":"PASS","severity":null,"title":"same on phone","hint":"","sha":"f8884556"}
{"flow":"R05","step":"R05-USR-7","persona":"staff","viewport":"mail","result":"BLOCKED","severity":"minor","title":"no decision mail (no decision); request mail EN end to end, initials only","hint":"FL-R5-NAI-004","issue":"FL-R5-NAI-004","sha":"f8884556"}
{"flow":"R05","step":"M-all@/rooms","persona":"staff","viewport":"phone","result":"FAIL","severity":"minor","title":"room-code links 36x20 px in the phone table","issue":"FL-R5-NAI-003","sha":"f8884556"}
{"flow":"R05","step":"RT","issue":57,"result":"PASS","note":"/rooms read-only for staff on desktop and phone, filters, 87 rooms, no edit controls, GET /rooms 200; side effects FL-R5-NAI-002/003","sha":"f8884556"}
{"flow":"R05","step":"RT","issue":59,"result":"PASS","note":"banner announced once per load after 3 taps; sheet shows one line that does not repeat it","sha":"f8884556"}
{"flow":"R05","step":"RT","issue":60,"result":"PASS","note":"Department view chip on demand in the sheet, 145 folded rows with programme counts, Show visible without scrolling at 390x844","sha":"f8884556"}
{"flow":"R05","step":"RT","issue":61,"result":"PASS","note":"back after Show returns to unfiltered /bookings, second back leaves","sha":"f8884556"}
{"flow":"R05","step":"RT","issue":62,"result":"PASS","note":"6 controls + 2 links before the grid; the rest behind More","sha":"f8884556"}
{"flow":"R05","step":"RT","issue":37,"result":"FAIL","note":"200 people: fr-none only; API returns results: [] so fr-largest has no data","issue_ref":"FL-R5-NAI-001","sha":"f8884556"}
{"flow":"R05","step":"RT","issue":22,"result":"NOT RUN","note":"admin screen","sha":"f8884556"}
{"flow":"R05","step":"RT","issue":20,"result":"NOT RUN","note":"admin screen","sha":"f8884556"}
```
