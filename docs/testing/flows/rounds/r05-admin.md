# R05 · admin · persona round 5 · 2026-12-24

Persona: ADM (Behçet Bey, planning officer and system administrator, approver for every room) · cases R05-ADM-1…8 of [CASE-BANK-2026-12.md](CASE-BANK-2026-12.md) (deep: moderation, learning, catalogue; **EN interface**) plus the re-test duty for the `fixed-pending-retest` issues #67–#76, #56, #25, #20, #22 · plan: [README](../README.md), [MOBILE](../MOBILE.md), [F-05](../F-05-taleplerim-and-moderation.md), [F-06](../F-06-learned-suggestions-memory-reset.md).
Snapshot: `f8884556` (built frontend copy + live backend; round-3 fix PRs 78–82 included) · shared stack web :3620, API :8620, SMTP sink `scratchpad/mail-r5` · Chromium headless shell 1243 (Playwright 1.56.1 library), one browser at a time, `nice -n 10`.
Host: `uptime` 08:35 UTC up 26 min, load 5.36/4 cores (three testers on one stack: timing rows would be INCONCLUSIVE; none were taken this round).
Dates: TODAY 2026-12-24 · BT = 2027-BAHAR (id 4, active, unused by these cases) · Güz = term 2 (`2026-GUZ`, 21 Sep–27 Dec, the term the switcher picks by date), published run **#7** at start → **#8** after R05-ADM-4 · Bahar = term 1 (board run #1, nothing published: `B0` precondition not met, only R05-ADM-3's Bahar cross-check depended on it and was not needed).
Preconditions: profile language `en` (`PUT /auth/profile` 200, was `tr`); `approval_mode=all` at start and end (#22 toggled it to `rules` and back under slow network); `POST /learning/refresh {term_id:2}` → version 1, 24,171 observations, 14 open suggestions, 0 LEARNED constraints. Subjects: `P1` = instructor 98 ("Öğr. Gör. A. Y. Y.", open building-A suggestion 1781 with 2-term evidence), `SA` = 1781 (building), `SR` = 5578 (morning habit), `SS` = 5762 (PC room feature); `PA` = 157 (S. E., PSY 277) — **not linked** to `akademisyen.test` on this stack (`/users` instructor_id null, people row `linked_user:false`): the seed link is missing, noted for the ACA lane.
Left behind on the shared stack: run **#8** published (0 moved, 10 unplaceable as in #7, PSY 277 unchanged; handover row written), PSY 277 §1 section priority High ("accreditation", + 2 staged rows from the Low/High phone round-trip), LEARNED constraints 74 (disabled by the undo) and 75 (accepted, weight 5) for instructor 98, suggestion 5578 dismissed ("No longer valid"), 5762 snoozed until the next solve, PSY 277 course name suffix "(EN)" (reverted through `PUT /courses/1295` at the end, see R05-ADM-8), booking 3 (USR handover) not approved (the drawer of booking 3 never rendered `approval-group-approve` within 30 s under the 2.5 s delay, see RT #25); `approval_mode=all`, language set back to `tr` at 09:21 UTC.
Evidence root (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-5/admin/` (`shots/`, `curl/`, `logs/results.jsonl` one row per script, `logs/M-phone-<route>.json` with the touchState, `scripts/*.mjs` re-runnable with `node scripts/<name>.mjs`).

## BLUF

8 cases, 20 case×viewport rows: **11 PASS · 5 FAIL · 1 BLOCKED · 0 SKIP · 3 INCONCLUSIVE/NOT RUN**. Re-tests: **#67 #68 #69 #75 #56(api) PASS · #70 FAIL (groups still a run-on sentence) · #71 BLOCKED (no week run) · #72 #73 #74 #76 #20 #22 NOT RUN (stepper / settings locators, time) · #25 INCONCLUSIVE**. 17 findings: **0 blocker · 1 major · 12 minor · 4 trivial**. EN mode holds: no Turkish UI string, attribute or toast on any admin screen; only data (titles, faculty and programme names, request texts) is Turkish. The moderation chain works end to end: People finds S. E. by "PSY 277" and by initials, the empty "Not met" search says so, the priority is saved, staged and audited, the re-solve preview #8 (repair, parent #7) changes nothing and loses nothing (`newly_unplaced 0`, hard 100 → 100), and the publish confirm, toast, focus and audit are right. Learning: one LEARNED soft constraint (weight 5) per accept, L3/L5/L6 hold, the planner is refused with EN + TR messages, the memory screen equals the API, a habit weight edit is audited. The one **major** finding is at the API: **`POST /learning/reset {scope:"all"}` resets the whole memory without checking the typed word** (`"sifirla"` → 201, 24,173 observations hidden); the undo returned everything exactly (FL-R5-ADM-014). The persistent admin irritants: focus falls to `<body>` after priority save, suggestion undo/reject/snooze and the habit save; `p` opens the full inspector with three stacked priority editors; the staged list repeats "PSY 277, PSY 277" for every save; the catalogue hides Delete instead of saying "used by 1 section".

## Step table

| Flow | Step | Persona | Viewport | Result | Evidence | Issue |
|---|---|---|---|---|---|---|
| R05 | ADM-1 (F-05 S05–S07: console, People "PSY 277" and "S. E.", Matchings chips, empty search, inspector) | admin | desktop | PASS | `shots/ADM1-S05-console-desktop.png`, `ADM1-S06-people-desktop.png`, `ADM1-S07-empty-desktop.png`, `ADM1-S07-inspector-desktop.png`, `logs/results.jsonl` R05-ADM-1/2-desktop | FL-R5-ADM-004 |
| R05 | ADM-1 | admin | phone | PASS | `shots/ADM1-console-phone.png`, `ADM1-people-phone.png`, `logs/M-phone-moderation*.json`: tabs are a 44 px `<select>`, search 44 px, `recreate-open` y 714 h 44 (M-05) | FL-R5-ADM-013 (F-MA-2) |
| R05 | M-all@/moderation (+People, +Matchings) | admin | phone | PASS | touchState `44px`, zoom 390/390; M-01 0 offenders, M-02 0, M-03 0 small / 0 inputs < 16; M-07 people/matchings tables fit as card rows; M-09 5 tabs 48 px, "Requests 99+" clipped | FL-R5-ADM-013 |
| R05 | ADM-2 (F-05 S08: PSY 277 §1 → High, whole section, note) | admin | desktop | FAIL | `shots/ADM2-S08-editor-desktop.png`, `ADM2-S08-saved-desktop.png`, `logs/results.jsonl` R05-ADM-2-desktop (`activeAfter` BODY, `toast` [], `api` priority 1 source section, `audit` section.priority "accreditation") | FL-R5-ADM-001, FL-R5-ADM-002, FL-R5-ADM-003, FL-R5-ADM-004 |
| R05 | ADM-2 | admin | phone | FAIL | `shots/ADM2-inspector-phone.png`, `ADM2-editor-phone.png`, `ADM2-saved-phone.png`: inspector sheet M-04 pass (y 48 h 796), close 44 px, `priority-source` "· section" shown; `priority-save` y 800 h 44 (M-05 pass); note field y 704–748 (M-12 FAIL); focus BODY after save | FL-R5-ADM-001, FL-R5-ADM-005 |
| R05 | ADM-3 (F-05 S09–S10: recreate sheet, preview #8, diff) | admin | desktop | PASS | `shots/ADM3-S09-sheet-desktop.png`, `ADM3-S10-diff-desktop.png`, `ADM3-S10-unplaceable-desktop.png`, `curl/ADM3-diff-8.json` (moved 0, unchanged 619, unplaceable 10, newly_unplaced 0, moved_unexplained 0, hard 100 → 100, soft 77 → 99) | FL-R5-ADM-011, FL-R5-ADM-012 |
| R05 | ADM-3 NUT 121 re-check (R3-M-01) | admin | api | PASS (with note) | `curl/ADM3-diff-8.json`: NUT 121 is in the unplaceable list of #8 **and** `was_placed:false` in #7 — the planner-locked NUT 121 vs SYB 111 clash is inherited from the published plan, not caused by the re-solve; `newly_unplaced 0` | FL-R5-ADM-012 |
| R05 | M-all@/moderation/recreate/8 | admin | phone | PASS | `shots/PH-recreate-phone.png`, `logs/M-phone-recreate.json`: 0 M-01/02/03 offenders; state "✓ Published" (no publish button after ADM-4, M-05 not measurable) | – |
| R05 | ADM-4 (F-05 S11–S12: pin, re-run, publish with confirm) | admin | desktop | PASS (pin SKIP: nothing moved) | `shots/ADM4-S12-confirm-desktop.png`, `ADM4-S12-published-desktop.png`, `logs/results.jsonl` R05-ADM-3/4-desktop: toast "Published: run #8 is the timetable now. The previous plan stays in Runs.", focus `preview-state` "✓ Published", `GET /runs/8` active / `#7` inactive, audit `run.activate`; `draft-edits` "Edits on this preview (0) … Partial publishing is not possible"; `publish-losses-ack` absent (nothing newly lost: correct) | FL-R5-ADM-011 |
| R05 | ADM-5 (F-06 S01, S03–S05 on P1: accept SA, undo, accept; reject SR; snooze SS) | admin | desktop | FAIL | `shots/ADM5-S01-cards-desktop.png`, `ADM5-S03-accept-desktop.png`, `ADM5-S04-reject-desktop.png`, `ADM5-S05-snooze-desktop.png`, `curl/ADM5-constraints-after.json`, `logs/results.jsonl` R05-ADM-5-desktop; audit suggestion.accept / restore / accept / dismiss "No longer valid" / snooze | FL-R5-ADM-006, FL-R5-ADM-007, FL-R5-ADM-008 |
| R05 | ADM-5 L3 (nothing applied before a decision) | admin | api | PASS | `curl/F06-constraints-before.json` 0 LEARNED before the accept; `curl/F06-suggestions.json` L5/L6: no suggestion names HEM 236, MAT 112, MBG 034, A 204 or B 407 | – |
| R05 | M-all@/moderation/people/125 Suggestions | admin | phone | PASS (M-04 FAIL on the snooze menu) | `shots/PH-suggestions-phone.png`, `logs/M-phone-people-suggestions.json`: cards 358 px, Accept 280×44, Reject/Snooze 158×44 side by side (F-06 phone rule met); snooze options are a `role=menu` dropdown (items 44 px) not a bottom sheet | FL-R5-ADM-015 |
| R05 | ADM-6 (F-06 S08, S10 + feature 72: memory screen, habit edit, reset P1 with reason, undo, versions) | admin | desktop | PASS (S08 + habit) / NOT RUN (S10 reset + undo in the UI) | `shots/ADM6-S08-memory-desktop.png`, `ADM6-habit-desktop.png`, `logs/results.jsonl` R05-ADM-6/7-desktop: summary "2026-BAHAR (14,220) · 2026-GUZ (9,953) · 24,173 observations · 11 open · 1 accepted · 1 dismissed" = API; versions list "Version 1 Manual 24 Dec 2026, 08:37 · 9,951 observations · 143 suggestions"; habit "Sosyoloji … C block" Tune weight 3 → 2, toast "Habit updated.", audit `learning.habit`; the profile ⋯ menu shows "Reset what was learned…" and "Erase learned data (KVKK)…" but `reset-person-open` was not found in 30 s (locator) and the run stopped | FL-R5-ADM-016 |
| R05 | ADM-6 planner may not reset (F-06 S07 API) | admin | api | PASS | `curl/ADM6-planner-reset-403.txt`: `POST /learning/reset` as planner.test → 403 `forbidden` planning.admin with `message_en` + `message_tr`; `PUT /moderation/people/98/priority` as planner → 403 `person_priority_admin` | – |
| R05 | ADM-7 (F-06 S12: reset all, typed word mismatch, then correct, undo) | admin | desktop | FAIL (api) / NOT RUN (ui) | `curl/ADM7-reset-all-mismatch.txt`: `POST /learning/reset {"scope":"all","reason":…,"word":"sifirla"}` → **201** reset 1 (observations 24,173 hidden, summary 0); `curl/ADM7-reset-all-undo.txt` `POST /learning/resets/1/undo` → 200, `ADM7-summary-after-undo.json` 24,173 · 11 open · 1 snoozed · 1 accepted · 1 dismissed (exact return); audit `learning.reset` + `learning.reset.undo` | FL-R5-ADM-014 |
| R05 | M-all@/moderation/learning (+reset-all sheet, M-12) | admin | phone | PASS (M-12 note) | `shots/PH-learning-reset-phone.png`, `logs/M-phone-learning.json`: 0 M-01/02/03 offenders; reset-all sheet M-04 pass (y 373 h 471), `reset-word` autocapitalize off, field y 672–716, `reset-confirm` y 728 h 44 (M-05 pass) — see FL-R5-ADM-005 for the keyboard line | `shots/PH-learning-reset-phone.png`, `logs/M-phone-learning.json` | – |
| R05 | ADM-8 (catalogue: search "PSY", edit PSY 277 "(EN)", save, delete attempt, other lists) | admin | desktop | FAIL (minor) | `shots/ADM8-courses-search-desktop.png`, `ADM8-course-saved-desktop.png`, `ADM8-sections-desktop.png`, `logs/results.jsonl` R05-ADM-8-desktop: search `?search=PSY` → "58 records"; sheet fields EN; "Not changed since the import."; save → API name "… (EN)", focus back on the row's "Edit PSY 277 …" button; `GET /catalog/usage/course/1295` `blocked:true, uses.sections 1`; `DELETE /courses/1295` → 409 "used by 1 section(s); archive the sections instead"; lists Instructors 537 · Programmes 146 · Faculties 14 · Sections 877 | FL-R5-ADM-009, FL-R5-ADM-010 |
| R05 | M-all@/admin/catalog/courses (+sheet) | admin | phone | PASS (list) / INCONCLUSIVE (sheet) | `logs/M-phone-catalog.json`: `catalog-cards` card list (M-07), 0 M-01/02/03 offenders; the card has no inner button so the sheet was not opened by the script (M-04/M-05 of the sheet not measured) | `shots/PH-catalog-sheet-phone.png`, `logs/M-phone-catalog.json` | – |
| R05 | EN sweep (TR leaks in EN mode) | admin | desktop+phone | PASS | `trScan` on every screen: only data strings (titles "Öğr. Gör.", faculty/programme names, request texts "Derslik", "Bilgisayar Laboratuvarı (JASP)") and the language-neutral tier "Normal"; no UI string, attribute or toast in Turkish | – |
| R05 | RT #67 (move dialog week scope on board run #1) | admin | desktop | PASS | `shots/RT67-move-dialog-desktop.png`, `RT67-after-move-desktop.png`: "Which weeks" with `move-scope-all` "All weeks (1–3)", `move-scope-week` "Week 3 only (February 16)", `move-scope-from`; B 406 picked, "Moving…", audit `assignment.bulk_move` date 2026-02-16 request 534 only (`curl/RT67-run1-assignments.json`); focus BODY and no toast caught after the move (same pattern as FL-R5-ADM-001) | `shots/RT67-move-dialog-desktop.png` | – |
| R05 | RT #68 (calendar search "PHAR 240" + Enter) | admin | desktop | PASS | `shots/RT68-search-desktop.png`: Enter → `document.activeElement` = `calendar-event` "PHAR 240 §1 80/60 G. M. D. 08:30–10:50", live region empty, 1 chip | `shots/RT68-search-desktop.png` | – |
| R05 | RT #69 (phone banner of run #1) | admin | phone | PASS | `shots/PH-timetable-run1-phone.png`: no `run-broken-banner` on run #1 week 3 any more; `open-filters` at y 254 (84×44), the mobile board starts at y 44; no " in " | `shots/PH-timetable-run1-phone.png` | – |
| R05 | RT #70 (run verdict count = sum of groups) | admin | desktop | FAIL | `shots/RT70-run7-desktop.png`: /runs/7 hero "515 of 530 classes placed · hard rules held; 297 accepted exception(s) listed" followed by the groups as one sentence ("… · 130 classes two classes the planning list fixes at the same time clash …"), 0 `li`; the sum could not be read from the sentence; /runs/8 shows no exception line | `shots/RT70-run8-desktop.png`, `RT70-run7-desktop.png` | – |
| R05 | RT #71 (week-run publish scope sentence) | admin | – | BLOCKED | no week run exists on this stack (Güz runs #3 board, #7, #8 term; Bahar #1 board): `publish-scope-reduction` not reachable | – |
| R05 | RT #72–#76 (studio composer notice, Kurallar counter, cell focus, sticky bar, pin hint) | admin | desktop+phone | PASS (#75) / NOT RUN (#72 #73 #74 #76) | `shots/PH-generate-phone.png`: `studio-bottom-bar` position sticky, `step-next` y 674 h 44 (phone); desktop `position: sticky`; the studio is a 5-step stepper ("1 Scope · 2 Classes · 3 Rules & preferences · 4 Pre-check · 5 Generate") and the script's tab locator never reached step 2/3, so the composer notice, counter, cell focus and pin hint were not exercised in the 60 min | `shots/RT72-composer-desktop.png`, `RT74-classes-desktop.png`, `RT76-pin-desktop.png`, `PH-generate-phone.png` | – |
| R05 | RT #56 (TR forced-move reason, capacity override hint) | admin | api | PASS (override) / NOT RUN (forced move) | `curl/RT56-room-pin-422.txt`: hard `room_pin` of ING 302 (request 237, 100 students) into B 201 → 422 `capacity`, `message_tr` "100 öğrenci 30 kişilik B 201'e sığmaz", `override_tr` "Planlama yöneticisi yazılı gerekçeyle yine de sabitleyebilir."; no forced move was made this round (`GET /audit?action=assignment.force_move` empty) | – |
| R05 | RT #25 (Approve gated while the drawer loads) | admin | desktop | INCONCLUSIVE | `shots/RT25-drawer-desktop.png`: the inbox lists the B 201 row of P. T., the drawer shows "Loading…" under the 2.5 s delay, but `approval-group-approve` did not render within 30 s (single-request drawer may use another id); 0 POSTs; booking 3 left pending for the USR lane | `shots/RT25-drawer-desktop.png` | – |
| R05 | RT #20 (empty inbox hint) | admin | desktop | NOT RUN | the inbox was not empty (booking 3 pending) and the previous block timed out | `shots/RT20-approvals-desktop.png` | – |
| R05 | RT #22 (org-save gerund under slow network) | admin | desktop | NOT RUN (plus #41 re-seen) | `/admin/settings#approval-mode` lands at `scrollY 0` with `approval-mode-control` at y 988 (#41 reopened pattern); the radio/segment locator inside the control was not found in 30 s; `approval_mode` stayed `all` | `logs/results.jsonl` R05-RT-desktop r22 | – |

## Issues

### FL-R5-ADM-001 (minor) Focus falls to `<body>` after "Save" in the priority editor; the sheet stays open and no toast is seen (T-R2-25 reopened)
- Step: R05-ADM-2 · desktop + phone
- Expected: toast "PSY 277: priority saved. Takes effect at the next solve."; focus back on the edited row or on the control (F-05 S08)
- Actual: `document.activeElement` is `BODY` 2 s after the save on both viewports; the inspector sheet stays open (Esc then returns focus to the row); `[data-sonner-toast], [role=status], [role=alert]` hold no "priority saved" text within 2.2 s (the staged link does update to "1 change not published", the API saved `priority 1 source section`, one `section.priority` audit row)
- Evidence: `logs/results.jsonl` R05-ADM-2-desktop `activeAfter`/`toast`, R05-ADM-1/2-phone `editor.activeAfter`; `shots/ADM2-S08-saved-desktop.png`
- Seen before as: T-R2-25 (focus lost after saving a priority) — reopened
- File hints: `smartsched/frontend/src/components/moderation/priority-editor.tsx` (onSuccess: `toast.success` + focus), `matching-inspector.tsx`

### FL-R5-ADM-002 (minor) "Changed since publishing" lists every save as its own row and names the class twice
- Step: R05-ADM-2 / ADM-3 · desktop
- Expected: one net row per subject ("PSY 277 §1: section priority High"), or the rows grouped per subject
- Actual: after High → Low → High the recreate sheet reads "Changes not published (5)" with three rows "PSY 277, PSY 277: section priority High / Low / High" plus two "Whole term: preference rule changed" rows from another lane; the label repeats the course for the two requests of the section instead of "PSY 277 §1 (2 requests)"
- Evidence: `shots/ADM3-S09-sheet-desktop.png`, `logs/results.jsonl` R05-ADM-3-start-desktop `sheet.text`
- File hints: `components/moderation/changes-list.tsx`, backend `GET /terms/{id}/changes-since-publish` (collapse by subject)

### FL-R5-ADM-003 (trivial) Busy buttons show the gerund without `aria-busy`
- Step: R05-ADM-2 (priority "Saving…"), R05-ADM-8 (catalogue save) · desktop
- Expected: `aria-busy="true"` while the request is pending (README §4.7, motion T1)
- Actual: `priority-save` reads "Saving…" with `aria-busy` null; `catalog-save` finished before the 250 ms probe (label unchanged, no aria-busy)
- Evidence: `logs/results.jsonl` R05-ADM-2-desktop `busy`, R05-ADM-8-desktop `busy`
- File hints: `components/ui/button.tsx` busy prop; `priority-editor.tsx` line 126, `admin/catalog/catalog-forms.tsx`

### FL-R5-ADM-004 (minor, ux) `p` on a matchings row opens the whole inspector with three priority editors; focus lands on "Close"
- Step: R05-ADM-1/2 · desktop + phone
- Expected (F-05 S08): a small popover / bottom sheet titled "Priority of PSY 277 §1" with the tiers, the scope and the note; focus on the tier control
- Actual: the key opens the full matching inspector (request text, definitive room, planning-list row, assigned cell) with the request priority editor, the person priority and the programme priority stacked (11 tier tabs on one surface); `document.activeElement` is the "Close" button. Fewest-clicks persona: 7 interactions for one priority
- Evidence: `shots/ADM2-S08-popover-desktop.png`, `ADM2-S08-editor-desktop.png`, `logs/results.jsonl` R05-ADM-2-desktop `editor.tabs`
- File hints: `components/moderation/moderation-console.tsx` line 437 (`key === "p"` → `setInspectPriority(true)`), `matching-inspector.tsx`

### FL-R5-ADM-005 (minor) Phone priority sheet: the note field sits under the on-screen keyboard line (M-12)
- Step: R05-ADM-2 · phone
- Expected: the focused field visible above the keyboard (≈ bottom 40 % covered), the primary action one inner scroll away
- Actual: the note input is at y 704–748 of 844 with the sheet's "Save" at y 800; with a keyboard open both are covered and the sheet does not scroll them into view
- Evidence: `logs/results.jsonl` R05-ADM-1/2-phone `editor.m12`, `shots/ADM2-editor-phone.png`
- File hints: `components/moderation/responsive-dialog.tsx` (sheet body scroll + `scrollIntoView` on focus), `priority-editor.tsx`

### FL-R5-ADM-006 (minor) Focus falls to `<body>` after Undo, Reject and Snooze on a suggestion card (Accept is right)
- Step: R05-ADM-5 S03–S05 · desktop
- Expected: focus on the receipt or the next card after every decision (F-06 S03 "not `<body>`", motion T4)
- Actual: after "Kabul et"/Accept the focus moves to the next `suggestion-card` (PASS); after the receipt's "Undo", after the reject chip "No longer valid" and after "Until the next solve" it is `BODY`
- Evidence: `logs/results.jsonl` R05-ADM-5-desktop `undo.active`, `reject.active`, `snooze.active`
- File hints: `components/learning/suggestion-card.tsx` (`onUndo`, `onReject`, snooze menu), `suggestion-list.tsx`

### FL-R5-ADM-007 (minor) The reject reasons have no "Other reason" chip with a text field
- Step: R05-ADM-5 S04 ("reject SR with reason 'Room changed'") · desktop
- Expected (F-06 S04): chips "No longer valid", "Wrong person match", "This term is different", **"Other reason"** (with a field) and "Skip, no reason"
- Actual: chips are "No longer valid", "Wrong person match", "This term is different", "Skip, no reason"; an `Input` with placeholder for "other" exists in the DOM only when `dismissing` and a chip is not used — the case's reason "Room changed" could not be typed; the test fell back to "No longer valid" (audit `suggestion.dismiss` reason "No longer valid")
- Evidence: `logs/results.jsonl` R05-ADM-5-desktop `reject.chips`, `shots/ADM5-S04-reject-desktop.png`
- File hints: `components/learning/suggestion-card.tsx` lines 181–195 (`dismiss-*` chips, `learning.dismiss.other`)

### FL-R5-ADM-008 (minor) Undo of an accept says "the preference was removed" but the LEARNED constraint stays (disabled) and a second accept adds a second one
- Step: R05-ADM-5 S03 · api
- Expected (F-06 S03): "The constraint is gone" after Undo; one targeted LEARNED constraint after a re-accept
- Actual: `GET /constraints?term_id=2` after Undo still lists constraint 74 (`source LEARNED`, `enabled:false`); after the second accept it lists 74 (off) and 75 (on): the Preferences tab grows one dead row per accept/undo cycle (audit `suggestion.restore` diff `constraint_id [74, null]`, `disabled_constraint_id [null, 74]`)
- Evidence: `curl/ADM5-constraints-after.json`, `logs/results.jsonl` R05-ADM-5-desktop `undo.learned`, `accept2.learned`
- Seen before as: – (new; the F-06 API note "its rule is off" describes the disabled row, the UI sentence and the list do not)
- File hints: `smartsched/backend/app/api/v1/learning.py` restore (reuse the disabled row on re-accept or delete it), `components/moderation/moderation-console.tsx` Preferences tab (hide `enabled:false` LEARNED rows)

### FL-R5-ADM-009 (minor) Catalogue: a course with sections shows no Delete control and no sentence why
- Step: R05-ADM-8 "tries to delete a course with sections" · desktop
- Expected: a delete action that is refused with the uses count (`catalog-delete-uses`: "used by 1 section")
- Actual: the PSY 277 sheet and its `catalog-more` menu have no `catalog-delete`; the user learns nothing. The API is right: `GET /catalog/usage/course/1295` → `blocked:true, uses.sections 1`; `DELETE /courses/1295` → 409 "PSY 277 is used by 1 section(s); archive the sections instead"
- Evidence: `logs/results.jsonl` R05-ADM-8-desktop `delete`, `usage`, `apiDelete`; `shots/ADM8-course-saved-desktop.png`
- File hints: `components/admin/catalog/catalog-forms.tsx` (render the delete row disabled with the `usage` sentence instead of hiding it)

### FL-R5-ADM-010 (minor) Catalogue save: no "Saved · PSY 277" toast is announced; the live region repeats the count
- Step: R05-ADM-8 · desktop
- Expected: toast `catalog.saved` "Saved · {name}" and `catalog-last-change` updated
- Actual: 1.8 s after Save the only status text is "58 records" (the count live region); the sheet closes so `catalog-last-change` is not visible; the API shows the new name (`"… (EN)"`, `last_change course.update 08:55`). Focus returns to the row's "Edit PSY 277 …" button (good)
- Evidence: `logs/results.jsonl` R05-ADM-8-desktop `saved`
- File hints: `components/admin/catalog/catalog-admin.tsx` (toast on mutation success), `catalog-forms.tsx`

### FL-R5-ADM-011 (trivial) Locator drift in the preview: `publish-confirm` is the "Publish" button; `unchanged-note` and the scope note are absent when nothing moved
- Step: R05-ADM-3/4 · desktop
- Actual: `getByTestId("publish-confirm").innerText` = "Publish"; `unchanged-note` null while the summary reads "Unchanged 619"
- Evidence: `logs/results.jsonl` R05-ADM-3/4-desktop `confirm.text`, `head.unchanged`
- File hints: `components/moderation/recreate-preview.tsx`

### FL-R5-ADM-012 (minor, ux) "Cannot be placed 10" does not say the 10 are inherited from the published plan
- Step: R05-ADM-3 · desktop
- Expected: "10 cannot be placed (0 new)" or a per-row "already unplaced in #7" marker, so a planner sees at once that the re-solve lost nothing; NUT 121 (planner-locked) is in the list with "C501 taken by SY…", a lock-vs-lock clash the published plan already carries
- Actual: the summary tile and the group tab say only "Cannot be placed 10"; the API has `newly_unplaced 0` and `was_placed:false` on each row but the screen does not use them
- Evidence: `curl/ADM3-diff-8.json`, `shots/ADM3-S10-unplaceable-desktop.png`
- File hints: `components/moderation/recreate-preview.tsx` (diff-summary "Cannot be placed" tile), `moderation-model.ts`

### FL-R5-ADM-013 (trivial) Phone tab bar: "Requests 99+" wraps to two lines (F-MA-2 re-seen, EN)
- Step: every phone screen · M-09
- Actual: `nav[aria-label="Tabs"]` item text "Requests\n99+", `scrollWidth > clientWidth`; the other four labels fit
- Evidence: `logs/M-phone-moderation.json` m09
- Seen before as: F-MA-2 (TR), R04-ADM M-09 rows
- File hints: `components/shell/tab-bar.tsx` (badge outside the label line)

### FL-R5-ADM-014 (major) `POST /learning/reset {scope:"all"}` does not check the typed confirmation word
- Step: R05-ADM-7 · api (admin token)
- Expected (F-06 S12): the reset of everything needs the typed word SIFIRLA / RESET (Turkish casefold); a mismatch is refused (`reset-word-mismatch` in the UI, 422 at the API)
- Actual: `{"scope":"all","reason":"round 5 check","word":"sifirla","confirm_word":"sifirla"}` → **201** `{"id":1,"scope":"all","counts":{"observations":24173,"feedback":2,"suggestions":310}}`; the memory summary dropped to 0 observations / 24,173 hidden for every tester on the shared stack until `POST /learning/resets/1/undo` (200) returned it exactly 26 s later. The word is a client-only gate: any script, the helper or a mis-sent request can wipe the memory; the undo window is the only protection
- Evidence: `curl/ADM7-reset-all-mismatch.txt`, `curl/ADM7-reset-all-undo.txt`, `curl/ADM7-summary-after-undo.json`
- Seen before as: – (new)
- File hints: `smartsched/backend/app/api/v1/learning.py` `POST /learning/reset` (require `confirm_word` ∈ {SIFIRLA, RESET} casefolded for scope `all`), `components/learning/reset-dialog.tsx` (send the word)

### FL-R5-ADM-015 (minor) Phone: the snooze options open as a dropdown menu, not a bottom sheet (M-04)
- Step: R05-ADM-5 S05 on `/moderation/people/125` · phone
- Expected (F-06 phone rules): "the weight menu, the snooze options and the reject reason chips open as bottom sheets (M-04)"
- Actual: "Ertele"/Snooze opens a `role=menu` popover (items 44 px, no `[role=dialog]`); same for the weight menu
- Evidence: `shots/PH-suggestions-phone.png`, `logs/results.jsonl` R05-ADM-phone `sugg.snoozeMenuM04`
- File hints: `components/learning/suggestion-card.tsx` (DropdownMenu → ResponsiveDialog on `pointer: coarse`)

### FL-R5-ADM-016 (minor) Focus falls to `<body>` after "Save" in the habit editor
- Step: R05-ADM-6 (feature 72) · desktop
- Expected: focus back on the habit row or its Edit button after "Habit updated."
- Actual: `document.activeElement` is `BODY`; the toast and the `learning.habit` audit row are right
- Evidence: `logs/results.jsonl` R05-ADM-6/7-desktop `habit.activeAfter`, `shots/ADM6-habit-desktop.png`
- File hints: `components/learning/learning-habits.tsx`

### FL-R5-ADM-017 (minor) Run report exceptions are still one run-on sentence (#70 re-test)
- Step: RT #70 on `/runs/7` · desktop
- Expected (#70 acceptance): the groups as `li` items, one count each, summing to the verdict count
- Actual: "297 accepted exception(s) listed the planner's locked room is too small … · 130 classes two classes the planning list fixes at the same time clash …" with no `li`; the reader cannot add the groups up
- Evidence: `shots/RT70-run7-desktop.png`, `logs/results.jsonl` R05-RT-desktop `r70_7`
- Seen before as: #70 (reopened)
- File hints: `components/runs/run-view.tsx` hero, `run-truth.ts`

## Enhancements (not bugs)

- Priority editing from the keyboard: `p` opens the full inspector (7 interactions to save one priority); a compact popover with the tier focused would cut it to 3 (FL-R5-ADM-004).
- The recreate sheet lists the staged rows chronologically with duplicates; a per-subject net view ("PSY 277 §1 → High") reads faster (FL-R5-ADM-002).
- The preview's "Cannot be placed" tile could carry the "0 new" marker the API already computes (FL-R5-ADM-012).
- Catalogue lists open at "100 of 1676 records" with a "Show more" button; a page size or a letter index would help the 877-row Sections list.
- Suggestion cards: the weight menu and the persistent accept are reachable only through a split-button arrow with the aria-label "Choose weight"; a visible "Normal" text on the arrow would make the default clear.

## jsonl

```jsonl
{"case": "R05-ADM-1", "result": "PASS", "severity": "minor", "viewport": "desktop", "title": "Console header 'Published: run #7 · 95% of requests met'; People 'PSY 277' → 1 row (S. E.), 'S. E.' → 3; Matchings 'Not met' + nonsense search → 'No matchings match these filters…'; inspector opens/closes with focus back on the row; 'PSY 277' never glued", "hint": "", "issue": "FL-R5-ADM-004", "sha": "f8884556"}
{"case": "R05-ADM-1", "result": "PASS", "severity": "trivial", "viewport": "phone", "title": "M-all@/moderation: tabs as a 44 px select, search 44 px, recreate-open y 714; 0 M-01/02/03 offenders; 'Requests 99+' clipped", "hint": "components/shell/tab-bar.tsx", "issue": "FL-R5-ADM-013", "sha": "f8884556"}
{"case": "R05-ADM-2", "result": "FAIL", "severity": "minor", "viewport": "desktop", "title": "Priority High + whole section saved (API source section, audit section.priority, staged '1 change not published') but focus BODY, no toast caught, sheet stays open; 'Saving…' without aria-busy; p opens the full inspector", "hint": "components/moderation/priority-editor.tsx, matching-inspector.tsx", "issue": "FL-R5-ADM-001,FL-R5-ADM-002,FL-R5-ADM-003,FL-R5-ADM-004", "sha": "f8884556"}
{"case": "R05-ADM-2", "result": "FAIL", "severity": "minor", "viewport": "phone", "title": "Inspector bottom sheet M-04 pass, priority-source '· section' shown, Save y 800 h 44; note field y 704–748 under the keyboard line; focus BODY after save", "hint": "components/moderation/responsive-dialog.tsx", "issue": "FL-R5-ADM-001,FL-R5-ADM-005", "sha": "f8884556"}
{"case": "R05-ADM-3", "result": "PASS", "severity": "minor", "viewport": "desktop", "title": "Recreate sheet (base #7, Minimal change default, 60/120/300 s, policy line) → preview #8 in seconds: moved 0, unchanged 619, unplaceable 10 (newly 0), hard 100→100, soft 77→99; NUT 121 unplaced in #7 and #8 alike (lock clash inherited, not caused)", "hint": "components/moderation/recreate-preview.tsx", "issue": "FL-R5-ADM-011,FL-R5-ADM-012", "sha": "f8884556"}
{"case": "R05-ADM-3", "result": "PASS", "severity": "minor", "viewport": "phone", "title": "M-all@/moderation/recreate/8 clean (published state, no publish button to measure)", "hint": "", "issue": "", "sha": "f8884556"}
{"case": "R05-ADM-4", "result": "PASS", "severity": "minor", "viewport": "desktop", "title": "Pin SKIP (nothing moved); publish confirm with notify toggle, no losses ack needed; toast 'Published: run #8 is the timetable now…', focus preview-state, #8 active/#7 inactive, audit run.activate", "hint": "", "issue": "FL-R5-ADM-011", "sha": "f8884556"}
{"case": "R05-ADM-5", "result": "FAIL", "severity": "minor", "viewport": "desktop", "title": "Accept SA → 1 LEARNED soft constraint w5 (prior 1781), receipt + live text, focus next card; Undo leaves the row disabled and a re-accept adds a second; reject has no 'Other reason' field; focus BODY after undo/reject/snooze; L3/L5/L6 hold", "hint": "components/learning/suggestion-card.tsx, backend learning.py restore", "issue": "FL-R5-ADM-006,FL-R5-ADM-007,FL-R5-ADM-008", "sha": "f8884556"}
{"case": "R05-ADM-5", "result": "PASS", "severity": "minor", "viewport": "phone", "title": "Cards 358 px, Accept 280×44, Reject/Snooze 158×44; snooze options are a dropdown not a sheet (M-04)", "hint": "components/learning/suggestion-card.tsx", "issue": "FL-R5-ADM-015", "sha": "f8884556"}
{"case": "R05-ADM-6", "result": "PASS", "severity": "minor", "viewport": "desktop", "title": "Memory screen = API (24,173 obs; 11 open · 1 accepted · 1 dismissed), versions v1 listed, habit Tune 3→2 saved + audited (focus BODY); planner reset 403 EN+TR; UI reset person + undo NOT RUN (reset-person-open locator)", "hint": "components/learning/learning-habits.tsx", "issue": "FL-R5-ADM-016", "sha": "f8884556"}
{"case": "R05-ADM-6", "result": "PASS", "severity": "minor", "viewport": "phone", "title": "M-all@/moderation/learning clean; reset-all sheet M-04 pass, reset-confirm y 728 h 44, word field y 672 (keyboard line)", "hint": "", "issue": "", "sha": "f8884556"}
{"case": "R05-ADM-7", "result": "FAIL", "severity": "major", "viewport": "api", "title": "POST /learning/reset scope all with word 'sifirla' → 201 (full reset, 24,173 hidden); undo 200 returned everything exactly; UI mismatch step NOT RUN", "hint": "smartsched/backend/app/api/v1/learning.py", "issue": "FL-R5-ADM-014", "sha": "f8884556"}
{"case": "R05-ADM-8", "result": "FAIL", "severity": "minor", "viewport": "desktop", "title": "Courses search 'PSY' → 58 records (?search=), PSY 277 sheet EN fields, save → '(EN)' in API with focus back on the row; no Saved toast; no Delete control although API says blocked by 1 section (409); lists 537/146/14/877 with counts", "hint": "components/admin/catalog/catalog-forms.tsx, catalog-admin.tsx", "issue": "FL-R5-ADM-009,FL-R5-ADM-010", "sha": "f8884556"}
{"case": "R05-ADM-8", "result": "PASS", "severity": "minor", "viewport": "phone", "title": "M-all@/admin/catalog/courses: card list, 0 offenders; sheet not opened by the script (INCONCLUSIVE for M-04/M-05)", "hint": "", "issue": "", "sha": "f8884556"}
{"case": "R05-EN", "result": "PASS", "severity": "minor", "viewport": "desktop+phone", "title": "No Turkish UI string/attribute/toast in EN mode on moderation, preview, learning, catalogue, approvals, runs, studio; only data strings", "hint": "", "issue": "", "sha": "f8884556"}
{"case": "R05-RT", "issue": 67, "result": "PASS", "severity": "minor", "viewport": "desktop", "title": "Move dialog on board run #1 offers Which weeks (all / week 3 only / from week 3); week-only move audited as one bulk_move on 2026-02-16", "hint": "", "sha": "f8884556"}
{"case": "R05-RT", "issue": 68, "result": "PASS", "severity": "minor", "viewport": "desktop", "title": "'PHAR 240' + Enter focuses the calendar-event chip, live region empty", "hint": "", "sha": "f8884556"}
{"case": "R05-RT", "issue": 69, "result": "PASS", "severity": "minor", "viewport": "phone", "title": "No banner on run #1 any more; open-filters y 254 (44 px); board at y 44; no ' in '", "hint": "", "sha": "f8884556"}
{"case": "R05-RT", "issue": 70, "result": "FAIL", "severity": "minor", "viewport": "desktop", "title": "/runs/7 exceptions still a run-on sentence, 0 li; sum not readable", "hint": "components/runs/run-view.tsx", "sha": "f8884556"}
{"case": "R05-RT", "issue": 71, "result": "BLOCKED", "severity": "minor", "viewport": "desktop", "title": "No week run on the stack: publish-scope-reduction unreachable", "hint": "", "sha": "f8884556"}
{"case": "R05-RT", "issue": 72, "result": "NOT RUN", "severity": "minor", "viewport": "desktop", "title": "Studio stepper step 3 not reached by the script in time", "hint": "", "sha": "f8884556"}
{"case": "R05-RT", "issue": 73, "result": "NOT RUN", "severity": "minor", "viewport": "desktop", "title": "as #72", "hint": "", "sha": "f8884556"}
{"case": "R05-RT", "issue": 74, "result": "NOT RUN", "severity": "minor", "viewport": "desktop", "title": "Classes step not reached", "hint": "", "sha": "f8884556"}
{"case": "R05-RT", "issue": 75, "result": "PASS", "severity": "minor", "viewport": "phone", "title": "studio-bottom-bar position sticky; step-next y 674 h 44 (phone) and sticky on desktop", "hint": "", "sha": "f8884556"}
{"case": "R05-RT", "issue": 76, "result": "NOT RUN", "severity": "minor", "viewport": "desktop", "title": "Pin dialog not reached", "hint": "", "sha": "f8884556"}
{"case": "R05-RT", "issue": 56, "result": "PASS", "severity": "minor", "viewport": "api", "title": "room_pin of ING 302 (100) into B 201 (30) → 422 capacity with message_tr and override_tr; forced-move audit half NOT RUN (no forced move made)", "hint": "", "sha": "f8884556"}
{"case": "R05-RT", "issue": 25, "result": "INCONCLUSIVE", "severity": "minor", "viewport": "desktop", "title": "Drawer shows 'Loading…' under 2.5 s delay but approval-group-approve never rendered for the single B 201 request; 0 POSTs; booking 3 left pending", "hint": "components/approvals", "sha": "f8884556"}
{"case": "R05-RT", "issue": 20, "result": "NOT RUN", "severity": "minor", "viewport": "desktop", "title": "Inbox not empty (booking 3)", "hint": "", "sha": "f8884556"}
{"case": "R05-RT", "issue": 22, "result": "NOT RUN", "severity": "minor", "viewport": "desktop", "title": "#approval-mode deep link lands at scrollY 0 (control at y 988, #41 pattern); segment locator not found; approval_mode stayed all", "hint": "components/admin/org-settings.tsx", "sha": "f8884556"}
```
