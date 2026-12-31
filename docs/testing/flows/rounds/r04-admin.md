# R04 · admin · persona round 4 · 2026-12-23/24

Persona: ADM (Behçet Bey, planning officer and system administrator, approver for every room) · cases R04-ADM-1…8 of [CASE-BANK-2026-12.md](CASE-BANK-2026-12.md) (core: import, intake, exports; first tablet round) plus the re-test duty for the `fixed-pending-retest` issues #41 #42 #38 #40 #43 #44 #21 #20 #22 · plan: [README](../README.md), [MOBILE](../MOBILE.md), [F-08](../F-08-file-intake-review-dryrun-commit.md), [F-10](../F-10-timetable-keyboard-move-force-undo.md) S09.
Snapshot: `0343387c` (built frontend copy + live backend; new IA + round-1/2 fixes) · shared stack web :3610, API :8610, SMTP sink `scratchpad/mail-r4` · Chromium headless shell 1243 (Playwright 1.56.1 library). The host rebooted between the re-test duty (23:24–23:35 UTC, 23 Dec) and the cases (08:09–08:35 UTC, 24 Dec); the stack came back from the round snapshot (data at round start), so the #38 booking was re-made (booking **3**) and the handover row rewritten.
Host: `uptime` 23:24 UTC up 37 min, load 1.95/4 cores; after the reboot 08:09 UTC load 0.37, rising to 4.7–6.3 while the three testers ran (timing rows say so).
Dates: TODAY 2026-12-23 → 24 · BT = 2027-BAHAR (id 4, active) D1 2027-02-04 · D2 2027-02-08. Exports and the compare use the published Güz run **#7** (term 2, `2026-GUZ`, 14 weeks); the only other Güz lecture run is #3 (grid import, TERM): there is **no Güz week-3 run** on this stack, so the compare pairs #7 with #3. F-08 ran on the **shared** stack (no fresh stack this round, brief): Job A = masked `bahar_derslik_planlama_listesi_v5.xlsx` + a UTF-8 comma CSV built from the same masked workbook (the fixture `bahar_requests_en.csv` carries real names and is refused by the KVKK guard) + an image-only PDF; the commit went to a throwaway term `2026-BAHAR-R4T` (created by the commit, deleted through `DELETE /terms/5` → 204 afterwards) so the seeded `2026-BAHAR` was never rewritten. Case R04-ADM-2's column mapping could not be exercised: both structured files took the `fast:planning-list` path and the review has no `mapping` items.
Preconditions: `approval_mode=all` at start and end (the #22 re-test toggled it to `rules` and back within ~8 s, 23:33 UTC). Profile language `tr`. Global variant: TR, light; tablet 768×1024 (touch) on cases 1–4 plus `M-all@/admin`, `/import`, `/dashboard`, `/runs/compare`.
Left behind on the shared stack: booking 3 (A 105 · 8 Şub P3, owner akademisyen.test, on behalf) for the ACA half of #38/#39; before the reboot also a series A 105 P10 (gone with the restore). Throwaway term removed. `approval_mode=all`.
Evidence root (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-4/admin/` (`shots/`, `curl/`, `logs/results.jsonl`, `logs/M-<vp>-<route>.json` with the touchState, `scripts/*.mjs`, re-runnable with `node scripts/<name>.mjs`; `VP=tablet|phone node scripts/touchvp.mjs`).

## BLUF

8 cases, 20 case×viewport rows: **15 PASS · 2 FAIL · 0 BLOCKED · 1 SKIP · 2 INCONCLUSIVE**. Re-tests: **#42 #38 #40 #44 #21 #22 PASS · #41 FAIL (deep link does not scroll) · #43 FAIL (both focus targets still `<body>`) · #20 PASS on desktop, phone INCONCLUSIVE (inbox not empty later)**. 14 findings: **0 blocker · 2 major · 9 minor · 3 trivial**. The intake chain works in Turkish end to end on the shared stack: three files in one job, the scanned PDF ends as "Bu PDF'de okunabilir metin yok (taranmış belge olabilir); yalnız yapay zekâ modeli okuyabilir" with nothing sent (`ai: "Bu iş için yapay zekâ kapalı"`), the dry run writes nothing (`/terms` unchanged) and its counts equal the commit's (1.512 · 31 · 1.720 · 1.272 · 39, one `council.commit` audit row), the two formats of the same meetings are not imported twice (1.512 new · 1.508 "Aynı"), review buttons are 44 px on both touch viewports and the commit capsule sits at y 710/890 (M-05). The legacy importer refuses the season mismatch with a Turkish sentence and a checkbox gate. CLS at 390 is 0.012 on `/dashboard` and 0 on `/admin` (F-MB-1: fixed). The two wrong results: **"Bu haftayı Excel'e aktar" opens a new tab with raw JSON `422 "3. hafta dönemin dışında (1-2. haftalar)"`** because the Güz term's week table holds only weeks 1–2 while `week_count` is 14 (FL-R4-ADM-010); and **a 0-byte CSV is refused in English ("bos.csv: empty file") plus a generic second toast** (FL-R4-ADM-006). English leaks in TR mode: only that line.

## Step table

| Flow | Step | Persona | Viewport | Result | Evidence | Issue |
|---|---|---|---|---|---|---|
| R04 | ADM-1 (S01–S04: drop Job A, start, progress, PDF needs AI) | admin | desktop | PASS | `shots/ADM1-S01-onboarding-desktop.png`, `ADM1-S02-files-desktop.png`, `ADM1-S03-job-desktop.png`, `curl/ADM1-job.json`, `logs/results.jsonl` R04-ADM-1..4 | FL-R4-ADM-001, FL-R4-ADM-002 |
| R04 | ADM-1 | admin | tablet | PASS | `shots/T-onboarding-tablet.png`, `T-job-tablet.png`, `logs/M-tablet-onboarding.json`, `M-tablet-job.json` | FL-R4-ADM-003 |
| R04 | M-all@/onboarding, /onboarding/1 | admin | tablet | PASS | touchState `44px`; M-01 0 offenders, M-02 only `term-code` input 34 px (job page), M-03 clean, M-07 file table fits + scroller, M-09 5 tabs 48 px ("Talepler 99+" clipped) | FL-R4-ADM-003, F-MA-2 (re-seen) |
| R04 | M-all@/onboarding, /onboarding/1 | admin | phone | PASS | `shots/T-onboarding-phone.png`, `T-job-phone.png`, `logs/M-phone-*.json`: 0 M-01/02/03 offenders; commit capsule y 710 h 44 (M-05); `onboarding-start` y 639 h 44 | – |
| R04 | ADM-2 (S05–S06: mapping, review rows) | admin | desktop | SKIP (mapping) / PASS (review) | `shots/ADM2-S05-review-desktop.png`, `ADM2-S05-review-decided-desktop.png` (rows masked), `logs/results.jsonl` R04-ADM-2..4b: review kinds `file 1 · merge 1 · issue 25 · rule_text 2 · plan 1`, 0 `mapping` items (both files `fast:planning-list`), rows API 3.104 `direct`/`ready`, no `onboarding-rows` panel | FL-R4-ADM-004, FL-R4-ADM-005 |
| R04 | ADM-2 M-07/M-02 review cards | admin | tablet + phone | PASS | Onayla/Reddet 89–90×44 px on both; review as cards (R3-M-03 verified) | – |
| R04 | ADM-3 (S07–S08: dry run, commit) | admin | desktop | PASS | `shots/ADM3-S07-diff-desktop.png`, `ADM3-S08-confirm-desktop.png`, `ADM3-S08-result-desktop.png`, `curl/ADM3-job-after-commit.json` | FL-R4-ADM-007, FL-R4-ADM-008 |
| R04 | M-05@/onboarding/1 commit capsule | admin | tablet + phone | PASS | `onboarding-commit-capsule-button` y 890/1024 (tablet), y 710/844 (phone), h 44, free | – |
| R04 | ADM-4 (S13: `.txt` as `.xlsx`, 0-byte CSV) | admin | desktop | FAIL | `shots/ADM4-S13-wrong-files-desktop.png`, `ADM4-S13b-empty-csv-desktop.png`, `logs/results.jsonl` S13/S13b | FL-R4-ADM-006 |
| R04 | ADM-4 M-04 refusal | admin | tablet + phone | PASS | `shots/T-onboarding-refusal-*.png`: inline `[role=alert]` 720×36 / 358×54 plus a toast, no sheet (nothing to dismiss); `onboarding-start` usable after | FL-R4-ADM-006 |
| R04 | ADM-5 (S09 mask) | admin | api | PASS | `curl/ADM5-kvkk-verify.txt` `left 0`; read-only `kvkk_mask.py --verify` (no `stack.sh mask` on the shared stack); review shows initials ("Öğr. Gör. Özg. K.") | – |
| R04 | ADM-6 (`/import` Bahar list onto Güz, Önizle) | admin | desktop | PASS | `shots/ADM6-import-preview-desktop.png`, `logs/results.jsonl` R04-ADM-6..8 ADM6 | FL-R4-ADM-009 |
| R04 | M-all@/import | admin | tablet + phone | PASS | `shots/T-import-*.png`, `logs/M-*-import.json`: 0 offenders, inputs ≥ 16 px | – |
| R04 | ADM-7 (export-week, export-term) | admin | desktop | FAIL | `shots/ADM7-timetable-desktop.png`, `ADM7-after-export-week-desktop.png`, `curl/ADM7-export-api.txt`, `curl/ADM7-run7-term-api.xlsx` (14 sheets "Hafta 1…14") | FL-R4-ADM-010, FL-R4-ADM-011 |
| R04 | ADM-7 `/runs/compare` #7 vs #3 (and #7 vs #4) | admin | desktop | PASS | `shots/ADM7-compare-7-3b-desktop.png` (`compare-headline`, `compare-metric` cards, `compare-csv-metrics`, tabs Dersler/Hocalar/Odalar/Kurallar, `compare-change` rows), `ADM7-compare-7-4-desktop.png` (Turkish refusal), `curl/ADM7-compare-api.txt` | – |
| R04 | M-15@/dashboard, /runs/compare | admin | desktop + tablet + phone | PASS | CLS `/dashboard` 0.006 / 0 / 0.012; `/runs/compare` 0.006 / 0 / 0 (F-MB-1 `/dashboard` 0.48 → fixed) | – |
| R04 | M-all@/dashboard, /runs/compare | admin | tablet + phone | PASS | `logs/M-tablet-dashboard.json`: heat-map day cells 40×32 px (M-02, 6 of them) at 768; phone clean; compare picker is a dialog at 768, 0 offenders | FL-R4-ADM-012 |
| R04 | ADM-8 (`/admin` Kurulum hub) | admin | desktop | PASS | `shots/ADM8-admin-desktop.png`: 6 sections (Kişiler ve erişim 5 · Derslikler ve kurallar 4 · Takvim 4 · Planlama 2 · Kurum 4 · Sistem 4 = 23 rows), checklist "Rezervasyona hazırlık: 8 adımdan 6", CLS 0.013, 0 English | FL-R4-ADM-013 |
| R04 | ADM-8 M-all@/admin, M-15 | admin | tablet + phone | PASS | `shots/T-admin-*.png`, `logs/M-*-admin.json`: 23 cards min 58 px, 0 under 44, CLS 0 / 0 (F-MB-1 `/admin` 0.43 → fixed), 0 M-01/03 offenders | – |
| R04 | RT #41 search "onay modu" / "özellik" + deep link | admin | desktop | FAIL | `shots/RT41-onay_modu-results-desktop.png`, `RT41-onay_modu-landed-desktop.png`, `RT41-özellik-landed-desktop.png`, `logs/results.jsonl` R04-RT2/RT3 | FL-R4-ADM-014 |
| R04 | RT #42 `/settings?tab=general`, `?tab=email` | admin | desktop | PASS | `/admin/settings#general` h1 "Kurum ayarları"; `/admin/email` h1 "E-posta ve bildirimler" | – |
| R04 | RT #38 book A 105 · D2 · P3 for akademisyen | admin | desktop + api | PASS | `shots/RT38-sheet-desktop.png` (picker "Kimin adına": Kendim / Kimse (salon ayırma) / A. T. / …; one press "Bu saati rezerve et" → `aria-busy` "Rezerve ediliyor…", 1 POST); `curl/RT38-mine-aca.txt`, `curl/RT38-post-after-restart.txt`: owner row `on_behalf: true`, `created_by_name`; owner notice `booking.created_for_you` "A 105, Pzt 8 Şub P3 adınıza rezerve edildi" → `/my-bookings?booking=3`; sink mail "A 105, Pzt 8 Şub P3 adınıza rezerve edildi"; handover row written 23:28 and again 08:10 | – |
| R04 | RT #40 `/bookings/dashboard` totals | admin (as owner) | api | PASS | `curl/RT40-dashboard-aca.txt`: `upcoming 1 · upcoming_on_behalf 1 · active 0 · session_term 2026-GUZ` | – |
| R04 | RT #43 focus after one-date cancel and after audit "Geri al" | admin | desktop | FAIL | `shots/RT43-detail-desktop.png`, `RT43-after-cancel-desktop.png`, `RT43-after-undo-desktop.png`; `activeAfterCancel: BODY`, `activeAfterUndo: BODY`; undo toast "Geri alındı: rezervasyon #6" now shows | FL-R4-ADM-015 |
| R04 | RT #44 cancel toast + scope counts | admin | desktop | PASS | `shots/RT44-cancel-dialog-desktop.png`: "Bu tarih (1) · Bu ve sonrakiler (3 tarih) · Tüm seri (4 tarih)", confirm "1 rezervasyonu iptal et", toast "Bu rezervasyon iptal edildi · Gerekçe: Oda bakımda" | – |
| R04 | RT #21 audit CSV diff + booking filter | admin | api | PASS | `curl/RT21-audit.csv` row 67 `booking.create` diff names `room_id`, `date`, `period_id`; `GET /audit?entity_type=booking` lists `booking.create` ×6 + `booking.cancel` ×1 (no approval decisions this round) | – |
| R04 | RT #20 empty inbox sentence | admin | desktop | PASS | `shots/RT20-approvals-desktop.png`: "Sizi bekleyen talep yok. Her talep önce onaya modunda tüm boş saat talepleri buraya düşer. Onay kurallarını aç" → `/admin/booking-rules` (link 18 px tall on desktop) | – |
| R04 | RT #20 link ≥ 44 px | admin | phone | INCONCLUSIVE | inbox no longer empty after the restart (another persona's request); `approvals-empty-rules` not rendered | – |
| R04 | RT #22 `org-save` gerund (2.5 s delay) | admin | desktop | PASS | `logs/results.jsonl` R04-RT3 `22`: "Kaydediliyor…|busy=true" during both PUTs, toast "Kaydedildi"; mode back to `all` | – |
| R04 | audit-undo M-02 | admin | phone | PASS | `logs/M-phone-audit.json`: `audit-undo-*` 87×44 px | – |
| R04 | `/timetable?run=7&week=3` first screen (#69 / T-R2-28 look) | admin | phone | PASS | `shots/T-timetable-phone.png`: mobile view present, `open-filters` present, no `run-broken-banner` on run #7 (the #69 banner is specific to run #1) | – |
| R04 | ADM-1 S03 "Başlat" busy label; ADM-3 "Farkı göster" / "Yaz" busy | admin | desktop | INCONCLUSIVE | `aria-busy` read `null` 0.7–1.5 s after the press (local stack answered faster than the sample; load 4.7) | – |

## Issues

### FL-R4-ADM-001 (minor) Starting a job keeps the browser on `/onboarding`; the job URL is never shown
- Step: R04-ADM-1 S03 · desktop
- Expected (F-08 S03, T-R2-20): the browser moves to `/onboarding/<id>` so the job can be bookmarked, reloaded and handed over
- Actual: after "Başlat · 3 dosya" the URL stays `/onboarding` through reading, review, diff and commit; `/onboarding/1` does open the job when typed (PASS), `onboarding-recent` is empty before the first job
- Evidence: logs/results.jsonl R04-ADM-1..4 `S03.urlAfterStart`, R04-ADM-2..4b `jobUrl` · File hints: components/onboarding/onboarding-flow.tsx (router.replace after `POST /council/jobs`)

### FL-R4-ADM-002 (trivial) Progress table repeats the hidden-sheet note and mixes phase words
- Actual: "'Sayfa2' sayfası çalışma kitabında gizli; yine de okundu" appears twice per xlsx row (Durum and Aşama), phases read "alım : Bitti · 3.344 ms", "yapı : Atlandı · 1 ms" (spaces before the colon); the PDF row carries the same warning three times (row, `file-read-note`, hint)
- Evidence: logs/results.jsonl S03.progress, S04.ui.fileNotes · File hints: components/onboarding/council-progress.tsx, copy.ts

### FL-R4-ADM-003 (minor, mobile) `term-code` input is 34 px tall on the tablet job page
- Step: M-02@/onboarding/1 · tablet
- Actual: `INPUT` 688×34 (the only M-02 offender; the coarse-pointer control height is 44 elsewhere on the page)
- Evidence: logs/M-tablet-job.json · File hints: components/onboarding/commit-panel.tsx `PlanTermFields` (input size class)

### FL-R4-ADM-004 (minor) "Engelleyenlerin hepsini onayla" leaves "1 engelleyen · 1 karar bekliyor" on screen and focus on `<body>`
- Step: R04-ADM-2 S05 · desktop
- Expected: the counters update, a toast or live text confirms, focus moves to the next pending item or the diff button
- Actual: after the click `blocking-count` still "1 engelleyen", live region "1 karar bekliyor", no toast, `activeElement` BODY; the decision was recorded (the diff button became enabled and the commit reports "1 birleştirme uygulandı")
- Evidence: logs/results.jsonl R04-ADM-2..4b `S05.afterApprove`, shots/ADM2-S05-review-decided-desktop.png · File hints: components/onboarding/review-panel.tsx (invalidate review + rows after bulk decide; `focusAfter`)

### FL-R4-ADM-005 (minor) No row-level review (İnceleme) for a 3.104-row job: `onboarding-rows` never renders
- Step: R04-ADM-2 S06 · desktop
- Expected (F-08 S06): tabs Tümü / Bekleyen / Hazır / Reddedilen with counts, PHAR 240 §1 reachable with its provenance (`v5.xlsx · Sayfa1 · R545 · A 206`), reject 2 rows
- Actual: `GET /council/jobs/1/rows` → 3.104 rows, all `direct` · `ready`; the page shows only the 30 review items; no `onboarding-rows`, `council-row`, `rows-pending` or `review-counts-only`; a row cannot be rejected before the commit
- Evidence: logs/results.jsonl `S06`, shots/ADM2-S05-review-desktop.png · Seen before as: F-08 "intake UI partly built" · File hints: components/onboarding/rows-panel.tsx mount condition in onboarding-flow.tsx

### FL-R4-ADM-006 (minor) A 0-byte CSV is refused in English and with a second generic toast
- Step: R04-ADM-4 S13 · desktop, tablet, phone
- Expected (PER-F05): one Turkish sentence per refused file ("bos.csv: dosya boş"), the job otherwise usable
- Actual: `POST /council/jobs` → 400; toasts "bos.csv: empty file" and "Sunucu bu isteği kabul etmedi." (two toasts for one refusal); with `sahte.xlsx` in the same job the English line for the CSV is dropped and only the (good, Turkish) xlsx sentence shows. `sahte.xlsx` alone: "Dosyanın adı .xlsx ile bitiyor (Excel çalışma kitabı), ama içeriği düz metin; …" (PASS). `onboarding-start` stays usable
- Evidence: logs/results.jsonl `S13`, `S13b`, shots/ADM4-S13b-empty-csv-desktop.png, shots/T-onboarding-refusal-phone.png · File hints: app/api/v1/council.py upload validation (`empty file` → `message_tr`), components/onboarding/file-drop.tsx (suppress the generic toast when a per-file alert is shown)

### FL-R4-ADM-007 (trivial) Commit toast glues six lines into one string
- Actual: `[role=status]` text "2026-BAHAR-R4T dönemine yazıldıKurallar: 39 yeni · 0 değiştiÖğretim elemanları: …" (no separators for screen readers); the on-page `onboarding-result` is fine and takes focus (`onboarding-result-title`)
- Evidence: logs/results.jsonl `S08.toast` · File hints: components/onboarding/commit-panel.tsx toast description (join with " · ")

### FL-R4-ADM-008 (minor, owner decision) Commit confirm says "Geri alınamaz" while F-08 S14 adopts a 30-day undo
- Actual: "Geri alınamaz: yazılan kayıtlar bu işten geri alınmaz. Düzeltmeyi dönemin kendi ekranlarında yaparsınız." (`onboarding-commit-irreversible`); honest about what the product does, so not a FAIL (F-08 S14 asks to report which one the product says); one `council.commit` audit row exists, no "Geri al" tested
- Evidence: shots/ADM3-S08-confirm-desktop.png · File hints: ROADMAP P19-I-09 (decide: build the undo or close the ticket)

### FL-R4-ADM-009 (minor) Season guess names "Bahar 2027" for a 2026 Bahar file; the gate is a checkbox, not a typed confirmation
- Step: R04-ADM-6 · desktop
- Actual: `import-term-mismatch` "Bu dosya Bahar 2027 dönemine benziyor; hedef dönem Güz 2026-27. … Evet, Güz 2026-27 dönemine uygula" (checkbox `import-term-confirm`; "Uygula" disabled until checked: good). The file is the 2026 Bahar list; the hint picks the nearest Bahar term. The case bank expects a typed confirmation (PER-F04) — report as drift, the checkbox does gate the apply
- Evidence: shots/ADM6-import-preview-desktop.png, logs/results.jsonl ADM6.preview · File hints: components/import/term-hint.ts (season + year from the file), import-preview.tsx

### FL-R4-ADM-010 (major) "Bu haftayı Excel'e aktar" opens a tab of raw JSON: the Güz term's week table ends at week 2
- Step: R04-ADM-7 (F-10 S09) · desktop · `/timetable?run=7&week=3`
- Repro: ⋯ "Diğer" → `export-week`
- Expected: a download named with the run and the week, one sheet "Hafta 3"
- Actual: `window.open("/api/v1/runs/7/export?format=xlsx&weeks=3")` → `422 {"code":"weeks","message_tr":"3. hafta dönemin dışında (1-2. haftalar)"}` shown as a JSON page; no toast, no download, focus stays on "Diğer". Root cause: `GET /terms/2/weeks` holds only index 1 and 2 (labels "21-27 Eylül Dönem Başlangıç", "28-02 Ekim 2. hafta") while the term has `week_count 14` and the term export produces 14 sheets; the exporter validates against the week table. `?weeks=1` → 200
- Evidence: logs/results.jsonl R04-ADM-7b `week.popup`, curl/ADM7-export-api.txt, shots/ADM7-after-export-week-desktop.png · Seen before as: – (new; F-10 S09 FAIL condition was "exports all 14 weeks") · File hints: app/api/v1/runs.py `export` weeks validation (fall back to `week_count` when the week table is short, or seed all weeks: scripts/record/stack.sh `runs` step / term weeks generator), components/timetable/capsule-toolbar.tsx `onExport` (fetch + blob with an error toast instead of `window.open`)

### FL-R4-ADM-011 (minor) Excel export opens a blank popup; the file name cannot be seen or checked before the download
- Actual: `export-term` opens `about:blank` and the download happens in that popup (not observable from the page; the API file is 212 KB, 14 sheets "Hafta 1…14"); no "İndiriliyor…" state or toast, no `aria-busy`
- Evidence: logs/results.jsonl R04-ADM-7b `term`, curl/ADM7-run7-term-api.xlsx · File hints: capsule-toolbar.tsx `onExport`

### FL-R4-ADM-012 (minor, mobile) Dashboard heat-map day cells are 40×32 px buttons at 768
- Step: M-02@/dashboard · tablet
- Actual: 6 offenders "A · Pazartesi · 30%" … "A · Cumartesi · 0%" (40×32); phone passes (cells not interactive or larger)
- Evidence: logs/M-tablet-dashboard.json · File hints: components/dashboard heat map cell (coarse pointer ≥ 44 or a non-interactive cell with a details sheet)

### FL-R4-ADM-013 (minor, ux) Kurulum hub: requirements card still loading after 4 s; tab-bar badge "Talepler 99+" clipped
- Actual: `setup-requirements-loading` present at 4 s on desktop (checklist loaded); the phone/tablet tab bar shows "Talepler 99+" with the label clipped (`scrollWidth > clientWidth`) on every route; the badge counts 99+ while the admin's inbox has 0–1 pending requests
- Evidence: logs/results.jsonl ADM8.loading, logs/M-phone-admin.json m09 · Seen before as: F-MA-2 (clipped tab labels) · File hints: components/shell/tab-bar.tsx badge source, components/admin/requirements-list.tsx

### FL-R4-ADM-014 (minor) #41 half-fixed: the search finds "onay modu" and "özellik", but `/admin/settings#approval-mode` does not scroll to the control
- Step: RT #41 · desktop
- Actual: "onay modu" → "1 sonuç" → row "Kurum ayarları · Rezervasyon onayı" → `/admin/settings#approval-mode` (2 clicks, PASS); on landing `approval-mode-control` sits at top 1004 px with `scrollY 0`, focus on BODY (also with a fresh `goto` and a 4.5 s wait); the card has `id="approval-mode"` and `scroll-mt-16` but nothing scrolls to the hash after the data loads. "özellik" → "2 sonuç" → "Derslikler · Özellikler" → `/admin/rooms?tab=features` with `features-tab` visible (PASS)
- Evidence: shots/RT41-onay_modu-landed-desktop.png, logs/results.jsonl R04-RT2 `41:*`, R04-RT3 `41:deeplink` · File hints: components/admin/org-settings.tsx (scroll to `location.hash` after the settings query resolves, then focus the card)

### FL-R4-ADM-015 (minor) #43 not fixed: focus is `<body>` after the one-date cancel and after the audit undo
- Step: RT #43 · desktop
- Actual: cancel "Bu tarih" (A 105 · Pzt 22 Şub · P10) → toast correct (#44 PASS), `activeElement` BODY; `/admin/audit` → `audit-undo-73` → "Geri al" → toast "Geri alındı: rezervasyon #6" (the toast half is fixed), `activeElement` BODY
- Evidence: shots/RT43-after-cancel-desktop.png, RT43-after-undo-desktop.png, logs/results.jsonl R04-RT3 `43.activeAfterCancel`, R04-RT `43.activeAfterUndo` · File hints: components/bookings/booking-detail-sheet.tsx `CancelDialog` focusAfter selectors, components/audit/audit-view.tsx undo focus after refetch

## Enhancements (friction that is not a bug)

- Intake review lists 25 "A702 dersliği 10 kez atanmış, ama hiçbir derslik listesinde … yok · uyarı" items one by one, each with Onayla/Reddet: group the unknown rooms into one card ("8 bilinmeyen derslik") with a single decision.
- The job page shows 1.512 requests but no way to look at one row before writing: at least a 10-row sample per file with provenance (FL-R4-ADM-005).
- Commit panel: the term radio "BAHAR · normal dönem · 14 hafta" and the free-text `term-code` sit apart; one control ("Hangi döneme?") with the existing terms listed and "Yeni dönem…" would save a read.
- "Farkı göster" is a secondary outline button while "Yaz" is primary before the diff has been seen; make the diff the primary step until it has run (F-08: Fark before Kaydet).
- `/import` kind cards: six cards plus "Türünü bilmiyor musunuz?" above the fold; the detected-kind banner already names the kind, so collapse the cards once a file is dropped.
- Compare page with `?a=7&b=4` shows the refusal (good) but keeps both pickers filled with the bad pair; pre-select a compatible B.
- Timetable toolbar at 1440: 14 controls plus the search; "Pano biçimi" and "Konu" could live behind "Diğer".
- Kurulum hub: 23 rows in 6 groups plus a 8-step checklist plus three "Bu dönem" tiles on one screen; show the checklist and the group headers first, rows on expand (PER-F07 count: 23 rows, 37 links in `main`).

## Closing jsonl

```jsonl
{"case":"R04-ADM-1","result":"PASS","severity":"minor","viewport":"desktop","title":"Job A (xlsx+csv+scanned pdf) read in 19 s, REVIEW; PDF row 'okunabilir metin yok … yalnız yapay zekâ modeli okuyabilir', ai kapalı, 0 tokens; URL stays /onboarding (job reachable at /onboarding/1)","hint":"components/onboarding/onboarding-flow.tsx","issue":"FL-R4-ADM-001,FL-R4-ADM-002","sha":"0343387c"}
{"case":"R04-ADM-1","result":"PASS","severity":"minor","viewport":"tablet","title":"M-all@/onboarding + /onboarding/1 at 768: 0 M-01/03 offenders, term-code input 34 px, capsule y 890 h 44","hint":"components/onboarding/commit-panel.tsx","issue":"FL-R4-ADM-003","sha":"0343387c"}
{"case":"R04-ADM-1","result":"PASS","severity":"minor","viewport":"phone","title":"M-all@/onboarding + job: 0 offenders, capsule y 710 h 44, start y 639","hint":"","issue":"","sha":"0343387c"}
{"case":"R04-ADM-2","result":"SKIP","severity":"minor","viewport":"desktop","title":"No column-mapping items (both files fast:planning-list) so Weeks→Haftalar cannot be changed; review: bulk approve leaves '1 engelleyen' and focus on body; no row-level İnceleme for 3.104 rows","hint":"components/onboarding/review-panel.tsx, rows-panel.tsx","issue":"FL-R4-ADM-004,FL-R4-ADM-005","sha":"0343387c"}
{"case":"R04-ADM-2","result":"PASS","severity":"minor","viewport":"tablet+phone","title":"Review cards with Onayla/Reddet 89×44 on both touch viewports (R3-M-03 verified)","hint":"","issue":"","sha":"0343387c"}
{"case":"R04-ADM-3","result":"PASS","severity":"minor","viewport":"desktop","title":"Dry run writes nothing and equals the commit (1.512/31/1.720/1.272/39), 1.508 duplicates 'Aynı', one council.commit audit row, focus on result title; confirm says Geri alınamaz; toast lines glued","hint":"components/onboarding/commit-panel.tsx","issue":"FL-R4-ADM-007,FL-R4-ADM-008","sha":"0343387c"}
{"case":"R04-ADM-3","result":"PASS","severity":"minor","viewport":"tablet+phone","title":"M-05 onboarding-commit-capsule-button in the bottom 40 % and free on both","hint":"","issue":"","sha":"0343387c"}
{"case":"R04-ADM-4","result":"FAIL","severity":"minor","viewport":"desktop+tablet+phone","title":"sahte.xlsx refused with a specific Turkish sentence; 0-byte CSV refused as 'bos.csv: empty file' plus 'Sunucu bu isteği kabul etmedi.'; job still usable","hint":"app/api/v1/council.py upload validation message_tr; file-drop.tsx","issue":"FL-R4-ADM-006","sha":"0343387c"}
{"case":"R04-ADM-5","result":"PASS","severity":"minor","viewport":"api","title":"kvkk_mask.py --verify left 0 after the chain (read-only on the shared stack); review shows initials","hint":"","issue":"","sha":"0343387c"}
{"case":"R04-ADM-6","result":"PASS","severity":"minor","viewport":"desktop","title":"import-term-mismatch in Turkish, Uygula disabled until the checkbox; busy 'Dosya okunuyor…'; season guess says Bahar 2027 for a 2026 file; gate is a checkbox not typed text","hint":"components/import/term-hint.ts","issue":"FL-R4-ADM-009","sha":"0343387c"}
{"case":"R04-ADM-6","result":"PASS","severity":"minor","viewport":"tablet+phone","title":"M-all@/import clean on both","hint":"","issue":"","sha":"0343387c"}
{"case":"R04-ADM-7","result":"FAIL","severity":"major","viewport":"desktop","title":"export-week opens a raw 422 JSON tab ('3. hafta dönemin dışında (1-2. haftalar)'): Güz week table has 2 rows vs week_count 14; export-term OK via API (14 sheets) but opens a blank popup with no feedback; compare #7 vs #3 renders headline/metrics/tabs, #7 vs #4 refused in Turkish","hint":"app/api/v1/runs.py export weeks validation; term weeks seed; capsule-toolbar.tsx onExport","issue":"FL-R4-ADM-010,FL-R4-ADM-011","sha":"0343387c"}
{"case":"R04-ADM-7","result":"PASS","severity":"minor","viewport":"tablet+phone","title":"CLS /dashboard 0 / 0.012, /runs/compare 0 / 0 (F-MB-1 fixed); tablet heat cells 40×32","hint":"components/dashboard heat map","issue":"FL-R4-ADM-012","sha":"0343387c"}
{"case":"R04-ADM-8","result":"PASS","severity":"minor","viewport":"desktop","title":"Kurulum hub: 6 sections, 23 rows, checklist 8 adımdan 6, CLS 0.013, 0 English; requirements still loading at 4 s","hint":"components/admin/requirements-list.tsx","issue":"FL-R4-ADM-013","sha":"0343387c"}
{"case":"R04-ADM-8","result":"PASS","severity":"minor","viewport":"tablet+phone","title":"M-all@/admin: 23 cards min 58 px, CLS 0 on both (F-MB-1 /admin fixed); 'Talepler 99+' tab label clipped (F-MA-2)","hint":"components/shell/tab-bar.tsx","issue":"FL-R4-ADM-013","sha":"0343387c"}
{"case":"R04-RT","issue":41,"result":"FAIL","severity":"minor","viewport":"desktop","title":"'onay modu' and 'özellik' found (2 clicks each) but /admin/settings#approval-mode lands at scrollY 0 with the control at y 1004","hint":"components/admin/org-settings.tsx hash scroll","sha":"0343387c"}
{"case":"R04-RT","issue":42,"result":"PASS","severity":"minor","viewport":"desktop","title":"?tab=general → /admin/settings#general, ?tab=email → /admin/email","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":38,"result":"PASS","severity":"minor","viewport":"desktop+api","title":"Booking 3 for A. T.: on_behalf true, created_by_name, owner notice booking.created_for_you + mail; handover written","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":40,"result":"PASS","severity":"minor","viewport":"api","title":"totals upcoming 1, upcoming_on_behalf 1, active 0, session_term 2026-GUZ","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":43,"result":"FAIL","severity":"minor","viewport":"desktop","title":"Focus BODY after 'Bu tarih' cancel and after audit Geri al (toast now shows)","hint":"booking-detail-sheet.tsx, audit-view.tsx","sha":"0343387c"}
{"case":"R04-RT","issue":44,"result":"PASS","severity":"minor","viewport":"desktop","title":"Scope counts (1)/(3 tarih)/(4 tarih), confirm '1 rezervasyonu iptal et', toast 'Bu rezervasyon iptal edildi · Gerekçe: Oda bakımda'","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":21,"result":"PASS","severity":"minor","viewport":"api","title":"CSV booking.create diff names room_id/date/period_id; booking filter lists create+cancel (no decisions this round)","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":20,"result":"PASS","severity":"minor","viewport":"desktop","title":"Empty inbox adds the mode sentence and 'Onay kurallarını aç' → /admin/booking-rules; phone 44 px not measurable (inbox filled later): INCONCLUSIVE","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":22,"result":"PASS","severity":"minor","viewport":"desktop","title":"org-save reads 'Kaydediliyor…' with aria-busy during a 2.5 s PUT, toast 'Kaydedildi'; mode restored to all","hint":"","sha":"0343387c"}
```
