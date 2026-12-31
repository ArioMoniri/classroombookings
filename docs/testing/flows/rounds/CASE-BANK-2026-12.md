# Case bank for the December 2026 persona rounds (R01–R20)

Written by the test planner · 2026-12-23 · for the three persona testers of the finish loop (naive user, academician, admin) and the orchestrator that assigns rounds.
Purpose: twenty rounds, three testers each, **different cases every round**, and by R20 every row of `docs/features.yml` and every route of the frontend has been exercised at least once. The flow files F-01…F-13 stay the source of the exact step expectations; this bank says **which** steps, with **which data**, under **which conditions**, in which round.

How to read a case: `R07-ACA-3` = round 7, academician, case 3. Columns: the flow/step or route · the scenario with the data to use · the expected result · what to check on the phone screens (MOBILE.md ids; `M-all` = the M-01…M-14 battery once per screen visited, as README §3 already demands). A tester reports every case as one row (README §6; `step` = the case id) and files findings as `FL-<flow>-<nnn>` or, for a route without a flow, `FL-RT-<nnn>`. Issues that are **already open** (§0.5) are re-checked and reported as `reopened`/`verified`, never as new.

---

## 0. Rules of a round

### 0.1 Stack, snapshot, accounts

- Frozen snapshot of the pushed `origin/claude/gracious-cerf-w1598m` HEAD, one worktree per tester, one isolated stack per tester, as README §4.1–4.2 (ports per persona row; `+100` for re-tests). The SHA goes into the report header. Never the shared working tree.
- Accounts (README §2): **USR** = `personel.test@smartsched.local` (TEACHER, "P. T."; the naive, non-technical staff member who clicks whatever looks right and never reads a tooltip), **ACA** = `akademisyen.test@smartsched.local` (TEACHER linked to the PSY 278 / PSY 277 instructor, "A. T."), **ADM** = `admin@smartsched.local` (planning officer and system administrator, approver for every room). Helpers: `planner.test` (PLANNER), `limited.admin` (made in F-11 S03), `viewer.test` (VIEWER, F-05 precondition 3).
- Seed (README §4.4) applied, names masked (`kvkk_mask.py --verify` → `left 0`) before the first screenshot. KVKK rules of README §7 apply to every case: initials only, neutral notes ("Telafi dersi", "Bölüm toplantısı"), no tokens in reports.
- `approval_mode` is **`all`** unless the case says `rules` (`PUT /org/settings`). Restore the snapshot before each flow (README §4.2) and re-apply the mode.

### 0.2 Viewports, language, theme, motion, input

| Condition | Rounds | How |
|---|---|---|
| desktop 1440×900 + phone 390×844 | **every round** | README §3 contexts; `touch.mjs` on the phone, `assertTouch` before each M-02/M-03/M-05 reading |
| tablet 768×1024 added | R04, R08, R12, R16, R20 | the tablet runs the persona's cases 1–4 plus `M-all` on their screens |
| interface language | TR by default; **EN** in R05, R10, R15, R20 | `PUT /auth/profile {"language":"en"}` for the persona before the round; the EN rounds also check that no Turkish leaks (F-13 Part A mirrored) |
| dark theme | R03, R08, R13, R18 | Ayarlar › Görünüm → "Koyu" for the persona (F-13 Part B method); contrast of toasts, sheets, chips and focus rings is a finding |
| reduced motion (+ reduced transparency) | R07, R14 | `page.emulateMedia({ reducedMotion: "reduce" })` and the OS switch in Görünüm; F-13 Part B expectations: no transform animation over 0 ms, sheets still open |
| keyboard only | R06, R12, R19 | no `click`/`tap` on desktop; Tab/Shift+Tab/Enter/Space/Esc/arrows only (F-13 Part C); the phone still taps |
| 200 % zoom | the cases that say so | `page.setViewportSize({width:720,height:450})` with `deviceScaleFactor:2` on desktop, or CSS `zoom` is **not** accepted; reflow without horizontal scroll (WCAG 1.4.10, FIX-B F-MA-1) |
| slow network | the cases that say so | `page.route("**/api/v1/**", r => setTimeout(() => r.continue(), 2500))`; the gerund busy label and `aria-busy` of README §4.7 must show |
| AI | every round | steps that need a model key are `SKIP "no AI key"` **unless the orchestrator's round brief says the offline adapter is on**; then the AI cases of R10 run and their results count |

### 0.3 Dates and the term clock

Dates are computed per run with README §4.3 (`TODAY`, `D1` Thursday ≥ 3 days ahead, `D2` Monday after, `D3 = D1+14`, `D4 = D1+21`, `D5 = D1+28`, `D6 = D1+35`; never 29 Oct). The seeded term is Güz 2026-27 (21 Sep–27 Dec 2026, 14 weeks, 18 periods, holiday Thu 29 Oct "Cumhuriyet Bayramı"). **Since the stack clock is past 2026-12-10, the Güz term is too short for anything beyond `D1`:**

- the orchestrator creates `2027-BAHAR` (F-07 precondition 1, but `"is_active": true`, 1 Feb–14 May 2027, 14 weeks) on every stack **before** the round, adds one holiday in it (`/admin/holidays`: 23 Nisan 2027 "Ulusal Egemenlik ve Çocuk Bayramı", one day) and notes it in the round brief; booking cases then use `D1…D6` **inside that term** (first Thursday ≥ 2027-02-04). The rounds call this term **`BT`** (booking term). Everything else (published board, Taleplerim history, moderation, learning, heatmaps, exam data) stays on the seeded `2026-GUZ` / `2026-BAHAR` / `2026-FINAL` runs and is read through explicit dates (`?date=2026-11-12`), which the UI must show as **past** (U-04).
- If the orchestrator did not create `BT`, every case whose date falls outside a term is reported `BLOCKED (term ends)` as README §4.3 allows. Do not invent a different date to make it pass.
- The Final exam data (`2026-FINAL`, exams 13 May–early June 2026, e.g. BME419 2026-05-13 13:00) is read only; its cases say so.

### 0.4 Data sheet (codes only, never a person's name)

| Thing | Value | Where it comes from |
|---|---|---|
| Rooms | **A 105** (60 seats, PC tag) · **A 202** (series room, ≥ 40 seats, A block) · **A 204** (BME 102 §1 home) · **A 206** (PHAR 240 list room) · **A 207** and **C 606** (approval rooms, 30 seats) · **B 201** (30 seats) · **B 406**, **B 407** (30 seats) · **D 107** · **Z 999** (created in F-11 S05 / M-46) | room master, F-03, F-09, persona reports |
| Courses | **PSY 278** (Bahar, ACA's class) / **PSY 277** (Güz, ACA's class) · **PHAR 240 §1** (Mon P1–P3, 80 students) · **ING 302** (102 students) · **MBG 534 + MBG 014** (joint, F-07 S10) · **BME 102 §1** (joint lecture, two programmes, Tue 13:30–15:50, 150 + 25 students, A 204, Bahar) · **HEM 236**, **MAT 112 §1** (planner-locked double booking), **MBG 034** (80 students locked into 30 seats), **NUT 121** (planner-locked, published), **SYB 111**, **BCT 128**, **HEM 242** | fixtures, F-05/F-06/F-09, round 3 |
| Exams | **PTL252**, **MBG224** (room hints), **NUT401–NUT404** (oral exams, "dersliğin büyük olmasına gerek yok"), **BME419** (2026-05-13 13:00), **SYS018** | 2026-FINAL list, A-08/A-09 |
| Programmes | Hemşirelik, Hemşirelik (İngilizce) (F-09 nursing rule) · Bilgisayar Mühendisliği (İngilizce), Biyomedikal Mühendisliği (İngilizce) (BME 102) | fixtures |
| Runs | `B0` published Bahar term run, `G0` published Güz term run, the week-3 runs, the imported boards (`rec.board`) | README §4.2 |
| Files | Job A/B/C of F-08 (`bahar_derslik_planlama_listesi_v5.xlsx`, `bahar_requests_en.csv`, `bahar_listesi_noktali_virgul.csv`, `taranmis_sinav_programi.pdf`); `/import` kinds: planning list, exam list, weekly grid, room master CSV, CRBS dump | F-08, stack.sh |
| Typed text | notes "Telafi dersi", "Bölüm toplantısı", "Ders tekrarı"; long text = 600 characters of "Lorem…" in Turkish letters (ğüşıöç) and one emoji; wrong text = "DROP TABLE bookings;--", "<b>x</b>", "{{7*7}}" | README §7 |

### 0.5 Known-open items (re-check, do not re-report as new)

From docs/ROADMAP.md `- [ ]` lines in "Flow loop tickets", "FIX-B", "FIX-C" and the deferred lines, plus round-4 persona items left open. Cite the id in the Issue cell with `reopened`/`verified`.

| Id | What | Where it is re-checked |
|---|---|---|
| T-R1-13 / T-R2-13 | a two-period request shows as two rows, two conflicts, one-period heading (Taleplerim "Yaklaşan", approvals drawer) | R01-ACA-3, R13-ACA-2 |
| T-R2-25 | moderation console polish: silent empty search under "Karşılanmayan", "PSY 277Teori" as one word, planner can set a person priority, focus lost after saving a priority | R05-ADM-2/5, R19-ADM-4 |
| F-MB-1 | CLS at 390: `/admin` 0.43, `/dashboard` 0.48, `/settings?tab=integrations` 0.41, `/exams/invigilation` 0.12 (M-15) | R04-ADM-7, R07-ADM-1, R08-ADM-5, R16-ADM-1 |
| F-RF2-1 | `/settings?tab=general` M-05 (dirty-card capsule) | R11-ADM-6 |
| F-RF2-2 | intermittent React #418 on `/my-bookings?series=1` | R02-USR-6, R18-USR-2 |
| F-MA-1 / F-MB-3 | reflow at 200 % (find-room fieldsets) | R03-USR-6, R16-USR-3 |
| F-MA-2 | tab labels clipped at 320/390 | every phone `M-09` row; R16-USR-7 |
| F-MB-2 | time-grid column tag 10 px at 768 | R04 tablet, R16 tablet |
| RF-M #5 | phone lens menu stays open after "Ay" | R01-USR-7, R18-USR-5 |
| AUX-10 | long animation frames while typing on `/login` | R12-USR-1 (M-14 note) |
| F-CH-1…4 | chart bundle size, keyboard scrub tooltip at 390, axis labels 10 px, AI usage "Diğer" | R07-ADM-2/3, R10-ADM-4 |
| F-WG-1 | welcome re-show after a text edit without "Güncellendi" | R10-ADM-6 |
| F-VO-1…3, VO-06…08 | voice UI: no mic UI shipped → `SKIP` unless the round brief says the voice mount exists | R10-ADM-7 |
| HB-23c | helper sheet drop target, `/import`, `/onboarding` empty states | R10-USR-4, R10-ADM-5 |
| CAL-11 / CAL-12 | CalDAV push (deferred), "Takvime ekle" in the publish digest | R08-ACA-6 (expect absent, not a finding) |
| PER-F07 (part) | admin IA still overwhelming: duplicate sections, sidebar groups | R11-ADM-1 counts the entries |
| PER-F09 | "my classes this week" for an academician — `/my-classes` now exists: verify | R01-ACA-1, R08-ACA-1 |
| PER-F05 (part) | importer warnings still partly English (codes + `message_tr`) | R04-ADM-3 |
| Calendar follow-up | "Move together" for joint lectures (BME 102 §1) | R13-ADM-3, R14-ADM-6 |
| WG-04…08 | ROADMAP lists the welcome frontend tickets open while `/admin/welcome` and the tour exist: report what is there | R10-USR-1, R10-ACA-1, R10-ADM-6 |
| AS-12 / AS-14 / AS-15 | exam-vs-plan advisor, weight learning, season UI in `/admin/weeks` | R07-ADM-6, R11-ADM-7 |
| Owner decisions pending | R1-M-07 KVKK AI default; locked-class move semantics | R09-ADM-3 (read only) |

### 0.6 Round plan

| Round | Theme | Conditions | Flows / routes in focus |
|---|---|---|---|
| R01 | core: reserve, approve, my bookings | TR, light | F-01, F-02 S12, F-04 S03, `/reserve`, `/my-classes` |
| R02 | core: find room, recurring, cancel scope | TR, light | F-02, F-03, F-04 S10 |
| R03 | core: timetable, studio, publish | **dark** | F-09, F-10, `/runs`, `/classes` |
| R04 | core: import, intake, exports; first tablet | TR, **tablet** | F-08, `/import`, F-10 S09, `/runs/compare` |
| R05 | deep: moderation, learning, catalog | **EN** | F-05, F-06, `/admin/catalog/*` |
| R06 | deep: programme wizard, intake memory, approval rules | **keyboard only** | F-07, F-08 S10–S14, F-11 S07–S08 |
| R07 | deep: invigilation, analytics, exports | **reduced motion** | `/exams/*`, `/analytics/*`, `/runs/compare`, every export |
| R08 | deep: calendar sync, notifications, profile, 2FA, sessions; tablet | **dark**, **tablet** | F-04, `/profile` security, `/admin/sessions`, bell |
| R09 | deep: KVKK screens, public pages, audit | TR | `/admin/kvkk`, `/public/*`, `/admin/audit`, F-06 S13 |
| R10 | deep: helper (guide mode), chat, AI admin, welcome guide | **EN** | helper sheet, `/admin/ai`, `/ai/faculty`, `/admin/welcome`, `/welcome` |
| R11 | deep: admin setup, policies, calendars, integrations, e-mail, IdP | TR | F-11, `/admin/booking-rules`, `/admin/holidays`, `/admin/weeks`, `/admin/schedules`, `/admin/integrations`, `/admin/email`, `/admin/authentication` |
| R12 | deep: sign-in, sessions, SSO, language, motion; tablet | **keyboard only**, **tablet** | F-12, F-13 |
| R13 | mix: cross-persona handovers, joint lectures | **dark** | F-01 chains, BME 102, F-05 S13 |
| R14 | mix: exam capacity, slow network | **reduced motion** | `/classes?kind=exams`, `/admin/booking-rules` exam rooms, every primary action under 2.5 s delay |
| R15 | mix: holidays, closed days, two tabs, expiry | **EN** | F-02 S03, F-03 S09, `/admin/holidays`, TTL stack |
| R16 | regression of R01–R04 in random order, 200 % zoom; tablet | TR, **tablet** | F-01…F-04, F-09, F-10 |
| R17 | adversarial inputs, double submit, URL permission refusals | TR | every form; `/admin/*`, `/generate`, `/moderation/learning` as the wrong persona |
| R18 | reload mid-flow and the back button everywhere | **dark** | every multi-step sheet and wizard |
| R19 | keyboard regression of F-01…F-04 plus admin screens | **keyboard only** | F-13 Part C, `/admin/users`, `/admin/rooms`, `/approvals` |
| R20 | release candidate sweep; tablet | **EN**, **tablet** | flow acceptance blocks of F-01…F-13, MOBILE §3 route matrix, §0.5 list |

Case counts: USR 7 per round (140), ACA 7 per round (140), ADM 8 per round (160) = 440 cases.

---

## R01 · core: reserve, approve, my bookings (TR, light, desktop + phone)

Precondition: `approval_mode=all`; `BT` exists (§0.3); SMTP sink running.

### R01 · USR (naive user, `personel.test`)

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R01-USR-1 | F-12 S03, landing | Logs in, does nothing else; reads the first screen aloud: "what can I do here?" | Lands on `/bookings` (Rezervasyonlar) for `TODAY`; a free slot is visibly tappable; no English word; no console error | `M-all@/bookings`, M-08 slot list, M-09 tab bar labels |
| R01-USR-2 | F-01 S02–S03 | Taps the first free-looking cell of **A 202** on `D1`, period P5, types "Bölüm toplantısı", presses the big button | Sheet says the slot **needs approval** ("Talep et", not "Rezerve et"); 202 + toast "talebiniz gönderildi"; focus not on `<body>` | M-04 bottom sheet, M-05 `book-submit` in thumb reach, M-12 keyboard does not cover the note |
| R01-USR-3 | F-01 S04 | Repeats the same request on the same slot straight away (double submit by impatience: two taps on the button) | Second request refused as a duplicate (`book-duplicate-link` to the existing one); exactly **one** request in `/my-bookings` | M-02 on the duplicate link |
| R01-USR-4 | F-01 S05, `/my-bookings` | Opens Rezervasyonlarım from the tab bar; looks for the request just made | Request listed as **Bekliyor** with the reason "onay bekliyor", the date `D1` and P5; no second row (T-R1-13 re-check) | M-07 cards, `M-all@/my-bookings` |
| R01-USR-5 | `/reserve` (quick reservation) | Taps "Hızlı rezervasyon": day chip "Yarın", slot P7, "20+ kişi", no feature, "Rezerve et" | ≤ 5 taps to a receipt (`qr-receipt`); under `approval_mode=all` the receipt says **talep** (approval needed, `qr-approval`); rooms offered in capacity order (PER-F13 re-check); undo (`qr-undo`) works once | `M-all@/reserve`, M-05 `qr-submit`, M-02 feature chips ≥ 44 px (PER-F15) |
| R01-USR-6 | F-01 S11, `/profile` | Opens Profil, finds "Bildirimler", switches e-mail off and in-app on, saves | Preferences saved (toast); `GET /notifications/preferences` reflects it; after save focus on the save button or a heading | M-10 one column, M-05 `profile-save` |
| R01-USR-7 | `/bookings` lens menu (phone only) | Opens the lens menu, taps "Ay", then "Gün" | Menu closes on each pick (RF-M #5 re-check); the month view is readable without sideways scroll | M-01, M-11 |

### R01 · ACA (academician, `akademisyen.test`)

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R01-ACA-1 | `/my-classes` (Derslerim) | Logs in, opens "Derslerim" from the sidebar; navigates to the Güz week of `2026-11-12` with `my-classes-prev` | Shows only PSY 277's placed meetings from `G0` with day, period, room; unplaced ones under `my-classes-unplaced`; a week in `BT` (no published run) shows `my-classes-empty`, not an error (PER-F09 re-check) | `M-all@/my-classes`, M-07, M-02 on prev/next |
| R01-ACA-2 | F-01 S06 (first request) | Requests **A 207 · D1 · P3–P4** with note "Telafi dersi" (two periods) | One request (202), two periods in one row; heading says "2 ders saati" | M-04, M-05 `book-submit` |
| R01-ACA-3 | F-05 S01 / `/moderation/me` | Opens "Taleplerim"; reads the room request from ACA-2 | Room requests listed **first**, one row for the two periods (T-R1-13 re-check); below it the planning wishes of PSY 277; no "bağlı değil" text | `M-all@/moderation/me`, M-07 |
| R01-ACA-4 | F-01 S06 (second request) | Requests **C 606 · D2 · P1** ("Ders tekrarı"), then opens the bell | Second request 202; the bell shows **no** decision yet; `notification-count` absent or 0 | M-02 bell ≥ 44 px, M-04 panel as sheet |
| R01-ACA-5 | F-01 S10 | Withdraws the C 606 request from Taleplerim (`withdraw-confirm-button`) | Status "Geri çekildi"; the admin's inbox no longer lists it; focus returns to the row or heading | M-05 the withdraw confirm in a sheet |
| R01-ACA-6 | `/find-room` reached from a busy cell | On `/bookings?date=2026-11-12` (past Güz week) taps a timetable-blocked cell | The cell explains the block ("Ders programı", past period); offers nothing to book (U-04, A-25) | M-11 no hover-only reason |
| R01-ACA-7 | F-13 A (sample) | Switches the profile language to EN on `/profile`, looks at `/my-bookings`, switches back | Every label of the two screens follows; the toast is in the new language; no mixed strings | M-03 text ≥ 11 px in both languages |

### R01 · ADM (admin, `admin`)

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R01-ADM-1 | F-01 S01, `/settings?tab=general` | Reads the current approval mode, switches to "rules", back to "all", saves each time | `approval-mode-control` shows the state; `GET /org/settings` matches; audit row per change | M-05 save capsule (F-RF2-1 re-check), M-10 |
| R01-ADM-2 | F-01 S07, bell → `/approvals` | Opens the bell, taps the staff request (A 202 D1 P5), approves from the drawer | 2 taps to approve; toast names the room and date; the requester's bell gets "onaylandı" within 90 s; sink mail arrives | `M-all@/approvals`, M-05 `approval-approve`, M-07 cards |
| R01-ADM-3 | F-01 S08 | Rejects the academician's A 207 request: first tries "Reddet" without a reason, then "Diğer" without text, then code + text "Oda o gün bakımda" | Button disabled until a code; "Diğer" needs text (`reject-text-error`); 200 with reason; ACA sees the reason in Taleplerim and the bell | M-04 reject dialog as a sheet, M-12 text field above the keyboard |
| R01-ADM-4 | F-01 S12 | Books **A 202 · D3 · P5** directly for themself with "Bölüm toplantısı" | 201 direct booking (approver bypass), toast "rezerve edildi"; appears in `/bookings` as booked, not pending | M-05 `book-submit` |
| R01-ADM-5 | `/approvals` empty state | After the two decisions, reloads `/approvals` | "Sizi bekleyen talep yok" with a hint where requests come from; no spinner stuck; `approvals-empty` | M-01 |
| R01-ADM-6 | `/admin/audit` | Filters "booking" + today; opens the approve row | Three rows (approve, reject, direct booking) with actor initials, diff readable; CSV export downloads (`audit-export`) | `M-all@/admin/audit`, M-07 cards, M-04 filters sheet |
| R01-ADM-7 | F-02 S12 regression | Tries to book **A 202 · TODAY · P1** (a period that already started) | Cell is not bookable; reason mentions the past period, not "çok yakın" (PER-F10) | – |
| R01-ADM-8 | slow network | With a 2.5 s delay on `/api/v1/**`, approves one more request (ACA re-requests C 606 D2 P1 first) | Busy label "Onaylanıyor…" + `aria-busy`; no double approval when the button is pressed twice (second press ignored) | M-14 no long task over 200 ms on the tap |

## R02 · core: find room, recurring series, cancel scope (TR, light)

Precondition: `approval_mode=rules` for USR cases 1–5 (F-03 Part A) and the ACA block; `all` for the ADM block and USR-6/7; features catalogue adopted (F-03 precondition 2); series room `RS = A 202`.

### R02 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R02-USR-1 | F-03 S01–S02 | Opens "Boş derslik bul"; types headcount **42**, picks `D1` P7–P8 and the PC feature; "Ara" | Results = the API oracle (F-03 precondition 5): **A 105** or the next free PC room ≥ 42 first; reasons per room; "Ara" reachable without scrolling (PER-F08) | `M-all@/find-room`, M-05 `fr-search`, M-07 result cards |
| R02-USR-2 | F-03 S04 | Types "yüzme havuzu" in the text field, "Ara" | Empty result with a sentence and a suggestion to drop the text; no error toast | M-01 |
| R02-USR-3 | F-03 S05 | Headcount **1000** | Explains that no room fits and shows the largest rooms as alternatives ("Küçük") | – |
| R02-USR-4 | F-03 S06 | Reserves the top result for `D1` P7–P8 with "Ders tekrarı" | 201, toast with room code; `/my-bookings` lists it as **Onaylandı/Rezerve** (rules mode, no rule on that room) | M-05 `fr-reserve-<code>` |
| R02-USR-5 | F-03 S07 (two tabs) | Opens the same results in a second tab, reserves the same room there, then presses "Rezerve et" in the first tab | First tab gets a clear "bu arada alındı" message and the next alternative, no 500 | – |
| R02-USR-6 | F-04 S03, `/my-bookings?series=1` | Opens Rezervasyonlarım with the `series=1` filter after ADM-2 created the series | Series grouped, each date a row; no React #418 in the console (F-RF2-2 re-check) | M-07 |
| R02-USR-7 | F-04 S10 | Selection mode: picks the `D1` booking and cancels with "Vazgeç" first, then for real | Cancel dialog closes without change on "Vazgeç"; second time the row is gone and the toast offers undo | M-05 `cancel-selected` capsule, M-04 |

### R02 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R02-ACA-1 | F-03 S11 (`approval_mode=all`) | Same 42-seat PC search on `D1` P7–P8; reserves the second result | 202 request, "onaya gönderildi"; the result card says the room needs approval **before** the tap (PER-F12) | M-05 |
| R02-ACA-2 | F-03 S12 | Looks for a "telafi" (make-up) shortcut from a PSY 277 class on `/my-classes` or `/moderation/me` | Either a shortcut pre-fills find-room with the class size and length, or the report records its absence as an enhancement (persona-academician Enh. #2) | M-02 |
| R02-ACA-3 | F-03 S10 | Returns to `/find-room` after a reload | Recent searches listed; tapping one refills the form | M-02 chips ≥ 44 px |
| R02-ACA-4 | F-03 S08 | Headcount **200**, no feature, `D1` P1 | Few rooms → alternatives (other periods or splitting hint); page has no sideways scroll | M-01, M-07 |
| R02-ACA-5 | `/rooms/[id]` | Opens the detail of A 105 from the result card; looks at the week and the photo | `room-week-grid` of `D1`'s week; the published classes blocked; "Rezerve et" from the room page respects approval mode | `M-all@/rooms/[id]`, M-08 day view |
| R02-ACA-6 | F-04 S03 | Opens Rezervasyonlarım; expands the request from ACA-1 | Request status, room, periods, a "Geri çek" action; expand/collapse animates within 240 ms (A-32) | M-14 |
| R02-ACA-7 | wrong input | In find-room sets P8–P7 (end before start) and headcount **0** | Inline validation in Turkish; "Ara" disabled or a 422 shown as a field error; nothing searched | M-03 inputs 16 px |

### R02 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R02-ADM-1 | F-02 S01 | Books **A 202 · D1 · P5** for USR ("P. T.") from the `book-user` picker | 201, the booking belongs to USR; USR's `/my-bookings` shows it with "adınıza rezerve edildi" | M-04 sheet, M-12 picker above the keyboard |
| R02-ADM-2 | F-02 S02–S04 | Weekly series **A 202 · P5** from `D1` to `D6`, preview per date; holiday (if the `BT` holiday falls in range) "Atlanır", `D3` (taken by R01-ADM-4) → "Yerine geç" with A 206 | Summary "N rezerve edilecek · 1 atlanır · 1 yerine"; 201 series; audit `series.create` | M-07 preview rows as cards, M-05 `book-submit` |
| R02-ADM-3 | F-02 S07 | Edits the series note "Bölüm toplantısı" with scope "bu ve sonrakiler" from `D4` | Dates before `D4` keep the old note; from `D4` the new | M-04 scope chooser |
| R02-ADM-4 | F-02 S08–S09 | Cancels `D4` alone, then "bu ve sonrakiler" from `D5` | Only the right dates disappear; USR's booking from ADM-1 untouched | M-05 |
| R02-ADM-5 | F-02 S10 | Undoes the `D4` cancel from `/admin/audit` ("Geri al") | Booking is back; a new audit row "undo"; the undo of the undo is **not** offered | M-07, M-02 "Geri al" ≥ 44 px |
| R02-ADM-6 | F-02 S11 | Cancels the whole series | Every remaining date gone; one audit row `series.cancel`; USR's bell gets one notice, not one per date | – |
| R02-ADM-7 | F-02 S06 as `planner.test` | Planner opens the weekly series sheet under `approval_mode=all` (precondition 5 of F-02) | Series becomes a **request** (202) or the "Her hafta" option is hidden when the role lacks `book_recur.*`; never a 403 after filling the form | M-04 |
| R02-ADM-8 | back button | In the series preview, presses the browser Back | Returns to the grid without a half-saved series; no "leave page?" trap; nothing created (`GET /bookings/mine` unchanged) | – |

## R03 · core: timetable, studio, publish (**dark theme**)

Precondition: dark theme set for all three; full stack with the four runs; Bahar term for F-09/F-10.

### R03 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R03-USR-1 | `/timetable` as TEACHER | Opens Çizelge from the sidebar (if offered) or by URL | Read-only published board of the current term; no planner controls (F-10 S10); or a clear "no access" screen (`timetable-no-access`), never a blank page | `M-all@/timetable`, M-08 day/agenda |
| R03-USR-2 | `/timetable?date=2026-11-12` | Picks the week of 12 Nov 2026 (past) and filters room **A 105** | Week readable in dark: chip text contrast ≥ 4.5:1, focus ring visible; the "Excel'e aktar" menu absent for a teacher | M-01, M-07 pinned column or agenda |
| R03-USR-3 | `/rooms` | Opens Derslikler, filters building **A**, seats ≥ 60 | Cards with code, seats, features; no English; dark hover/press states visible | `M-all@/rooms`, M-04 filters sheet |
| R03-USR-4 | `/bookings` dark | Opens `/bookings` for `D1`, taps a free cell, cancels the sheet with Esc / swipe | Sheet closes, focus back on the cell (U-08); dark sheet backdrop not pure black on glass | M-04, M-06 safe area at the sheet bottom |
| R03-USR-5 | 404 | Types `/yok-boyle-sayfa` | Turkish not-found page with `not-found-home`; title "Sayfa bulunamadı" | M-05 `not-found-home` |
| R03-USR-6 | 200 % zoom | `/find-room` at 720×450 dsf 2 | No horizontal scroll, fieldsets wrap to one column (F-MA-1 re-check) | – |
| R03-USR-7 | `/dashboard` as TEACHER | Types `/dashboard` and `/generate` in the URL bar | Redirect or a polite "yetkiniz yok" screen (A-03); no data leak in the network log | – |

### R03 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R03-ACA-1 | F-10 S10 | Opens `/timetable?subject=instructor:<ACADEMICIAN_INSTRUCTOR_ID>` for Güz week of 2026-11-12 | Own classes only, inspector read-only, no "Taşı…"; the export `.ics` for the subject works if offered | M-08, M-11 |
| R03-ACA-2 | `/classes` as TEACHER | Opens `/classes?q=PSY 277` | Either the own-class list read-only or a refusal screen; no admin bulk bar | M-07 |
| R03-ACA-3 | `/my-classes` dark | Dark theme week; today marker; the unplaced list | Contrast of the status chips ("Yerleşmedi") passes; the today marker visible | M-03 |
| R03-ACA-4 | `/moderation/me` wishes | Opens Taleplerim, adds a wish for PSY 277: "A blok" building, reason "Laboratuvara yakın" (`my-wish`) | Wish saved as **pending**, never applied (feature 11); the coordinator sees it under the person; the chip count updates | M-04 wish sheet, M-05 save |
| R03-ACA-5 | long text | Wish reason of 600 characters with ğüşıöç and an emoji | Accepted or limited with a counter; no layout break in the card; the moderation console shows it truncated with "daha fazla" | M-01 |
| R03-ACA-6 | `/runs` as TEACHER | Types `/runs` and `/runs/compare` | Refused politely or read-only; no publish button rendered | – |
| R03-ACA-7 | bell in dark | Opens the bell after ADM publishes (ADM-7) | A publish notice only if own classes moved (F-05 S13); readable in dark | M-04 |

### R03 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R03-ADM-1 | F-09 S01–S03 | Studio: scope Bahar week 3, classes loaded, adds the nursing rule in Turkish "Hemşirelik 1. sınıf 17:30'dan sonra ders almasın" | Parsed **without AI** into the day-window template (M-29); `no-key` notice is quiet, not an error | `M-all@/generate`, M-05 `studio-bottom-bar`, M-07 class cards |
| R03-ADM-2 | F-09 S04–S05 | ING 302 enrolment 100→102 (real edit, feature 73), rule "ING 302 her zaman B 201" (30 seats), pre-check | Pre-check names the infeasible pair and offers fixes (`fix-button`); the enrolment edit is audited | M-04 fixes sheet |
| R03-ADM-3 | F-09 S06–S07 | Generates; reads the run report | Honest verdict: unplaced list with reasons, hard score, "Yine de oluşturuldu" wording; progress card updates without a reload | `M-all@/runs/[id]`, M-07 |
| R03-ADM-4 | F-09 S08 | Publishes the week run | Scope confirmation names the run it replaces and the week; two acknowledgements; `/runs` marks it "Yayında"; Çizelge opens on it (PER-F06) | M-05 `run-publish` capsule |
| R03-ADM-5 | F-10 S01–S02 | `/timetable` Bahar week 3: Tab to PHAR 240 §1, Enter, "Taşı…", moves to Tue P4–P6 with the date scope "sadece bu hafta" | Server check OK, move applied, focus returns to the chip; undo (Ctrl+Z / "Geri al") restores | M-08, M-05 `move-confirm` |
| R03-ADM-6 | F-10 S07 | Moves PHAR 240 §1 (80) onto **C 606** (30 seats) | Refused: capacity is hard (M-09), message names seats; force not offered for capacity | M-04 move sheet |
| R03-ADM-7 | F-10 S06 | Forced move of HEM 242 onto an occupied slot with reason "Dekanlık talebi" | Reason required (`force-reason-input`), audit row with the reason; the displaced class shows in `conflict-stack` | M-12 reason field above the keyboard |
| R03-ADM-8 | dark contrast sweep | `/runs`, `/generate`, `/timetable` in dark | Every status chip, verdict badge and heat cell has text contrast ≥ 4.5:1 (axe); no white flash on route change | M-15 CLS ≤ 0.1 |

## R04 · core: import, intake, exports; first tablet round (TR; tablet on cases 1–4)

Precondition: ADM uses the **fresh** stack for cases 1–5 (F-08) and the full stack for the rest; USR/ACA on the full stack.

### R04 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R04-USR-1 | `/my-bookings` CSV | Finds "Dışa aktar" / `export-csv` and downloads own bookings | CSV with Turkish headers, UTF-8 BOM, one row per booking (PER-F22) | M-02 export button |
| R04-USR-2 | `/import` as TEACHER | Types `/import` and `/onboarding` | Refused politely; the sidebar never offered them | – |
| R04-USR-3 | `/bookings` department view | Switches to the "Bölüm" lens, picks the first department | Department rooms only; the list has no duplicated or misspelt departments (PER-F23 / U-23) | M-04 lens sheet |
| R04-USR-4 | F-04 S03 tablet | Rezervasyonlarım at 768 | Table or cards, pinned first column; `M-all` at 768 | tablet `M-all@/my-bookings` |
| R04-USR-5 | reload mid-flow | Opens the book sheet for A 202 D2 P6, types a note, reloads | After reload nothing is booked; the grid is back on `D2`; no stale sheet | – |
| R04-USR-6 | empty state | `/my-bookings` filtered to "Geçmiş" when there is none | A sentence and a link to the grid, not an empty table | M-01 |
| R04-USR-7 | `/bookings` closed day | Navigates to the `BT` holiday date | `grid-closed-day` with the holiday's name and a "sonraki gün" link; nothing bookable | M-05 `grid-closed-day-next` |

### R04 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R04-ACA-1 | `/timetable` export (own subject) | On `/timetable?subject=instructor:<id>` uses `export-ics` | `.ics` with one VEVENT per dated occurrence, Istanbul time; no other instructor's class | tablet `M-all@/timetable` |
| R04-ACA-2 | `/my-classes` tablet | Derslerim at 768 | Week grid or agenda per M-08 rules; prev/next ≥ 44 px | tablet M-08 |
| R04-ACA-3 | `/moderation/me` history | Switches the term to Bahar; reads PSY 278's requested → assigned rows | History across terms (F-05 S02); term switch keeps the scroll position | M-07 |
| R04-ACA-4 | `/rooms/[id]` tablet | A 206 detail at 768 | Week grid scrolls inside, page not sideways (M-01) | tablet M-01, M-07 |
| R04-ACA-5 | `/find-room` empty building | Filters building **Z** (none or only Z 999) | Empty/one result, no error | – |
| R04-ACA-6 | `/profile` stats | Opens "Kullanımım" (`my-stats`, `my-load`) | Own counts only; numbers match `/my-bookings` | M-10 |
| R04-ACA-7 | back button | From Taleplerim → a wish's detail → Back | Returns to the list with the same filter; no reload loop | – |

### R04 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R04-ADM-1 | F-08 S01–S03 (fresh) | Drops Job A (xlsx + CSV + scanned PDF) on `/onboarding`, starts | Job URL `/onboarding/<id>`, live progress, three council rows; the PDF ends in "needs AI" (`onboarding-ai-off`) | tablet `M-all@/onboarding`, M-05 commit capsule |
| R04-ADM-2 | F-08 S05–S06 | Mapping screen: changes one column mapping (Weeks → "Haftalar"), review rows | Mapping saved per file signature; review table masked in screenshots (README §7) | M-07 review cards, M-02 review buttons ≥ 44 (R3-M-03 re-check) |
| R04-ADM-3 | F-08 S07–S08 | Dry-run diff, then commit | Dry run counts == commit counts (R3-M-02 re-check); warnings in Turkish (PER-F05 re-check: list any English line) | M-05 `onboarding-commit-capsule-button` |
| R04-ADM-4 | F-08 S13 | Uploads a `.txt` renamed `.xlsx` and a 0-byte CSV | Each refused with a Turkish sentence; the job still usable | tablet M-04 |
| R04-ADM-5 | F-08 S09 | `stack.sh mask` after the chain | `left 0`; the review table now shows initials | – |
| R04-ADM-6 | `/import` (legacy importer, full stack) | Planning list Bahar fixture onto the **Güz** term, "Önizle" | Season mismatch warning (`import-term-mismatch`) and the typed confirmation before "Uygula" (PER-F04 re-check); **do not apply** | `M-all@/import`, M-04 |
| R04-ADM-7 | F-10 S09 + `/runs/compare` | Exports the Çizelge week and the term to Excel (`export-week`, `export-term`); compares `G0` with the Güz week-3 run | Excel named with run and week, published run used (PER-F06); compare shows the metric table and the changed-rooms list; `/dashboard` CLS at 390 measured (F-MB-1 re-check) | M-15 on `/dashboard` and `/runs/compare` |
| R04-ADM-8 | `/admin` overview tablet | Kurulum hub at 768: counts the sections | Checklist and requirements load; CLS measured (F-MB-1 `/admin`); every card ≥ 44 px | tablet `M-all@/admin`, M-15 |

## R05 · deep: moderation, learning, catalog (**EN interface**)

Precondition: profile language `en` for all three; full stack, `G0` and `B0` published; F-06 preconditions 2–5 computed (`P1`, `SA`, `SR`, `SS`).

### R05 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R05-USR-1 | F-05 S04, `/moderation/me` | Unlinked staff opens "My requests" | Room requests listed, one quiet line about not being linked (`mine-unlinked-note`), no dead end (PER-F02) | `M-all@/moderation/me` |
| R05-USR-2 | EN sweep | Walks `/bookings`, `/my-bookings`, `/find-room`, `/reserve`, `/profile` in EN | No Turkish word on any of the five screens; dates in EN format; the tab titles EN | M-09 labels fit in EN (F-MA-2) |
| R05-USR-3 | `/moderation` as TEACHER | Types `/moderation` and `/moderation/learning` | Refused or redirected to `/moderation/me`; no console error | – |
| R05-USR-4 | `/reserve` EN | Quick reservation in EN, day chip "Tomorrow", P3, "10+ people" | Receipt in EN; approval sentence in EN | M-05 `qr-submit` |
| R05-USR-5 | bell EN | Opens the bell after ADM-1 decided something for USR (ADM approves a USR request made in R05-USR-4) | EN notice text, EN relative time; "Mark all read" works | M-04 |
| R05-USR-6 | `/admin/catalog` as TEACHER | Types `/admin/catalog/courses` | Refused; no partial render of the table | – |
| R05-USR-7 | mail EN | Reads the sink mail from USR-5 | Subject and body in EN (feature 54), initials only | – |

### R05 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R05-ACA-1 | F-05 S01 (EN) | Opens "My requests": matchings equal the oracle rows of `ACADEMICIAN_INSTRUCTOR_ID` only | Exactly the oracle rows; EN labels; no other person's row | `M-all@/moderation/me`, M-07 |
| R05-ACA-2 | F-05 S03 | Tries to change a priority or accept own wish | No such control for the academician; API `PUT …/priority` → 403 | – |
| R05-ACA-3 | feature 11 | Adds a **time** wish for PSY 277: "not before P3 on Mondays", reason "Commute" | Pending wish, counts update (`my-wishes-counts`); duplicate wish on the same class/kind refused with a sentence | M-04 |
| R05-ACA-4 | F-05 S13 | After ADM-7 publishes the re-solve | Bell/mail only if PSY 277 moved; otherwise nothing (and the report says which) | – |
| R05-ACA-5 | `/moderation/people/[id]` own | Opens own person page by URL | Allowed read-only or refused consistently; no suggestion accept buttons | M-07 |
| R05-ACA-6 | F-06 S07 as `planner.test` | Planner opens `/moderation/learning` | May decide suggestions, **may not** reset: reset buttons hidden, API 403 | M-05 `reset-confirm` absent |
| R05-ACA-7 | empty state | `/moderation/me` for the Final term | "No classes in this term" sentence, not a broken table | M-01 |

### R05 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R05-ADM-1 | F-05 S05–S07 | Console overview; finds the academician by typing "PSY 277" and by initials; opens matchings | Search hits; "PSY 277 Teori" reads as two words (T-R2-25 re-check); empty search under "Unmet" says so | `M-all@/moderation`, M-07 |
| R05-ADM-2 | F-05 S08 | Sets the section priority of PSY 277 to "High", saves | Saved, source shown (`priority-source`); focus stays on the control, not `<body>` (T-R2-25) | M-05 `priority-save` |
| R05-ADM-3 | F-05 S09–S10 | Re-solve preview against `G0`, reads the diff | Minimal change; **NUT 121** (planner-locked, published) is never dropped for SYB 111 (R3-M-01 re-check); diff grouped moved/unchanged | `M-all@/moderation/recreate/[id]`, M-07 |
| R05-ADM-4 | F-05 S11–S12 | Pins one moved class, re-runs, publishes with confirm | "Published: #N is now the active plan"; `publish-losses-ack` required when something is lost | M-05 `preview-publish` |
| R05-ADM-5 | F-06 S01–S05 | On `P1`'s profile: accept `SA`, reject `SR` with reason "Room changed", snooze `SS` | Nothing applied before a decision (L3); after accept a LEARNED constraint exists; receipts; undo of the accept works | M-05 `suggestion-accept`, M-04 reject sheet |
| R05-ADM-6 | F-06 S08–S10 | Memory screen; resets `P1` with reason, then undo | Summary counts drop then return; `reset-undo` within the window; the versions list (`learning-versions`) shows the reset as a version and one habit weight edit (`habit-edit`) is saved and audited (feature 72) | `M-all@/moderation/learning`, M-07 |
| R05-ADM-7 | F-06 S12 | Reset everything with the typed word, mistyped first | `reset-word-mismatch` blocks; correct word resets; audit row | M-12 |
| R05-ADM-8 | `/admin/catalog/*` (feature 75) | Courses: searches "PSY", edits PSY 277's name suffix "(EN)", saves; tries to delete a course with sections | Edit saved + `catalog-last-change`; delete refused with the uses count (`catalog-delete-uses`); instructors / programmes / faculties / sections lists load with counts | `M-all@/admin/catalog/courses`, M-07 cards, M-04 sheet |

## R06 · deep: programme wizard, intake memory, approval rules (**keyboard only** on desktop)

Precondition: `T27 = 2027-BAHAR` empty term exists (F-07 precondition 1, it is `BT` from §0.3); fresh stack for ADM cases 5–6; `approval_mode=rules` for cases that say so.

### R06 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R06-USR-1 | F-13 C over F-01 | Keyboard: Tab to a free cell of A 202 `D1` P6, Enter, type a note, Enter on the submit | Request made; focus lands on the new pending cell or a heading (U-07, A-20) | phone taps the same path |
| R06-USR-2 | F-13 C | Esc in the book sheet after typing | Sheet closes, note discarded, focus back on the cell (U-08) | – |
| R06-USR-3 | `g` shortcuts | Presses `g` then `m`, `g` then `b`, `?` | Shortcuts go to My bookings / Bookings; the `?` sheet lists them in TR (U-14, U-03: no planner shortcuts offered to a teacher) | – |
| R06-USR-4 | ⌘K palette | Ctrl+K, types "A 206", Enter | Palette shows the room; Enter opens its detail; no admin pages listed (U-13, A-23) | M-04 `open-palette-mobile` |
| R06-USR-5 | skip link | Tab once on `/bookings`: the skip link, Enter | Focus moves to the grid (`skip-to-grid` equivalent) | – |
| R06-USR-6 | `/find-room` keyboard | Fills the form with Tab/arrow keys only, Enter on "Ara", arrows through results, Enter on the first "Rezerve et" | Works end to end; focus visible on every stop (A-21) | – |
| R06-USR-7 | approval rule experience (`rules`) | With ADM-3's rule on **C 606**, requests C 606 `D2` P2 and books **B 406** `D2` P2 | C 606 → 202 "Bu derslik onay gerektirir" + "1 adımlı onay"; B 406 → 201 direct (F-01 S15) | M-05 |

### R06 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R06-ACA-1 | F-13 C over F-04 | Keyboard through My bookings: select a row with Space, "İptal et", confirm with Enter | Works; focus after cancel on the list heading (A-21, A-26) | – |
| R06-ACA-2 | `/moderation/me` keyboard | Tab to the wish form, add a room wish for PSY 277 (A 105), Enter | Saved; focus on the new wish row | – |
| R06-ACA-3 | `/my-classes` keyboard | Arrow keys between weeks if supported; Tab between classes | Focus order follows the day order; no trap | – |
| R06-ACA-4 | approval rule as requester | Requests **C 606 · D3 · P1** under `rules` | 202 with the rule's steps shown ("1 adımlı onay"); Taleplerim lists it pending | M-07 |
| R06-ACA-5 | withdraw by keyboard | Taleplerim: Tab to the request, Enter "Geri çek", Enter confirm | Withdrawn; dialog focus trapped while open; returns to the row | M-05 |
| R06-ACA-6 | bell keyboard | Alt+T (or the documented key) opens the bell; arrows through items; Enter | Opens the related request; accessible name in TR (PER-F16 re-check "Notifications") | – |
| R06-ACA-7 | `/profile` keyboard | Change the language with the keyboard, save, change back | Saves; focus on the save button after save | – |

### R06 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R06-ADM-1 | F-07 S01–S03 | Keyboard: `/programs/new`, start a draft in `T27`, programme "Deneme Programı" code "DEN", faculty "MDBF", with a wrong code first ("DEN 1") | Server validation shown inline; corrected draft saved; `draft-resume` appears after reload | `M-all@/programs/new`, M-05 capsule "Devam ›" |
| R06-ADM-2 | F-07 S04–S06 | Courses from the wizard's Excel template (3 courses: DEN 101, DEN 102, DEN 201), sections with a joint pair (DEN 101 §1 + DEN 102 §1 together), people "T. E." and "S. K.", weekly pattern Mon P1–P2 + Wed P3 | Grids filled; joint teaching shown as one meeting pair; rooms optional | M-07 grids as cards |
| R06-ADM-3 | F-07 S07–S08 | Constraints + pre-check, generate | Pre-check verdict; run created in `T27`; result screen with "Geri al (30 gün)" | M-05 "Oluştur ve çöz" |
| R06-ADM-4 | F-07 S09 | Undo the creation from the result screen, then try again from `/admin/audit` | Undo removes programme/sections/run; the audit row lists the creation; undo lives on the wizard screen (S13) | M-02 |
| R06-ADM-5 | F-08 S10 (fresh) | Re-uploads `bahar_requests_en.csv` (Job B) | Mapping pre-filled from memory (`intake-memory`), review skips confirmed columns; the memory list shows the signature | M-07 |
| R06-ADM-6 | F-08 S11 + S14 | Job C (cp1254 `;` CSV), then undo the commit of Job A | Decimal commas and dotted times parsed; the baseline step offers the committed run as target (`onboarding-baseline-target`, feature 17) so a re-solve keeps the board; undo within 30 days restores the pre-commit counts (P19-I-09) | M-05 |
| R06-ADM-7 | F-11 S07–S08 (`rules`) | Keyboard: mode "rules"; new rule entity "Derslik" = **C 606**, one step "designated approvers", save; a second rule on room **group** A with "hold" on | Rules saved (`rule-save`), listed as cards; a rule with no approver designated warns (M-35) | `M-all@/admin/approval-rules`, M-05 `rule-new` |
| R06-ADM-8 | approvals by keyboard | `/approvals`: arrows to the C 606 request from ACA-4, `a` to approve (M-33), then the drawer for the USR one, reject with a code via keyboard | Works; focus not on `<body>` after each decision (PER-F14) | – |

## R07 · deep: invigilation, analytics, exports (**reduced motion + reduced transparency**)

Precondition: `emulateMedia({reducedMotion:"reduce"})` on every context and the Görünüm switch on; full stack with `G0`, `B0` and the exam term imported.

### R07 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R07-USR-1 | F-13 B | `/bookings`: previous/next day, open/close the book sheet | No transform or opacity animation longer than 0 ms; the sheet still opens (F-13 B); no `prefers-reduced-motion` ignored (A-30) | M-14 |
| R07-USR-2 | `/find-room` results | Search, then watch the results appear | List appears without stagger; busy label still shows (A-31) | M-14 |
| R07-USR-3 | toasts | Make and withdraw a request on A 202 `D1` P7 | Toasts appear/disappear without slide; readable ≥ 4 s | M-06 toast above the safe area |
| R07-USR-4 | `/analytics/heatmap` as TEACHER | Types the URL | Refused politely | – |
| R07-USR-5 | exports available to a user | Lists what a teacher can export: `/my-bookings` CSV, Takvime eşitle links, `.ics` from a room page | Each findable within 2 taps or reported as missing (PER-F22) | M-02 |
| R07-USR-6 | reduced transparency | Opens a sheet and the bell | Glass surfaces are opaque; text contrast ≥ 4.5:1 | – |
| R07-USR-7 | `/rooms/[id]` term heat | Opens A 105 → "Dönem yoğunluğu" (`room-term-heat`) | Heat readable without colour alone (labels or values) | M-01 heat scrolls inside |

### R07 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R07-ACA-1 | `/my-classes` motion | Week change under reduced motion | Instant swap, no slide; focus stays on the arrow | M-14 |
| R07-ACA-2 | `/exams/invigilation` as TEACHER | Types the URL | Refused or read-only own duties view; nothing editable | – |
| R07-ACA-3 | own `.ics` subject export | `/timetable?subject=instructor:<id>` → `export-ics` for Bahar | VEVENTs for PSY 278 only; `DTSTART` in UTC equal to Istanbul times | – |
| R07-ACA-4 | `/moderation/me` chips | Expand/collapse wish rows | No animation; chevron state still changes | – |
| R07-ACA-5 | find-room alternatives | 200 people, `D2` P1 → reads the alternatives list | Reasons are text, not colour only (A-10 wording in TR) | M-07 |
| R07-ACA-6 | `/public` as a signed-in user | Opens `/public` | Shows the public index if the switch is on, or "not public" (`public-no-signoff`); no crash | `M-all@/public` |
| R07-ACA-7 | bell reduced motion | Opens the bell | Panel appears without animation; items readable | M-04 |

### R07 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R07-ADM-1 | `/exams/invigilation` (feature 14) | New plan (`invig-new`) for 2026-FINAL linked to the exam run; pool from all instructors (`invig-pool-all`); run; read the diagnosis; lock one duty; CSV (`invig-load-csv`) | Plan created, duties per person balanced, infeasible posts explained (`invig-infeasible`), lock holds on re-run; CLS at 390 (F-MB-1 re-check 0.12) | `M-all@/exams/invigilation`, M-05 `invig-new`, M-15 |
| R07-ADM-2 | `/analytics/heatmap` | Run `G0`, week 8, grouping by building; opens a cell detail; keyboard scrub at 390 | Grid scrolls inside itself; detail sheet; tooltip not empty on keyboard scrub (F-CH-2 re-check); axis labels ≥ 12 px (F-CH-3) | `M-all@/analytics/heatmap`, M-01, M-02 `heat-controls` |
| R07-ADM-3 | `/analytics/forecast` (features 71, 69) | Opens Tahmin ve senaryo for Güz; reads demand, peaks, shortfall; tries a what-if (`whatif`, +10 %) | Honest confidence notes (`confidence-note`, `low-confidence`); cells under 5 hidden; what-if returns a result or a reasoned "not enough data"; bundle note for F-CH-1 (record transfer size) | `M-all@/analytics/forecast`, M-07 |
| R07-ADM-4 | `/runs/compare` | `B0` vs the Bahar week-3 run; swap; search a room | Headline difference, metric table, changed rooms; `compare-swap` keeps the pair | `M-all@/runs/compare`, M-05 `compare-apply` |
| R07-ADM-5 | exports (feature 8) | Run xlsx from `/runs/[id]`, planning list export from `/classes` (`export-planning-list`), audit CSV, timetable `.ics` for room A 204 | Four files download; names carry run/week/room; opened with openpyxl/csv without error | M-02 export menus |
| R07-ADM-6 | `/exams/advisor` (AS-12, open) | Opens Sınav danışmanı for 2026-FINAL | Either cards with moves/holds and an honest "not enough data", or the ROADMAP-open state recorded; nothing applied without confirm | `M-all@/exams/advisor` |
| R07-ADM-7 | `/dashboard` reduced motion | Odometer numbers and charts | Numbers appear without counting; accessible text is the final number (R2-S-14); charts readable without animation | M-15 CLS (F-MB-1 0.48 re-check) |
| R07-ADM-8 | `/admin/conflicts` + `/bookings/conflicts` (feature 32) | Opens the conflict resolver after publishing `B0`: detect, dry run, apply with confirm | Conflicts listed per run (`resolver-detect`), dry run shows changes, apply needs `resolver-confirm`; empty state when none | `M-all@/bookings/conflicts`, M-07 |

## R08 · deep: calendar sync, notifications, profile security, sessions (**dark**, **tablet** on cases 1–4)

Precondition: `REC_CAL_SIGNOFF=0` stack (feeds off until F-04 S02); SMTP sink; 2FA policy default (optional).

### R08 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R08-USR-1 | F-04 S01 | Before the sign-off: "Takvime eşitle" card on `/my-bookings` | Card says the organisation has not switched sync on; no link can be created (`calendar-no-signoff`) | tablet `M-all@/my-bookings` |
| R08-USR-2 | F-04 S04–S06 | After ADM-1: creates the private link, consents ("Rıza ver ve devam et"), copies, fetches `mine.ics` | Link created, consent recorded; feed parses; events = own bookings (A-12/A-14) | tablet M-05 `sync-create` |
| R08-USR-3 | F-04 S08 | "Özel bağlantıyı sıfırla" | Old token → 404, new works (U-22) | M-04 |
| R08-USR-4 | F-04 S07 | ADM approves a pending USR request; USR refetches the feed | Approved booking appears within one fetch; pending ones are absent or marked TENTATIVE | – |
| R08-USR-5 | `/profile` › Güvenlik (feature 76) | Turns 2FA on with the authenticator path: scan/manual key, enters a wrong code, then a right one (compute TOTP from the shown key in the test script), saves the recovery codes | Wrong code refused; right one enrols; ten codes shown once (`recovery-codes`), download works; next login asks the code | `M-all@/profile`, M-04 setup sheet, M-12 OTP field |
| R08-USR-6 | `/profile` sessions | Views "Oturumlar", ends the other session (log in from a second context first) | Second context is signed out at its next request (feature 34); current session stays | M-07 `session-list` |
| R08-USR-7 | dark bell | Bell panel in dark after USR-4 | Unread dot visible; text contrast OK; "Tümünü okundu işaretle" works | M-04 |

### R08 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R08-ACA-1 | `/my-classes` + feature 64 | Finds "Derslerim'i takvime ekle" / "Bölümümün dersleri" subscription links | Links scoped to the published run only; Google/Outlook/Apple buttons; revocation works (CAL-B) | tablet `M-all@/my-classes` |
| R08-ACA-2 | F-04 S09 | Room feed of **A 204** and the department feed | Both include published classes (feature 21); no personal names in SUMMARY (initials) | – |
| R08-ACA-3 | F-04 S11 | After ADM switches sync off (ADM-2 second half) | Every feed → 404 (feature 27); the My bookings card explains | – |
| R08-ACA-4 | `/profile` passkey (feature 76) | Adds a passkey with Playwright's virtual authenticator (CDP `WebAuthn.enable`), renames it, signs out, signs in with it | Enrolled, renamed; passkey sign-in path works (`passkey-signin`); removal needs confirm | tablet M-04 |
| R08-ACA-5 | notifications prefs | Sets channel preferences: approval decisions in-app only, publish notices by e-mail | Saved; the next decision produces no mail but a bell item (feature 26) | M-10 |
| R08-ACA-6 | CAL-12 absence | Reads a publish digest mail in the sink | No "Takvime ekle" link yet (CAL-12 open): record, not a finding | – |
| R08-ACA-7 | dark `/my-bookings` | Status chips Bekliyor / Onaylandı / Reddedildi in dark | Contrast and distinguishability without colour alone | M-03 |

### R08 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R08-ADM-1 | F-04 S02 / F-11 S09 | KVKK sign-off for calendar sync in `/settings?tab=integrations`: reads the notice, acknowledges, confirms | Dated sign-off with who; switch on; `calendar-status-pill` changes; audit row (M-40) | tablet `M-all@/settings?tab=integrations`, M-05 `calendar-confirm`, M-15 (F-MB-1 0.41 re-check) |
| R08-ADM-2 | feature 27 | Switches sync **off** later (after ACA-2), then on again | Off: feeds 404 at once, sign-off kept with the off date; on: new sign-off needed or the old one shown | M-04 confirm |
| R08-ADM-3 | feature 28 (push) | Opens the Google / Microsoft push card without an OAuth client | Card explains that an administrator must enter the client; no error; `SKIP (no OAuth client)` for the round trip | – |
| R08-ADM-4 | `/admin/sessions` (Dönemler) | Creates `2027-GUZ` (21 Sep–27 Dec 2027) with a wrong end date first (before start) | Validation; then created; appears in the term switcher; not active | tablet `M-all@/admin/sessions`, M-10 |
| R08-ADM-5 | `/settings?tab=signin-security` | Sets the 2FA policy: required for ADMIN with a 7-day grace, remember devices 30 days; saves | Policy saved; the self banner (`policy-self-banner`) warns the admin will be asked; audit row; CLS note | M-05 `policy-save-row` |
| R08-ADM-6 | `/admin/users` security | Opens a user's security sheet (USR): sees 2FA on; resets it with confirm | Reset requires confirm; USR's next login enrols again; audit row | M-04 |
| R08-ADM-7 | notifications outbox | `/admin/email` → "Gönderilmemiş" (`mail-unsent`) and the transcript after the decisions | Queue empty after the worker; transcript shows the last sends with initials | `M-all@/admin/email`, M-07 |
| R08-ADM-8 | dark admin sweep | `/admin`, `/admin/users`, `/admin/audit` in dark | Table/card contrast, focus rings, status pills pass axe contrast; no light flash on navigation | M-15 |

## R09 · deep: KVKK screens, public pages, audit (TR)

Precondition: full stack; `G0` published; a few bookings and requests from earlier cases or freshly made (two USR requests, one ACA wish).

### R09 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R09-USR-1 | KVKK notice at sign-in | Signs out, reads the `signin-kvkk` notice link on `/login` | Opens the current notice in TR; a version/date is shown | M-02 link ≥ 44 px |
| R09-USR-2 | my data export | On `/profile` looks for "Verilerimi indir" / a DSR request | Either a self-service export (file with own bookings, consents, notes) or a sentence saying who to ask; records which | M-10 |
| R09-USR-3 | `/public` (feature 32 public day view) | Signed out, opens `/public` and `/public/rooms/A105` for `TODAY` | If the public switch is on: room list and today's occupancy with **no person names**; if off: `public-no-signoff`; 404 for `/public/rooms/XYZ` (`public-not-found`) | `M-all@/public/rooms/[code]`, M-01 |
| R09-USR-4 | kiosk | `/public/buildings/A` → kiosk mode (`kiosk`) | Clock, date, prev/next day; nothing clickable leads to a login-protected page | M-02 kiosk nav |
| R09-USR-5 | consent step | Creates a calendar link again (sync on from R08 or ADM-1 here) and declines the consent | No link created; the card explains; consent list on `/profile` unchanged | M-04 |
| R09-USR-6 | what the user cannot see | Opens `/admin/kvkk`, `/admin/audit` by URL | Refused | – |
| R09-USR-7 | retention visible to a user | Reads the booking history older than the retention window (if any) in `/my-bookings` "Geçmiş" | Rows within retention only or a sentence; no error | – |

### R09 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R09-ACA-1 | consents list | `/profile` → "Rızalarım" (helper memory, voice, calendar) | Each consent with date and a withdraw action; withdrawing the calendar consent kills the own feed (`404`) | M-07 |
| R09-ACA-2 | public pages show no personal data | `/public/rooms/A204` on a Bahar Tuesday (2026-03-10) | BME 102 §1 occupancy shown as course code + programme, no lecturer name | – |
| R09-ACA-3 | F-06 S13 effect | After ADM-5's KVKK erasure of `P1`, the academician's own suggestions still exist | Own profile untouched; `P1`'s page shows the erased state only to admins | – |
| R09-ACA-4 | audit of own actions | Asks: can I see my own history? `/moderation/me` "Geçmiş" (`mine-history`) | Own wish/request history with dates; nothing of other people | M-07 |
| R09-ACA-5 | `/public` while signed in | Opens `/public` from the app (if linked from the room page) | Same content as signed-out; the app shell not shown around it | M-01 |
| R09-ACA-6 | notice language | Switches to EN, reads the KVKK notice | EN version if present, else TR with a note (feature 37 fallback) | – |
| R09-ACA-7 | DSR request as a person | If `/profile` offers "Verilerimin silinmesini iste", submits it | Queued (`dsr-queue` on the admin side) without deleting anything yet | M-05 |

### R09 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R09-ADM-1 | `/admin/kvkk` inventory | Opens the data inventory (`kvkk-inventory`), downloads the CSV | Every per-person table listed (notifications, consents, DSR, feed tokens, AI usage, wishes, bookings, approvals — feature 45) | `M-all@/admin/kvkk`, M-07 |
| R09-ADM-2 | `/admin/kvkk` notices | Creates a new notice version in TR with a long body (600 chars), saves, previews; adds the EN text | Versioned, dated; the sign-in link now shows the new version (USR-1 re-read) | M-04 `notice-sheet`, M-12 |
| R09-ADM-3 | `/admin/kvkk` AI default (R1-M-07, owner decision pending) | Reads the AI default card (`kvkk-ai-default`) | State matches `GET /ai/policy`; no change made; report the current default | – |
| R09-ADM-4 | retention (feature 32) | Sets audit retention to 400 days, runs the retention job (`retention-run`) with a dry count first | Count shown before deletion; after run the audit rows older than the window are gone; the run itself is audited | M-05 |
| R09-ADM-5 | F-06 S13 + DSR | Processes a DSR for `P1` (`dsr-queue` → confirm): export, then erase | Export file has only `P1`'s data; erase needs typed confirm; no undo offered; learning memory of `P1` gone (`memory-person` empty) | M-04 `dsr-confirm` |
| R09-ADM-6 | `/admin/audit` depth | Filters by actor = USR, entity = booking; opens a diff; tries undo on a move older than the window | Diff before/after readable; undo blockers explained (`audit-undo-blockers`); daily chart toggle | M-07, M-04 filters |
| R09-ADM-7 | public switch (feature 32) | `/admin/settings` public card: switches the public day view on with its sign-off, then checks `/public` signed out; switches off | On: pages render; off: `public-no-signoff`; both audited | M-05 `public-confirm` |
| R09-ADM-8 | `/admin/access` (Erişim denetimi) | Checks "can USR book A 207?" and "can planner publish?" | Result sentence with the rule that decides (`access-result`); no crash on an unknown user | `M-all@/admin/access`, M-10 |

## R10 · deep: helper (guide mode), chat, AI admin, welcome guide (**EN interface**)

Precondition: no model key → helper in **index (guide) mode**; chat cases are `SKIP "no AI key"` unless the round brief says the offline adapter is on (then run them and report). Profile language `en`.

### R10 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R10-USR-1 | welcome guide (feature 65 + WG-04…08) | First login after the seed resets `welcome_progress`: the welcome sheet, "Start tour", the checklist pill | Sheet for the **staff** audience; tour steps point at real controls; checklist rows tick as actions happen; "Later" hides until next visit | `M-all` on the sheet, M-04, M-02 tour buttons |
| R10-USR-2 | helper guide mode | Opens the helper (`helper-trigger`), types "boş derslik" | `helper-guide` search lists the page and a "Nerede?" answer; no model call (`ai_usage` unchanged); EN labels | M-04 helper sheet, M-05 `helper-guide-input` |
| R10-USR-3 | helper shortcut | Types "A 206 yarın P3" in the guide field | Deterministic shortcut offers quick reservation pre-filled or the room page | M-02 |
| R10-USR-4 | helper drop target (HB-23c) | Drags a CSV onto the helper sheet | Either the file card appears (`helper-file-drop`) or the sheet says files are not accepted here; `/import` empty state checked | – |
| R10-USR-5 | "remember this" without a model | Types "remember this: I prefer A block" | `helper-guide-remember` row; saving asks for the memory consent once; the note appears in `helper-memory` | M-04 |
| R10-USR-6 | chat (NEEDS-AI) | Opens the chat where offered; sends "Hello" | `SKIP` unless offline adapter; with it: streamed answer, scope guard refuses an essay request (feature 52) | – |
| R10-USR-7 | `/ai/faculty` as TEACHER | Types the URL | Refused or own usage only (`my-ai-usage`) | – |

### R10 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R10-ACA-1 | welcome guide academician audience | Welcome sheet for the **academician** audience: cards "Derslerim", "Hızlı rezervasyon", "Taleplerim" | Audience from the instructor link; cards open the right pages; progress persists over reload | M-04 |
| R10-ACA-2 | helper "where is" | Guide field: "where are my classes" | Answer links `/my-classes`; opening it closes the sheet and keeps the typed text for next time (HB18-F09) | M-05 |
| R10-ACA-3 | helper data hit | Guide field: "PSY 277" | Data hit → the class in Taleplerim or the timetable subject; no other person's data | – |
| R10-ACA-4 | helper hard limit | `helper-blocked` state: ADM sets the ACA daily limit to 0 (ADM-3); ACA opens the helper | Guide mode still works; the composer disabled with a sentence; no error toast loop | M-01 |
| R10-ACA-5 | helper privacy | Opens the helper menu → "Notes", deletes all notes with confirm | Notes gone; consent stays; audit entry | M-04 |
| R10-ACA-6 | chat proposal (NEEDS-AI) | In the run view chat, asks to move PSY 278 to Tuesday | `SKIP`; with the adapter: a proposal card (`proposal-card`), never auto-applied, undo offered after apply | – |
| R10-ACA-7 | "What's new" | Help menu → "What's new" (`whats-new`) | Entries dated, EN; closes with Esc | M-04 |

### R10 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R10-ADM-1 | `/admin/ai` providers (feature 50) | Opens the provider cards; picks "OpenAI-compatible" with a dummy base URL `http://127.0.0.1:9/v1`, tests the connection | Honest failure in EN (F-VO-1 re-check: no TR leak); no key stored; the sentence names the next step | `M-all@/admin/ai`, M-07 |
| R10-ADM-2 | `/admin/ai` key handling | Types a fake key built by concatenation ("sk-" + "test" + 40 x "a"), saves, reloads | Key masked (`api-key-masked`), never echoed; removing it clears the status pill | M-05 `save-key` |
| R10-ADM-3 | `/admin/ai` limits (feature 51) | Sets ACA's daily limit to 0, org budget 1 unit; views usage by feature | Limits saved; the usage chart shows 5 busiest + total (F-CH-4 re-check) | M-07 |
| R10-ADM-4 | guardrails (feature 52) | Runs the built-in red-team corpus (`ai-redteam-run`) and the bench (`ai-bench-run`) without a key | Red team passes deterministically (offline); bench says it needs a provider | – |
| R10-ADM-5 | helper admin (`helper-admin`) | Sets the helper mode to "index" explicitly, then "ai" without a key | "ai" refused or shown as "needs a key" (`helper-admin-effective`); the effective mode line is honest; `/onboarding` empty state checked (HB-23c) | M-10 |
| R10-ADM-6 | `/admin/welcome` (WG-F) | Edits the staff welcome text, saves; re-shows for everyone | "Updated" state (`welcome-updated`) appears (F-WG-1 re-check); preview per audience; USR sees the new text on next login | `M-all@/admin/welcome`, M-05 `welcome-save` |
| R10-ADM-7 | voice (features 66–68, VO-06…08) | Looks for a microphone control on any AI field; `/admin/ai` voice card | No mic UI → `SKIP` and note; the voice admin card (`ai-voice-card`) saves settings and shows retention notes per provider | – |
| R10-ADM-8 | `/ai/faculty` (faculty AI page) | Shares the org budget between faculties (`faculty-share`), sums to 100 % | Sum check (`faculty-share-sum`), save; limits per faculty applied | `M-all@/ai/faculty`, M-10 |

## R11 · deep: admin setup, policies, calendars, integrations, e-mail, identity providers (TR)

Precondition: full stack; `limited.admin` created in case 2; SMTP sink.

### R11 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R11-USR-1 | effect of a booking policy | After ADM-3's quiet-hours policy (no bookings after P9 for TEACHER), tries A 202 `D1` P10 | Cell explains the policy ("Rezervasyon kuralı"); `policy-why` wording reaches the user | M-11 |
| R11-USR-2 | effect of a blackout | After ADM-3's blackout on `D2`, opens `D2` | Day closed with the reason; next-day link | M-05 `grid-closed-day-next` |
| R11-USR-3 | effect of the slot display (feature 55) | After ADM-5 switches to 30-min blocks, opens `/bookings` | Time blocks drawn on the period rows; booking still per period. The unit is the administrator's setting and has no personal switch (`docs/design/v3/slot-display.md` §3: only density and default view are personal, because the shortest length is counted in the unit) | M-08, M-03 |
| R11-USR-4 | role change revokes tokens (feature 34) | ADM changes USR's role (ADM-1) while USR is signed in | USR's next request → 401 and a clean redirect to login with a sentence (`login-session-notice`) | – |
| R11-USR-5 | new room visible | After ADM creates **Z 999** (ADM-2), searches it in find-room and the room list | Appears with its features; bookable | – |
| R11-USR-6 | new feature usable | After ADM adds the typed feature "Akıllı tahta" to A 105, filters by it | A 105 found; the reason names the feature | M-04 |
| R11-USR-7 | e-mail template (feature 54) | Reads the decision mail after ADM-7 changes the template subject | New subject; HTML + text parts; initials only | – |

### R11 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R11-ACA-1 | approval rule by room type | ADM-4 adds a rule on type "Laboratuvar": requests a lab room on `D3` P2 | 202 with the rule shown; a non-lab room on the same slot books directly (`rules` mode) | M-05 |
| R11-ACA-2 | holiday effect | After ADM-6 adds a holiday on `D5`, opens the week | `D5` closed; the series preview (if any) skips it | – |
| R11-ACA-3 | period grid effect (`/admin/schedules`) | After ADM-6 renames P11 to end 17:20, opens `/bookings` | Period labels follow; existing bookings keep their period index | M-03 |
| R11-ACA-4 | invitation path (feature 62) | ADM invites `davet.test@smartsched.local` with a local password; ACA opens the invite link in a fresh context | Set-password page (`set-password-form`), strength count, then login works | `M-all@/login` invite variant, M-12 |
| R11-ACA-5 | `/login` with several providers (feature 63) | After ADM-8 configures two providers (disabled), looks at `/login` | At most 3 equal-weight buttons + "Diğer giriş yolları"; disabled providers hidden | M-02, M-05 `login-submit` |
| R11-ACA-6 | webhook visibility | Looks for any webhook/integration control as a teacher | None visible; API `GET /webhooks` → 403 | – |
| R11-ACA-7 | department list hygiene | `/bookings` "Bölüm" lens after ADM edits a department name in `/admin/departments` | Renamed everywhere; no duplicate (PER-F23) | – |

### R11 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R11-ADM-1 | PER-F07 IA count + F-11 S01 | Counts sidebar entries, Kurulum sections, Ayarlar tabs (record the numbers); creates `deneme.test@smartsched.local` "D. T." TEACHER, edits, disables, re-enables; changes USR's role to PLANNER and back | Counts in the report (PER-F07 part open); user flows work; invite mail switch (`feature 74`) on only with SMTP | `M-all@/admin/users`, M-05 `users-new`, M-04 dialog |
| R11-ADM-2 | F-11 S03–S05 | Limited user-admin role (users only); as `limited.admin`: tries to grant ADMIN → refused (feature 33); creates room **Z 999** (40 seats, group A, exam capacity 20) as admin; uploads a photo | No escalation; room created with exam capacity (`room-exam-capacity`); photo lightbox | `M-all@/admin/roles`, `M-all@/admin/rooms`, M-05 `room-create` |
| R11-ADM-3 | `/admin/booking-rules` (features 32, 70) | New policy: quiet hours after P9 for TEACHER; a blackout on `D2` "Bakım"; an exam-week overlay "PC labs ≤ 2 active bookings per person"; reads `policy-why` | Policies saved and enabled; the why panel lists violations for a sample booking | `M-all@/admin/booking-rules`, M-04 `policy-sheet` |
| R11-ADM-4 | F-11 S06 + S08 | Typed feature "Akıllı tahta" (boolean) added to A 105; features from the starter template; approval rule on room **type** "Laboratuvar" | Features table updated (`feature-save`); rule saved; `/rooms/facets` lists the new feature | M-07 features as cards |
| R11-ADM-5 | `/settings?tab=slots` (feature 55) + `?tab=solver` | Slot display → 30-min blocks; solver weights: one weight changed and saved | Both saved; audit rows; solver table one column at 390 with inputs ≥ 16 px (T-R2-29) | M-05 `save-solver`, M-10 |
| R11-ADM-6 | `/admin/holidays`, `/admin/schedules`, `/admin/weeks` (AS-15) | Holiday on `D5` "Deneme tatili"; period grid P11 end 17:20; `/admin/weeks`: term weeks + season profiles (`season-profiles`): proposes a profile, reads the evidence | Holiday saved (`holiday-save`), grid saved, weeks editable; season profile proposed → awaiting (`profile-awaiting`), activation needs a second step; `/settings?tab=general` M-05 (F-RF2-1 re-check) | `M-all@/admin/holidays`, `M-all@/admin/weeks`, M-05 |
| R11-ADM-7 | `/admin/email` (feature 53/54) | Provider preset "Diğer SMTP" to the sink; DNS check (`mail-dns-run`); edits the decision template subject; sends a test | Status "SENT"; DNS check reports honestly (no records on this host); template preview updates | `M-all@/admin/email`, M-10 |
| R11-ADM-8 | `/admin/integrations` + `/admin/authentication` (features 57–61, 29, 36) | Gallery: opens the webhook guided setup to a sink URL `http://127.0.0.1:1/hook` (SSRF guard), rotates the secret; channels card (Apprise) read; adds a Google Workspace IdP **disabled** with a fake client id; break-glass stays | Webhook refused or marked unreachable with the SSRF reason; secret shown once; IdP saved disabled, console values with "Kopyala"; break-glass local admin login still works (F-12 S17) | `M-all@/admin/integrations`, M-04 `setup-sheet`, M-05 `guided-save` |

## R12 · deep: sign-in, sessions, SSO, language and motion (**keyboard only**, **tablet** on cases 1–4)

Precondition: TTL stack (`JWT_EXPIRE_MINUTES=2`) on the `+200` ports for the expiry cases; SSO configured per F-12 S11 via API with fake values (guards only).

### R12 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R12-USR-1 | F-12 S01–S02 | Keyboard login: empty submit, wrong password, Caps Lock on | Field errors, generic wrong-credentials sentence, Caps Lock hint (U-20); LoAF while typing recorded (AUX-10) | tablet `M-all@/login`, M-12 |
| R12-USR-2 | F-12 S03–S04 | Login, landing, logout via keyboard | Lands on `/bookings`; logout returns to `/login` with a notice; back button does not re-enter the app | tablet M-05 |
| R12-USR-3 | F-12 S05 | Password change on `/profile` with a weak new password, then a strong one | Weak refused with the rule; strong saved; other sessions revoked (feature 34) | tablet M-10 |
| R12-USR-4 | F-12 S08 (TTL stack) | Logs in, waits 2.5 min, presses a button | Clean expiry: one sentence, redirect to login, return to the same page after login; no toast storm (U-05) | tablet – |
| R12-USR-5 | F-12 S07 | "Parolamı unuttum" with a code from the sink | Code form (`/reset-password` → "Kodum var"), wrong code refused, right code resets (U-21) | M-05 |
| R12-USR-6 | F-13 A | Language EN → walk `/bookings`, `/my-bookings`, `/find-room`, back to TR | Complete; browser `lang` attribute follows | – |
| R12-USR-7 | F-12 S10 | 390 px login with the keyboard open | Submit visible above the keyboard (M-12), no bottom-40 % rule here (R2-S-20) | M-12 |

### R12 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R12-ACA-1 | 2FA login (from R08 enrolment, or enrol now) | Login → `/login/verify`: wrong OTP, recovery code, "remember this device" | Wrong refused; recovery code works once; remembered device skips the next time (`mfa-remember`) | tablet `M-all@/login/verify`, M-12 |
| R12-ACA-2 | F-12 S06 | Forced password change set by ADM (ADM-3) | `/login/change-password` with "Kaydet ve devam et"; cannot skip | tablet M-05 |
| R12-ACA-3 | F-13 B | Reduced motion on the login hero and the sheets | Hero still, no animation; sheets open | – |
| R12-ACA-4 | F-12 S13–S15 (SSO guards) | Opens `/login` → Microsoft button → inspects the redirect URL; calls back with a bad state | Pinned tenant in the request; callback refuses (`signin-error-focus`); one-time ticket cannot be reused | tablet – |
| R12-ACA-5 | session list | Logs in from two contexts; ends the other from `/profile` | Other context signed out; the list shows device/time | M-07 |
| R12-ACA-6 | keyboard focus order on `/login` | Tab order: identifier → password → submit → forgot → SSO | Logical; focus visible; locale toggle reachable | – |
| R12-ACA-7 | F-13 C over F-02-like read | Keyboard through `/my-classes` and `/moderation/me` | No trap; Esc closes sheets | – |

### R12 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R12-ADM-1 | F-12 S11 | Provider config via API: missing tenant → 422; wrong redirect → 422; valid fake → 200 disabled | Guards hold; the admin UI (`/admin/authentication`) shows the same state | tablet `M-all@/admin/authentication` |
| R12-ADM-2 | F-12 S16–S17 | Invite with the provider; break-glass local login stays on | Invite mail in the sink; local admin login works with SSO on | tablet – |
| R12-ADM-3 | forced change + disable (feature 34) | Forces ACA's password change; disables `deneme.test`; `deneme.test` with the right password | Disabled → refused with a neutral sentence (M-42); tokens revoked | tablet M-04 |
| R12-ADM-4 | F-12 S09 | LDAP settings page with a fake host | "Bağlantıyı dene" disabled until user+password typed; failure honest; nothing stored in plain text | tablet M-10 |
| R12-ADM-5 | `/profile` sessions as admin | Ends all other sessions | Confirm dialog, count shown | M-04 |
| R12-ADM-6 | F-13 A admin | EN on `/admin/users`, `/admin/rooms`, `/runs`; back to TR | No Turkish leak in EN; raw term codes replaced by names (PER-F20) | – |
| R12-ADM-7 | keyboard `/admin/users` | Create a user with the keyboard only; filter by role | Dialog focus trap; Esc cancels; focus returns to `users-new` | – |
| R12-ADM-8 | `/setup` on a running stack | Opens `/setup` | Refused ("already set up"); `POST /org/setup` → 409 (M-01 race not re-run) | – |

## R13 · mix: cross-persona handovers, joint lectures (**dark**)

The three testers run **in lock-step** on one shared stack (admin's ports), each step waiting for the previous persona's step; the orchestrator sequences them. `approval_mode=all`.

### R13 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R13-USR-1 | chain 1 step 1 | Requests **A 207 · D1 · P2** "Bölüm toplantısı" | 202 pending | M-05 |
| R13-USR-2 | chain 1 step 3 | After ADM rejects (ADM-1) with "Salon o gün kapalı": reads the reason in `/my-bookings`, the bell and the mail | Same reason text in all three places (F-01 S09) | M-07 |
| R13-USR-3 | chain 1 step 4 | Re-requests the same slot after the rejection | Allowed (the rejected one does not count as a duplicate) or explained; no 500 | – |
| R13-USR-4 | chain 2 step 2 | ADM books A 202 `D3` P5 for USR (ADM-3); USR cancels it from `/my-bookings` | Cancel allowed for an admin-made booking in own name; ADM's bell notified | M-05 `cancel-selected` |
| R13-USR-5 | chain 3 | ACA's A 204 request (ACA-2) is pending; USR requests the **same** slot | Second request allowed as pending too, or refused with "başka talep var"; whichever, the admin drawer shows the competing one (`approval-other-rooms`/`approval-instances`) | – |
| R13-USR-6 | dark `/bookings` status | Pending/approved/rejected cells in dark | Distinguishable without colour alone (icon or text) | M-03 |
| R13-USR-7 | chain 4 | ADM switches `approval_mode` to `rules` mid-day (ADM-7); USR books A 202 `D4` P1 | Now a direct 201; the toast wording changes accordingly | – |

### R13 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R13-ACA-1 | chain 1 (mirror) | Requests **C 606 · D2 · P3–P4** "Telafi dersi"; ADM asks for another room by rejecting with suggestion A 206 (ADM-2) | Reason + suggested room shown (`reject-suggestion`, `request-suggestions`); one row for two periods (T-R1-13) | M-07 |
| R13-ACA-2 | chain 1 step 3 | Follows the suggestion: requests A 206 `D2` P3–P4 from the suggestion link | Pre-filled; 202 | M-05 |
| R13-ACA-3 | chain 1 step 5 | Withdraws **after** ADM approved (race): approve and withdraw within seconds | Either the approved booking can be cancelled (becomes a cancel) or the withdraw is refused with "zaten onaylandı"; the state is consistent in `/my-bookings` and `/approvals` | – |
| R13-ACA-4 | BME 102 joint lecture view | `/timetable?run=B0&subject=course:BME 102` Bahar Tuesday | Two programme sections shown as **one** pair at 13:30–15:50 in A 204 (150 + 25) or two chips flagged as siblings; the inspector names both programmes | M-08 |
| R13-ACA-5 | `/public/rooms/A204` Tuesday | Reads the public day view for A 204 on 2026-03-10 | One block 13:30–15:50 BME 102, no instructor name | – |
| R13-ACA-6 | chain 2 | ACA's wish on PSY 277 is **rejected** by ADM with a reason (ADM-5) | Wish shows "Reddedildi" + reason in Taleplerim; bell item | M-07 |
| R13-ACA-7 | dark `/moderation/me` | Status chips and the reason text in dark | Contrast OK | M-03 |

### R13 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R13-ADM-1 | chain 1 step 2 | Rejects USR's A 207 request, code "Salon kapalı", text "Salon o gün kapalı" | 200; reason stored; mail + bell | M-04 |
| R13-ADM-2 | chain 1 (ACA) | Rejects ACA's C 606 request with the suggestion **A 206** (`approval-other-room`) | Suggestion saved and shown to ACA | M-05 |
| R13-ADM-3 | BME 102 move together (ROADMAP calendar follow-up, open) | `/timetable` Bahar: moves BME 102 §1 (one programme's chip) to Wed P5–P7 | Either both sibling meetings move together / a sibling warning appears, or the known-open item is cited (`reopened`/`verified`), never a silent split | M-04 move sheet |
| R13-ADM-4 | chain 2 | Books A 202 `D3` P5 for USR; later receives USR's cancel notice | Notice names the room/date; audit links the two rows | – |
| R13-ADM-5 | chain 2 (wish) | Rejects ACA's PSY 277 wish with reason "Laboratuvar dolu" in the moderation console | Reason required; wish state `rejected`; nothing applied (feature 11) | M-04 |
| R13-ADM-6 | competing requests | Opens the drawer of ACA's A 204 request while USR's competing one exists (USR-5) | Drawer lists the competitor; approving one rejects or blocks the other with a reason | M-07 |
| R13-ADM-7 | mode switch mid-day | Switches `approval_mode` to `rules` while requests are pending | Pending ones stay pending and decidable; new bookings follow rules | – |
| R13-ADM-8 | dark approvals | `/approvals` list and drawer in dark | Contrast; group approve bar visible | M-05 `approval-group-approve` |

## R14 · mix: exam capacity and slow network (**reduced motion**)

Every primary action of this round runs with the 2.5 s API delay (§0.2); the exam data is `2026-FINAL` (read) and the exam settings of `/admin/booking-rules` and `/admin/rooms` (write).

### R14 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R14-USR-1 | slow find-room | 42 people, PC, `D1` P7–P8 under delay | "Aranıyor…" + `aria-busy`; results after the delay; no duplicate search on a second tap | M-14 |
| R14-USR-2 | slow book | Book A 105 `D1` P7 under delay; tap the submit twice | One request only; busy label "Gönderiliyor…" | M-14 |
| R14-USR-3 | slow quick reserve | `/reserve` under delay | Skeletons (`qr-hydrating`), then slots; receipt once | M-15 |
| R14-USR-4 | exam week overlay (feature 70) | During the exam-week overlay from R11-ADM-3 (ADM re-creates it here on `BT` weeks), makes a 3rd active PC-lab booking | Refused by the overlay with its sentence; 2 allowed | – |
| R14-USR-5 | slow `/my-bookings` | Open under delay; cancel one | Loading state, then cards; cancel busy label | M-14 |
| R14-USR-6 | slow bell | Open under delay | Spinner inside the panel, not a frozen button | M-02 |
| R14-USR-7 | slow login | Login under delay | "Giriş yapılıyor…" on the submit; no double submit | M-12 |

### R14 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R14-ACA-1 | exam list view | `/classes?kind=exams&q=NUT401` (admin opens for the academician on a shared screen) → ACA reads own exam duties in `/my-classes` or `/exams/invigilation` read-only if offered | Own duties only or a clear absence; the oral-exam room hint "büyük olmasına gerek yok" is not turned into an amphitheatre need (A-09) | M-07 |
| R14-ACA-2 | slow wish save | Adds a wish under delay, taps save twice | One wish; "Kaydediliyor…" | M-14 |
| R14-ACA-3 | slow `/moderation/me` | Open under delay | Skeleton (`moderation-skeleton`) then rows; no layout jump > 0.1 CLS | M-15 |
| R14-ACA-4 | slow `/my-classes` | Week switch under delay | Previous week stays visible with a busy state until the new one arrives | M-14 |
| R14-ACA-5 | slow feed fetch | `mine.ics` under delay (API-level) | Completes; no partial file | – |
| R14-ACA-6 | exam capacity awareness | Finds a room for an exam of 60 students in find-room (headcount 60, text "sınav") | Either exam capacity is used (A 105 exam capacity < 60 → "Küçük") or the report notes find-room ignores exam capacity | – |
| R14-ACA-7 | slow language switch | Switch EN under delay | Labels change once, not twice; no mixed state after reload | – |

### R14 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R14-ADM-1 | exam capacity on rooms | `/admin/rooms`: sets exam capacity of **A 105** to 25 (seats 60), of **Z 999** to 20 | Saved (`room-exam-capacity`); room cards show both numbers | M-10 |
| R14-ADM-2 | exam rooms policy | `/admin/booking-rules` exam section: exam weeks of 2026-FINAL, buffer 1 period, rooms A 105 + Z 999, slots | Saved; `exam-freed` shows what becomes free | M-04 |
| R14-ADM-3 | exam run capacity | Studio scope **2026-FINAL** exam period: generate; read unplaced exams | Exams over exam capacity are unplaced with the reason "sınav kapasitesi"; the planner never moves an exam by itself; by hand another day or hour is refused unless an administrator forces it with a reason, and changing only its room works | M-07 |
| R14-ADM-4 | A-08 hints | `/classes?kind=exams&q=PTL252` and `MBG224` inspector | Room hints parsed as requested rooms, not as definitive; `notes-unparsed` lists what was not understood | M-07 |
| R14-ADM-5 | slow publish | Publish the exam run under delay; press "Yayınla" twice | One publish; busy label; second press ignored; `run-published-check` | M-05 |
| R14-ADM-6 | BME 102 capacity | Inspector of BME 102 §1 in `B0`: 150 + 25 in A 204 | Inspector fit (`inspector-fit`) uses the **joint** total (175) against A 204's seats; or the report notes the sibling sum is missing (links to R13-ADM-3) | – |
| R14-ADM-7 | slow intake | `/onboarding` Job B under delay | Progress bar honest; no duplicate job on a second drop | M-14 |
| R14-ADM-8 | slow approvals group | Group approve 3 pending requests under delay | One API call per request or one bulk call; busy state on the bar; counts correct | M-05 `approval-group-approve` |

## R15 · mix: holidays, closed days, two tabs, session expiry (**EN interface**)

Precondition: the `BT` holiday exists (§0.3); ADM adds a second holiday on `D4` at the start; TTL stack for the expiry cases.

### R15 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R15-USR-1 | F-03 S09 | Find-room on the holiday date | Sentence "closed day" with the holiday's name; no results; no error | M-01 |
| R15-USR-2 | F-02 S03 as viewer of a series | ADM's series over `D1`–`D6` skips the `D4` holiday (ADM-1); USR views `D4` | Closed-day screen; the series row list in `/my-bookings` shows `D4` as skipped | M-05 |
| R15-USR-3 | two tabs | Tab A: book sheet open on A 202 `D5` P5; Tab B: books it; Tab A submits | Tab A gets the conflict sentence and alternatives (`book-other-rooms`); no silent overwrite | – |
| R15-USR-4 | two tabs language | Tab A switches to TR; Tab B (EN) performs an action | Tab B's next render follows the profile language or stays consistent until reload; no mixed toast | – |
| R15-USR-5 | expiry mid-form (TTL) | Opens the book sheet, waits past expiry, submits | One sentence, login, return to `/bookings?date=D5`; the note is not lost or is clearly discarded | M-12 |
| R15-USR-6 | weekend view | `/bookings` on the Saturday of `D1`'s week | Empty weekend handled: "no periods today" or weekend hidden; "next week" goes to the coming week (PER-F01/F11 re-check) | M-08 |
| R15-USR-7 | past month navigation | Date picker → October 2026 | Past days read as past, not "too close" (PER-F10); nothing bookable | M-04 date picker sheet |

### R15 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R15-ACA-1 | holiday in `/my-classes` | Week containing the `BT` holiday | Day marked as holiday with the name; no classes drawn on it | M-08 |
| R15-ACA-2 | request on a holiday by URL | `POST /bookings` for the holiday date via the UI's date param manipulation (`/bookings?date=<holiday>` then a cell) | No cell is bookable; API → 422 `closed_day` if forced | – |
| R15-ACA-3 | two tabs wish | Adds the same wish in two tabs | Second → "already exists" sentence; one wish | – |
| R15-ACA-4 | expiry on Taleplerim (TTL) | Waits past expiry; taps "Geri çek" | Clean re-login; the withdraw is not performed silently | – |
| R15-ACA-5 | EN holiday names | Holiday names in EN mode | Shown as stored (TR name) with an EN label "Holiday"; no crash | – |
| R15-ACA-6 | term boundary | `/my-classes` next week beyond the term end | "Term ends" sentence; next disabled | M-02 |
| R15-ACA-7 | feed on holiday | `mine.ics` includes nothing on the holiday; a room feed shows the holiday as an all-day event if implemented | Record which; no duplicate events | – |

### R15 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R15-ADM-1 | holiday + series | Adds holiday `D4` "Deneme"; series A 202 P5 `D1`–`D6` | Preview marks `D4` "Skipped · holiday"; summary counts right | M-07 |
| R15-ADM-2 | holiday edit after bookings | Edits the `D4` holiday to a 2-day range (`holiday-edit-end`) covering `D4+1` | Existing bookings on `D4+1`: warned or listed as conflicts (`/admin/conflicts`) | M-04 |
| R15-ADM-3 | delete holiday | Deletes the `D4` holiday | Day opens again; the skipped series date is **not** auto-created (report) | – |
| R15-ADM-4 | two tabs approvals | Approves the same request in two tabs | Second → "already decided" sentence; one decision in audit | – |
| R15-ADM-5 | expiry in a wizard (TTL) | Programme wizard draft; expiry; next step | Re-login; draft resumes (`draft-resume`) | – |
| R15-ADM-6 | closed day in the timetable | `/timetable` week with the holiday | Column marked; moves onto the holiday refused | M-08 |
| R15-ADM-7 | `/admin/weeks` term weeks | Marks week 7 of `BT` as a non-teaching week | `/bookings` and the series preview treat it as closed or "no timetable" (`book-no-timetable-confirm`) | M-07 |
| R15-ADM-8 | EN admin dates | Date formats on `/admin/holidays`, `/admin/sessions`, `/admin/audit` in EN | Consistent EN format; no TR month names | – |

## R16 · regression of R01–R04 in random order, 200 % zoom; tablet on cases 1–4 (TR)

The orchestrator shuffles the case order per tester (seed = round SHA). Each case re-runs an R01–R04 case under a new condition.

### R16 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R16-USR-1 | R01-USR-2 at 200 % | Request A 202 `D1` P5 at 720×450 dsf 2 | No horizontal scroll; the sheet usable; submit visible | tablet `M-all@/bookings` |
| R16-USR-2 | R02-USR-1 tablet | Find-room at 768 | Form two columns at most; results table or cards; `fr-search` ≥ 44 px | tablet M-02 |
| R16-USR-3 | R03-USR-6 | `/find-room` and `/reserve` at 200 % | Reflow (F-MA-1 re-check) | tablet – |
| R16-USR-4 | R01-USR-5 tablet | Quick reservation at 768 | ≤ 5 taps; chips ≥ 44 px | tablet `M-all@/reserve` |
| R16-USR-5 | R02-USR-7 | Cancel with undo from the toast | Undo restores within the toast's life | M-06 |
| R16-USR-6 | R04-USR-7 | Closed day at 200 % | Text wraps; link reachable | – |
| R16-USR-7 | tab bar at 320 | Phone at 320×568 | Tab labels not clipped (F-MA-2 re-check), two lines allowed | M-09 |

### R16 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R16-ACA-1 | R01-ACA-1 tablet | `/my-classes` at 768 | Grid readable; arrows ≥ 44 px | tablet `M-all@/my-classes` |
| R16-ACA-2 | R01-ACA-3 at 200 % | Taleplerim at 720×450 | Cards; no sideways scroll | tablet – |
| R16-ACA-3 | R03-ACA-1 tablet | Own timetable at 768 (board view "Pano" allowed by M-08) | Board or agenda; column tag ≥ 12 px (F-MB-2 re-check) | tablet M-08 |
| R16-ACA-4 | R02-ACA-5 tablet | Room detail at 768 | Week grid inside; photo lightbox closes with Esc | tablet M-01 |
| R16-ACA-5 | R01-ACA-5 | Withdraw at 200 % | Confirm reachable | – |
| R16-ACA-6 | R04-ACA-1 | `.ics` export again after a move by ADM | Export reflects the move | – |
| R16-ACA-7 | R03-ACA-4 | Wish add with the reason field at 200 % | Field grows; save visible | – |

### R16 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R16-ADM-1 | R04-ADM-8 + F-MB-1 | `/admin`, `/dashboard` CLS at 390 and 768 | CLS ≤ 0.1 or `reopened F-MB-1` with numbers | tablet M-15 |
| R16-ADM-2 | R03-ADM-5 tablet | Keyboard-less timetable move at 768 (tap, drag not required) | Move via the inspector sheet; `move-confirm` reachable | tablet M-05 |
| R16-ADM-3 | R02-ADM-2 tablet | Series preview at 768 | Preview rows readable; summary visible | tablet M-07 |
| R16-ADM-4 | R04-ADM-1 tablet | `/onboarding` Job A at 768 | Drop zone usable (file chooser), council rows | tablet `M-all@/onboarding` |
| R16-ADM-5 | R01-ADM-3 at 200 % | Reject dialog at 720×450 | Codes list scrolls inside; text field visible | – |
| R16-ADM-6 | R03-ADM-4 at 200 % | Publish dialog | Acknowledgements and the button visible without horizontal scroll | – |
| R16-ADM-7 | R04-ADM-6 | `/import` season mismatch again with a Güz file onto Bahar | Mirror-case warning; still no apply | – |
| R16-ADM-8 | R03-ADM-3 | Run report at 200 % | Tabs scroll (`run-tabs-scroller`), verdict readable | – |

## R17 · adversarial inputs, double submit, permission refusals by URL (TR)

Every typed text of this round comes from the "wrong text" and "long text" rows of §0.4. Nothing here may produce a 500 or a stack trace in the UI.

### R17 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R17-USR-1 | note injection | Book note "DROP TABLE bookings;--" and "<b>x</b>" | Stored as text, rendered escaped in `/my-bookings`, the approvals drawer and the mail | – |
| R17-USR-2 | long note | 600-character note with ğüşıöç and an emoji | Counter or limit; card wraps; mail not broken | M-01 |
| R17-USR-3 | double submit everywhere | Double-tap on: book submit, cancel confirm, profile save, find-room "Ara", quick-reserve submit | One effect each; buttons disabled while busy | M-14 |
| R17-USR-4 | URL permission refusals | `/admin/users`, `/generate`, `/moderation/learning`, `/runs/1`, `/onboarding`, `/exams/invigilation`, `/analytics/forecast` as TEACHER | Each refused with the same polite screen; API calls → 403 with no body leak | – |
| R17-USR-5 | tampered booking id | `/my-bookings` → edits another user's booking id in the URL/sheet (`PUT /bookings/<other>`) | 403/404; UI sentence | – |
| R17-USR-6 | `{{7*7}}` in profile name | Changes display name to "{{7*7}} P. T." | Rendered literally everywhere (bell, approvals, mail) | – |
| R17-USR-7 | oversized upload | Drops a 30 MB file on any drop zone offered to a user (helper) | Body-size fence (feature 46): refused with a sentence, no hang | – |

### R17 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R17-ACA-1 | wish reason injection | Reason "<script>alert(1)</script>" | Escaped in Taleplerim and the console | – |
| R17-ACA-2 | priority API as academician | `PUT /terms/<guz>/moderation/priority` for own section | 403 | – |
| R17-ACA-3 | double submit wish/withdraw | Double-tap save and withdraw | One effect each | M-14 |
| R17-ACA-4 | other person's page | `/moderation/people/<P1>` and `/moderation/me?person=<P1>` | Refused or own data only; no other person's wishes | – |
| R17-ACA-5 | feed token guessing | `GET /calendar/feeds/<random>/mine.ics` ×20 | 404s, rate limit after N (feature 46), no timing leak noted | – |
| R17-ACA-6 | find-room text injection | Text "yarın 14:00 60 kişi; DROP" | Parsed what it can (U-25) and ignores the rest; no error | – |
| R17-ACA-7 | 2FA brute force | 6 wrong OTPs in a row on `/login/verify` | Lockout or delay with a sentence (feature 46 rate limits) | M-12 |

### R17 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R17-ADM-1 | room code injection | New room code "<b>Z 998</b>", name 600 chars | Code validated (pattern), name limited; escaped in lists | – |
| R17-ADM-2 | role escalation attempt | As `limited.admin` (users only): `PUT /roles/<admin role>` to add `planning.publish` | 403 (feature 33); UI never offered it | – |
| R17-ADM-3 | constraint guard | Studio rule with an empty match `{"match":""}` via UI shortcut or API | 422 (M-47); the UI never lets an empty rule save | – |
| R17-ADM-4 | double publish / double generate | Press "Oluştur" twice, "Yayınla" twice | One run, one publish | M-05 |
| R17-ADM-5 | webhook SSRF | Webhook URL `http://169.254.169.254/` and `http://localhost:8000/` | Refused by the SSRF guard (feature 29) with a sentence | – |
| R17-ADM-6 | CRBS DSN with credentials | `/import?kind=crbs` DSN `mysql://u:p@127.0.0.1:18951/crbs` | Dry run attempted or refused; the password never shown in the UI, audit or logs (M-23) | – |
| R17-ADM-7 | KVKK unmasked upload | Uploads the raw seed workbook (names) to `/onboarding` | 422 `kvkk_seed_workbook` / `kvkk_unmasked_names` with a TR sentence (FIX-J) | – |
| R17-ADM-8 | audit filter injection | Audit filter text "' OR 1=1 --" | Empty result, no error | – |

## R18 · reload mid-flow and the back button everywhere (**dark**)

Each case: do the first half, then `page.reload()` or `page.goBack()`, then finish. Report what survived and what was lost; losing typed text is minor, losing or duplicating data is major.

### R18 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R18-USR-1 | book sheet reload | Note typed, reload | Nothing saved; grid back on the date; no stale sheet | – |
| R18-USR-2 | `/my-bookings?series=1` reload ×5 | Reload five times | No React #418 in any load (F-RF2-2 re-check) | – |
| R18-USR-3 | quick reserve back | Day → slot → back | Previous choice kept; no duplicate receipt | M-05 |
| R18-USR-4 | find-room back | Results → room detail → back | Results and filters kept (scroll position too) | – |
| R18-USR-5 | lens menu reload | Lens "Ay" chosen, reload | Lens persisted in URL or storage (RF-M #5 context) | M-04 |
| R18-USR-6 | profile save then back | Save language, back | No "unsaved" trap; the saved value stays | – |
| R18-USR-7 | consent step back | Calendar link consent → back | No link created; card state consistent | – |

### R18 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R18-ACA-1 | wish sheet reload | Reason typed, reload | Not saved; sheet closed | – |
| R18-ACA-2 | `/my-classes` week → reload | Week N chosen, reload | Same week shown (URL carries the date) | – |
| R18-ACA-3 | withdraw confirm → back | Dialog open, browser back | Dialog closes, nothing withdrawn, page stays | – |
| R18-ACA-4 | 2FA setup sheet reload | Reload between QR and verify | Setup restarts cleanly (`setup-restart`); the half secret is not active | M-04 |
| R18-ACA-5 | passkey add reload | Reload mid-ceremony | No orphan passkey listed | – |
| R18-ACA-6 | Taleplerim term switch → back | Güz → Bahar → back | Back returns to Güz | – |
| R18-ACA-7 | bell panel reload | Panel open, reload | Unread count unchanged; nothing marked read by the open alone | – |

### R18 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R18-ADM-1 | studio reload | Rules added, reload between steps | Draft rules kept (studio state) or a clear "draft lost" — record which; no partial run | – |
| R18-ADM-2 | programme wizard reload | Step 3 reload | `draft-resume` continues at step 3 | M-05 |
| R18-ADM-3 | intake job reload | Reload during progress | Progress continues from the server state; no second job | – |
| R18-ADM-4 | reject dialog back | Code chosen, back | Dialog closed, nothing decided | – |
| R18-ADM-5 | move sheet reload | Move preview open, reload | No move applied; chip in the old place | – |
| R18-ADM-6 | publish dialog back | Acks ticked, back | Not published | – |
| R18-ADM-7 | settings dirty capsule reload | Change two cards in `/settings?tab=general`, reload | "Unsaved" warning (`org-unsaved`) or a clean discard; nothing half-saved | M-05 |
| R18-ADM-8 | user dialog reload | New user half typed, reload | No user created | – |

## R19 · keyboard regression of F-01…F-04 plus admin screens (**keyboard only** on desktop)

### R19 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R19-USR-1 | F-13 C F-01 | Request, see pending, withdraw — keyboard only | Complete; focus never on `<body>` after an action | phone taps |
| R19-USR-2 | F-13 C F-02-read | Navigate days/weeks with the documented keys; open a booked cell's info | Works; `Esc` closes (U-08) | – |
| R19-USR-3 | F-13 C F-03 | Find-room end to end | Complete (R06-USR-6 repeat on a new SHA) | – |
| R19-USR-4 | F-13 C F-04 | My bookings: select, cancel, calendar link create/copy | Copy via keyboard (button) works; link not read aloud twice | – |
| R19-USR-5 | drag by keyboard | Shift+arrows select 3 periods in `/bookings`, Enter | Multi-period request (U-24) | – |
| R19-USR-6 | focus visible sweep | Every stop on `/bookings`, `/my-bookings`, `/find-room` | Visible focus ring (axe `focus-order-semantics`) | – |
| R19-USR-7 | date picker keyboard | Enter opens, arrows move, Enter picks (U-15) | Grid date changes | – |

### R19 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R19-ACA-1 | Taleplerim keyboard | Wish add/withdraw, history expand | Complete | – |
| R19-ACA-2 | `/my-classes` keyboard | Week nav + class detail | Complete | – |
| R19-ACA-3 | 2FA login keyboard | OTP entry, remember toggle, submit | Complete | – |
| R19-ACA-4 | sheet focus trap | In any sheet: Tab cycles inside; Shift+Tab from the first goes to the last | Trap holds; Esc returns focus to the opener (A-18 labelled dialogs) | – |
| R19-ACA-5 | palette keyboard | Ctrl+K "Derslerim" Enter | Opens `/my-classes` | – |
| R19-ACA-6 | bell keyboard | Open, arrow, Enter, Esc | Focus returns to the bell | – |
| R19-ACA-7 | language switch keyboard | EN then TR via `/profile` | Complete | – |

### R19 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R19-ADM-1 | `/approvals` keyboard | `a` approve, `r` reject with code, arrows between requests (M-33) | Complete; focus kept | – |
| R19-ADM-2 | `/admin/users` keyboard | Create, edit role, disable | Complete; dialog trap; focus back to the row | – |
| R19-ADM-3 | `/admin/rooms` keyboard | Create Z 997, add a feature value | Complete | – |
| R19-ADM-4 | moderation keyboard (spec phase19 §7) | Console search, open person, change priority, save | Complete; focus stays on the control (T-R2-25 re-check) | – |
| R19-ADM-5 | timetable keyboard (M-16) | Tab to a chip, Enter, "Taşı…", arrows to the new slot, Enter, undo | Complete (F-10 S01–S04) | – |
| R19-ADM-6 | studio keyboard | Scope → classes → rules → pre-check → generate | Complete; the bottom bar reachable | – |
| R19-ADM-7 | sidebar keyboard (M-45) | Tab from the skip link through the sidebar; collapse/expand groups | Order logical; group toggles announced | – |
| R19-ADM-8 | `/admin/audit` keyboard | Filters sheet, row expand, "Geri al" | Complete | – |

## R20 · release candidate sweep (**EN interface**, **tablet** on cases 1–4)

Each persona runs the **flow acceptance** block of its flows (the "Flow acceptance" section at the end of each F-xx) as a checklist, plus the §0.5 list. A case is PASS only when every acceptance line holds on desktop and phone (and tablet where listed).

### R20 · USR

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R20-USR-1 | F-01 acceptance | All F-01 acceptance lines for staff | All hold | tablet `M-all@/bookings`, `/my-bookings` |
| R20-USR-2 | F-03 acceptance | All F-03 lines | All hold | tablet `M-all@/find-room` |
| R20-USR-3 | F-04 acceptance | All F-04 lines for staff (S12 SKIP) | All hold | tablet `M-all@/my-bookings` |
| R20-USR-4 | `/reserve` + `/rooms` sanity | Quick reservation and the rooms list | PASS on both | tablet `M-all@/reserve`, `/rooms` |
| R20-USR-5 | F-12 acceptance (staff lines) | Login, logout, password, reset | All hold | – |
| R20-USR-6 | F-13 acceptance (staff) | EN, reduced motion sample, keyboard sample | All hold | – |
| R20-USR-7 | §0.5 re-check (user side) | RF-M #5, F-RF2-2, F-MA-1, F-MA-2, PER-F10/F11/F12/F15/F16/F22 | Each `verified`/`reopened` with evidence | M-09, M-02 |

### R20 · ACA

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R20-ACA-1 | F-05 acceptance (academician lines) | Taleplerim self-view lines | All hold | tablet `M-all@/moderation/me` |
| R20-ACA-2 | `/my-classes` acceptance (PER-F09) | Week view, unplaced, subscription links | All hold | tablet `M-all@/my-classes` |
| R20-ACA-3 | F-04 S09 + feature 64 | Room/department feeds and the Derslerim feed | All hold | tablet – |
| R20-ACA-4 | F-10 S10 + `.ics` export | No planner controls; export | All hold | tablet `M-all@/timetable` |
| R20-ACA-5 | 2FA + passkey acceptance | Enrol, verify, recovery, passkey login, remove | All hold | M-04 |
| R20-ACA-6 | F-13 acceptance (academician) | EN sweep of own screens | No TR leak | – |
| R20-ACA-7 | §0.5 re-check (academician side) | T-R1-13, PER-F02, PER-F09, CAL-12 (absent, not a finding) | Each `verified`/`reopened` | – |

### R20 · ADM

| # | Flow / route | Scenario (data) | Expected | Phone (MOBILE) |
|---|---|---|---|---|
| R20-ADM-1 | F-02 + F-06 acceptance | Series, scopes, undo; suggestions and memory | All hold | tablet `M-all@/bookings`, `/moderation/learning` |
| R20-ADM-2 | F-07 + F-08 acceptance | Wizard and intake (fresh stack for F-08) | All hold | tablet `M-all@/programs/new`, `/onboarding` |
| R20-ADM-3 | F-09 + F-10 acceptance | Studio, run report, publish; timetable moves | All hold | tablet `M-all@/generate`, `/runs/[id]`, `/timetable` |
| R20-ADM-4 | F-11 + F-12 acceptance | Admin setup; SSO guards (S18 BLOCKED) | All hold | tablet `M-all@/admin/users`, `/admin/rooms`, `/admin/approval-rules` |
| R20-ADM-5 | MOBILE §3 route matrix sanity | Every admin route row of MOBILE.md §3 once at 390: `M-01`, `M-02`, `M-05` | Each row PASS or an `FL-RT-nnn` | M-01, M-02, M-05 on every route |
| R20-ADM-6 | analytics/exams/integrations sanity | `/analytics/heatmap`, `/analytics/forecast`, `/runs/compare`, `/exams/invigilation`, `/exams/advisor`, `/admin/integrations`, `/admin/ops`, `/admin/kvkk`, `/ai/faculty` load without error | PASS each | M-15 on each |
| R20-ADM-7 | §0.5 re-check (admin side) | F-MB-1, F-RF2-1, F-CH-1…4, F-WG-1, HB-23c, T-R2-25, PER-F05/F07, BME 102 move-together, AS-12/15 | Each `verified`/`reopened`/`open by decision` | M-15 |
| R20-ADM-8 | `/admin/ops` (features 47–49) | Service cards, firing alerts, grouped errors (trigger one browser error on purpose and find it), logs tail, `/metrics` reachable from the panel link | Cards honest (no Grafana → "off" state), the error appears grouped, metrics text/plain | `M-all@/admin/ops`, M-07 |

---

## 21. Coverage matrix: docs/features.yml row × round

`x` = at least one case of that round exercises the row (the case text names the feature or its screen). Rows with no `x` are the features that have **no screen** to test in a persona round; they are covered by pod CI or by API-level checks and are listed under the table.

| # | Feature (features.yml order) | Status | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | Note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 01 | Import of planning lists, exam lists, weekly room grids, a room mas… | done | · | · | · | x | · | · | · | · | · | · | · | · | · | · | · | x | x | · | · | · |  |
| 02 | Rules from settings, templates, the workbooks and, with an API key,… | done | · | · | x | · | · | · | · | · | · | · | · | · | · | · | · | · | x | · | x | · |  |
| 03 | Generator Studio: scope, classes, rules, pre-check with fixes, gene… | done | · | · | x | · | · | · | · | · | · | · | · | · | · | x | · | · | x | x | x | x |  |
| 04 | CP-SAT solver for a week, a month, the whole term or the exam perio… | done | · | · | x | · | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | x |  |
| 05 | Planner-level validator: stored runs re-checked against the raw wor… | done | · | · | x | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | x | seen in the run report's data notes, no dedicated screen |
| 06 | Calendar with six views and an inspector; move with a server check,… | done | · | · | x | · | · | · | · | · | · | · | · | · | · | · | · | x | · | x | x | · |  |
| 07 | Publish button with a scope confirmation; the publish guard refuses… | done | · | · | x | · | x | · | · | · | · | · | · | · | · | x | · | · | x | x | · | x |  |
| 08 | Exports to Excel, CSV and iCal | done | · | · | · | x | · | · | x | · | · | · | · | · | · | · | · | x | · | · | · | · |  |
| 09 | Relaxation policy when not every class fits: lock_first (default) o… | done | · | · | x | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | x | policy shown in the run report and the term card; no dedicated case |
| 10 | Moderation tab: per class, person and request, with priority change… | done | · | · | · | · | x | · | · | · | · | · | · | · | x | · | · | · | · | · | x | x |  |
| 11 | Academicians add their own room, building or time wishes for their… | done | · | · | x | · | x | · | · | · | · | · | · | · | x | · | · | · | x | x | · | · |  |
| 12 | Learned suggestions from earlier terms, with a resettable memory (p… | done | · | · | · | · | x | · | · | · | x | · | · | · | · | · | · | · | · | · | · | x |  |
| 13 | Programmes from scratch: faculties, programmes, courses, sections a… | done | · | · | · | · | · | x | · | · | · | · | · | · | · | · | x | · | · | x | · | x |  |
| 14 | Scenario comparison (A/B runs side by side), utilisation heatmaps,… | done | · | · | · | x | · | · | x | · | · | · | · | · | · | x | · | · | · | · | · | x |  |
| 15 | Structured intake through the Ingestion Council: xlsx, xls, ods, cs… | done | · | · | · | x | · | x | · | · | · | · | · | · | · | x | · | x | · | x | · | x |  |
| 16 | AI-assisted intake of pdf, docx, txt, eml and images; every extract… | done | · | · | · | x | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | x | 'needs AI' lane only; the AI route is SKIP without a key |
| 17 | Schedule map to a baseline import run, so a re-solve keeps the publ… | done | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · | · | · | · | · |  |
| 18 | Intake memory: confirmed column mappings and lexicon additions reme… | done | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · | · | x | · | · |  |
| 19 | Booking grid by day or by room; single, recurring and multi booking… | done | x | x | · | x | · | · | · | · | · | · | x | · | x | · | x | x | · | · | x | · |  |
| 20 | Reservation panel: click a free slot, drag to book several periods,… | done | x | · | x | x | · | · | · | · | · | · | · | · | · | · | · | · | · | · | x | · |  |
| 21 | Calendar sync: private ICS feed links (my bookings, a room, a depar… | done | · | · | · | · | · | · | · | x | x | · | · | · | · | x | x | · | x | · | · | x |  |
| 22 | Typed room features and find-a-room with ranked results and reasons | done | · | x | · | · | · | · | · | · | · | · | x | · | · | x | · | x | · | · | x | x |  |
| 23 | Approvals by designated approvers: rules per room, room group or ro… | done | x | · | · | · | · | x | · | · | · | · | x | · | x | x | x | · | · | · | x | x |  |
| 24 | Append-only audit log with a viewer, CSV export and undo of booking… | done | x | x | · | · | · | x | · | · | x | · | · | · | · | · | · | · | x | · | x | · |  |
| 25 | In-app notifications (bell) next to the e-mail outbox | done | x | · | · | · | x | x | x | x | · | · | · | · | x | · | · | · | · | x | x | · |  |
| 26 | Approval-first bookings: every request can go to an admin first; a… | done | x | · | · | · | · | · | · | x | · | · | · | · | x | · | · | · | · | · | · | x |  |
| 27 | Organisation switch for calendar sync with a dated KVKK sign-off; o… | done | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · | · | · |  |
| 28 | Google Calendar and Microsoft 365 push, once an administrator enter… | done | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · | · | · |  |
| 29 | Signed outgoing webhooks (HMAC-SHA256) with an SSRF guard, off by d… | done | · | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | x | · | · | · |  |
| 30 | CRBS legacy upgrade: import a running classroombookings database wi… | done | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | x | · | · | · | dry run only; needs a CRBS dump (R1-M-36 never had one) |
| 31 | CRBS superset gate: every classroombookings behaviour and screen ha… | done | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | not a screen: the CRBS gate is a test suite in pod CI |
| 32 | Conflict resolver after publishing, booking policies, a public day… | done | · | · | · | · | · | · | x | · | x | · | x | · | x | · | x | · | · | · | · | · |  |
| 33 | No privilege escalation: nobody grants or edits a role whose permis… | done | · | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | x | · | · | · |  |
| 34 | Sign-out, a password change, disabling an account and a role change… | done | · | · | · | · | · | · | · | x | · | · | x | x | · | · | · | · | · | · | · | · |  |
| 35 | Microsoft Entra ID sign-in pinned to the university tenant, with in… | done | · | · | · | · | · | · | · | · | · | · | x | x | · | · | · | · | · | · | · | · |  |
| 36 | Notification channels through Apprise (push, Telegram, WhatsApp/SMS… | done | · | · | · | · | · | · | · | x | · | · | x | · | · | · | · | · | · | · | · | · |  |
| 37 | Turkish and English interface; other stored language codes are kept… | done | x | · | · | · | x | · | · | · | x | x | · | x | · | · | x | · | · | · | · | x |  |
| 38 | One-command Docker deploy (PostgreSQL, FastAPI, Next.js, nginx; opt… | done | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | not a screen: deploy |
| 39 | Pod CI on a single AWS node: every gate in Docker for each new comm… | done | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | not a screen: pod CI |
| 40 | Seed profiles (institution or empty) and per-branch AWS pods | done | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | not a screen: seed profiles / pods |
| 41 | Docs that update themselves: generated blocks from the sources of t… | done | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | not a screen: generated docs |
| 42 | Design-system overhaul from the UI/UX review (sizing, controls, col… | done | · | · | x | · | · | · | · | x | · | · | · | · | x | · | · | · | · | x | · | · |  |
| 43 | README recordings and a real screenshot gallery for the current UI | in-progress | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | not a screen: recordings (in progress) |
| 44 | Mobile optimisation of every screen (390 and 768 px) | done | x | x | x | x | x | x | x | x | x | x | x | x | x | x | x | x | x | x | x | x |  |
| 45 | PostgreSQL row-level security on per-person tables (notifications,… | done | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | x | · | · | · | isolation checks only; RLS itself needs the PostgreSQL stack |
| 46 | Security hardening: rate limits (login, reset, SSO, password change… | done | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | x | · | · | · |  |
| 47 | Operations panel /admin/ops: service status cards (API, DB, queues,… | done | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | x |  |
| 48 | Grouped error tracking: backend exceptions / 5xx, ERROR log records… | done | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | x |  |
| 49 | Prometheus metrics (/metrics, multiprocess-safe; routes by template… | done | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | x |  |
| 50 | AI provider gateway chosen by admins: Anthropic (default), OpenAI,… | done | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · |  |
| 51 | AI usage metering per user (feature, provider, model, input / outpu… | done | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · |  |
| 52 | AI guardrails: deterministic scope classifier (code, translation, e… | done | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · |  |
| 53 | Guided SMTP setup shared by every admin: 12 provider presets (Googl… | done | · | · | · | · | · | · | · | x | · | · | x | · | · | · | · | · | · | · | · | · |  |
| 54 | Themed HTML + plain-text e-mails for every message (25 kinds, TR +… | done | · | · | · | · | x | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · |  |
| 55 | Slot display set by administrators (Ayarlar › Ders saatleri, also /… | done | · | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · |  |
| 56 | Quick reservation /reserve (Hızlı rezervasyon): day chips, a slot i… | done | x | · | · | · | x | · | · | · | · | · | · | · | · | x | · | x | · | x | · | x |  |
| 57 | Integrations gallery (Yönetim › Entegrasyonlar, /admin/integrations… | done | · | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | x |  |
| 58 | Guided n8n / Activepieces / Pipedream / Zapier webhook setup: platf… | done | · | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | x | · | · | · |  |
| 59 | Integration bell events integration.error and integration.secret_ex… | in-progress | · | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | in progress: observe the bell during R11-ADM-8 |
| 60 | Several identity providers set by administrators and shared by all… | done | · | · | · | · | · | · | · | · | · | · | x | x | · | · | · | · | · | · | · | · |  |
| 61 | Guided identity-provider setup (5 steps): console values built from… | done | · | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · |  |
| 62 | Invitations per provider: invite by e-mail with the provider or a l… | done | · | · | · | · | · | · | · | · | · | · | x | x | · | · | · | · | · | · | · | · |  |
| 63 | /login with several providers: equal-weight buttons in the admins'… | done | · | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · |  |
| 64 | Calendar export for academicians (backend): 'Derslerim' and 'Bölümü… | done | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · | · | x |  |
| 65 | Welcome guide per role (backend): audiences from permissions + the… | done | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · |  |
| 66 | Voice input for the AI fields: a clip of at most 120 s is transcrib… | backend-only | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · | backend only: no mic UI → SKIP |
| 67 | Voice metering and limits: audio seconds and modality per AI usage… | backend-only | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · | backend only: audio usage card read in R10-ADM-3/7 |
| 68 | Voice administration shared by every admin: speech capabilities, re… | backend-only | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · | backend only: voice admin card read in R10-ADM-7 |
| 69 | Adaptive scheduling (backend): server-side effective solver weights… | backend-only | · | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | backend only: effective weights read from the solver tab |
| 70 | Season profiles: versioned per-season solver weights, booking overl… | backend-only | · | · | · | · | · | · | · | · | · | · | x | · | · | x | · | · | · | · | · | · |  |
| 71 | Demand, peaks and forecasts with honest confidence: aggregate find-… | backend-only | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · | · | · | · | forecast page reads it; backend-only row |
| 72 | Learning versions and per-habit control: every refresh (manual, nig… | backend-only | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | versions + one habit edit |
| 73 | Class size edit on /classes is real (RF-01): PUT /requests/meetings… | done | · | · | x | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |  |
| 74 | Invite sheet e-mail switch on /admin/users (RF-03): 'Davet e-postas… | done | · | · | · | · | · | · | · | · | · | · | x | · | · | · | · | · | · | · | · | · |  |
| 75 | Yönetim › Katalog (RF-05): view, edit and delete the imported instr… | done | · | · | · | · | x | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |  |
| 76 | Two-step sign-in and passkeys (backend): authenticator app (stdlib… | done | · | · | · | · | · | · | · | x | · | · | · | x | · | · | · | · | x | x | x | x |  |

Rows with at least one round: 70 of 76. Rounds per row: median 2, maximum 20 (row 44, mobile: every phone pass).

### Features that no persona case can reach (not a screen)

- **31** (done) CRBS superset gate: every classroombookings behaviour and screen ha… — not a screen: the CRBS gate is a test suite in pod CI.
- **38** (done) One-command Docker deploy (PostgreSQL, FastAPI, Next.js, nginx; opt… — not a screen: deploy.
- **39** (done) Pod CI on a single AWS node: every gate in Docker for each new comm… — not a screen: pod CI.
- **40** (done) Seed profiles (institution or empty) and per-branch AWS pods — not a screen: seed profiles / pods.
- **41** (done) Docs that update themselves: generated blocks from the sources of t… — not a screen: generated docs.
- **43** (in-progress) README recordings and a real screenshot gallery for the current UI — not a screen: recordings (in progress).

### Route coverage check

Every `page.tsx` route of `smartsched/frontend/src/app` appears in at least one case: `/bookings` `/bookings/conflicts` `/bookings/conflicts/[run]` (R07-ADM-8), `/my-bookings`, `/find-room`, `/reserve`, `/approvals`, `/my-classes`, `/moderation` `/moderation/me` `/moderation/people/[id]` `/moderation/recreate/[id]` `/moderation/learning`, `/timetable`, `/classes`, `/requests` (R03-ACA-2 as the refused route; admins reach it through `/classes` views), `/rooms` `/rooms/[id]`, `/runs` `/runs/[id]` `/runs/compare`, `/generate`, `/import`, `/onboarding` `/onboarding/[id]`, `/programs/new` `/programs/new/[draftId]`, `/exams` (`/exams/advisor`, `/exams/invigilation`; the bare `/exams` is the invigilation index), `/analytics` (`/analytics/heatmap`, `/analytics/forecast`), `/dashboard`, `/profile`, `/settings` (tabs general, ai, solver, integrations, appearance, signin-security, slots), `/ai/faculty`, `/admin` and every `/admin/*` (access, ai, approval-rules, audit, authentication, booking-rules, catalog + 5 sub-pages, conflicts, departments, email, holidays, integrations + `[key]`, kvkk, ops, roles, rooms, schedules, sessions, settings, users, weeks, welcome), `/login` `/login/change-password` `/login/setup-2fa` `/login/verify` `/login/sso`, `/reset-password`, `/setup`, `/welcome`, `/public` `/public/buildings/[code]` `/public/rooms/[code]`, and the 404 route (`[...missing]`).

Not reached by a persona (by design): `/setup` on a **fresh** install beyond the refusal check (the installer is covered by `stack.sh up --fresh` and F-12's installer copy), and `/login/sso` beyond the guard checks (F-12 S18 stays BLOCKED without tenant credentials).
