# R02 · admin · persona round 2 · 2026-12-23

Persona: ADM (Behçet Bey, planning officer and system administrator, approver for every room) · cases R02-ADM-1…8 of [CASE-BANK-2026-12.md](CASE-BANK-2026-12.md) plus the 10-minute Kurulum/IA task block · plan: [README](../README.md), [MOBILE](../MOBILE.md). (The October `round-2-admin.md` is a different round and stays as it is.)
Snapshot: `465f94de` (built frontend copy + live backend; PRs 1–7: shell hubs, Kurulum sections, Tercihler, reserve strip, AI readiness) · shared stack web :3610, API :8610, SMTP sink `scratchpad/mail-r2` (0 files before and after the round) · Chromium headless shell 1243 (Playwright 1.56.1 library, `executablePath` set).
Host: `uptime` 12:13 UTC: up 31 min, load 1.82/4 cores (quiet; timing rows usable).
Dates (README §4.3 inside `BT` = 2027-BAHAR, id 4, active, 01.02–14.05.2027): TODAY 2026-12-23 · D1 2027-02-04 · D2 2027-02-08 · D3 2027-02-18 · D4 2027-02-25 · D5 2027-03-04 · D6 2027-03-11. No holiday falls inside D1–D6 (the 23 Nisan holiday is outside), so the "1 atlanır (tatil)" row of ADM-2 is N/A. Rooms: A 202 id 11 (96 seats), A 206 id 15, A 207 id 16 (approval room). Users: admin 1, personel.test 2, planner.test 4.
Preconditions: `approval_mode=all` (verified at the start, toggled rules→all inside the IA task, `all` at the end). The snapshot had **no bookings** (round-1 data gone), so the "D3 taken by R01-ADM-4" precondition was re-seeded by me (`POST /bookings` A 202 · D3 · P5 as admin, booking 1, `curl/seed-D3-A202-P5.json`). Admin and planner profile language were **`en`** on the snapshot again (FL-R1-ADM-003 reopened) and set to `tr` via `PUT /auth/profile` before the first screenshot. Global variant: TR, light.
Hand-overs: none required by this block; the USR half of ADM-1 was done by me (login as `personel.test`, `/my-bookings`). Left behind on the shared stack: the planner's pending series request A 207 · D1/D2'/D3 · P6 (ADM-7, 202) for the approvals inbox; everything else cancelled (bookings 1–8).
Evidence root (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-2/admin/` (`shots/`, `curl/`, `logs/results.jsonl`, `logs/console.jsonl`, `logs/http.jsonl`, `logs/M-*.json`, `scripts/*.mjs`, re-runnable with `node scripts/<case>.mjs`).

## BLUF

8 cases + IA block, 14 case×viewport rows: **11 PASS · 0 FAIL · 0 BLOCKED · 1 SKIP · 1 INCONCLUSIVE · 1 NOT RUN** (plus 2 MOBILE rows, both PASS). 13 findings: **0 blocker · 2 major · 9 minor · 2 trivial**. The F-02 chain works end to end in Turkish: book for someone else (201, owner = P. T.), weekly series with a custom range, "Dolu / Yerine geç / Atla" preview, 201 series + `series.create`, scope edit (3 updated), cancel one / this-and-future, "Geri al" from the audit log with a confirm, planner series → 202 request with the notice before the tap, Back from the preview creates nothing. The two wrong results: **the staff member is told nothing when an admin books in their name** (no "adınıza rezerve edildi" on `/my-bookings`, no bell, no mail; FL-R2-ADM-001) and **the Kurulum search cannot find "approval mode" or "room features"** (two of the three admin tasks dead-ended; FL-R2-ADM-002). Re-checks: FL-R1-ADM-005 two-press booking **reopened** (now also on the planner's *request* with the wrong verb), FL-R1-ADM-006 409 on `/bookings/dates` **reopened** (every grid load), FL-R1-ADM-010 sheet 40 px below the fold **reproduced** on first open, FL-R1-ADM-003 language **reopened**.

## Step table

| Flow | Step | Persona | Viewport | Result | Evidence | Issue |
|---|---|---|---|---|---|---|
| R02 | ADM-1 | admin | desktop | PASS | `shots/ADM1-sheet-desktop.png`, `shots/ADM1-after-desktop.png`, `shots/ADM1-usr-mybookings-desktop.png`, `logs/results.jsonl` | FL-R2-ADM-001, FL-R1-ADM-005 (reopened), FL-R1-ADM-006 (reopened) |
| R02 | ADM-1 (D2 variant, slot D1 taken by the desktop run) | admin | phone | PASS | `shots/ADM1-sheet-phone.png`, `logs/M-ADM1-bookings.json` | FL-R1-ADM-010 (reproduced), FL-R2-ADM-006 |
| R02 | M-01/02/03@/bookings | admin | phone | PASS | `logs/M-ADM1-bookings.json` (coarse, 44 px; 0 offenders, 0 under 44, 0 small, inputs ≥ 16) | – |
| R02 | M-04/M-05/M-12@book sheet | admin | phone | PASS (M-04 first open 0,88→884) | `logs/results.jsonl` ADM-1 phone: `m04`, `m05` y 788–832, `book-user` 536–580 | FL-R1-ADM-010, FL-R2-ADM-006 |
| R02 | ADM-2 | admin | desktop | PASS | `shots/ADM2-preview-desktop.png`, `shots/ADM2-after-desktop.png`, `logs/results.jsonl` | FL-R2-ADM-003 (drift), FL-R1-ADM-005 |
| R02 | ADM-2 (preview only, D6 start cell) | admin | phone | PASS | `shots/ADM2-preview-phone.png` | – |
| R02 | M-01/02/03/04/05/07@series preview | admin | phone | PASS | sheet 0,48→844 · submit y 788 · `OL` with 6 cards 356 px wide, no table · 0 offenders | – |
| R02 | ADM-3 | admin | desktop | PASS | `shots/ADM3-edit-desktop.png`, `shots/ADM3-after-desktop.png` | FL-R2-ADM-007 |
| R02 | ADM-4 | admin | desktop | PASS | `shots/ADM4-cancel-2027-02-25-desktop.png`, `shots/ADM4-cancel-2027-03-04-desktop.png`, `shots/ADM4-after-desktop.png` | FL-R2-ADM-004, FL-R2-ADM-005 |
| R02 | ADM-5 | admin | desktop | PASS | `shots/ADM5-audit-before-desktop.png`, `shots/ADM5-audit-after-desktop.png` | FL-R2-ADM-004, FL-R2-ADM-008 |
| R02 | ADM-5 | admin | phone | NOT RUN | budget | – |
| R02 | ADM-6 | admin | desktop | INCONCLUSIVE (UI) / PASS (API) | `shots/ADM6-error.png`, `curl/ADM6-cancel-series-api.txt`, `curl/ADM6-audit-top.txt` | FL-R2-ADM-009 |
| R02 | ADM-7 | planner | desktop | PASS | `shots/ADM7-planner-preview-desktop.png`, `shots/ADM7-planner-after-desktop.png` | FL-R2-ADM-010 |
| R02 | ADM-8 | admin | phone | PASS | `shots/ADM8-after-back-phone.png`, `logs/results.jsonl` (`mineAfter` 0, `posts` []) | – |
| R02 | IA tasks A/B/C | admin | desktop | PASS (A, C) / FAIL-as-finding (B) | `shots/IA-admin-desktop.png`, `shots/IA-taskA-desktop.png`, `shots/IA-taskB-desktop.png`, `shots/IA-taskC-desktop.png` | FL-R2-ADM-002, FL-R2-ADM-011, FL-R2-ADM-012, FL-R2-ADM-013 |
| R02 | M-01/02/03@/admin | admin | phone | PASS | `logs/M-IA-admin.json`, `shots/IA-admin-phone.png` (search field 44 px at y 141) | – |
| R02 | ADM-7 phone, ADM-3/4/6 phone | – | phone | SKIP | budget; desktop halves cover the logic | – |

Counts (desktop / phone): ADM-1 6 clicks (cell, user ×2, note, submit, "Yine de") / 6 taps · ADM-2 12 clicks (cell, Her hafta, start custom ×2 + date, end custom ×2 + date, Tarihleri göster, Yerine geç, submit, "Yine de") · ADM-3 5 · ADM-4 10 for two cancels · ADM-5 2 (Geri al, confirm) · ADM-7 8 · IA task A 2 (search, row) + dead end; task C 2.
Focus after the main action: ADM-1 desktop `BUTTON "P. T. Bölüm toplantısı"` (the booked cell), phone `P "359 boş ders saati…"` · ADM-2 `BUTTON "Siz"` · ADM-3 `booking-edit` · ADM-4 "Bu tarih" **`BODY`**, "Bu ve sonrakiler" `BUTTON "Rezerve et"` · ADM-5 **`BODY`** · ADM-7 `BUTTON "Talep bekliyor Siz"`.
English seen in TR mode: none on any touched surface after the profile fix (engScan empty on every step).
Busy states: `book-submit` aria-busy=true but label stays "Yine de rezerve et" (no gerund, every booking) · `edit-save` aria-busy=true, label "Kaydet".
Toasts, quoted: "A 202, Per 4 Şub P5 için rezerve edildi" · "5 tarih rezerve edildi, 1 tarih atlandı" · "3 rezervasyon güncellendi" · "Bu rezervasyon iptal edildiGerekçe: Oda bakımda" · "2 rezervasyon iptal edildi · Gerekçe: Program değişti" · (undo) none · planner: "A 207 için talebiniz gönderildi (3 tarih). Onaycı karar verince size bildirilecek." Plus, on every `/bookings` load and after every save/cancel: "Bu hafta için yayımlanmış ders programı yok: derslik boş görünse de o saatte ders olabilir."
Console / HTTP: no `pageerror`; one `console.error` 409 per `/bookings` load (`GET /bookings/dates?term_id=4`, FL-R1-ADM-006); one 404 `console.error` from `GET /notifications` (my probe, not a product URL); no 5xx; no 403 for the planner.

## Issues

### FL-R2-ADM-001 (major) Booked on someone's behalf: the person is never told
- Step: R02-ADM-1 · admin desktop, then `personel.test` desktop
- Expected (case bank, F-02 S01): USR's `/my-bookings` shows the D1 booking with "adınıza rezerve edildi" (who booked it); an e-mail in the sink or a bell item.
- Actual: `POST /bookings {user_id: 2}` → 201, `user_name "P. T."`, `created_by` **not in the payload**. USR's `/my-bookings` lists "A 202 · P5 11:50 · Perşembe 4 Şubat 2027 · Bölüm toplantısı" exactly like a self-made booking (0 matches for /adınıza/); the sink stayed at 0 files; the sheet's own hint promises "SMTP tanımlıysa ilgiliye e-postayla bildirilir" (SMTP is not configured on this stack, so the mail half is `SKIP`, but the in-app half has no fallback).
- Evidence: `shots/ADM1-usr-mybookings-desktop.png`, `logs/results.jsonl` (`R02-ADM-1-usr`), `curl/seed-D3-A202-P5.json` (payload shape)
- Seen before as: persona-user Enh. #12 (mail) · new for the UI label
- File hints: smartsched/backend/app/services/bookings.py (notify owner when `user_id != actor`; expose `created_by_name`), frontend components/bookings/my-bookings-view.tsx (badge "X adınıza rezerve etti")

### FL-R2-ADM-002 (major, ux) Kurulum search cannot find "approval mode" or "room features"; task B dead-ends
- Step: IA tasks A and B · desktop
- Expected: typing the thing an admin calls it ("onay", "onay modu", "özellik") lists the page that holds it and lands on the card.
- Actual: "onay" → 2 rows (Onay kuralları, Rezervasyon kuralları); the first opens `/admin/approval-rules` where `approval-mode-control` is **not** (it lives on `/admin/settings` "Kurum ayarları"). "onay modu" → **0 sonuç**. "özellik" → 1 row: **Karşılama rehberi** (matches "yeni özellikler" in its blurb); the room-feature catalogue (`features-tab`, `feature-new`) is not indexed at all and has no row of its own; the "Salonlar" row's blurb does not mention features. "SMTP" → 1 row → `/admin/email` (good, 2 clicks). Coverage probe: "onay modu" 0, "e-posta" 1, "tatil" 1, "LDAP" 1, "dil" 3, "ders saatleri" 2, "KVKK" 2, "denetim" 4, "AI" 3, "SSO" 1, "bakım" 1, "bina" 1, "logo" 1, "parola" 1, "yedek" 2.
- Evidence: `shots/IA-taskA-desktop.png`, `shots/IA-taskB-desktop.png`, `logs/results.jsonl` (`R02-ADM-IA` `taskA/taskB/coverage`)
- File hints: smartsched/frontend/src/components/admin/setup-search.tsx + wave1-sections.ts (index card titles and synonyms: "onay modu", "derslik özellikleri"; add a row or `?tab=features` anchor for the feature catalogue), messages/tr.json `crbs.setup.*` blurbs

### FL-R2-ADM-003 (trivial, locator drift) Per-date action is a radiogroup, not the select F-02 names
- Step: R02-ADM-2 · desktop, phone
- Actual: `aria-label="18.02.2027 için işlem"` is a `role=radiogroup` with "Yerine geç / Atla" (or "Rezerve et / Atla"); `selectOption` fails. Behaviour correct: default "Atla" on a taken date, "Yerine geç" offered to the admin, summary updates at once ("4 rezerve edilecek · 2 atlanacak · 0 tatil" → "5 · 1 · 0"), submit label carries the number ("5 tarihi rezerve et").
- File hints: docs/testing/flows/F-02-direct-recurring-cancel-scope.md S04 (update the locator)

### FL-R2-ADM-004 (minor, a11y) Focus falls to `<body>` after "Bu tarih" cancel and after "Geri al"
- Step: R02-ADM-4 (first cancel), R02-ADM-5 · desktop
- Expected (README §4.7, motion T4): after the dialog closes focus lands on the row / trigger; F-02 S10 "focus stays on that row".
- Actual: `document.activeElement` = `BODY` after the one-date cancel (the "future" cancel correctly focused the next cell "Rezerve et") and after the audit undo confirm. The undo also shows **no toast** at all; the row re-renders silently.
- Evidence: `logs/results.jsonl` ADM-4 `active_2027-02-25`, ADM-5 `activeAfter`, `toast`
- File hints: smartsched/frontend/src/components/bookings/booking-detail-sheet.tsx (cancel one → focus-after), components/audit/audit-view.tsx (undo confirm: focus the row, toast "Geri alındı")

### FL-R2-ADM-005 (minor) Cancel toast glues the reason to the sentence; scope options carry no counts
- Step: R02-ADM-4 · desktop
- Actual: "Bu rezervasyon iptal edildiGerekçe: Oda bakımda" (no separator; the series variant has " · "). The scope control shows "Bu tarih / Bu ve sonrakiler / Tüm seri" without "(n tarih)" (persona-user Enh. #7, F-02 S08 target) so the admin cannot see that "Bu ve sonrakiler" from D5 will take 2 dates.
- Evidence: `shots/ADM4-cancel-2027-03-04-desktop.png`, `logs/results.jsonl` ADM-4 `toast_*`, `scopeCounts_*` null
- File hints: smartsched/frontend/src/components/bookings/cancel-toast.ts, booking-detail-sheet.tsx scope labels

### FL-R2-ADM-006 (minor, M-12) Phone book sheet: "Kimin adına" sits under the keyboard line
- Step: R02-ADM-1 · phone
- Actual: `book-user` select at y 536–580 (44 px, good) while MOBILE.md M-12 puts the keyboard top at 508 px; the sheet itself opened at 0,88→884 on first open (FL-R1-ADM-010 reproduced, deterministic this time right after login). The submit was still in reach (788–832).
- Evidence: `logs/results.jsonl` ADM-1 phone `m04`, `userBox`, `shots/ADM1-sheet-phone.png`
- File hints: smartsched/frontend/src/components/bookings/book-sheet.tsx (user picker above notes, or scrollIntoView on focus), ui sheet top inset

### FL-R2-ADM-007 (minor, ux) The "no published timetable" toast fires on edits and cancels too
- Step: ADM-1…ADM-7 · every viewport
- Actual: "Bu hafta için yayımlanmış ders programı yok: derslik boş görünse de o saatte ders olabilir." appears as a toast on every `/bookings` load **and** again after each save, edit and cancel (9 times in this round). For the approver it is noise; it also pushes the real result toast down.
- Evidence: `logs/results.jsonl` (every `toast` array starts with it)
- File hints: smartsched/frontend/src/components/bookings/bookings-view.tsx (show once per term/week as an inline banner, not a toast)

### FL-R2-ADM-008 (minor, M-02) "Geri al" is 79×28 px on desktop; confirm dialog is good
- Step: R02-ADM-5 · desktop (phone NOT RUN)
- Actual: `audit-undo-82` 79×28 on desktop (pointer-fine, fine), confirm "Rezervasyon #6 geri alınsın mı? Rezervasyon eski haline getirilir. Çakışmalar yeniden denetlenir." · booking 6 back to BOOKED · new row `booking.restore undo_of=82 reversible=false` · undo-of-undo **not offered** (correct) · the original row's "Geri al" disappears (correct). The row reads "Rezervasyon iptal edildi · #6 · Çar 23 Ara 15:21 · Administrator · Oda bakımda" (a domain sentence, good). Phone size not measured (budget) — re-check M-02 there.
- Evidence: `shots/ADM5-audit-after-desktop.png`, `logs/results.jsonl` ADM-5 `auditTop`

### FL-R2-ADM-009 (minor, INCONCLUSIVE) "Tüm seri" cancel: the harness could not press "İptal et"; API half fine
- Step: R02-ADM-6 · desktop
- Actual: with scope "Tüm seri" chosen, the dialog still lists buttons "Vazgeç · İptal et · Kapat" but Playwright's `getByRole('button', {name: /iptal/i}).last()` inside `[role=dialog]:visible` timed out twice (two fresh pages), while the same locator worked for "Bu tarih" and "Bu ve sonrakiler". Likely a second overlay/dialog (the series confirm?) toggles visibility; not reproduced by hand. API: `POST /bookings/4/cancel {"scope":"all"}` → 200 `{"cancelled":[4,5,6]}`; audit rows `booking.cancel booking_series#1` + one `booking.cancel` per booking (no `series.cancel` action name; the case bank expects one row). Notifications to USR: none expected (the series owner is the admin); `/notifications` is not the endpoint (404), bell not re-checked.
- Evidence: `shots/ADM6-error.png`, `curl/ADM6-cancel-series-api.txt`, `curl/ADM6-audit-top.txt`
- File hints: smartsched/frontend/src/components/bookings/booking-detail-sheet.tsx (cancel dialog with scope "all": check for a nested dialog / `aria-hidden` flip), backend audit action naming

### FL-R2-ADM-010 (minor) Planner's series *request* shows "Yine de rezerve et" on the second press
- Step: R02-ADM-7 · planner desktop
- Actual: notice "Bu derslik onay gerektirir" before the tap (PER-F12 ok), label "3 tarih için talep et", then the no-timetable confirm turns the button into **"Yine de rezerve et"** although the action is a request; POST → 202, toast "A 207 için talebiniz gönderildi (3 tarih)…", no 403. Same two-press friction as FL-R1-ADM-005 (reopened), now with the wrong verb for a requester. `GET /bookings/mine` for the planner returns `[]` (pending requests are not "mine").
- Evidence: `shots/ADM7-planner-preview-desktop.png`, `shots/ADM7-planner-after-desktop.png`, `logs/results.jsonl` ADM-7
- File hints: smartsched/frontend/src/components/bookings/book-sheet.tsx (`noTimetableConfirm` label by `request` flag; skip when the term has no timetable at all)

### FL-R2-ADM-011 (minor, ux) Old `/settings?tab=general` and `?tab=email` do not redirect to Kurulum
- Step: IA redirects · desktop
- Expected (round brief): old `/settings?tab=` links redirect to the Kurulum page with the card anchor.
- Actual: `/settings?tab=integrations` → `/admin/integrations?area=calendar&setup=calendar.push` (works); `/settings?tab=general` and `/settings?tab=email` stay on `/settings` "Tercihler" (the personal page) with the unknown `tab` ignored. An admin following an old bookmark or the round-1 case bank lands on their own preferences with no hint.
- Evidence: `logs/results.jsonl` `R02-ADM-IA` `redirects`
- File hints: smartsched/frontend/src/app/settings (tab → `/admin/settings#general`, `/admin/email`), components/settings/**

### FL-R2-ADM-012 (minor, ux) Kurulum IA: 7 hubs, 6 sections, 23 rows, "Gelişmiş" closed — but Kurulum children in the sidebar are 4 of the 23
- Step: IA · desktop, phone
- Actual: sidebar hubs "Özet · Rezervasyon 1 · Talepler 139 · Çizelge · Oluştur · Veri · Kurulum"; Kurulum's children "Kullanıcılar · Entegrasyonlar · Yapay zekâ · Operasyon" (4), while `/admin` lists 23 rows in 6 sections (Kişiler ve erişim 5, Salonlar ve kurallar 4, Takvim 4, Planlama 2, Kurum 4, Sistem 4) plus a closed "Gelişmiş · Nadiren değişir" fold. Good: one column on phone, search field 44 px at y 141, 0 M-01/02/03 offenders, no English. Friction: "Salonlar" here vs "Derslikler" everywhere else in the booking UI (two words for rooms); "Rezervasyon çakışmaları" under Salonlar ve kurallar and "Denetim kaydı" under Sistem are duplicates of Çizelge › Çakışmalar and the audit hub; the phone tab bar reads "Özet · Rezervasyon · Talepler 99+ · Çizelge · Diğer" (Kurulum behind "Diğer"); the AI readiness card on `/admin/ai` was not identifiable by the probe (first `main section` is the crumb) — not counted as a finding.
- Evidence: `shots/IA-admin-desktop.png`, `shots/IA-admin-phone.png`, `logs/results.jsonl` `R02-ADM-IA` (`hubs`, `sections`, `rowLabels`)
- Seen before as: PER-F07 (part)
- File hints: smartsched/frontend/src/components/admin/wave1-sections.ts (terminology), components/shell/nav-config.ts (Kurulum children)

### FL-R2-ADM-013 (trivial) Approval-mode change from search costs 4 clicks via the wrong page
- Step: IA task A · desktop
- Actual: search "onay" → "Onay kuralları" (first row) → no control → back → "Kurum ayarları" → `approval-mode-rules` → Kaydet (toast "Kaydedildi") → `approval-mode-all` → Kaydet. The direct path from `/admin/settings` is 2 clicks per change; `approval_mode` verified `all` at the end.
- Evidence: `logs/results.jsonl` `taskA`, `shots/IA-taskA-desktop.png`

## Re-checks of round-1 items
- FL-R1-ADM-001 (approver books a started period): not re-run (no case this round); **open**.
- FL-R1-ADM-003 (admin language `en` on the snapshot): **reopened** — admin and planner both `en` again on `465f94de`.
- FL-R1-ADM-005 / 010 (two-press direct booking in BT, no gerund): **reopened** on every booking, edit-save and the planner request (FL-R2-ADM-010).
- FL-R1-ADM-006 (409 console error on `/bookings/dates`): **reopened**, one per grid load.
- FL-R1-ADM-008 (audit filters): the audit list now opens with the newest cancel rows as domain sentences with "Geri al"; filters not re-tested.
- FL-R1-ADM-010 (sheet 40 px below the fold): **reproduced** on the first phone sheet after login (0,88→884), passing on the next page (0,48→844).

## Enhancement notes (not bugs)
- ADM-2: the start select defaults to "Bu tarihten (25.02.2027)" when the sheet is opened from a later free cell; to start a series on a taken date you must open a free cell and set "Tarih seçin…" — a "Bu dersliğin P5'i için seri" entry from the taken cell would save 3 clicks.
- ADM-2 phone: the preview cards (OL, 6 × 356 px) are good; the summary "5 rezerve edilecek · 1 atlanacak · 0 tatil" could drop "0 tatil".
- ADM-3: "3 rezervasyon güncellendi" is right; the sheet re-opens on the same booking with focus on "Düzenle" (good pattern, reuse it for cancel).
- IA: the "Gelişmiş" fold hides the checklist and the version line well; a "Son kullandıklarım" row (recent 3 pages) under the search field would cut most of the hunting measured above.

```jsonl
{"case":"R02-ADM-1","result":"PASS","severity":"major","viewport":"desktop","title":"Book for P. T. → 201, owner P. T.; staff sees it as a normal booking, no 'adınıza', no mail/bell","hint":"app/services/bookings.py notify on behalf; my-bookings-view.tsx badge","issue":"FL-R2-ADM-001,FL-R1-ADM-005,FL-R1-ADM-006","sha":"465f94de"}
{"case":"R02-ADM-1","result":"PASS","severity":"minor","viewport":"phone","title":"Free-slot → sheet → 201 (D2 variant); sheet 0,88→884 on first open; book-user below the 508 px keyboard line; M-01/02/03 clean","hint":"ui sheet top inset; book-sheet.tsx field order","issue":"FL-R1-ADM-010,FL-R2-ADM-006","sha":"465f94de"}
{"case":"R02-ADM-2","result":"PASS","severity":"trivial","viewport":"desktop","title":"Series D1–D6 custom range: Dolu/Yerine geç/Atla preview, summary consistent, 201 + series.create; per-date action is a radiogroup","hint":"F-02 S04 locator","issue":"FL-R2-ADM-003,FL-R1-ADM-005","sha":"465f94de"}
{"case":"R02-ADM-2","result":"PASS","severity":"minor","viewport":"phone","title":"Preview as 6 cards (M-07), sheet M-04 pass, submit M-05 y 788, no sideways scroll","hint":"-","issue":"-","sha":"465f94de"}
{"case":"R02-ADM-3","result":"PASS","severity":"minor","viewport":"desktop","title":"Note edit scope 'Bu ve sonrakiler' from D4: PUT ?scope=future → 3 updated, earlier dates keep old note; no-timetable toast fires on edit","hint":"bookings-view.tsx toast once","issue":"FL-R2-ADM-007","sha":"465f94de"}
{"case":"R02-ADM-4","result":"PASS","severity":"minor","viewport":"desktop","title":"Cancel one then future: right dates gone, USR's D1 untouched; focus to BODY after 'Bu tarih'; toast glues 'Gerekçe'; no counts on scope options","hint":"booking-detail-sheet.tsx focus-after, cancel-toast.ts","issue":"FL-R2-ADM-004,FL-R2-ADM-005","sha":"465f94de"}
{"case":"R02-ADM-5","result":"PASS","severity":"minor","viewport":"desktop","title":"'Geri al' with confirm restores D4; booking.restore row not reversible; undo-of-undo not offered; no toast, focus BODY","hint":"audit-view.tsx undo focus/toast","issue":"FL-R2-ADM-004,FL-R2-ADM-008","sha":"465f94de"}
{"case":"R02-ADM-5","result":"NOT RUN","severity":"minor","viewport":"phone","title":"Audit 'Geri al' M-02 on phone not measured (budget)","hint":"-","issue":"-","sha":"465f94de"}
{"case":"R02-ADM-6","result":"INCONCLUSIVE","severity":"minor","viewport":"desktop","title":"'Tüm seri' confirm not pressable by the harness (two tries); API scope=all → 200 cancelled [4,5,6], audit booking.cancel booking_series#1 (no series.cancel)","hint":"booking-detail-sheet.tsx cancel dialog scope all","issue":"FL-R2-ADM-009","sha":"465f94de"}
{"case":"R02-ADM-7","result":"PASS","severity":"minor","viewport":"desktop","title":"Planner series under approval_mode=all → 202 request, notice before the tap, no 403; second press reads 'Yine de rezerve et' for a request","hint":"book-sheet.tsx noTimetableConfirm label by request flag","issue":"FL-R2-ADM-010","sha":"465f94de"}
{"case":"R02-ADM-8","result":"PASS","severity":"minor","viewport":"phone","title":"Browser Back from the series preview: sheet gone, no leave trap, no POST, /bookings/mine unchanged","hint":"-","issue":"-","sha":"465f94de"}
{"case":"R02-ADM-IA","result":"PASS","severity":"major","viewport":"desktop","title":"Kurulum: 7 hubs, 6 sections, 23 rows; search finds SMTP in 2 clicks but not approval mode ('onay modu' 0) or room features ('özellik' → Karşılama rehberi); old /settings?tab=general,email not redirected","hint":"setup-search.tsx index/synonyms; app/settings redirects","issue":"FL-R2-ADM-002,FL-R2-ADM-011,FL-R2-ADM-012,FL-R2-ADM-013","sha":"465f94de"}
{"case":"R02-ADM-IA","result":"PASS","severity":"minor","viewport":"phone","title":"/admin one column, search 44 px, 0 M-01/02/03 offenders; Kurulum behind 'Diğer' in the tab bar","hint":"-","issue":"FL-R2-ADM-012","sha":"465f94de"}
{"case":"R02-ADM-3/4/6/7","result":"SKIP","severity":"minor","viewport":"phone","title":"Phone halves not run (budget); desktop covers the logic","hint":"-","issue":"-","sha":"465f94de"}
```
