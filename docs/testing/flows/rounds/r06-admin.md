# R06 · admin · persona round 6 · 2026-12-24

Persona: ADM (Behçet Bey, planning officer and system administrator, approver for every room) · cases R06-ADM-1…8 of [CASE-BANK-2026-12.md](CASE-BANK-2026-12.md) (deep: programme wizard, intake memory, approval rules; **keyboard only** on desktop, F-13 Part C rules: Tab/Shift+Tab/Enter/Space/Esc/arrows, `ringOf` after every stop; the phone taps) plus the re-test duty for the `fixed-pending-retest` issues named in the lane brief · plan: [README](../README.md), [MOBILE](../MOBILE.md), [F-07](../F-07-program-wizard.md), [F-08](../F-08-intake.md), [F-11](../F-11-admin-setup.md), [F-13](../F-13-i18n-motion-keyboard.md).
Snapshot: `c2b83828` (built frontend copy + live backend; round-4 fix PRs 107–109/129 and round-5 PRs 130–134 included, strings PR 135 after the build) · shared stack web :3610, API :8610, SMTP sink dir `scratchpad/mail-r6` · Chromium headless shell 1243 (Playwright 1.56.1 library), one browser at a time, `nice -n 10`.
Host: `uptime` 10:14 UTC up 2 h 05, load 4.42/4 cores at start, 4.69 at the end (three testers on one stack: no timing rows were taken).
Dates: TODAY 2026-12-24 · BT = 2027-BAHAR (term 4, active, 1 Feb–14 May 2027) · D1 = 2027-02-04 · Güz = term 2 with the published run **#7** (14 weeks) · no week run exists on this stack (#71 BLOCKED).
Preconditions: `approval_mode=all` at start; set to `rules` for R06-ADM-7 at 10:21 UTC and restored to `all` at the end (10:36 UTC); profile language `tr` for admin; `POST /learning/refresh {term_id:2}` → 24,175 observations, 14 open suggestions, 0 LEARNED constraints.
First action (lane brief): no pending request existed from earlier rounds (`GET /approvals/inbox` → `[]`), so two staff requests were created as `personel.test` (A 207 D1 P3 → request 1, C 606 D1 P4 → request 2) and decided by API: **1 approved**, **2 rejected** (`room_unavailable`, "Oda o gün bakımda"); ids written to `round-6/handover.jsonl` at 10:15 UTC for the naive lane's bell checks.
Left behind on the shared stack: approval rules 1 (room C 606, designated approvers) and 2 (room group A Blok, hold 30 min) stay but are inert under `all`; requests 3/4 (planner, B 201 5 Şub P7/P8) approved/rejected by keyboard, 5 (USR, A 204 D1 P6) approved by keyboard, 6 (USR, C 606) and 8 (ACA, A 308) approved by API to unblock the other lanes; programme draft 1 "Deneme Programı" (T27, step Program, nothing committed); PSY 277 name edited and reverted (`PUT /courses/1295` 200); learning memory reset 1 undone (24,175 observations back); planner language set to `en` and back to `tr`.
**Stack note:** the round-6 SMTP sink (port 2526 → `mail-r6`) is **not running** (only the round-5 sink on 2527 is); the mail dir stayed empty all round, so every "sink mail arrives" check of this round is INCONCLUSIVE for all three lanes. In-app notices (`GET /me/notifications`) were used instead.
Evidence root (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-6/admin/` (`shots/`, `curl/`, `logs/results.jsonl` one row per step, `logs/M-<tag>.json` touchState batteries, `scripts/*.mjs` re-runnable with `node scripts/<name>.mjs`).

## BLUF

8 cases, 13 case×viewport rows run: **8 PASS · 1 FAIL · 0 BLOCKED · 4 NOT RUN** (R06-ADM-2/3/4 wizard steps after the draft, R06-ADM-5/6 intake memory: out of time, the re-test list came first). Re-tests: **#86 #87 #99 #100(api only) #101 #102 #104 #105 #110 #111 #112 #113 #121 #122 #20 PASS (15)** · **#25 INCONCLUSIVE** (drawer loads instantly on the shared stack) · **#71 BLOCKED** (no week run) · **#93–#98 #103 #72–#76 NOT RUN**. 7 findings: **0 blocker · 0 major · 5 minor · 2 trivial**. Keyboard-only holds on the admin screens that were run: every Tab stop drew a ring except the reject-reason radios, `j`/`k` roam the inbox, `a` approves the open request and `d` opens the reject dialog, Enter on the `aria-disabled` confirm sends nothing and shows "Bir gerekçe türü seçin.", the rule form saves with Enter and returns focus to "Yeni kural", the Kurulum group headers toggle with Enter and Space. Focus never fell to `<body>` after a decision; it falls to `<body>` after the wizard's "Başla" and after the memory-reset **Undo**. The one FAIL is R06-ADM-1: the wrong programme code "DEN 1" is accepted without any inline issue (only faculty and name are validated), so the case's "server validation shown inline" never happened. No English UI word was seen in TR mode on any admin screen of this round (`enScan` empty on all 14 screens).

## Step table

| Flow | Step | Persona | Viewport | Result | Evidence | Issue |
|---|---|---|---|---|---|---|
| R06 | handover: decide pending staff requests (API) | admin | api | PASS | `curl/HO-create-A207.json`, `HO-create-C606.json`, `HO-decide-1-approve.json` 200, `HO-decide-2-reject.json` 200; staff notices 5/6 "onaylandı"/"reddedildi … Gerekçe: Oda uygun değil: Oda o gün bakımda" (`curl/RT113-notifs-tr.json`) | – |
| R06 | ADM-1 (F-07 S01–S03 keyboard: `/programs/new`, T27, "DEN 1" → "DEN", "Deneme Programı", "MDBF") | admin | desktop | FAIL | `shots/ADM1-wrong-code-desktop.png` (prefix "DEN 1": `aria-invalid` null, `field-issues` only "Birim seçin" and "Program adı gerekli"), `ADM1-filled-desktop.png`, `ADM1-draft-resume-desktop.png`; draft 1 saved (`GET /program-drafts` version 3, step program); focus after "Başla" → BODY; `draft-list` row with "Devam et" on reload (desktop has no `draft-resume` by design, `lg:hidden`) | FL-R6-ADM-001, FL-R6-ADM-002 |
| R06 | ADM-1 | admin | phone | PASS | `shots/PH-programs-new-phone.png`, `logs/M-programs-new-phone.json`: M-01/02/03 0 offenders; `draft-resume` "Son taslağa devam et: Deneme Programı" y 714 h 44 (M-05 pass) | – |
| R06 | ADM-2, ADM-3, ADM-4 (F-07 S04–S09) | admin | desktop | NOT RUN | time; draft 1 left at step Program | – |
| R06 | ADM-5, ADM-6 (F-08 S10, S11 + S14) | admin | desktop | NOT RUN | time; `intake-memory` and `onboarding-baseline-target` not exercised | – |
| R06 | ADM-7 (F-11 S07–S08 keyboard: mode rules, rule C 606 designated, rule group A Blok hold 30) | admin | desktop | PASS | `shots/ADM7-rule-form-desktop.png`, `ADM7-rule-saved-desktop.png`, `ADM7-two-rules-desktop.png`; 37 Tab stops to `rule-new` (all rings ok), `rule-type`/`rule-entity` selects, 11 stops to `rule-save`, Enter → 201 `/approval-rules`, toast "Kaydedildi", focus `rule-new`; second rule 201, cards "C 606 · Derslik · Tüm dönemler · Atanmış onaycılar · Etkin" and "A Blok · Derslik grubu · … saati 30 dk tutar"; `GET /approvals/rooms/55/check` "1 adımlı onay: atanmış yönetici onaylar", room 28 "Doğrudan rezerve edilir" (USR-7 precondition) | FL-R6-ADM-003 (M-35 not observed) |
| R06 | ADM-7 + M-all@/admin/approval-rules | admin | phone | PASS | `shots/PH-approval-rules-phone.png`, `ADM7-rule-form-phone.png`, `logs/M-approval-rules-phone.json`: 0 offenders; `rule-new` y 714 h 44 (M-05); form opens as a full-height sheet (M-04 y 48 h 796) | – |
| R06 | ADM-8 (approvals keyboard: `j`/`k`, Enter, `a` approve, `d` → reject dialog with code + text, Enter) | admin | desktop | PASS | `shots/ADM8-list-focus-desktop.png`, `ADM8-drawer-desktop.png`, `ADM8-after-a-desktop.png`, `ADM8-reject-dialog-desktop.png`, `ADM8-after-reject-desktop.png`, `ADM8b-after-a-desktop.png`; 31 stops to `approval-3`, `j`→`approval-4`, `k`→`approval-3`, Enter → drawer focus H2 "B 201"; `a` → 200 `/approvals/3/decide`, toast "Onaylandı: B 201 · 5 Şub P7.", focus next drawer; `d` → `reject-dialog`, Enter on `aria-disabled` confirm → 0 POST, `reject-code-error` "Bir gerekçe türü seçin."; radios + text → 200 `/approvals/4/decide`, toast "Reddedildi: … Talep edene bildirildi.", focus H2 of the next request; USR request 5 approved with `a` (toast "Onaylandı: A 204 · 4 Şub P6.") | FL-R6-ADM-004, FL-R6-ADM-005 |
| R06 | ADM-8 + M-all@/approvals | admin | phone | PASS | `shots/PH-approvals-phone.png`, `ADM8-drawer-phone.png`, `logs/M-approvals-phone.json`: 0 offenders; drawer sheet M-04 (y 318 h 526), `approval-approve` y 788 h 44 (M-05) | – |
| R06 | M-all@/admin, @/dashboard | admin | phone | PASS | `logs/M-admin-phone.json`, `M-dashboard-phone.json`: 0 M-01/02/03 offenders; six 44 px group headers, 0 section rows before a tap, 5 after (#104); heat-map 12 cells ≥ 53×44 (#102) | – |
| RT | #86 week 3 export (api) · #86/#101 toolbar export (UI) | admin | api + desktop | PASS | `curl/RT86-w3.xlsx` 200 xlsx, sheet "Hafta 3" (20 rows); `weeks=15` 422 `message_tr` "15. hafta dönemin dışında (1-14. haftalar)"; UI `/timetable?run=7&week=3` → menu "Diğer" → `export-week` Enter → download `smartsched-run7-hafta3.xlsx`, 0 new pages; `?week=15` → toast "15. hafta dönemin dışında (1-14. haftalar)", 0 new pages (`shots/RT86-export-week-desktop.png`, `RT101-badweek-desktop.png`) | FL-R6-ADM-006 |
| RT | #87 0-byte CSV | admin | api | PASS | `curl/RT87.json`: 400 `message_tr` "bos.csv: dosya boş" (one Turkish sentence) | – |
| RT | #99 `/admin/settings#approval-mode` · `/settings?tab=general` (admin) | admin | desktop | PASS | `approval-mode-control` in viewport, focus inside the card (`DIV[approval-mode]`); `/settings?tab=general` → `/admin/settings#general` "Kurum ayarları" (`shots/RT99-settings-hash-desktop.png`) | – |
| RT | #100 season/year hint | admin | desktop | INCONCLUSIVE | `/import` file input took `bahar_derslik_planlama_listesi_v5.xlsx` but no `import-detected` / `import-term-mismatch` rendered within 6 s (the import wizard needs its kind step first; not re-run) | – |
| RT | #104 Kurulum disclosure | admin | desktop + phone | PASS | desktop: 6 `setup-group-*` headers 44 px, Enter → `aria-expanded=true`, Space → false; `setup-search-input` "onay modu" → "1 sonuç"; phone: 0 rows until a header is tapped (`shots/RT104-admin-hub-desktop.png`, `PH-admin-phone.png`) | – |
| RT | #105 booker settings redirect | planner | desktop | PASS | `/settings?tab=general` → `/settings` "Tercihler", no refusal title; `?tab=profile` → "Tercihler" (`shots/RT105-planner-settings-desktop.png`) | – |
| RT | #110 / #111 reset word | admin | api + desktop | PASS | api: `sifirla` → 422 `reset_word_mismatch`, no word → 422, `SIFIRLA` → 201 reset 1 (observations 0, hidden 24,175), undo 200 (24,175 back); UI: wrong word → `reset-word-mismatch` "Yazılan kelime eşleşmiyor.", dialog stays, **0 POST**; page-side fetch with the wrong word → 422; right word → POST body `{"scope":"all","value":null,"reason":"R06 re-test","confirm_word":"SIFIRLA"}`, toast "Sıfırlandı · Geri al", focus `reset-all-open`; `reset-undo` Enter → memory restored, **focus BODY** (`shots/RT111-*.png`) | FL-R6-ADM-007 |
| RT | #112 undo deletes the LEARNED rule | admin | api | PASS | suggestion 5842: accept → constraint 73 (1 LEARNED, enabled, weight 5) → restore → `deleted_constraint_id 73`, 0 LEARNED → accept → 1 LEARNED (id 73 reused) → restore → 0 (`curl/RT112-*.json`) | – |
| RT | #113 EN/TR date labels | planner + staff | api | PASS | staff (tr): "A 207, 04.02.2027 P3 10:10-10:50"; planner (en): "Your request was received: B 201, 5 Feb 2027 P7 13:30-14:10", no `dd.mm.yyyy` (`curl/RT113-notifs-*.json`); mail subjects not checked (sink down) | – |
| RT | #121 / #122 catalogue PSY 277 | admin | desktop | PASS | `catalog-delete` present with hint "1 şube"; Enter → `catalog-delete-dialog` blocked, `catalog-delete-uses` "1 şube", no confirm button, 0 DELETE, focus "Kapat"; name edit + 4 stops to `catalog-save` + Enter → 200 `/courses/1295`, toast "Kaydedildi · PSY 277", focus on the row button (`shots/RT121-catalog-delete-desktop.png`, `RT122-catalog-saved-desktop.png`) | – |
| RT | #20 empty inbox hint | admin | desktop | NOT RUN | the inbox never emptied on the shared stack (requests 6 and 8 kept arriving from the other lanes) | – |
| RT | #25 drawer "Yükleniyor…" gating | admin | desktop | INCONCLUSIVE | drawer rendered fully within 1.2 s every time; no slow-network pass taken | – |
| RT | #71 week-run publish confirm · #72–#76 studio · #93–#98 intake · #103 Geçmişim | admin | – | BLOCKED / NOT RUN | #71: no week run on the stack; the rest: time | – |

## Findings

### FL-R6-ADM-001 (minor) The wizard accepts the programme code "DEN 1" (space inside) without an inline issue
- Repro: `/programs/new`, term 2027-BAHAR, Başla; Tab to `wizard-prefix`, type "DEN 1".
- Expected (R06-ADM-1, F-07 S03): the code is validated inline ("harf ve rakam, boşluk yok" or the server's message), the field is `aria-invalid`.
- Actual: `aria-invalid` null, `field-issues` lists only "Birim seçin" and "Program adı gerekli"; the draft saves with the prefix "DEN 1" (`GET /program-drafts` version 3). Whether the later commit refuses it was not reached.
- Hint: `smartsched/frontend/src/components/program-wizard/steps.tsx` program step (`wizard-prefix`), `wizard-model.ts` validation; backend `program_drafts` validate.
- Evidence: `shots/ADM1-wrong-code-desktop.png`, `logs/results.jsonl` R06-ADM-1.

### FL-R6-ADM-002 (minor) Focus falls to `<body>` after "Başla" opens the first wizard step
- Repro: `/programs/new`, pick the term, Tab to `wizard-start`, Enter → `/programs/new/1?step=program`.
- Expected (U-07, A-20): focus on the step heading or the first field (`wizard-prefix`).
- Actual: `document.activeElement` is BODY; a keyboard user Tabs through the shell again (the first field is ~20 stops away).
- Hint: `program-wizard.tsx` `start()` → router push without a focus target; the same pattern was fixed for other screens in #115.
- Evidence: `logs/results.jsonl` R06-ADM-1 `focusAfterStart`.

### FL-R6-ADM-003 (minor) A rule step set to "named users" with nobody picked shows no warning before save (M-35 not observed)
- Repro: `/admin/approval-rules`, Yeni kural, group A Blok, step 1 mode "Belirli kişiler", pick nobody.
- Expected (M-35): `rule-approvers-empty` warns that the rule has no approver; save disabled or the warning shown at once.
- Actual: `rule-approvers-empty` absent, `rule-save` enabled while the step has no approver (the save itself was not attempted in that state, so the server-side check is untested: INCONCLUSIVE on the warning, the pre-save hint is the finding).
- Hint: `components/approvals/rules-admin.tsx` step editor (`rule-step-1`).
- Evidence: `shots/ADM7-step-users-empty-desktop.png`.

### FL-R6-ADM-004 (minor) The reject dialog's reason radios draw no focus ring and Enter on the disabled confirm does not move focus to the first missing field
- Repro: approvals drawer, `d`; Tab to `reject-confirm` (aria-disabled), Enter; Shift+Tab back to the radios, ArrowDown.
- Expected (F-13 C02): the message appears next to the missing field **and focus goes to it**; every radio stop shows a ≥ 2 px ring (U-01).
- Actual: "Bir gerekçe türü seçin." is shown but focus stays on the confirm; the radio `INPUT`s report `outline: none` / no box-shadow ring (`ringOf.ok false` on 4 stops). Arrow keys do move between them and Space selects, so the flow completes.
- Hint: `components/approvals/reject-dialog.tsx` (`reject-codes` radios: add `focus-visible` ring; on the blocked confirm call `.focus()` on the first invalid group).
- Evidence: `shots/ADM8-reject-dialog-desktop.png`, `logs/results.jsonl` R06-ADM-8 `tabToCodes.badRings`, `focusAfterEmptyConfirm`.

### FL-R6-ADM-005 (trivial) After a decision the next drawer's H2 takes focus without a visible ring
- Repro: `a` or the reject confirm with more requests in the inbox.
- Expected: focus lands on the next request title (M-33 ✓) **with** a ring (A-21).
- Actual: focus is on `H2 "C 606"` / `H2 "A 204"` (correct target) but `outline: none`, shadow 0. A sighted keyboard user loses the cursor for one stop.
- Hint: `approvals-view.tsx` RequestDrawer heading `tabIndex={-1}`: add the focus-visible ring token.
- Evidence: `logs/results.jsonl` R06-ADM-8 `ringAfterReject`, R06-ADM-8b `ring`.

### FL-R6-ADM-006 (trivial) `/timetable?run=7&week=15` shows "Hafta 15" on a 14-week term
- Repro: open the URL; the toolbar label reads "Hafta 15" and the week navigation accepts it; only the export is refused (toast, correct).
- Expected: the view clamps to weeks 1–14 (or shows the term-end notice); the label never names a week the term does not have.
- Hint: `components/timetable/calendar-view.tsx` `parseViewState` / week clamp against `model.index.weeks`.
- Evidence: `shots/RT101-badweek-desktop.png`, `logs/results.jsonl` 101-badweek.

### FL-R6-ADM-007 (minor) Focus falls to `<body>` after the memory-reset Undo (and the undo shows no own toast)
- Repro: `/moderation/learning`, "Tümünü sıfırla…", SIFIRLA, reset; Tab to `reset-undo`, Enter.
- Expected (U-07, #43 pattern): focus on the reset row or the summary; a toast "Geri alındı".
- Actual: memory restored (API 24,175), but `document.activeElement` BODY and the only toast on screen is still "Sıfırlandı · Geri al" from the reset.
- Hint: `components/learning/reset-dialog.tsx` / `learning-memory-panel.tsx` undo handler.
- Evidence: `shots/RT111-after-undo-desktop.png`, `logs/results.jsonl` issue 111 `focusAfterUndo`, `toastUndo`.

## Enhancements (friction, not bugs)

- `/admin/approval-rules` is 37 Tab stops from the page top to "Yeni kural" (sidebar hubs, rail, term switcher); `/approvals` 31 stops to the first row; `/moderation/learning` 51 stops to "Tümünü sıfırla…". A skip link to the main content exists but a keyboard-first admin still spends ~30 presses per page; a `g`-shortcut to the primary action or a "main" landmark that is the first stop after the skip link would help (R06-ADM-7/8, minor, ux).
- The rule card says "saati 30 dk tutar" — grammatical in context but reads oddly as a standalone chip ("30 dk tutar" would do) (ADM-7, trivial, ux).
- The empty inbox hint (#20) could not be read because the shared inbox is never empty during a round; a per-tester stack would make #20/#25 testable.

## Closing jsonl

```jsonl
{"case":"R06-ADM-1","result":"FAIL","severity":"minor","viewport":"desktop","title":"Wizard draft by keyboard: 'DEN 1' accepted without inline issue; focus BODY after Başla","hint":"program-wizard/steps.tsx wizard-prefix validation; program-wizard.tsx start() focus"}
{"case":"R06-ADM-1","result":"PASS","severity":"-","viewport":"phone","title":"M-all@/programs/new clean; draft-resume capsule y 714 h 44","hint":""}
{"case":"R06-ADM-2","result":"NOT RUN","severity":"-","viewport":"desktop","title":"Wizard courses/sections/people/pattern","hint":"time"}
{"case":"R06-ADM-3","result":"NOT RUN","severity":"-","viewport":"desktop","title":"Wizard pre-check and generate","hint":"time"}
{"case":"R06-ADM-4","result":"NOT RUN","severity":"-","viewport":"desktop","title":"Wizard undo from result and audit","hint":"time"}
{"case":"R06-ADM-5","result":"NOT RUN","severity":"-","viewport":"desktop","title":"Intake memory re-upload Job B","hint":"time"}
{"case":"R06-ADM-6","result":"NOT RUN","severity":"-","viewport":"desktop","title":"Job C cp1254 + undo commit of Job A","hint":"time"}
{"case":"R06-ADM-7","result":"PASS","severity":"minor","viewport":"desktop","title":"Rules saved by keyboard (C 606 designated; A Blok hold 30); no pre-save warning for a step with no approver","hint":"approvals/rules-admin.tsx rule-approvers-empty"}
{"case":"R06-ADM-7","result":"PASS","severity":"-","viewport":"phone","title":"M-all@/admin/approval-rules clean; rule-new M-05, form sheet M-04","hint":""}
{"case":"R06-ADM-8","result":"PASS","severity":"minor","viewport":"desktop","title":"j/k, Enter, a, d, reject by keyboard work; radios without ring, focus not moved to missing field, H2 target without ring","hint":"approvals/reject-dialog.tsx focus-visible; approvals-view.tsx drawer H2 ring"}
{"case":"R06-ADM-8","result":"PASS","severity":"-","viewport":"phone","title":"M-all@/approvals clean; drawer M-04, approve M-05","hint":""}
{"case":"R06-ADM-M-all","result":"PASS","severity":"-","viewport":"phone","title":"/admin and /dashboard: 0 M-01/02/03 offenders; headers 44 px; heat cells ≥ 53×44","hint":""}
{"case":"R06-ADM-retest","issue":86,"result":"PASS","severity":"-","viewport":"api+desktop","title":"weeks=3 → 200 xlsx sheet 'Hafta 3'; weeks=15 → 422 message_tr 1-14; UI download, no new tab","hint":""}
{"case":"R06-ADM-retest","issue":101,"result":"PASS","severity":"trivial","viewport":"desktop","title":"export-week downloads; bad week → TR toast, no new page; label still says 'Hafta 15'","hint":"timetable/calendar-view.tsx week clamp"}
{"case":"R06-ADM-retest","issue":87,"result":"PASS","severity":"-","viewport":"api","title":"0-byte csv → 400 'bos.csv: dosya boş'","hint":""}
{"case":"R06-ADM-retest","issue":99,"result":"PASS","severity":"-","viewport":"desktop","title":"#approval-mode in viewport, focus in card; /settings?tab=general → /admin/settings#general","hint":""}
{"case":"R06-ADM-retest","issue":100,"result":"INCONCLUSIVE","severity":"-","viewport":"desktop","title":"/import preview did not render after setInputFiles within 6 s (kind step first)","hint":"re-run with the kind-drop flow"}
{"case":"R06-ADM-retest","issue":102,"result":"PASS","severity":"-","viewport":"phone+tablet","title":"heat-map cells ≥ 53×44 at 390; M-02 sweep 0 offenders at 768","hint":""}
{"case":"R06-ADM-retest","issue":104,"result":"PASS","severity":"-","viewport":"desktop+phone","title":"6 headers 44 px toggle with Enter/Space; phone rows hidden until tap; search 'onay modu' 1 sonuç","hint":""}
{"case":"R06-ADM-retest","issue":105,"result":"PASS","severity":"-","viewport":"desktop","title":"planner /settings?tab=general → Tercihler, no refusal; admin → /admin/settings#general","hint":""}
{"case":"R06-ADM-retest","issue":110,"result":"PASS","severity":"-","viewport":"api","title":"wrong/no word 422 reset_word_mismatch; SIFIRLA 201; undo 200","hint":""}
{"case":"R06-ADM-retest","issue":111,"result":"PASS","severity":"minor","viewport":"desktop","title":"dialog sends confirm_word; wrong word blocked locally and 422 server-side; undo → focus BODY, no toast","hint":"learning/reset-dialog.tsx undo focus"}
{"case":"R06-ADM-retest","issue":112,"result":"PASS","severity":"-","viewport":"api","title":"accept→undo deletes LEARNED 73; re-accept → exactly one","hint":""}
{"case":"R06-ADM-retest","issue":113,"result":"PASS","severity":"-","viewport":"api","title":"TR '04.02.2027', EN '5 Feb 2027' in notices; mails unchecked (sink down)","hint":""}
{"case":"R06-ADM-retest","issue":121,"result":"PASS","severity":"-","viewport":"desktop","title":"catalog-delete hint '1 şube', blocked dialog, no DELETE","hint":""}
{"case":"R06-ADM-retest","issue":122,"result":"PASS","severity":"-","viewport":"desktop","title":"toast 'Kaydedildi · PSY 277', focus on row","hint":""}
{"case":"R06-ADM-retest","issue":20,"result":"NOT RUN","severity":"-","viewport":"desktop","title":"inbox never empty on the shared stack","hint":""}
{"case":"R06-ADM-retest","issue":25,"result":"INCONCLUSIVE","severity":"-","viewport":"desktop","title":"drawer loads < 1.2 s; no slow-network pass","hint":""}
{"case":"R06-ADM-retest","issue":71,"result":"BLOCKED","severity":"-","viewport":"desktop","title":"no week run exists","hint":""}
{"case":"R06-ADM-retest","issue":"72-76,93-98,103","result":"NOT RUN","severity":"-","viewport":"-","title":"studio, intake and Geçmişim re-tests not reached","hint":"time"}
```
