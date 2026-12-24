# R05 · academician · round 5 (December loop) · 2026-12-24

Persona: ACA (`akademisyen.test@smartsched.local`, "A. T.", TEACHER linked to instructor 157, PSY 278 / PSY 277; phone first). Cases: CASE-BANK-2026-12 §R05 · ACA (7 cases) + the re-test duty (#63, #25, #64, #65, #66, #58, #16, #54, #55, #56). Round variant: **EN interface** (`PUT /auth/profile {"language":"en"}` for ACA and the planner helper before the first screen; Turkish on an EN screen is a finding; data words such as term, course and programme names are listed apart). Desktop 1440×900 + phone 390×844 (touch via `touch.mjs`, `assertTouch` before every reading; `touchState coarse:true controlHmd:44px` on every phone row).
Snapshot: stack commit `f8884556` (built frontend + live backend, round-3 fix PRs 78–82 included), shared stack web :3620, API :8620, SMTP sink `scratchpad/mail-r5`. `uptime` at start 08:35 (up 26 min, load 5.57/4), at the end 08:49 (load 2.51); three testers on one database, timing rows advisory. Report worktree head `f8884556`.
Dates: TODAY 2026-12-24 (Thu, Güz week 14) · BT = `2027-BAHAR` (id 4, active) · Güz 2026-27 = term 2, published full-term run 7 · D1 2027-02-04; the two-period request for #65/#16 was made on Thu 2027-02-11 C 606 P9–P10 (`curl/RT-65-16-setup-two-period-request.txt`).
Preconditions found: `approval_mode=all`; ACA 0 wishes before the round; `GET /moderation/me` → `default_term_id 2`, `terms` 4/2/1 with `has_classes false/true/true` (#55). Oracle (admin, `GET /terms/2/moderation/matchings`, 1031 rows): instructor 157 has exactly 4 rows — PSY 277 Mon P3–P5 A 308, PSY 277 Mon P7–P8 A 105, PSI 213, PSY 213 (`curl/F05-oracle-matchings.json`).
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-5/academician/` — `shots/` (37), `curl/`, `mail/0014-0015.eml` (redacted), `logs/{console,http,mobile}-<vp>.jsonl`, `results-{desktop,phone,final}.json`, `scripts/{lib,run,rt58,final}.mjs` (re-runnable: `node run.mjs <desktop|phone> [case…]`).

## BLUF

Counts (7 cases × 2 viewports = 14 rows): **PASS 10 · FAIL 0 · BLOCKED 2 · SKIP 0 · INCONCLUSIVE 2** (R05-ACA-4 blocked on both viewports: no admin publish hand-over within the hour; R05-ACA-6 "may decide" half inconclusive: the planner's memory page lists no suggestion cards). Re-tests: **#63 PASS · #25 SKIP (approver screens) · #64 FAIL (partial) · #65 PASS · #66 PASS · #58 PASS · #16 PASS · #54 PASS · #55 PASS · #56 SKIP (admin screens)**. New findings: 0 blocker · 0 major · 4 minor · 2 trivial.
1. **Taleplerim now opens on Güz 2026-27 with the 4 oracle rows and nobody else's** (#63/#55 fixed): EN labels throughout ("My requests", "Satisfied", "1 waiting · 0 accepted · 0 declined"), coordinator tabs absent, switching to Bahar 2027 shows "No classes in this term yet · You have no planning requests in Bahar 2027. · Reserve a room" and back again lists the 4 rows (desktop segments, phone native select 44 px / 16 px). On the phone the select has no `mine-term-select` testid (it sits on the hidden desktop segments) and focus falls to `<body>` after the switch (FL-R5-ACA-005, trivial).
2. **The case's time wish cannot be made as written**: every class of the academician is "day and time fixed by the department", so "Time window" for PSY 277 is refused up front with a clear EN sentence and a disabled "Send for review". A building wish (A block, note "Commute") goes through: toast "Your preference was sent for review", "1 waiting", `pending` on the API, `enabled:false`. The duplicate is refused with the right sentence — **printed twice** ("… waiting for the coordinator. this preference was already sent …"), the toast repeats it a third time, focus drops to `<body>` and the console logs three 409s (FL-R5-ACA-001, minor).
3. **Group withdraw is one call now** (#16 fixed): `POST /approvals/groups/1/withdraw 200` once, one approver mail + one requester copy (sink 13 → 15), one `approval.withdrawn` bell item for the admin and one for ACA; the phone confirm is a full-width bottom sheet 390 × 213 ending at 844 (#65 fixed), busy `aria-busy=true`, toast "Request withdrawn.", focus back on `my-request-1`.
4. **Theme follows the account** (#58/#54 fixed): "Dark" on the desktop → one `PUT /auth/profile {"theme":"dark"}`, a fresh phone context signs in dark (`html.dark`, body `rgb(13,14,18)`), "Light" from the phone restores it, focus stays on the chosen tab; `{"theme":"purple"}` → 422 with `message_tr`. The card still says "Saved for you on this browser." (FL-R5-ACA-004, trivial).
5. **Derslerim**: past days are muted and "Add to calendar" opens the calendar sheet (#66 fixed; the sheet says calendar export is off in this organisation, an environment setting), but on a day without classes (today, Thursday) there is **no today marker at all**, and the phone header actions sit on two rows (y 127 and y 191): #64 FAIL (partial), FL-R5-ACA-002 (minor).

## Re-test duty (fixed-pending-retest)

| Issue | Acceptance check | Viewport | Result | Evidence / note |
|---|---|---|---|---|
| #63 | `/moderation/me` opens on Güz, lists PSY 277 ×2 / PSY 213 / PSI 213, `wish-open` present, switching to Bahar 2027 shows the no-classes sentence, M-02 on the switcher | desktop, phone | PASS | `mine-term-2` `aria-checked=true`, 4 `mod-row`; empty "No classes in this term yet …"; phone control is a native `<select>` 358×44, 16 px (desktop segments 26 px tall, mouse size); `shots/R05-ACA-1-*-moderation-me.png`, `shots/RT-63-phone-switched-bahar2027.png`; locator drift FL-R5-ACA-005 |
| #25 | approver drawer disabled while loading | – | SKIP | ACA cannot reach `/approvals` (admin lane) |
| #64 | exactly one `[aria-current="date"]` heading in the current week, none in another week; past-day headings a different colour; phone header actions on one row | desktop, phone | **FAIL (partial)** | week 21–27 Dec: `[aria-current="date"]` count **0**, no `my-classes-today-chip` (today Thu has no class, so no day section is rendered); past h2 `rgb(75,75,81)` vs other text `rgb(29,29,31)` (muted: PASS); previous week 0 markers (PASS); phone rows y 127 (prev/next 44×44) and y 191 (ics 140×44, reserve 135×44): two rows; `shots/RT-64-*-my-classes.png` |
| #65 | phone `withdraw-confirm` width ≥ 388, bottom = 844 ± 2 | phone | PASS | box x0 y631 w390 h213 → bottom 844, M-04 pass; `shots/RT-65-phone-withdraw-confirm.png` |
| #66 | Derslerim shows `my-classes-ics`; press → download or subscribe sheet; 44 px | desktop, phone | PASS | "Add to calendar" opens "Add to my calendar · Step 1 of 3" (full-height sheet 390×844 on the phone, focus on `cal-step-heading`); no download because "Calendar export is turned off in your organisation" (REC_CAL_SIGNOFF=0); phone 140×44; `shots/RT-66-*-my-classes-ics.png` |
| #58 | Dark on desktop → fresh phone context renders `html.dark` without storage; one PUT with `theme:"dark"`; focus on the segment | desktop → phone | PASS | `puts [{"theme":"dark"} 200]`, focus `BUTTON "Dark"`; fresh phone `html.dark` true, `localStorage.theme` written by the app after login; restore "Light" from the phone (67×44) → `{"theme":"light"} 200`, focus `BUTTON "Light"`; `results-final.json`, `shots/RT-58-*` |
| #16 | one group withdraw call → both WITHDRAWN; admin has exactly one `approval.withdrawn` item for the group; one approver mail | phone + curl | PASS | `curl/RT-16-withdraw-result.txt`: one `POST /approvals/groups/1/withdraw 200`; `approvals/mine` both WITHDRAWN; admin bell item 14 (item 12 is the naive persona's B 201); mails 0015 (approver) + 0014 (requester copy) — 2 mails, 1 to the approver |
| #54 | `PUT /auth/profile {"theme":"dark"}` → 200 and `GET` returns it; `purple` → 422 with `message_tr` | curl | PASS | `curl/RT-54-58-theme-profile.txt`: theme dark → light round trip; 422 `{"code":"theme","message_tr":"Görünüm sistem, açık ya da koyu olabilir."}` |
| #55 | `GET /moderation/me` → `default_term_id 2`, `terms` has ids 2 and 4 with `has_classes` true/false | curl | PASS | header "Preconditions found" |
| #56 | forced-move audit reason TR; `override_tr` on a too-small room pin | – | SKIP | admin screens; a probe `POST /constraints` with the wrong body shape created constraint 74 with empty params on the shared Güz term — **deleted at once** (`DELETE /constraints/74 204`, `curl/RT-56-constraints-422.txt`) |

## Step table

| Flow | Step | Persona | Viewport | Result | Taps | Focus after | Evidence | Issue |
|---|---|---|---|---|---|---|---|---|
| R05 | setup: profile language EN (ACA, planner) | ACA | API | PASS | – | – | header | `html lang=en`, titles "My requests · SmartSched" |
| R05 | R05-ACA-1 `/moderation/me` oracle rows, EN labels | ACA | desktop | PASS | 0 | – | `shots/R05-ACA-1-desktop-moderation-me.png` | 4 rows = oracle (PSY 277 ×2, PSI 213, PSY 213), own initials only ("Dr. Öğr. Üyesi S. E."), "My history", 0 coordinator tabs; data words on screen: "Derslik", "Bilgisayar Laboratuvarı (JASP)" (planning-list room text), "Güz 2026-27" |
| R05 | R05-ACA-1 | ACA | phone | PASS | 0 | – | `shots/R05-ACA-1-phone-moderation-me.png`, `logs/mobile-phone.jsonl` | M-01/02/03/07/09/11 PASS (`m02 []`, `inputsUnder16 []`); M-07 table fits |
| R05 | R05-ACA-2 no priority control; API 403 | ACA | desktop | PASS | 0 | – | `curl/R05-ACA-2-priority-403.txt` | `priority-trigger`/`priority-save`/`wish-accept`/`recreate-open` 0; `PUT /moderation/{requests/1603,sections/1359,people/157}/priority` → 403 `planning.edit` with `message_tr` |
| R05 | R05-ACA-2 | ACA | phone | PASS | 0 | – | same | – |
| R05 | R05-ACA-3 time wish PSY 277 → fixed; building wish; duplicate | ACA | desktop | PASS (variant) | 7 | `DIV[wish-sent]` after send; **`BODY`** after the duplicate refusal | `shots/R05-ACA-3-desktop-wish-{time-fixed,building,after-submit,duplicate}.png`, `curl/R05-ACA-3-desktop-preferences.json` | time: "The department form fixes the day and time of the selected classes; a time preference cannot change them. Add a room or building preference, or talk to the coordinator." + `wish-submit` disabled; building: busy "Sending…" `aria-busy=true`, toast "Your preference was sent for review", counts "1 waiting · 0 accepted · 0 declined", card "PSY 277 · Waiting · Building preference · Your note: “Commute”"; API `pending 1`, `enabled:false`; duplicate 409 `already_requested` → FL-R5-ACA-001, FL-R5-ACA-003 |
| R05 | R05-ACA-3 | ACA | phone | PASS (variant) | 7 | `BODY` after the duplicate | `shots/R05-ACA-3-phone-*.png` | M-04 sheet y48 h796 w390 → 844 PASS; M-05 `wish-submit` top 728 bottom 772 free at every scroll PASS; the building wish already existed → duplicate sentence (doubled) again |
| R05 | R05-ACA-4 publish notice after ADM re-solve | ACA | desktop, phone | BLOCKED | – | – | `handover.jsonl` (only the naive persona's R05-USR-4 row) | no admin publish hand-over within the hour; ACA bell holds only `approval.submitted` / `approval.withdrawn` items |
| R05 | R05-ACA-5 `/moderation/people/157` own page | ACA | desktop | PASS | 0 | – | `shots/R05-ACA-5-desktop-people-157.png` | read-only history "History of 3 terms · Güz 2026-27 published · 4 of 4 met · Satisfied"; `suggestion-accept`/`reject`/`priority-trigger`/`reset-person-open` 0; `GET /moderation/people/157/history` 200 |
| R05 | R05-ACA-5 | ACA | phone | PASS | 0 | – | `shots/R05-ACA-5-phone-people-157.png` | M-01/02/03/07/09/11 PASS |
| R05 | R05-ACA-6 planner `/moderation/learning` | planner | desktop | PASS / INCONCLUSIVE (decide) | 0 | – | `shots/R05-ACA-6-desktop-planner-learning.png`, `curl/R05-ACA-6-planner-reset-403.txt` | "Only planning administrators can manage the learning memory"; `reset-*` 0; `POST /learning/reset` → 403 `planning.admin`; `GET /learning/memory/summary` 200; **0 `suggestion-card`** on the page, so "may decide" was not exercised |
| R05 | R05-ACA-6 | planner | phone | PASS / INCONCLUSIVE | 0 | – | `logs/mobile-phone.jsonl` ACA6 | `reset-confirm` absent (M-05 n/a); M-01/02/03/07/11 PASS; **M-09 FAIL**: tab "Requests 99+" clipped (F-MA-2, known open) |
| R05 | R05-ACA-7 empty state on a no-classes term | ACA | desktop | PASS | 1 | `BUTTON[mine-term-4]` | `shots/R05-ACA-7-desktop-moderation-me-bahar2027-empty.png` | the switcher offers Bahar 2027 / Güz 2026-27 / Bahar 2026 only — **Final 2026 is not offered**; `GET /moderation/me/matchings?term_id=3` 200 total 0; the empty sentence on Bahar 2027 renders without a table (`mine-table` 0) |
| R05 | R05-ACA-7 | ACA | phone | PASS | 1 | `BODY` | `shots/RT-63-phone-switched-bahar2027.png` | native select → same sentence; back to Güz: 4 rows; FL-R5-ACA-005 |
| R05 | EN sweep `/reserve`, `/my-bookings`, `/profile`, `/settings`, `/my-classes`, `/moderation/*` | ACA | desktop, phone | PASS | 0 | – | `shots/R05-EN-*` | no Turkish UI string on any screen; phone tab bar 5 items 48 px, none clipped for ACA; data words only ("Fakültesi" in the faculty name on `/reserve`) |

## Issues

### FL-R5-ACA-001 (minor) Duplicate-wish refusal reads the sentence twice and drops focus to `<body>`
- Step: R05-ACA-3 · persona ACA · viewport desktop, phone
- Expected: one sentence ("This preference was already sent and is waiting for the coordinator."), focus on the alert or the submit button, no console error for an expected 409
- Actual: `wish-error` reads "This preference was already sent and is waiting for the coordinator. this preference was already sent and is waiting for the coordinator" (message + lowercase copy); the toast repeats both ("This cannot be sent as it is: …"); `activeElement` = `BODY`; console `Failed to load resource … 409` ×3 (the `?dry_run=1` preview and the POST)
- Evidence: `shots/R05-ACA-3-desktop-wish-duplicate.png`, `results-desktop.json` ACA3.dup, `logs/http-desktop.jsonl` (`POST /moderation/me/preferences?dry_run=1 409`)
- Seen before as: – (new)
- File hints: `smartsched/frontend/src/components/moderation/wish-sheet.tsx` (`serverError` rendering joins `message` and `detail`), `app/services/teacher_preferences.py` (409 body carries the sentence twice)

### FL-R5-ACA-002 (minor) Derslerim: no today marker on a class-free day; phone header actions on two rows (#64 partial)
- Step: RT-64 · persona ACA · viewport desktop, phone
- Expected (issue #64): exactly one `[aria-current="date"]` heading in the current week; phone header actions fit one row at 390
- Actual: on Thu 24 Dec (no class) the week renders Mon/Tue/Wed sections only, so there is no "Today" heading or chip anywhere; the phone toolbar is two rows (prev/next at y 127, "Add to calendar" + "Reserve a room" at y 191). Past-day muting works (`rgb(75,75,81)`).
- Evidence: `shots/RT-64-{desktop,phone}-my-classes.png`, `results-*.json` RT64 (`today []`, `rowsY [127,191]`)
- Seen before as: #64 (FL-R3-ACA-002, FL-R3-ACA-005)
- File hints: `smartsched/frontend/src/components/my-classes/my-classes-view.tsx` (day sections come from `w.days`; render an empty "Today · no classes" section when `w.today` is inside the week)

### FL-R5-ACA-003 (minor, ux) "Time window" is offered although every class of the academician is fixed by the department
- Step: R05-ACA-3 · persona ACA · viewport desktop, phone
- Expected: when all selectable classes carry "day and time fixed by the department", the time kind is disabled or explained before it is picked (or the case bank's R05-ACA-3 is rewritten to a room/building wish)
- Actual: the kind is selectable; only after picking it the sheet shows the (good) sentence and disables "Send for review". Three taps to learn the wish is impossible.
- Evidence: `shots/R05-ACA-3-*-wish-time-fixed.png`
- Seen before as: – (new); the rule itself is feature 11 ("422 for a time wish on a fixed class")
- File hints: `smartsched/frontend/src/components/moderation/wish-sheet.tsx` (`allFixed`, `WISH_KINDS` options)

### FL-R5-ACA-004 (trivial) Appearance card still says "Saved for you on this browser."
- Step: RT-58 · persona ACA · viewport desktop, phone
- Expected: the hint says the choice follows the account (it does since #58/#54)
- Actual: `glass.settings.appearanceHint` = "Saved for you on this browser." (TR: "Bu tarayıcıda sizin için kaydedilir." presumably); desktop theme tabs are 22 px (mouse size; 44 px on the phone)
- Evidence: `results-final.json` `hint`, `shots/RT-58-desktop-settings-dark.png`
- File hints: `smartsched/frontend/messages/{en,tr}.json` `glass.settings.appearanceHint`

### FL-R5-ACA-005 (trivial, locator drift) Phone term switcher is a native select without the `mine-term-select` testid; focus to `<body>` after switching
- Step: R05-ACA-7 / RT-63 · persona ACA · viewport phone
- Expected: the visible phone control carries the testid (`mine-term-select`) and keeps focus after the change
- Actual: `mine-term-{4,2,1}` sit on `display:none` segments; the visible `<select>` (358×44, 16 px, `aria-labelledby=mine-term-label`) has no testid; `activeElement` = `BODY` after the change (desktop keeps `BUTTON[mine-term-4]`)
- Evidence: `results-final.json` `phoneVisibleControls`, `shots/RT-63-phone-term-switch-geometry.png`
- File hints: `smartsched/frontend/src/components/ui/segmented-control.tsx` (phone variant), `components/moderation/moderation-console.tsx` `termSwitch`

### FL-R5-ACA-006 (minor, ux) Planner phone tab bar clips "Requests 99+"
- Step: R05-ACA-6 · persona planner · viewport phone
- Actual: M-09 `clipped:true` on the "Requests" tab (badge "99+", aria "Requests, 139 need review"); known open as F-MA-2 — reopened, not new
- Evidence: `logs/mobile-phone.jsonl` ACA6 m09

## Enhancements (not bugs)
- The duplicate check runs as a `dry_run` preview on every change ("Checking with the server…") and surfaces a 409 in the console for an expected state; a quiet 200 with `{refused: "already_requested"}` would keep the console clean.
- The empty state for a no-classes term ends with "Reserve a room" — good; the Final term is not offered at all, which is right for an academician without exam duties (note for the case bank: R05-ACA-7 cannot pick "Final").
- "Getting started 2 / 5 · Next: Complete your profile" pill is on every screen of the persona, including the person page; a dismiss would help on the phone.

```jsonl
{"case":"RT-63","issue":63,"result":"PASS","severity":"-","viewport":"desktop+phone","title":"Taleplerim opens on Güz with the 4 oracle rows; Bahar 2027 shows the no-classes sentence; phone select 44 px","hint":"phone control lacks mine-term-select (FL-R5-ACA-005)","sha":"f8884556"}
{"case":"RT-25","issue":25,"result":"SKIP","severity":"-","viewport":"-","title":"Approver drawer not reachable for ACA","hint":"admin lane","sha":"f8884556"}
{"case":"RT-64","issue":64,"result":"FAIL","severity":"minor","viewport":"desktop+phone","title":"No today marker when today has no class; phone header actions on two rows; past days muted OK","hint":"FL-R5-ACA-002","sha":"f8884556"}
{"case":"RT-65","issue":65,"result":"PASS","severity":"-","viewport":"phone","title":"withdraw-confirm 390x213 bottom 844","hint":"shots/RT-65-phone-withdraw-confirm.png","sha":"f8884556"}
{"case":"RT-66","issue":66,"result":"PASS","severity":"-","viewport":"desktop+phone","title":"Add to calendar opens the calendar sheet (export off in this org, no download)","hint":"shots/RT-66-*","sha":"f8884556"}
{"case":"RT-58","issue":58,"result":"PASS","severity":"-","viewport":"desktop→phone","title":"Dark saved with one PUT theme; fresh phone context signs in dark; Light restored from the phone","hint":"hint text stale FL-R5-ACA-004","sha":"f8884556"}
{"case":"RT-16","issue":16,"result":"PASS","severity":"-","viewport":"phone+curl","title":"One POST /approvals/groups/1/withdraw, one approver mail (+1 requester copy), one admin bell item","hint":"curl/RT-16-withdraw-result.txt","sha":"f8884556"}
{"case":"RT-54","issue":54,"result":"PASS","severity":"-","viewport":"curl","title":"PUT /auth/profile theme round trip; purple → 422 with message_tr","hint":"curl/RT-54-58-theme-profile.txt","sha":"f8884556"}
{"case":"RT-55","issue":55,"result":"PASS","severity":"-","viewport":"curl","title":"GET /moderation/me default_term_id 2, terms 4/2/1 with has_classes","hint":"header","sha":"f8884556"}
{"case":"RT-56","issue":56,"result":"SKIP","severity":"-","viewport":"-","title":"Admin forced-move audit / override_tr not in the ACA lane","hint":"stray constraint 74 deleted","sha":"f8884556"}
{"case":"R05-ACA-1","result":"PASS","severity":"-","viewport":"desktop+phone","title":"My requests = 4 oracle rows, EN labels, no other person, M-all PASS","hint":"data words Derslik / Bilgisayar Laboratuvarı are list text","sha":"f8884556"}
{"case":"R05-ACA-2","result":"PASS","severity":"-","viewport":"desktop+phone","title":"No priority or accept control; PUT …/priority 403 planning.edit","hint":"curl/R05-ACA-2-priority-403.txt","sha":"f8884556"}
{"case":"R05-ACA-3","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"Time wish refused (classes fixed by the department); building wish pending with counts; duplicate refused but sentence doubled, focus to body","hint":"FL-R5-ACA-001, FL-R5-ACA-003","sha":"f8884556"}
{"case":"R05-ACA-4","result":"BLOCKED","severity":"-","viewport":"desktop+phone","title":"No admin publish hand-over within the hour","hint":"handover.jsonl","sha":"f8884556"}
{"case":"R05-ACA-5","result":"PASS","severity":"-","viewport":"desktop+phone","title":"Own person page read-only; no accept/priority/reset controls; M-all PASS","hint":"shots/R05-ACA-5-*","sha":"f8884556"}
{"case":"R05-ACA-6","result":"INCONCLUSIVE","severity":"minor","viewport":"desktop+phone","title":"Planner: no reset controls, POST /learning/reset 403; no suggestion cards to decide; phone tab Requests 99+ clipped (F-MA-2)","hint":"FL-R5-ACA-006","sha":"f8884556"}
{"case":"R05-ACA-7","result":"PASS","severity":"trivial","viewport":"desktop+phone","title":"No-classes term shows the sentence without a table; Final not offered; phone select without testid, focus to body","hint":"FL-R5-ACA-005","sha":"f8884556"}
```
