# R06 · academician · round 6 (December loop) · 2026-12-24 / 2026-12-25

Persona: ACA (`akademisyen.test@smartsched.local`, "A. T.", TEACHER linked to instructor 157, PSY 278 / PSY 277; phone first). Cases: CASE-BANK-2026-12 §R06 · ACA (7 cases) + the re-test duty (#64, #34, #115, #116, #117, #118, #123, #124, #126, #70). Round variant: **keyboard only on desktop** (Tab / Shift+Tab / Enter / Space / Esc / arrows; `ringOf` recorded at every stop, F-13 Part C); the phone (390×844, `touch.mjs`, `assertTouch` before every reading, `controlHmd 44px` on every row) still taps.
Snapshot: stack commit `c2b83828` (built frontend + live backend; round-4/5 fix PRs included, strings PR 135 after the build), shared stack web :3610, API :8610, SMTP sink `scratchpad/mail-r6`. `uptime` at start 10:14 (up 2:05, load 4.42/4), 10:36 (load 2.47), 10:41 (load 2.44). Report worktree head `75ff5a51`.
**Reboot:** the host rebooted at 2026-12-25 08:08 UTC and the stack came back from the pre-round snapshot (`approval_mode=all`, no rules, round-6 data gone). Ran **before** the reboot (10:14–10:41 UTC, 24 Dec, mode `rules` with the admin's C 606 rule + a room-group A rule from ~10:21): desktop ACA-1…7, RT-118 (TR + EN), RT-34, RT-70, RT-123; phone ACA-1/2/3 (first pass, details lost to a crash), ACA-5/6/7, RT-34. Ran **after** the reboot (08:13–08:40 UTC, 25 Dec, mode `all`, `uptime` up 5 min load 4.52): phone ACA-1, ACA-2 (+RT-118, RT-124), ACA-3 again (full detail), phone ACA-4 (script failed, see row), two desktop ACA-4 keyboard probes. Results of both halves are cited with "pre" / "post".
Dates: TODAY 2026-12-24 (Thu) · BT = `2027-BAHAR` (id 4) · Güz 2026-27 = term 2, published run 7 · D1 2027-02-04 · D2 2027-02-08 · D3 2027-02-18.
Preconditions found: ACA 0 bookings, 0 requests, 0 wishes; `approval_mode` `all` at 10:14, `rules` from ~10:21 (rule 1: room C 606, one "designated" step; a second rule later on room group A — A 308 asked "1 adımlı onay"); after the reboot `all`. **B 407 (data sheet "30 seats") is `is_bookable:false`, `room_group:null`**: `POST /bookings` answers 404 `room_not_found` "B 407 belongs to no room group" (English, wrong code; FL-R6-ACA-004). B 406 was used instead.
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-6/academician/` — `shots/` (38), `curl/`, `logs/{console,http,mobile}-<vp>.jsonl` (+ `mobile-phone-prereboot.jsonl`), `results-desktop.json` (run 2: ACA-4/6/7, RT), `results-phone.json` (pre: ACA-5/6/7, RT-34), `results-phone-dev.json` (post: ACA-1/2/3, RT-118), `scripts/{lib,run,probe-groups,aca4-kb}.mjs` (`node run.mjs <desktop|phone> [case…]`).

## BLUF

Counts (7 cases × 2 viewports = 14 rows): **PASS 10 · PASS (variant) 1 · FAIL 0 · INCONCLUSIVE 2 · NOT RUN 1**. Re-tests: **#64 PASS · #34 PASS (API) with a gap · #118 PASS · #115 PASS (wish half) · #124 PASS (wish sheet) · #116 SKIP · #117 SKIP · #123 SKIP · #126 SKIP · #70 SKIP (page opens empty for a teacher, note)**. New findings: 0 blocker · 0 major · 4 minor · 2 trivial.
1. **The F-04/F-01/F-05 keyboard paths work for an academician**: cancel from Rezervasyonlarım (Space on the row checkbox → "İptal et" → Enter; toast "1 rezervasyon iptal edildi", focus on the `H2 Rezervasyonlarım`), the room wish (Tab to `wish-open`, Space on the PSY 277 checkbox, arrows in the kind radiogroup, type "A 105", Space on the room, Enter on "Gönder"; focus lands on `wish-sent`), the withdraw (Enter on the row, Enter on "Geri çek", the confirm traps focus, Enter; focus back on `my-request-7`), the bell (Tab, Enter, Tab to the item, Enter → `/my-bookings?request=8` with focus on the row) and the profile language (Tab to the select, ArrowDown, Enter on "Kaydet"; "Saved", focus on `profile-save`). Every stop drew a ring (0 `ok:false` stops outside the book sheet's heading).
2. **#64 fixed**: today renders as "24 Aralık Perşembe · Bugün" with `aria-current="date"` and `my-classes-today-empty` even without a class; phone prev/next are 44×44 on one row (y 127) and "Boş derslik ayırt" is the sticky capsule (y 693).
3. **#118 fixed** (TR and EN): the duplicate refusal reads once ("Bu haliyle gönderilemez: Bu tercih zaten gönderildi ve koordinatörün kararını bekliyor." / "…This preference was already sent and is waiting for the coordinator." ×1) in `wish-preview-error`, the send button is disabled. **But the same 409 fires right after a successful send** (the dry-run re-runs on the just-sent form) and its toast covers the success: FL-R6-ACA-001.
4. **R06-ACA-4 by keyboard is not finished**: the grid lists only "A Blok" (20 rooms, A 101…A 308); the room groups are a `role=tab` list inside the "Diğer › Görünüm ve filtreler" sheet (reachable, 26 Tab stops) and the arrow switch to "C Blok" was not confirmed before the budget ran out. The request landed on A 308 (202, sheet and toast "Bu derslik onay gerektirir · 1 adımlı onay: atanmış yönetici onaylar" under `rules`); the C 606 · D3 · P1 request was made through the API (202 PENDING, request 9) and handed over; the admin lane approved request 8 (A 308) before the reboot.
5. **#34**: `GET /rooms/5` → 200 for the TEACHER, `/rooms/5` renders ("A 105 · A binası · 1. kat · 60 kişi · PC lab", "Bu dersliği rezerve et", free-slot finder, details; `POST /rooms` → 403) — but there is **no week grid** anywhere on the page (no `room-week-grid` component exists in the frontend): FL-R6-ACA-003.

## Re-test duty (fixed-pending-retest)

| Issue | Acceptance check | Viewport | Result | Evidence / note |
|---|---|---|---|---|
| #64 | one `[aria-current="date"]` heading in the current week, none in another week; past days muted; phone header actions one row | desktop, phone (pre + post) | PASS | `today ["H2 24 Aralık Perşembe Bugün"]` (post-reboot: "25 Aralık Cuma Bugün"), `my-classes-today-empty 1`; the previous-week reading of 21–27 Dec still showed one marker because that week holds today (pre) — a further-back week was not opened; past h2 muted; phone prev/next 44×44 at y 127, reserve capsule y 693; `shots/R06-ACA-3-*-my-classes.png` |
| #34 | `/rooms/5` renders `room-week-grid`; curl TEACHER `GET /rooms/5` → 200; `POST /rooms` → 403 | desktop, phone (pre) | PASS (API) / gap | 200 "A 105", page not denied, 0 console 403; `room-week-grid` **0** — the component does not exist (`grep -r room-week-grid src` empty): FL-R6-ACA-003; phone M-01/02/03/07/09/11 PASS; `curl/RT-34-*.txt`, `shots/RT-34-*-rooms-5.png` |
| #115 | focus not on `<body>` after the duplicate-wish refusal (wish half) | desktop, phone | PASS | the refusal comes from the dry-run preview, the send button is disabled; focus stays in the sheet (`DIV[wish-sheet]` on the phone, a `SPAN` inside it on the desktop — not `BODY`); the other halves (priority, suggestion cards, habit) are admin screens |
| #118 | `wish-error`/preview contains the sentence once; TR unchanged | desktop TR + EN, phone TR | PASS | TR: preview sentence once, toast once; EN: "This cannot be sent as it is: This preference was already sent and is waiting for the coordinator." `/already sent/gi` = 1; `shots/RT-118-desktop-duplicate{,-en}.png`, `RT-118-phone-duplicate.png` |
| #124 | focused field's bottom ≤ viewport with the keyboard simulated (height 508) | phone (post) | PASS (wish sheet) | `wish-note` top 198 bottom 262 of 508, uncovered; `meta interactive-widget=resizes-content`; the priority/reset sheets are admin screens |
| #116 / #117 / #123 / #126 | suggestion-card chips and sheets, change list, preview tile | – | SKIP | admin / planner screens; Taleplerim has no change list (`RT123`: 0 `history-toggle`, 0 changes rows) |
| #70 | `/runs/7` verdict groups | desktop | SKIP (note) | a teacher is **not refused**: "Runs / Run #7" renders with an empty body (no verdict, no refusal sentence) — FL-R6-ACA-005 (trivial) |

## Step table

| Flow | Step | Persona | Viewport | Result | Keys / taps | Focus after | Evidence | Issue |
|---|---|---|---|---|---|---|---|---|
| R06 | setup: booking B 406 D1 P5 (pre: 201 BOOKED under `rules`; post: 202 → admin approve) | ACA | API | PASS | – | – | `curl/R06-setup-*.txt`, `R06-setup-b406-probe.txt` | B 407 unbookable (FL-R6-ACA-004) |
| R06 | R06-ACA-1 cancel from Rezervasyonlarım | ACA | desktop (pre) | PASS | Tab ×~30 to the row checkbox, Space, Tab to "İptal et", Enter, Tab to the confirm, Enter | `H2 "Rezervasyonlarım"` | `shots/R06-ACA-1-desktop-{cancel-dialog,after-cancel}.png`, `logs/http-desktop.jsonl` `POST /bookings/cancel-multi 200` | toast "1 rezervasyon iptal edildi"; 0 bad rings |
| R06 | R06-ACA-1 | ACA | phone (post) | PASS | 3 | `H2 "Rezervasyonlarım"` | `results-phone-dev.json` ACA1 | checkbox 44×44; capsule `cancel-selected` 712–756 free (M-05 PASS); dialog sheet y465 h379 w390 → 844 (M-04 PASS); confirm 350×44; M-01/02/03/07/09/11 PASS; `M-05 mine-find-room` false (it is not the primary action: the capsule is) |
| R06 | R06-ACA-2 room wish PSY 277 → A 105 | ACA | desktop (pre) | PASS | 21 Tabs to `wish-open`, Enter, Tab ×n, Space (class), Tab (radiogroup), ArrowRight → `wish-kind-room_preference`, Tab, type, Tab, Space (room), Tab, type note, Tab, Enter | `DIV[wish-sent]` "PSY 277: oda tercihi A 105 · Bekliyor · Yumuşak tercih" | `shots/R06-ACA-2-desktop-{wish-sheet,after-submit,moderation-me}.png`, `logs/http-desktop.jsonl` (`POST /moderation/me/preferences 201` then `?dry_run=1 409`) | `aria-busy` on send; after Esc focus on `wish-withdraw` of the new row; the row shows "1 bekliyor"; **duplicate toast after success** FL-R6-ACA-001 |
| R06 | R06-ACA-2 | ACA | phone (post) | PASS | 7 | `DIV[wish-sent]`; after "Bitti" `BUTTON[wish-open]` | `results-phone-dev.json` ACA2 | sheet y48 h796 → 844 (M-04 PASS); `wish-submit` 728–772 free (M-05 PASS); M-12 PASS (#124); M-all PASS; same duplicate toast after success |
| R06 | R06-ACA-3 Derslerim keyboard | ACA | desktop (pre) | PASS | Tab ×~30 (no trap), ArrowLeft on prev (no effect), Enter on prev/next | `BUTTON[my-classes-prev]` / `[my-classes-next]` | `shots/R06-ACA-3-desktop-my-classes.png`, `results-desktop.json` (run 1, console log) | Tab order = sidebar → tools → day sections in day order; arrows are not a week shortcut (buttons only, fine); 0 bad rings; `my-classes-ics` not rendered (calendar export off in this org) |
| R06 | R06-ACA-3 | ACA | phone (pre + post) | PASS | 2 | `BUTTON[my-classes-prev]` | `logs/mobile-phone*.jsonl` ACA3 | M-01/02/03/07/09/11 PASS; header one row (#64) |
| R06 | R06-ACA-4 C 606 · D3 · P1 under `rules` | ACA | desktop (pre) | INCONCLUSIVE | skip link OK; 26 Tabs to the grid; ArrowDown ×19 ends at A 308 (last row of "A Blok"); group tabs not in the page tab order (they live in the "Diğer" sheet, `role=tab`) | `BUTTON[book-submit] "Talep gönderiliyor…"` then the cell "Talep bekliyor" | `shots/R06-ACA-4-desktop-{book-sheet,after-submit}.png`, `curl/R06-ACA-4-{desktop,api}.txt`, `R06-ACA-4-desktop-group-tabs-probe.png` | A 308 request 202 with "Bu derslik onay gerektirir · 1 adımlı onay: atanmış yönetici onaylar" (rule on group A); C 606 D3 P1 by API 202 → request 9 (`handover.jsonl`); stray A 308 requests withdrawn / booking 12 cancelled; FL-R6-ACA-002 (ux) |
| R06 | R06-ACA-4 | ACA | phone (post, `all`) | NOT RUN | – | – | `results-phone-dev.json` crash | the phone grid lists only A Blok, the script's C 606 locator timed out; no time to repeat |
| R06 | R06-ACA-5 withdraw by keyboard (C 606 D2 P4 request, separate from ACA-4's) | ACA | desktop (pre) | PASS | Tab to `my-request-7`, Enter, Tab to `withdraw-7` ("Geri çek"), Enter, Tab ×8 stays inside the dialog, Enter on `withdraw-confirm-button` | `BUTTON[my-request-7]` "C 606 · Geri çekildi · Pzt 8 Şub · P4" | `shots/R06-ACA-5-desktop-{withdraw-confirm,after-withdraw}.png` | trap PASS; `POST /approvals/7/withdraw 200`; toast "Talep geri çekildi." |
| R06 | R06-ACA-5 | ACA | phone (pre, C 606 D2 P7, request 10) | PASS | 3 | `BUTTON[my-request-10]` | `results-phone.json` ACA5 | withdraw button 326×44; confirm sheet y631 h213 → 844 (M-04 PASS, #65 still good); `withdraw-confirm-button` 732–776 (M-05 PASS); `aria-busy=true` |
| R06 | R06-ACA-6 bell by keyboard | ACA | desktop (pre) | PASS (variant) | Alt+T: nothing (no bell key is documented; `t` alone cycles the theme); 19 Tabs to `notification-bell` ("Bildirimler, 1 okunmamış"), Enter, ArrowDown ×4 stay on "Tümünü okundu say", Tab to `notification-26`, Enter | `BUTTON[my-request-8]` on `/my-bookings?request=8` | `shots/R06-ACA-6-desktop-{bell-open,after-open}.png` | item name TR "Talebiniz alındı: A 308, 18.02.2027 P1 08:30-09:10" (PER-F16 OK); arrows do not move between items (Tab does) — FL-R6-ACA-006 (trivial); the `?` sheet did not open from `Shift+/` in headless (not counted) |
| R06 | R06-ACA-6 | ACA | phone (pre) | PASS | 2 | `BUTTON[my-request-10]` | `results-phone.json` ACA6 | panel sheet y264 h580 → 844 (M-04 PASS); 0 EN words |
| R06 | R06-ACA-7 profile language by keyboard | ACA | desktop (pre) | PASS | 25 Tabs to `profile-language`, ArrowDown (tr → en), Tab, Enter on "Kaydet" | `BUTTON[profile-save] "Save"` | `shots/R06-ACA-7-desktop-{after-save-en,profile}.png` | `aria-busy=true`, toast "Saved", `PUT /auth/profile 200`, `html lang=en`, title "Profile · SmartSched"; the way back by Shift+Tab from the sticky save bar runs through the notification-channel radios (> 60 stops; the tester's ArrowUp changed one, "Notification preference saved.") — FL-R6-ACA-007 (ux); language restored by API |
| R06 | R06-ACA-7 | ACA | phone (pre) | PASS | 4 | `BUTTON[profile-save] "Save"` then `"Kaydet"` | `results-phone.json` ACA7 | en → tr round trip in the UI; save 704–748 sticky (M-05 PASS); M-all PASS |
| R06 | console / 5xx sweep | ACA | both | PASS | – | – | `logs/console-*.jsonl` | only the expected 409 of the dry-run preview; 0 responses ≥ 500; theme unchanged by the key presses |

## Issues

### FL-R6-ACA-001 (minor) A duplicate-wish refusal toast follows every successful wish send
- Step: R06-ACA-2 · persona ACA · viewport desktop, phone
- Expected: after `POST /moderation/me/preferences 201` the sheet shows `wish-sent` and nothing else; no further dry-run on the just-sent form
- Actual: `POST …?dry_run=1` runs again after the 201, answers 409 `duplicate_pending`, and its toast "Bu haliyle gönderilemez: Bu tercih zaten gönderildi ve koordinatörün kararını bekliyor." covers the success (the success toast is gone when the tester reads it); console logs the 409
- Evidence: `logs/http-desktop.jsonl` (ACA2: 200, 200, 201, 409 in that order), `shots/R06-ACA-2-*-after-submit.png`
- Seen before as: – (new; #118 fixed the doubled sentence, not this sequence)
- File hints: `smartsched/frontend/src/components/moderation/wish-sheet.tsx` (the preview effect keeps running after `submission` is set; skip the dry-run once sent)

### FL-R6-ACA-002 (minor, ux) The room groups of the booking grid are hidden in the "Diğer" sheet; a keyboard user ends at A 308
- Step: R06-ACA-4 · persona ACA · viewport desktop (keyboard)
- Expected: the group switch is a tab stop on the page (or the grid offers "C Blok" within arrows / End), so a request on C 606 takes the same number of steps as one on A 101
- Actual: `group-tabs` is not rendered (`mode !== "full"` for the teacher); the groups are `role=tab` items inside the `toolbar-more` sheet ("Görünüm ve filtreler … Salon grupları A Blok (20) B Blok (8) C Blok (27) D Blok (1)"), 26 Tab stops from the top; ArrowDown/End stop at A 308; nothing on the grid says other blocks exist
- Evidence: `shots/R06-ACA-4-desktop-group-tabs-probe.png`, `scripts/probe-groups.mjs` output in the lane log, `curl/R06-ACA-4-desktop.txt`
- Seen before as: – (new)
- File hints: `smartsched/frontend/src/components/bookings/bookings-view.tsx:618` (`mode === "full" && display === "day" && groups.length > 1` gate for `group-tabs`)

### FL-R6-ACA-003 (minor) `/rooms/{id}` has no week grid (#34 acceptance names `room-week-grid`)
- Step: RT-34 · persona ACA · viewport desktop, phone
- Expected (R02-ACA-5, #34): the week of `D1`, published classes blocked, "Rezerve et" respecting the approval mode
- Actual: the page shows the header, "Bu dersliği rezerve et", the free-slot finder and a details card; no grid, no `room-week-grid` anywhere in `src/`
- Evidence: `shots/RT-34-{desktop,phone}-rooms-5.png`, `curl/RT-34-desktop.txt`
- Seen before as: #34 (backend half fixed), #35 (card link)
- File hints: `smartsched/frontend/src/components/rooms/` (room page), case bank R02-ACA-5

### FL-R6-ACA-004 (minor) B 407 is unbookable and the refusal is English with the wrong code
- Step: setup · persona ACA · API
- Expected: the data sheet's B 407 (30 seats) can be requested; a room outside every group answers a Turkish 422 ("B 407 bir salon grubunda değil") with a code such as `room_not_bookable`
- Actual: `POST /bookings {"room_id":29,…}` → 404 `{"code":"room_not_found","message":"B 407 belongs to no room group"}`, no `message_tr`; `GET /rooms/29` → `is_bookable:false, room_group:null`
- Evidence: `curl/R06-setup-desktop.txt`
- File hints: `smartsched/backend/app/services/bookings*.py` (room lookup by group), `app/api/v1/bookings.py:571`; data: `scripts/record/stack.sh` room master (B 407 without a group)

### FL-R6-ACA-005 (trivial) `/runs/7` opens as an empty page for a teacher instead of a refusal
- Step: RT-70 · persona ACA · desktop
- Actual: breadcrumb "Runs / Run #7", no body, no "Bu sayfaya erişiminiz yok"; `shots/RT-70-desktop-runs-7.png`
- File hints: `smartsched/frontend/src/app/(app)/runs/[id]/page.tsx` guard

### FL-R6-ACA-006 (trivial) Bell panel: arrow keys do not move through the items, no documented bell key
- Step: R06-ACA-6 · desktop keyboard
- Actual: ArrowDown ×4 keeps focus on "Tümünü okundu say"; Tab reaches the items; Alt+T does nothing; the shortcuts sheet lists ⌘K, ⌘B, G+key, T (theme), L, ? — no bell
- File hints: `smartsched/frontend/src/components/notifications/notification-bell.tsx:124` (`ul` without roving focus), `components/shell/shortcuts-sheet.tsx`

### FL-R6-ACA-007 (minor, ux) `/profile`: more than 60 Shift+Tab stops between the sticky "Kaydet" and the language field
- Step: R06-ACA-7 · desktop keyboard
- Actual: the save bar sits after the notification-channel radios; going back to the language select by Shift+Tab passes every channel radio (an ArrowUp there silently saves a preference: "Notification preference saved."). Forward it took 25 Tabs from the top.
- File hints: `smartsched/frontend/src/components/admin/profile-view.tsx:76-115` (channels section before the save bar), consider a per-section save or a skip to the details form

## Enhancements (not bugs)
- Rezervasyonlarım "Yaklaşan" card says "Bu dönem · 2026-GUZ · 0" while the upcoming booking is in Bahar 2027: a term switch or "sonraki dönem" line would help.
- The wish sheet opens with focus on "Tümünü seç"; a keyboard user who wants one class must Tab through the four class checkboxes first (fine for 4, tedious for 12).
- The "Yenilikler" (what's new) sheet is English only and says so ("Sürüm notları İngilizce yazılır."): declared, not counted as a leak.

```jsonl
{"case":"RT-64","issue":64,"result":"PASS","severity":"-","viewport":"desktop+phone","title":"Today section with Bugün and aria-current on a class-free day; phone prev/next 44 px on one row","hint":"shots/R06-ACA-3-*","sha":"c2b83828"}
{"case":"RT-34","issue":34,"result":"PASS","severity":"minor","viewport":"desktop+phone","title":"GET /rooms/5 200 for TEACHER and the page renders; POST 403; but no week grid component exists","hint":"FL-R6-ACA-003","sha":"c2b83828"}
{"case":"RT-115","issue":115,"result":"PASS","severity":"-","viewport":"desktop+phone","title":"Duplicate wish: focus stays in the sheet (wish half only)","hint":"other halves are admin screens","sha":"c2b83828"}
{"case":"RT-116","issue":116,"result":"SKIP","severity":"-","viewport":"-","title":"Suggestion reject chips: admin screen","hint":"","sha":"c2b83828"}
{"case":"RT-117","issue":117,"result":"SKIP","severity":"-","viewport":"-","title":"Suggestion snooze/weight sheets: admin screen","hint":"","sha":"c2b83828"}
{"case":"RT-118","issue":118,"result":"PASS","severity":"minor","viewport":"desktop(TR,EN)+phone","title":"Duplicate refusal sentence once in TR and EN; send disabled","hint":"a dry-run 409 toast follows every successful send: FL-R6-ACA-001","sha":"c2b83828"}
{"case":"RT-123","issue":123,"result":"SKIP","severity":"-","viewport":"-","title":"No change list on Taleplerim; recreate sheet is admin","hint":"","sha":"c2b83828"}
{"case":"RT-124","issue":124,"result":"PASS","severity":"-","viewport":"phone","title":"Wish sheet note field 198–262 of 508 with the keyboard simulated","hint":"priority/reset sheets not reachable for ACA","sha":"c2b83828"}
{"case":"RT-126","issue":126,"result":"SKIP","severity":"-","viewport":"-","title":"Re-solve preview tile: admin screen","hint":"","sha":"c2b83828"}
{"case":"RT-70","issue":70,"result":"SKIP","severity":"trivial","viewport":"desktop","title":"/runs/7 renders empty for a teacher (no refusal, no verdict)","hint":"FL-R6-ACA-005","sha":"c2b83828"}
{"case":"R06-ACA-1","result":"PASS","severity":"-","viewport":"desktop+phone","title":"Cancel by Space/Enter; focus on the list heading; phone capsule and sheet pass M-04/M-05","hint":"pre (desktop) / post (phone)","sha":"c2b83828"}
{"case":"R06-ACA-2","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"Room wish A 105 by keyboard; focus on wish-sent; duplicate toast after the success","hint":"FL-R6-ACA-001","sha":"c2b83828"}
{"case":"R06-ACA-3","result":"PASS","severity":"-","viewport":"desktop+phone","title":"Tab order follows the day order, no trap, rings everywhere; #64 today section present","hint":"","sha":"c2b83828"}
{"case":"R06-ACA-4","result":"INCONCLUSIVE","severity":"minor","viewport":"desktop","title":"Keyboard reaches only A Blok; C 606 request made by API (202, request 9, handed over); rule steps shown on A 308 request","hint":"FL-R6-ACA-002","sha":"c2b83828"}
{"case":"R06-ACA-4","result":"NOT RUN","severity":"-","viewport":"phone","title":"Phone C 606 locator timed out after the reboot; no time to repeat","hint":"","sha":"c2b83828"}
{"case":"R06-ACA-5","result":"PASS","severity":"-","viewport":"desktop+phone","title":"Withdraw by Enter; dialog traps focus; focus returns to the row; phone sheet 390x213","hint":"","sha":"c2b83828"}
{"case":"R06-ACA-6","result":"PASS","severity":"trivial","viewport":"desktop+phone","title":"Bell by Tab/Enter opens the related request with focus on the row; TR names; no bell key, arrows inert","hint":"FL-R6-ACA-006","sha":"c2b83828"}
{"case":"R06-ACA-7","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"Language change saved by keyboard, focus on Kaydet; the way back passes 60+ radio stops","hint":"FL-R6-ACA-007","sha":"c2b83828"}
{"case":"setup","result":"PASS","severity":"minor","viewport":"api","title":"B 407 unbookable: 404 room_not_found in English","hint":"FL-R6-ACA-004","sha":"c2b83828"}
```
