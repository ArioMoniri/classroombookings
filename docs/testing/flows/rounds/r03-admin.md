# R03 · admin · persona round 3 · 2026-12-23

Persona: ADM (Behçet Bey, planning officer and system administrator, approver for every room) · cases R03-ADM-1…8 of [CASE-BANK-2026-12.md](CASE-BANK-2026-12.md) (core: timetable, studio, publish) plus the re-test duty for the `fixed-pending-retest` issues #8 #10 #11 #18 #19 #20 #21 #25 · plan: [README](../README.md), [MOBILE](../MOBILE.md), [F-09](../F-09-studio-run-report-publish.md), [F-10](../F-10-timetable-keyboard-move-force-undo.md). (The October `round-3-admin.md` is a different round and stays as it is.)
Snapshot: `c72e9281` (built frontend copy + live backend; new IA hubs, Kurulum, Tercihler, AI readiness card) · shared stack web :3620, API :8620, SMTP sink `scratchpad/mail-r3` · Chromium headless shell 1243 (Playwright 1.56.1 library). The host rebooted mid-round (13:20 UTC); the stack came back from its snapshot (data at round start) at 22:5x UTC and the remaining cases ran on it — rows say "after restart" where it matters.
Host: `uptime` 12:49 UTC: up 1:07, load 1.48/4 cores (quiet); after the reboot 22:47 UTC load 0.13.
Dates: TODAY 2026-12-23 · BT = 2027-BAHAR (id 4, active) D1 2027-02-04 · D4 2027-02-25 · D5 2027-03-04. Studio and timetable cases use the seeded **2026-BAHAR** (term id 1, weeks from 2 Feb 2026; week 3 = 16 Feb, week 4 = 23 Feb) because that is where PHAR 240 / ING 302 / HEM 242 live; its only run is #1 "Grid import" (imported board, hard score 0, 200 breaks), **no published Bahar run (`B0`) exists on this stack**. Published run: Güz #7 (full term). Rooms: A 206 id 15 (92), B 201 id 21 (30), C 606 id 55 (30), A 207 id 16 (approval room).
Preconditions: `approval_mode=all` (verified at start and end, never changed by me). Profile language `tr` on the snapshot (FL-R1-ADM-003 not reopened). Global variant: **dark theme**, set through Tercihler › Görünüm → "Koyu" on desktop (`html.dark`, `localStorage.theme=dark`, `shots/ADM0-tercihler-dark-desktop.png`) and by the same storage key on the phone context.
Left behind on the restored shared stack: the planner's A 207 · 25 Şub P7 request approved (booking, request 1) and P8 still pending (request 2); PHAR 240 and HEM 242 back in their imported rooms (undo verified through the API); run #8 and its publish existed only before the reboot. `approval_mode=all` at the end.
Evidence root (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-3/admin/` (`shots/`, `curl/`, `logs/results.jsonl`, `logs/axe-*.json`, `logs/M-*.json`, `scripts/*.mjs` re-runnable with `node scripts/<case>.mjs`).

## BLUF

8 cases, 22 case×viewport rows: **14 PASS · 4 FAIL · 0 BLOCKED · 0 SKIP · 2 INCONCLUSIVE · 2 NOT RUN** (phone ADM-2 and the phone halves of ADM-5/6/7 beyond the sheet readings; the host rebooted mid-round and the second half ran on the restored snapshot). Re-tests: **#8 #10 #11 #18 #19 #21 PASS · #25 FAIL · #20 INCONCLUSIVE**. 18 findings: **0 blocker · 4 major · 11 minor · 3 trivial**. The F-09 chain works end to end in dark Turkish: scope sentence with real counts, the Turkish nursing sentence opens the day-window template filled (both nursing programmes, year 1, 17:30, "6 program daha" question offered), the pre-check names classes and offers five fixes, "Yine de oluştur" confirm, run #8 = 687/719 · hard 100 · 32 unplaced with Turkish diagnosis cards, the honest verdict never says "hiçbir kural bozulmadı", publish lists all 32 unplaced classes behind an ack, and `/runs` marks "Yayında"; the nursing rule is honoured (19 year-1 rows, none after P11). The infeasible 102-in-30 request is refused at the edit (pin dialog offers only rooms ≥ 102; API 422 "35 öğrenci 30 kişilik B 201'e sığmaz"). The four wrong results: **the calendar search cannot find PHAR 240** on the Bahar board (FL-R3-ADM-012); **the move dialog on the imported run hides "Hangi haftalar" and moves every week** (FL-R3-ADM-013, a forced HEM 242 move wrote 16 audit rows); **a capacity breach still offers "Yine de taşı"** (FL-R3-ADM-014, needs the owner's word); **the phone timetable of run #1 is a 200-bullet red banner** (FL-R3-ADM-011). Dark theme: axe color-contrast 0 violations on `/runs`, `/generate`, `/timetable`, `/runs/1`; CLS ≤ 0.043; no white flash; focus ring 2 px `rgb(108,176,255)` visible on dark; toasts, sheets and chips readable (screenshots). English leaks in TR: only the audit reason suffix "(forced despite 1 conflict(s): …)" and the API `override` hint.

## Step table

| Flow | Step | Persona | Viewport | Result | Evidence | Issue |
|---|---|---|---|---|---|---|
| R03 | ADM-1 (scope · classes · nursing rule) | admin | desktop | PASS | `shots/ADM1-scope-desktop.png`, `shots/ADM1-classes-desktop.png`, `shots/ADM1-rule-parsed-desktop-crop.png`, `shots/ADM1-rule-added-desktop.png`, `logs/results.jsonl` (R03-ADM-1) | FL-R3-ADM-001, FL-R3-ADM-002, FL-R3-ADM-003, FL-R3-ADM-004 (drift) |
| R03 | ADM-1 | admin | phone | PASS | `shots/PH-generate-phone.png`, `shots/PH-generate-classes-phone.png`, `logs/M-generate.json`, `logs/M-generate-classes.json` | – |
| R03 | M-01/02/03/05@/generate (Kapsam, Dersler) | admin | phone | PASS | touchState coarse/44px; 0 offenders; `mobile-progress` "1/5 · Kapsam"; `step-next` y 710 h 44; class cards, no table (M-07) | FL-R3-ADM-005 (bottom bar `position: fixed`) |
| R03 | ADM-2 (ING 302 100→102 · B 201 pin · pre-check) | admin | desktop | PASS | `shots/ADM2-ing302-desktop.png`, `shots/ADM2-pin-desktop.png`, `shots/ADM2-precheck-desktop.png`, `curl/ADM2-constraints-422.txt` | FL-R3-ADM-006, FL-R3-ADM-007 |
| R03 | ADM-2 | admin | phone | NOT RUN | budget (reboot) | – |
| R03 | ADM-3 (generate · run report) | admin | desktop | PASS | `shots/ADM3-generate-step-desktop.png`, `shots/ADM3-confirm-desktop.png`, `shots/ADM3-report-desktop.png`, `curl/ADM3-run8.txt`, `curl/ADM3-run8-nursing.txt` | FL-R3-ADM-008, FL-R3-ADM-009 |
| R03 | ADM-3 | admin | phone (run #1 report) | PASS | `shots/PH-run-report-phone.png`, `logs/M-run-report.json` (verdict at y 295, 0 tables, 0 offenders) | – |
| R03 | ADM-4 (publish the week run) | admin | desktop | PASS | `shots/ADM4-publish-confirm-desktop.png`, `shots/ADM4-publish-acked-desktop.png`, `shots/ADM4-published-desktop.png`, `shots/ADM4-runs-list-desktop.png`, `shots/ADM4-timetable-desktop.png` | FL-R3-ADM-010 |
| R03 | M-04/M-05@publish sheet | admin | phone | PASS | sheet 0,571→844 (bottom sheet); "Yayınla" y 712 h 44 | FL-R3-ADM-011 |
| R03 | ADM-5 (PHAR 240 → Sal P4–P6, "sadece bu hafta", undo) | admin | desktop, after restart | FAIL | `shots/ADM5-timetable-desktop.png`, `shots/ADM5-error2-desktop-crop.png` (search), `shots/ADM5-move-dialog-desktop.png`, `shots/ADM5-moved-desktop.png`, `shots/ADM5-undone-desktop.png`, `logs/results.jsonl` (R03-ADM-5, R03-ADM-5b) | FL-R3-ADM-012, FL-R3-ADM-013, FL-R3-ADM-017 |
| R03 | ADM-6 (PHAR 240 (80) → C 606 (30)) | admin | desktop, after restart | FAIL | `shots/ADM6-capacity-desktop.png`, `logs/results.jsonl` (adm6: `C 606 30 koltuk · 80 öğrenci 30 kişilik C 606'ya sığmaz`, status `too_small`, "Taşı" disabled, `move-force-panel` + `move-force` visible) | FL-R3-ADM-014 |
| R03 | ADM-7 (HEM 242 forced onto C 201 with "Dekanlık talebi") | admin | desktop, after restart | PASS | `shots/ADM7-force-desktop.png`, `shots/ADM7-forced-desktop.png`, `curl/ADM7-audit.txt`, `curl/ADM7-hem242-after.txt` | FL-R3-ADM-013, FL-R3-ADM-015, FL-R3-ADM-016 |
| R03 | ADM-5/6/7 sheet readings | admin | phone | PASS (readings only) | `shots/PH-inspector-phone.png`, `shots/PH-move-sheet-phone.png`, `logs/M-timetable-move.json` | – |
| R03 | ADM-8 (dark contrast sweep) | admin | desktop | PASS | `logs/axe-_runs-desktop.json`, `logs/axe-_generate-desktop.json`, `logs/axe-_timetable-desktop.json`, `logs/axe-_runs_1-desktop.json`, `shots/ADM8-*-desktop.png`, `shots/ADM8-focus-ring-desktop.png` | – |
| R03 | M-15@/runs,/generate,/timetable,/runs/1 | admin | desktop | PASS | CLS 0.043 / 0.023 / 0.011 / 0.006; body stays `rgb(13,14,18)` during navigation (no white flash) | – |
| R03 | M-all@/timetable (run #1 week 3) | admin | phone | FAIL | `shots/PH-timetable-phone-crop.png`, `logs/M-timetable.json`: `time-grid`/`calendar-mobile`/`day-timeline`/`agenda`/`open-filters` all absent in the first screen; `Raporda hepsini gör` 310×16 px (M-02) | FL-R3-ADM-012, T-R2-28 (reopened: no `open-filters`) |
| R03 | M-04/M-05@inspector + move sheet | admin | phone | PASS | inspector 0,73→844; "Taşı…" h 44 y 736; move sheet 0,111→844; "Taşı" y 712 h 44; 0 offenders | – |
| R03 | RT #8 one-press booking | admin | desktop, after restart | PASS | `shots/RT8-after-press-desktop.png`; "Bu saati rezerve et" → one `POST /bookings`, `aria-busy=true` "Rezerve ediliyor…", no second confirm, toast "A 206, Per 4 Şub P8 için rezerve edildi" (booking 3, cancelled after) | – |
| R03 | RT #10 `/bookings/dates?term_id=4` | admin | API | PASS | `curl/retest-10-dates.txt`: 200, dates 2027-02-01…2027-05-14, `from/to` variant 200; no 409 on any `/bookings` load (`http409: []`) | – |
| R03 | RT #11 visible restriction text | staff | desktop, after restart | PASS | `shots/RT11-staff-desktop.png`: "Rezerve etme izniniz yok" visible ×3 in the D1 grid (not `title` only) | – |
| R03 | RT #18 started-period wording | admin | desktop + phone, after restart | PASS | `shots/RT18-today-desktop.png`, `shots/RT18-today-phone.png`: desktop cells "boş, Rezerve et, başladı · yönetici olarak yine de kaydedebilirsin" for A 202 P1–P18; phone `free-room-A202` lists the same 18 periods with the same note (equal sets) | – |
| R03 | RT #19 approve toast | admin | desktop, after restart | PASS | `shots/RT19-approve-toast-desktop.png`: "Onaylandı: A 207 · 25 Şub P7." (room · date · period); group reject toast not reached (see INCONCLUSIVE row) | – |
| R03 | RT #19 group reject toast | admin | desktop, after restart | INCONCLUSIVE | `shots/RT19-reject-step1-desktop.png`: after "Reddet" the drawer shows only `approval-note`; "Reddet ve bildir" stays disabled with a note typed (reason code control not found by the script; shared stack, one try) | – |
| R03 | RT #20 empty inbox hint | admin | desktop + phone | INCONCLUSIVE | inbox never empty on the shared stack (2 open requests); the build has `approvals-empty-mode` and a link to `/admin/booking-rules` in `components/approvals` (code read, not seen) | – |
| R03 | RT #21 audit CSV diff + booking filter | admin | API | PASS | `curl/retest-21-audit-after.csv` row 86 `booking.create` diff names `room_id`, `date`, `period_id`; `curl/retest-21-audit-list-after.txt` and `logs/results.jsonl` RETEST `auditActions`: `approval.approve` listed next to the `approval.request` rows under `entity_type=booking` | – |
| R03 | RT #25 approve disabled while loading | admin | desktop (2.5 s delay), after restart | FAIL | `shots/RT25-drawer-loading-desktop.png`; `approveDisabledWhileLoading: {disabled:false, ariaDisabled:null}`, `postsDuringLoading: 1` (the click during "Yükleniyor…" sent `POST /approvals/1/decide`) | FL-R3-ADM-018 (reopens #25) |

## Issues

### FL-R3-ADM-001 (minor) The no-key notice sends the admin to "Ayarlar → YZ" and the typed Turkish sentence does nothing
- Step: R03-ADM-1 · desktop
- Expected: with no key, writing "Hemşirelik 1. sınıf 17:30'dan sonra ders almasın" and Enter / "Kurala çevir" opens the matching template (M-29); the notice names the real place (Kurulum › Yapay zekâ, `/admin/ai`)
- Actual: `nl-analyse` ("Kurala çevir") is disabled, Enter in `rule-composer-input` does nothing; only the example chip with the same words opens the template. `no-key` reads "Yönetici Ayarlar → YZ'den açabilir" (the old IA)
- Evidence: shots/ADM1-rule-parsed-desktop-crop.png, logs/results.jsonl R03-ADM-1 (`analyseDisabled`, `afterEnterBuilder: null`, `exampleUsed`)
- Seen before as: M-29 (chips without AI) partly · File hints: components/studio/rule-composer*.tsx, messages/tr.json `studio.noKey`

### FL-R3-ADM-002 (minor) Two different reach counts in the same template dialog
- Expected: one reach count
- Actual: the sentence chip reads "23 derse uygulanıyor (%2,6)" while `affected-count` reads "1 derse uygulanıyor"
- Evidence: shots/ADM1-rule-parsed-desktop-crop.png, logs/results.jsonl (`builder`, `affected`) · File hints: components/studio/template-builder*.tsx

### FL-R3-ADM-003 (trivial) Rules counter lags: "0 kesin · 39 mümkünse" right after "Kural eklendi", "1 kesin" on the summary later; no `rule-hardness` in the builder
- Evidence: logs/results.jsonl (`rulesCounter`, later `summary`), shots/ADM3-generate-step-desktop.png · File hints: components/studio/rules-step.tsx

### FL-R3-ADM-004 (trivial, locator drift) `classes-step` / `rules-step` / `check-step` / `generate-step` nav locators absent; `generate` button is `studio-generate`; `run-card` is rendered twice with the same `aria-labelledby="run-status-title"`
- Actual: step nav = `role=button` with aria-label "Dersler, …", "Kurallar ve tercihler, …", "Ön kontrol, …", "Oluştur, …"; two `run-card` sections (step + summary panel) share one labelling id (duplicate id, strict-mode failure)
- Evidence: logs/results.jsonl R03-ADM-3 (`error: strict mode violation … run-card resolved to 2 elements`) · File hints: components/studio/studio-view.tsx, generate-step.tsx

### FL-R3-ADM-005 (minor, ux/mobile) Studio bottom bar is `position: fixed`
- Expected (F-09 mobile): sticky inside `<main>`, never fixed over the sidebar at 1024
- Actual: `studio-bottom-bar` computed `position: fixed` at 390 (passes M-05 there: y 704–760, `step-next` 44 px)
- Evidence: logs/results.jsonl R03-PHONE (`barBox.pos`), shots/PH-generate-phone.png · File hints: components/studio/studio-view.tsx (bottom bar wrapper)

### FL-R3-ADM-006 (minor) Focus falls to `<body>` after the inline enrolment edit
- Step: R03-ADM-2 · desktop · Expected: focus stays on the field or the row (U-07)
- Actual: 100 → 102 + Enter saves ("…102, içe aktarılan değer 100 idi", toast "Tüm değişiklikler kaydedildi") and `document.activeElement` is BODY
- Evidence: logs/results.jsonl adm2 (`active`), shots/ADM2-ing302-desktop.png · File hints: components/studio/class-cells.tsx

### FL-R3-ADM-007 (minor) Capacity refusal: the `override` hint is English only and the pin dialog hides the reason
- Actual: `POST /constraints` room_pin B 201 hard → 422 `message_tr` "35 öğrenci 30 kişilik B 201'e sığmaz" (good) but `override: "a planning administrator may keep it with a written reason (reason)"` has no `_tr`; the UI pin dialog offers only A 203/A 204/A 207/C 201 for the 102-student row without saying why B 201 is not there
- Evidence: curl/ADM2-constraints-422.txt, shots/ADM2-pin-desktop.png · File hints: app/api/v1/constraints.py `_pin_guard`, components/studio/pin dialog

### FL-R3-ADM-008 (minor) Term context disagrees between the shell switcher and the page
- Actual: on `/generate` the Kapsam select reported "Güz 2026-27" on every reopen while the sidebar switcher showed "Bahar 2026" (draft of Bahar in progress); on `/timetable?run=1` the shell switcher reads "Güz 2026-27" while the calendar sidebar reads "Bahar 2026"
- Evidence: logs/results.jsonl (`termOnOpen`), shots/ADM3-generate-step-desktop.png, shots/ADM5-error2-desktop-crop.png · File hints: components/shell term switcher, components/studio/scope-step.tsx

### FL-R3-ADM-009 (minor) Verdict exception counts do not add up
- Actual: "687/719 ders yerleşti · kesin kurallar korundu; 403 kabul edilmiş istisna listelendi" followed by 158 + 199 + 46 + 76 = 479 exceptions
- Evidence: shots/ADM3-report-desktop.png, logs/results.jsonl R03-ADM-3b (`verdict`) · File hints: components/runs/run-truth.ts

### FL-R3-ADM-010 (minor) Week-run publish confirm has no "only these weeks" warning when nothing is replaced
- Expected (F-09 S08): "Bu çalıştırma yalnız bu haftaları kapsıyor, ama yayımlanınca dönemin bütün haftaları için program olur." and a scope ack
- Actual: dialog "Çalıştırma #8 yayınlansın mı? 2026-BAHAR, 3. hafta · Bu dönemin ilk yayımlanan programı olur …" + partial list (32) + `publish-partial-ack`; no `publish-scope-reduction`; `POST /runs/8/activate {confirm_scope_reduction:false}` → 200. Correct that nothing is replaced, but the week-only scope goes unsaid
- Evidence: shots/ADM4-publish-confirm-desktop-crop.png, logs/results.jsonl R03-ADM-3b (`adm4`) · File hints: components/runs/publish-run.tsx

### FL-R3-ADM-011 (major, mobile) Phone timetable of run #1 is a 200-bullet alert banner
- Step: M-all@/timetable (run 1 week 3) · phone
- Actual: the first screens are `run-broken-banner` ("Çalıştırma #1 200 kesin kuralı bozuyor (katı puan 0)") with one bullet per break (same ING 202 §10 line repeated per room and week); no `time-grid`/`calendar-mobile`/`day-timeline`/`agenda`/`open-filters` in the first viewport; "Raporda hepsini gör" 310×16 px (M-02)
- Evidence: shots/PH-timetable-phone-crop.png, logs/M-timetable.json · Seen before as: T-R2-28 (no `open-filters`, reopened) · File hints: components/runs/broken-banner.tsx (collapse to one line + count on phone), components/timetable/calendar-view.tsx

### FL-R3-ADM-012 (major) Calendar search cannot find PHAR 240 on the Bahar board
- Step: R03-ADM-5 (F-10 S01 search probe) · desktop
- Repro: `/timetable?run=1&week=3`, open the sidebar, type `PHAR 240` in `calendar-search`, Enter
- Expected: the board filters to the match and focus moves to the first chip
- Actual: live region "Bu filtrelerle gösterilecek ders yok.", 0 `calendar-event`; PHAR 240 §1 is on Monday P1–P3 in D 106 that week (`?sel=1564` opens it)
- Evidence: shots/ADM5-error2-desktop-crop.png, curl/ADM5-run1-phar240.txt, logs/results.jsonl R03-ADM-5 (`searchFocus.live`) · File hints: components/timetable/calendar-view.tsx `onSearchEnter`, model search index (board lens vs room columns)

### FL-R3-ADM-013 (major) Move dialog hides "Hangi haftalar" on the imported run and the move applies to every week
- Step: R03-ADM-5, R03-ADM-7 · desktop
- Expected: scope radios "Tüm haftalar / Sadece 3. hafta / … tarihinden itibaren"; "sadece bu hafta" moves week 3 only
- Actual: no `move-scope-*` radio (each imported week is its own assignment); "Taşı" moved PHAR 240 §1 weeks 1–3 to B 406 Tue P4–P6 in one go (weeks 4–15 were already in A 206); the forced HEM 242 move wrote 16 `assignment.bulk_move` audit rows (all 15 weeks). Ctrl+Z restored everything (no "Geri alındı" toast captured)
- Evidence: logs/results.jsonl R03-ADM-5b (`afterMove`, `afterUndo`), curl/ADM7-audit.txt, curl/ADM7-hem242-after.txt · File hints: components/timetable/move-dialog.tsx `ScopeRadio` (hidden when the event mask has one week), backend bulk-move grouping by placement

### FL-R3-ADM-014 (major, owner decision) A capacity breach offers "Yine de taşı"
- Step: R03-ADM-6 · desktop
- Expected (case bank, M-09): refused as hard, force not offered for capacity · F-10 S07 says "unless forced with a reason": the two specs disagree
- Actual: C 606 row "30 koltuk · 80 öğrenci 30 kişilik C 606'ya sığmaz" (`data-status=too_small`), "Taşı" disabled, but `move-force-panel` and `move-force` are shown with the reason field
- Evidence: shots/ADM6-capacity-desktop.png, logs/results.jsonl adm6 · File hints: components/timetable/move-dialog.tsx (force panel condition)

### FL-R3-ADM-015 (minor) English inside the audit reason of a forced move
- Actual: `reason: "Dekanlık talebi (forced despite 1 conflict(s): HEM 242)"`
- Evidence: curl/ADM7-audit.txt · File hints: app/services/calendar move (reason suffix), add `message_tr`

### FL-R3-ADM-016 (minor, ux) Broken-run banner repeats one line per room × week and lives in the alert/toast region
- Actual: `[role=alert]` "Çalıştırma #1 200 kesin kuralı bozuyor (katı puan 0)" lists "planlayıcının kilitli dersliği: ING 202 §10 … A106 in 1. hafta", "… A107 in 1. hafta", … (also "A106 in 1. hafta" mixes English "in"); the toast scraper returns it with every toast
- Evidence: logs/results.jsonl adm7 (`undoToast[0]`), shots/PH-timetable-phone-crop.png · File hints: components/runs/broken-banner.tsx

### FL-R3-ADM-017 (trivial) Esc in an inspector opened by `?sel=` moves focus to the page title
- Actual: `activeElement` = H1 `calendar-title` (no origin chip); acceptable, but the chip exists on screen
- Evidence: logs/results.jsonl R03-ADM-5b (`activeAfterEsc`) · File hints: components/timetable/inspector-focus.ts

### FL-R3-ADM-018 (major) #25 not fixed: "Onayla" is enabled while the drawer says "Yükleniyor…"
- Step: RT #25 · desktop, 2.5 s route delay on `/api/v1/approvals/**`
- Expected: `approval-group-approve` has `aria-disabled="true"` while loading and a click makes no POST
- Actual: `disabled:false`, no `aria-disabled`; a click during "Yükleniyor…" sent `POST /approvals/1/decide` (it succeeded: toast "Onaylandı: A 207 · 25 Şub P7.")
- Evidence: shots/RT25-drawer-loading-desktop.png, logs/results.jsonl RETEST (`approveDisabledWhileLoading`, `postsDuringLoading`) · File hints: components/approvals/approval-drawer*.tsx

## Enhancements (friction that is not a bug)

- Rules step: the 39 file rules render fully expanded (hardness segmented control, importance, explanation each) → the page is ~10 000 px tall in dark; collapse to one line per rule with the controls behind "Düzenle" (shots/ADM1-rule-parsed-desktop.png).
- Rule composer with no key: "Kurala çevir" disabled with no inline reason; say "YZ kapalı — örneklerden birine dokunun" next to the button, and let Enter on an exact example text open the template.
- Pin dialog ("Bu dersi sabitle"): list only fitting rooms, fine, but add one line "30 kişilik B 201 gibi küçük derslikler listelenmez (102 öğrenci)" (FL-R3-ADM-007).
- Pre-check: five fix buttons repeat "… bu planın dışında kalsın" three times for ING 402 variants; group them.
- Run report hero: the four exception lines are one run-on sentence; a 2-column list with counts would read faster (FL-R3-ADM-009).
- Publish sheet on the phone: 32 unplaced codes scroll inside the sheet (good) but the ack checkbox sits under them; put the ack above the list or pin it with the button.
- Move dialog "Dolu · 39" group: each row names the clash ("HEM 242 ile çakışıyor (A 204 Pzt 09:20–11:40)"), good; the "Sığmaz" rows repeat the seats twice ("60 koltuk · 80 öğrenci 60 kişilik A 105'e sığmaz").
- Global "Ara veya sor…" capsule overlaps the right end of the calendar toolbar at 1440 (shots/ADM5-timetable-desktop.png).
- Timetable in dark: PC/TIP column tags are pink `rgb(255,163,194)` on transparent; readable, but the same pink is used for the "Uyarı 48" state chip.
- Setup facts to add to the case bank: on this snapshot 2026-BAHAR has no published run; the "B0" preconditions of F-09 S08 / F-10 cannot be met without publishing one first.

## Closing jsonl

```jsonl
{"case":"R03-ADM-1","result":"PASS","severity":"minor","viewport":"desktop","title":"Bahar week 3 scope 869 ders / 56 derslik; nursing sentence opens the day-window template via the example chip only; Kurala çevir disabled, notice says Ayarlar → YZ","hint":"components/studio/rule-composer, messages/tr.json studio.noKey","issue":"FL-R3-ADM-001,FL-R3-ADM-002,FL-R3-ADM-003,FL-R3-ADM-004","sha":"c72e9281"}
{"case":"R03-ADM-1","result":"PASS","severity":"minor","viewport":"phone","title":"Stepper 1/5 · Kapsam, bottom bar fixed (M-05 ok), class cards, 0 M-01/02/03 offenders","hint":"components/studio/studio-view.tsx bottom bar","issue":"FL-R3-ADM-005","sha":"c72e9281"}
{"case":"R03-ADM-2","result":"PASS","severity":"minor","viewport":"desktop","title":"ING 302 100→102 with the imported-value hint; B 201 not offered in the pin dialog; API 422 TR capacity; pre-check names classes with 5 fixes; focus to body after the edit","hint":"components/studio/class-cells.tsx, app/api/v1/constraints.py","issue":"FL-R3-ADM-006,FL-R3-ADM-007","sha":"c72e9281"}
{"case":"R03-ADM-2","result":"NOT RUN","severity":"minor","viewport":"phone","title":"budget (host reboot)","hint":"","issue":"","sha":"c72e9281"}
{"case":"R03-ADM-3","result":"PASS","severity":"minor","viewport":"desktop","title":"Yine de oluştur confirm (54 ders); run #8 687/719 hard 100 soft 94, 32 unplaced, 14 diagnosis cards in Turkish; nursing rule honoured; exception counts 479 vs 403; term select disagrees with the shell switcher","hint":"components/runs/run-truth.ts, scope-step.tsx","issue":"FL-R3-ADM-008,FL-R3-ADM-009","sha":"c72e9281"}
{"case":"R03-ADM-3","result":"PASS","severity":"minor","viewport":"phone","title":"Run #1 report: verdict first (y 295), no tables, 0 offenders","hint":"","issue":"","sha":"c72e9281"}
{"case":"R03-ADM-4","result":"PASS","severity":"minor","viewport":"desktop","title":"Publish #8: partial list of 32, ack gates Yayınla, toast 'Çalıştırma #8 artık yayımlanan program', focus on run-published, /runs marks Yayında; no week-only warning when nothing is replaced","hint":"components/runs/publish-run.tsx","issue":"FL-R3-ADM-010","sha":"c72e9281"}
{"case":"R03-ADM-4","result":"PASS","severity":"minor","viewport":"phone","title":"Publish bottom sheet 0,571→844; Yayınla y 712 h 44","hint":"","issue":"","sha":"c72e9281"}
{"case":"R03-ADM-5","result":"FAIL","severity":"major","viewport":"desktop","title":"Search 'PHAR 240' finds nothing on the Bahar board; move dialog has no Hangi haftalar on the imported run and moves weeks 1–3 together; server check ✓, Taşınıyor…, toast 'PHAR 240 §1 → B 406 taşındı', focus on Taşı…, Ctrl+Z restores","hint":"components/timetable/calendar-view.tsx onSearchEnter, move-dialog.tsx ScopeRadio","issue":"FL-R3-ADM-012,FL-R3-ADM-013,FL-R3-ADM-017","sha":"c72e9281"}
{"case":"R03-ADM-6","result":"FAIL","severity":"major","viewport":"desktop","title":"C 606 shown as Sığmaz with seats named and Taşı disabled, but Yine de taşı with a reason is offered for the capacity breach (spec conflict F-10 S07 vs case bank M-09)","hint":"components/timetable/move-dialog.tsx force panel condition","issue":"FL-R3-ADM-014","sha":"c72e9281"}
{"case":"R03-ADM-7","result":"PASS","severity":"minor","viewport":"desktop","title":"Force needs a reason (disabled < 3 chars), Taşınıyor…, toast 'HEM 242 → C 201 taşındı', conflict-stack '+1 çakışma', 16 bulk_move audit rows with the reason (English suffix), undo restores all 15 weeks","hint":"backend move reason suffix; broken-banner.tsx","issue":"FL-R3-ADM-013,FL-R3-ADM-015,FL-R3-ADM-016","sha":"c72e9281"}
{"case":"R03-ADM-5/6/7","result":"PASS","severity":"minor","viewport":"phone","title":"Inspector sheet 0,73→844, Taşı… 44 px; move sheet 0,111→844, Taşı y 712; 0 offenders (readings only, no move on the phone)","hint":"","issue":"","sha":"c72e9281"}
{"case":"R03-ADM-8","result":"PASS","severity":"minor","viewport":"desktop","title":"Dark: axe color-contrast 0 violations on /runs /generate /timetable /runs/1; CLS 0.043/0.023/0.011/0.006; body rgb(13,14,18) during navigation; focus ring solid 2px rgb(108,176,255)","hint":"","issue":"","sha":"c72e9281"}
{"case":"R03-ADM-8","result":"FAIL","severity":"major","viewport":"phone","title":"/timetable run #1 at 390: 200-bullet broken-run banner fills the first screens, no day/agenda control or open-filters in view, 'Raporda hepsini gör' 16 px","hint":"components/runs/broken-banner.tsx, calendar-view.tsx","issue":"FL-R3-ADM-011,T-R2-28","sha":"c72e9281"}
{"case":"R03-RT","issue":8,"result":"PASS","severity":"minor","viewport":"desktop","title":"One press → one POST /bookings, aria-busy 'Rezerve ediliyor…', no second confirm","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":10,"result":"PASS","severity":"minor","viewport":"api","title":"GET /bookings/dates?term_id=4 → 200 (2027-02-01…2027-05-14); zero 409 on /bookings loads","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":11,"result":"PASS","severity":"minor","viewport":"desktop","title":"Staff sees 'Rezerve etme izniniz yok' as visible text in the D1 grid (×3)","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":18,"result":"PASS","severity":"minor","viewport":"desktop+phone","title":"Started periods read 'başladı · yönetici olarak yine de kaydedebilirsin' on the grid and in the phone list, same 18 periods","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":19,"result":"PASS","severity":"minor","viewport":"desktop","title":"Approve toast 'Onaylandı: A 207 · 25 Şub P7.' (room · date · period); group reject toast not reached (Reddet ve bildir stayed disabled: INCONCLUSIVE)","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":20,"result":"INCONCLUSIVE","severity":"minor","viewport":"desktop+phone","title":"Inbox never empty on the shared stack; approvals-empty-mode + /admin/booking-rules link exist in the component","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":21,"result":"PASS","severity":"minor","viewport":"api","title":"CSV booking.create diff names room_id/date/period_id; booking filter lists approval.approve with the request rows","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":25,"result":"FAIL","severity":"major","viewport":"desktop","title":"Onayla enabled during 'Yükleniyor…' and a click there sends the decide POST","hint":"components/approvals drawer: disable until the request loaded","issue":"FL-R3-ADM-018","sha":"c72e9281"}
```
