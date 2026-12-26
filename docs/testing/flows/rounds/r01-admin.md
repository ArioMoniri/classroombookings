# R01 · admin · persona round 1 · 2026-12-23

Persona: ADM (Behçet Bey, planning officer and system administrator, approver for every room) · cases R01-ADM-1…8 of [CASE-BANK-2026-12.md](CASE-BANK-2026-12.md) · plan: [README](../README.md), [MOBILE](../MOBILE.md). (The October flow-loop report `round-1-admin.md` is a different round and stays as it is.)
Snapshot: frontend `83862830` (built copy, predates PRs #1–#3: the old `/admin` tab strip is not reported) · backend `6920600e` (live checkout) · shared stack web :3610, API :8610, SMTP sink `scratchpad/mail-base` · Chromium headless shell 1243 (Playwright 1.56.1 library; the 1194 build named in README §3 is not on this host, `executablePath` set).
Host: the machine rebooted mid-round (`uptime` 0 min at 11:42 UTC); the stack came back from the round snapshot, so ADM-1/4/7 evidence is from the first boot (07:45–07:55 UTC, load 7.3/4 cores) and ADM-2/3/5/6/8 from the second (11:45–11:53 UTC, load 13.5/4 cores). Timing rows are INCONCLUSIVE (README §8).
Dates (README §4.3 inside `BT` = 2027-BAHAR, id 4): TODAY 2026-12-23 (Wed, Güz term) · D1 2027-02-04 · D2 2027-02-08 · D3 2027-02-18 · D4 2027-02-25 · D6 2027-03-11. Rooms: A 202 id 11 (96 seats), A 207 id 16, C 606 id 55, A 101 id 1, A 105 id 5.
Preconditions: `approval_mode=all` (verified before and restored after ADM-1); admin profile language was **`en`** on the snapshot, set to `tr` with `PUT /auth/profile` before the first screenshot (FL-R1-ADM-003); SMTP sink alive (26 files at the end). Global variant: TR, light.
Hand-overs: USR's request came as **A 101 · D1 · P5** (approval 3; A 202 is faculty-blocked for `personel.test`, see handover.jsonl) and ACA's as A 207 · D1 · P3–P4 (approvals 4+5, group 2). ACA did not re-request C 606 · D2 · P1 before my budget ran out, so ADM-8 used a **self-seeded** ACA request (`POST /bookings` as `akademisyen.test`, approval 7), cancelled afterwards (booking 8) so the ACA-4 slot is free again. Past-period bookings created as evidence (ids 2, 3 on the first boot) were cancelled at once.
Evidence root (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-1/admin/` (`shots/`, `curl/`, `mail/`, `logs/results.jsonl`, `logs/M-*.json`, `scripts/*.mjs`, re-runnable with `node scripts/<case>.mjs`).

## BLUF

8 cases, 16 case×viewport rows: **13 PASS · 1 FAIL · 0 BLOCKED · 1 SKIP · 1 INCONCLUSIVE** (plus 2 INCONCLUSIVE MOBILE readings). 12 findings: **0 blocker · 1 major · 9 minor · 2 trivial**. The approval chain works end to end in Turkish on desktop and phone: mode switch with audit rows, approve from the bell in 3 taps with mail and bell to the requester, reject with the two refusals and the stored reason, empty inbox, audit filter + CSV, slow-network approve without a double decision. The one wrong result: **an approver can book a period that already started** (desktop grid offers it, API 201; staff correctly gets 409 `past`), while the phone slot list hides it (FL-R1-ADM-001).

## Step table

| Flow | Step | Persona | Viewport | Result | Evidence | Issue |
|---|---|---|---|---|---|---|
| R01 | ADM-1 | admin | desktop | PASS | `shots/ADM1-rules-desktop.png`, `shots/ADM1-all-desktop.png`, `logs/results.jsonl` | FL-R1-ADM-002, -003 |
| R01 | ADM-1 | admin | phone | PASS | `shots/ADM1-rules-phone.png`, `logs/M-ADM1-settings.json` | FL-R1-ADM-004 |
| R01 | M-01/02/03@/admin/settings | admin | phone | PASS | `logs/M-ADM1-settings.json` (coarse, 44px; 0 offenders, 0 small, inputs 16 px) | – |
| R01 | M-05@/admin/settings (`org-save`) | admin | phone | PASS | save capsule y 710–754 of 844 (bottom 40 %), 44 px (F-RF2-1 verified) | – |
| R01 | M-10@/admin/settings | admin | phone | PASS | one column, select fallback full width | – |
| R01 | ADM-2 | admin | desktop | PASS | `shots/ADM2-drawer-desktop.png`, `shots/ADM2-after-desktop.png`, `curl/ADM2-decide.txt`, `mail/0025.eml` | FL-R1-ADM-007, -003 |
| R01 | ADM-2 | admin | phone | PASS | `shots/ADM2-drawer-viewport-phone.png`, `logs/M-ADM2-approvals.json` (readings on the ACA drawer, no decision) | FL-R1-ADM-010 |
| R01 | M-all@/approvals | admin | phone | PASS | M-01 0 offenders · M-02 0 under 44 (bell 44×44) · M-03 0 · M-07 cards 358×100 · M-05 `approval-group-approve` y 736 | – |
| R01 | M-04@/approvals drawer | admin | phone | PASS | sheet 0,154 → 844, full width | – |
| R01 | M-04@bell panel | admin | phone | INCONCLUSIVE | first open 0,88 → 884 (40 px below the fold), re-measure 0,48 → 844 | FL-R1-ADM-010 |
| R01 | ADM-3 | admin | phone | PASS | `shots/ADM3-dialog-viewport-phone.png`, `shots/ADM3-dialog-filled-phone.png`, `shots/ADM3-after-phone.png`, `curl/ADM3-api-negatives.txt` | FL-R1-ADM-011, -012 |
| R01 | ADM-3 (API 422 checks) | admin | – | PASS | `curl/ADM3-api-negatives.txt`: no reason 422 `reason_required` (TR+EN), `other` alone 422, `bogus` 422 `reason_code`; UI reject 200 `room_unavailable` "Oda o gün bakımda", `decided_by` Administrator | – |
| R01 | M-04@reject dialog | admin | phone | PASS | sheet 0,68 → 844; 4 radio rows 44 px | – |
| R01 | M-12@reject dialog | admin | phone | INCONCLUSIVE | `reject-text` bottom 682 px, confirm 732 px, both below a 336 px keyboard line (508) unless the sheet scrolls on focus | FL-R1-ADM-011 |
| R01 | ADM-4 | admin | desktop | PASS | `shots/ADM4-sheet-desktop.png`, `shots/ADM4-after-desktop.png` | FL-R1-ADM-005, -006 |
| R01 | ADM-4 | admin | phone | PASS | `shots/ADM4-sheet-viewport-phone.png`, `logs/M-ADM4-bookings.json` | FL-R1-ADM-010 |
| R01 | M-all@/bookings | admin | phone | PASS | M-01/02/03 clean; M-08 free-slot list (`free-slots`), rows 44 px; M-04 book sheet 0,48 → 844 (second run) | – |
| R01 | M-05@book sheet (`book-submit`) | admin | phone | PASS | y 788–832 of 844 (second run; first run 823–867, clipped) | FL-R1-ADM-010 |
| R01 | ADM-5 | admin | desktop | PASS | `shots/ADM5-approvals-desktop.png` | FL-R1-ADM-009 |
| R01 | ADM-5 | admin | phone | PASS | `shots/ADM5-approvals-phone.png`, `logs/M-ADM5-approvals.json` | FL-R1-ADM-009 |
| R01 | M-01@/approvals (empty) | admin | phone | PASS | 390/390, 0 offenders, no spinner after 1.5 s | – |
| R01 | ADM-6 | admin | desktop | PASS | `shots/ADM6-audit-desktop.png`, `curl/ADM6-audit-export-desktop.csv`, `curl/ADM6-audit-approval-rows.txt` | FL-R1-ADM-008 |
| R01 | ADM-6 | admin | phone | PASS | `shots/ADM6-filters-sheet-phone.png`, `shots/ADM6-audit-phone.png`, `curl/ADM6-audit-export-phone.csv`, `logs/M-ADM6-audit.json` | FL-R1-ADM-008 |
| R01 | M-all@/admin/audit | admin | phone | PASS | M-01/02/03 clean; M-07 card list (`ul`, no table); M-04 filters sheet 0,227 → 844 via `audit-filters-open` 55×44 | – |
| R01 | ADM-7 | admin | desktop | FAIL | `shots/ADM7-today-desktop.png`, `curl/ADM7-past-post.txt`, `curl/ADM7-staff-past.json`, `curl/ADM7-admin-past-A101.json` | FL-R1-ADM-001 |
| R01 | ADM-7 | admin | phone | PASS | `shots/ADM7-today-phone.png`: slot list for A 202 starts at P4 11:00 (10:55 local), P1–P3 hidden | FL-R1-ADM-001 (inconsistency) |
| R01 | ADM-8 | admin | desktop | PASS | `shots/ADM8-busy-desktop.png`, `shots/ADM8-after-desktop.png` | – |
| R01 | ADM-8 | admin | phone | SKIP | budget; the desktop half covers the double-press guard | – |
| R01 | M-14@/approvals (slow network tap) | admin | desktop | INCONCLUSIVE | long animation frames 583, 136, 130 ms on the tap; load 13.5 on 4 cores | – |

Counts per case (desktop / phone): ADM-1 4 clicks / 6 taps (select fallback counts 2) · ADM-2 3 clicks (bell, item, Onayla) · ADM-3 7 taps incl. the two refused confirms · ADM-4 4 clicks (cell, note, submit, "Yine de rezerve et") · ADM-6 6 clicks / 7 taps (filters sheet) · ADM-8 2 presses, 1 POST.
Focus after the main action: ADM-1 `section` (first settings card, not body) · ADM-2 `h2 "A 207"` (next request) · ADM-3 `h2 "A 207"` · ADM-4 desktop `book-sheet` dialog, phone `p "359 boş ders saati 20 derslikte"` · ADM-8 `h2 "Talepler"`. Never `<body>`.
English seen in TR mode: none on the touched surfaces after the language fix; before it the whole shell (FL-R1-ADM-003). The bell keeps one English item ("New sign-in from another device · Hello Administrator, your SmartSched account was signed in…").
Busy states: `org-save` aria-busy=true but label stays "Kaydet" (no gerund, 2 saves); `book-submit` aria-busy=true, label "Yine de rezerve et" (no gerund); `approval-group-approve` / `reject-confirm` aria-busy=true, "Onaylanıyor…" seen under slow network, reject label unchanged ("2 saatin hepsini reddet") while busy.
Toasts, quoted: "Kaydedildi" (×2) · "Onaylandı: A 101." · "2 ders saati reddedildi. Talep edene bildirildi." · "Bu hafta için yayımlanmış ders programı yok: derslik boş görünse de o saatte ders olabilir." then "A 202, Per 18 Şub P5 için rezerve edildi" · "Onaylandı: C 606." · live region "2 yeni bildirim".
Console / HTTP: no `pageerror`; one `console.error` per `/bookings` load — `GET /api/v1/bookings/dates?term_id=4` → 409 (FL-R1-ADM-006); no 5xx.

## Issues

### FL-R1-ADM-001 (major) Approvers can book a period that already started
- Step: R01-ADM-7 · persona admin · viewport desktop (phone hides the slot; API)
- Expected (F-02 S12, U-04, PER-F10): A 202 · TODAY · P1 (08:30, 2.5 h gone at 10:55 Europe/Istanbul) is not offered; the reason names the past period; `POST /bookings` → 409 `past` with `message_tr`.
- Actual: the desktop grid cell reads `A 202, P1, 08:30–09:10, boş, Rezerve et`, the book sheet opens, and `POST /bookings {room_id:11,date:2026-12-23,period_id:1}` as admin → **201 BOOKED** (id 2; same for A 105 · P2 → 201, id 3; both cancelled). As `personel.test` the same POST → **409** `past` "23.12.2026 P2 saat 09:20 itibarıyla başladı (geçmiş saat); artık rezerve edilemez". The phone free-slot list correctly starts at P4. So the past guard is skipped for approvers / `bookings.skip_approval` holders, and the desktop grid follows the API.
- Evidence: `shots/ADM7-today-desktop.png`, `curl/ADM7-past-post.txt`, `curl/ADM7-staff-past.json`, `curl/ADM7-admin-past-A101.json`, `shots/ADM7-today-phone.png`
- Seen before as: PER-F10 (wording) · T-R2-17 (TR message, now present for staff) · new for the approver bypass
- File hints: smartsched/backend/app/services/bookings.py (past check inside the approval branch?), smartsched/frontend/src/components/bookings/grid-model.ts (`slotTone` past), free-slots-list.tsx (has the filter the grid lacks)

### FL-R1-ADM-002 (minor, ux) Approval mode is not under Ayarlar › Genel
- Step: R01-ADM-1 · desktop, phone
- Expected (case bank): `/settings?tab=general` shows `approval-mode-control`.
- Actual: Ayarlar › Genel has no booking setting; the control lives in Kurulum › Organizasyon (`/admin/settings`, breadcrumb "Setup / Organisation" in EN), as F-01 S01 says. Two settings homes (Ayarlar vs Kurulum) with no cross-link on the Genel tab; the persona's first guess failed and cost a page.
- Evidence: `shots/ADM1-settings-general-desktop.png` (first attempt), `shots/ADM1-all-desktop.png`
- File hints: smartsched/frontend/src/components/settings/settings-view.tsx (GeneralCard), docs/testing/flows/rounds/CASE-BANK-2026-12.md R01-ADM-1 route cell

### FL-R1-ADM-003 (minor) Admin account on the snapshot speaks English although the organisation default is Turkish
- Step: R01-ADM-1 first login · desktop
- Expected: the seed sets every persona to `tr` (README §3); the organisation `default_language` is `tr`.
- Actual: `GET /auth/profile` → `"language":"en"`; the whole shell rendered "Bookings / Dashboard / Rooms / Settings / Save / Saved / Loading… / Search or ask…" and the breadcrumb "Setup / Organisation". After `PUT /auth/profile {"language":"tr"}` everything followed, except the stored notification "New sign-in from another device · Hello Administrator, …" which stays English in the bell (rendered at creation time, not at read time).
- Evidence: `logs/results.jsonl` first ADM-1 run (`"saveTxt":"Save","toast":["Saved"]`), `shots/ADM1-settings-general-desktop.png`
- File hints: scripts/record/stack.sh / scripts/record/setup_api.py (admin seed language), smartsched/backend/app/services/notifications (sign-in notice uses the user language at send time)

### FL-R1-ADM-004 (trivial, locator drift) Phone: `approval-mode-control` collapses into a native select without the test id
- Step: R01-ADM-1 · phone
- Actual: the SegmentedControl falls back to a `NativeSelect` inside `[data-testid=approval-mode]` (44 px, 16 px text, options "Yalnız kurallı derslikler" / "Her talep önce onaya"); works, but `approval-mode-rules` / `approval-mode-all` are not reachable on phone.
- File hints: smartsched/frontend/src/components/ui/segmented-control.tsx (pass `data-testid` to the select fallback)

### FL-R1-ADM-005 (minor, ux) Direct booking in the Bahar term needs a second press and shows no busy verb
- Step: R01-ADM-4 · desktop, phone
- Expected: cell → note → "Bu saati rezerve et" (3 clicks), busy label a gerund.
- Actual: the first press turns the button into "Yine de rezerve et" with the notice "Bu hafta için yayımlanmış ders programı yok: derslik boş görünse de o saatte ders olabilir. … bir kez daha basın." (`book-no-timetable-confirm`); 4 clicks. The confirm is right for a teacher, but an approver booking a meeting room in a term with no timetable at all sees it on every booking. While waiting the label stays "Yine de rezerve et" (aria-busy=true, no "Rezerve ediliyor…"). `org-save` has the same gap ("Kaydet" while busy).
- Evidence: `shots/ADM4-sheet-desktop.png`, `logs/results.jsonl` ADM-4 (`afterFirstPress`, `busy`)
- File hints: smartsched/frontend/src/components/bookings/book-sheet.tsx (noTimetableConfirm: skip when the term has no timetable weeks, or remember the choice per session), components/admin/org-settings.tsx (`org-save` busyLabel)

### FL-R1-ADM-006 (minor) Every `/bookings` load logs a 409 from `GET /bookings/dates?term_id=4`
- Step: R01-ADM-4, ADM-7 · desktop, phone
- Actual: `{"detail":{"code":"calendar","message":"23.12.2026 is outside term 2027-BAHAR (01.02.2027-14.05.2027)"}}` (English only, no `message_tr`) and a `console.error` "Failed to load resource: 409" on each visit of `/bookings` while the active term is `BT` and today is in Güz. The page still renders.
- Evidence: `curl/bookings-dates-409.json`, `logs/console.jsonl`, `logs/http.jsonl`
- File hints: smartsched/backend/app/api/v1/bookings.py (`/bookings/dates`: use the viewed date, or 200 with an empty list), frontend components/bookings/bookings-view.tsx (query sends the active term with today's date)

### FL-R1-ADM-007 (minor) Approve toast names the room but not the date; the group reject toast names neither
- Step: R01-ADM-2, ADM-3
- Expected: "toast names the room and date".
- Actual: "Onaylandı: A 101." · "2 ders saati reddedildi. Talep edene bildirildi." After a batch of similar requests the admin cannot tell which one was just decided.
- File hints: smartsched/frontend/messages/tr.json `approvals.toast.approved` / group reject string, components/approvals/approvals-view.tsx

### FL-R1-ADM-008 (minor, ux) Audit "Rezervasyon + bugün" shows only the direct booking; approvals live under "Onay talebi"; CSV `diff` column is empty
- Step: R01-ADM-6 · desktop, phone
- Expected: three rows (approve, reject, direct booking) under the booking filter.
- Actual: one row (`booking.create #1`); the approve and the two rejects are `approval.approve/reject` on entity `approval_request` (ids 77, 80, 81 in `curl/ADM6-audit-approval-rows.txt`). The row opens with a readable diff (Alan / Önce / Sonra, 14 fields, actor "Administrator", "Geri al"), and `audit-export` downloads `audit.csv` (3 lines) — but its `diff` column is blank for the booking row, so the export carries less than the screen. Filters need 4 fields and "Uygula"; "bugün" is not a preset.
- Evidence: `shots/ADM6-audit-desktop.png`, `curl/ADM6-audit-export-desktop.csv`, `curl/ADM6-audit-approval-rows.txt`
- File hints: smartsched/backend/app/services/audit.py (write a `booking` child row on decide, or let the booking filter include its approval rows; export `diff`), frontend components/audit/audit-view.tsx (quick chips "Bugün", "Rezervasyon kararları")

### FL-R1-ADM-009 (minor, ux) Empty inbox has no hint where requests come from
- Step: R01-ADM-5 · desktop, phone
- Actual: `approvals-empty` reads only "Sizi bekleyen talep yok."; the page lead above explains the inbox in general. Expected a line such as "Onay gerektiren derslikler Kurulum › Onay kuralları'nda; her talep önce onaya modunda tüm boş saatler buraya düşer" with the link. No stuck spinner (0 busy elements after 1.5 s).
- Evidence: `shots/ADM5-approvals-desktop.png`, `shots/ADM5-approvals-phone.png`
- File hints: smartsched/frontend/src/components/approvals/approvals-view.tsx `approvals-empty`, messages/tr.json `approvals.emptyOpen`

### FL-R1-ADM-010 (minor, INCONCLUSIVE) Phone sheets sometimes sit 40 px below the fold on first open
- Step: R01-ADM-4 (book sheet, first run), ADM-2 (bell panel) · phone 390×844
- Actual: book sheet 0,86 → 882 with `book-submit` at 823–867 (23 px clipped); bell panel 0,88 → 884. Both re-measured at 0,48 → 844 (pass) a few minutes later on a fresh page. The offset equals the top bar height; it appeared right after login/navigation while the "2 yeni bildirim" live region was active, under host load. Not reproduced deterministically.
- Evidence: `logs/results.jsonl` (ADM-4 phone run 1 `m04`/`m05`, ADM-2 phone `m04panel`), `shots/ADM4-sheet-phone.png`, `shots/ADM2-bell-panel-viewport-phone.png` (re-measure)
- File hints: smartsched/frontend/src/components/ui sheet / dialog phone placement (top inset vs the top bar height), app-shell toast region

### FL-R1-ADM-011 (minor, INCONCLUSIVE) Reject sheet: reason field and confirm below the keyboard line
- Step: R01-ADM-3 · phone
- Actual: with the sheet open (0,68 → 844) `reject-text` spans 618–682 px and `reject-confirm` sits at 732 px; MOBILE.md M-12 puts the keyboard top at 508 px. Whether the sheet scrolls the field into view on focus could not be emulated. Radio rows 44 px, counter "17 / 1000" fine.
- Evidence: `shots/ADM3-dialog-filled-phone.png`, `logs/results.jsonl` ADM-3 `m12`
- File hints: smartsched/frontend/src/components/approvals/reject-dialog.tsx (scrollIntoView on focus, or put the text field above the codes)

### FL-R1-ADM-012 (trivial) T-R1-13 re-check: one group in the drawer and the bell, two rows in the API and two withdrawal notices
- Step: R01-ADM-2/3 · desktop, phone
- Verified: the bell item and the drawer show the A 207 request as one ("Onay bekleyen oda talebi: A 207, 04.02.2027 P3-P4", "Tek talep: 2 ders saati…", `/approvals?request=4&group=2`); group approve/reject act on both (200 `results` ×2).
- Reopened (small): `GET /approvals/inbox` returns two rows (ids 4, 5) and ACA's earlier withdrawal produced two bell items "Oda talebi geri çekildi: A 207 … P3" and "… P4" plus two mails. `?grouped=` exists on the API; the notification side still goes per period.
- Evidence: `logs/results.jsonl` ADM-2 (`items`), `curl/ADM3-api-negatives.txt`
- File hints: smartsched/backend/app/services/approvals.py (withdraw notification per group), notification-bell.tsx

## Enhancement notes (not bugs)
- ADM-1: two saves = two audit rows (ids 70/71 then 72/73) — correct, but the save capsule's label "Kaydet" never shows what will be saved; a one-line summary ("1 ayar değişti") would help an admin who edited a far-away card.
- ADM-2: the drawer shows "Yükleniyor… Kapat" for a moment with "Onayla" already enabled; a disabled approve until the request is loaded avoids a blind decision.
- ADM-6: 40 entity types in one select; the five an admin uses daily (Rezervasyon, Onay talebi, Kullanıcı, Derslik, Ayarlar) could come first or as chips.
- ADM-8: the busy state is right ("Onaylanıyor…", disabled, one POST); the 583 ms long frame is a host-load reading.

```jsonl
{"case":"R01-ADM-1","result":"PASS","severity":"minor","viewport":"desktop","title":"Approval mode switch with audit rows; control lives at /admin/settings, not Ayarlar › Genel; admin seed language en","hint":"components/settings/settings-view.tsx; scripts/record/stack.sh seed language","issue":"FL-R1-ADM-002,FL-R1-ADM-003","sha":"83862830"}
{"case":"R01-ADM-1","result":"PASS","severity":"trivial","viewport":"phone","title":"Select fallback has no approval-mode-control test id; M-05 save capsule 44 px in thumb reach","hint":"components/ui/segmented-control.tsx","issue":"FL-R1-ADM-004","sha":"83862830"}
{"case":"R01-ADM-2","result":"PASS","severity":"minor","viewport":"desktop","title":"Bell → drawer → Onayla in 3 clicks; mail and requester bell within seconds; toast lacks the date","hint":"messages/tr.json approvals toast","issue":"FL-R1-ADM-007","sha":"83862830"}
{"case":"R01-ADM-2","result":"PASS","severity":"minor","viewport":"phone","title":"Drawer and cards pass M-01/02/03/04/05/07; bell panel once 40 px below the fold","hint":"components/ui sheet top inset","issue":"FL-R1-ADM-010","sha":"83862830"}
{"case":"R01-ADM-3","result":"PASS","severity":"minor","viewport":"phone","title":"Reject refuses no-code and 'Diğer' without text with TR messages; 200 with reason; text field under the keyboard line","hint":"components/approvals/reject-dialog.tsx","issue":"FL-R1-ADM-011,FL-R1-ADM-012","sha":"83862830"}
{"case":"R01-ADM-3","result":"PASS","severity":"trivial","viewport":"desktop","title":"API: 422 reason_required / reason_code with message_tr; decided_by stored (curl only, UI half on phone)","hint":"-","issue":"-","sha":"83862830"}
{"case":"R01-ADM-4","result":"PASS","severity":"minor","viewport":"desktop","title":"Direct booking 201 BOOKED, no approval notice, but a second press 'Yine de rezerve et' and no gerund; 409 on /bookings/dates each load","hint":"components/bookings/book-sheet.tsx; app/api/v1/bookings.py dates","issue":"FL-R1-ADM-005,FL-R1-ADM-006","sha":"83862830"}
{"case":"R01-ADM-4","result":"PASS","severity":"minor","viewport":"phone","title":"Free-slot list → sheet → 201; M-04/M-05 pass on re-run, first run clipped the submit by 23 px","hint":"components/ui sheet top inset","issue":"FL-R1-ADM-010","sha":"83862830"}
{"case":"R01-ADM-5","result":"PASS","severity":"minor","viewport":"desktop","title":"'Sizi bekleyen talep yok.' without a hint where requests come from; no spinner","hint":"components/approvals/approvals-view.tsx approvals-empty","issue":"FL-R1-ADM-009","sha":"83862830"}
{"case":"R01-ADM-5","result":"PASS","severity":"minor","viewport":"phone","title":"Empty state M-01 clean","hint":"-","issue":"FL-R1-ADM-009","sha":"83862830"}
{"case":"R01-ADM-6","result":"PASS","severity":"minor","viewport":"desktop","title":"Booking filter shows 1 of the 3 decisions (approvals are another entity); diff readable; CSV downloads without diff","hint":"app/services/audit.py; components/audit/audit-view.tsx","issue":"FL-R1-ADM-008","sha":"83862830"}
{"case":"R01-ADM-6","result":"PASS","severity":"minor","viewport":"phone","title":"Filters as a bottom sheet (M-04), card list (M-07), export works","hint":"-","issue":"FL-R1-ADM-008","sha":"83862830"}
{"case":"R01-ADM-7","result":"FAIL","severity":"major","viewport":"desktop","title":"Approver can book a period that already started: grid says 'boş, Rezerve et', POST → 201; staff gets 409 past","hint":"app/services/bookings.py past guard in approver branch; grid-model.ts slotTone","issue":"FL-R1-ADM-001","sha":"83862830"}
{"case":"R01-ADM-7","result":"PASS","severity":"major","viewport":"phone","title":"Free-slot list hides P1–P3 at 10:55 (inconsistent with desktop and API)","hint":"free-slots-list.tsx has the filter the grid lacks","issue":"FL-R1-ADM-001","sha":"83862830"}
{"case":"R01-ADM-8","result":"PASS","severity":"minor","viewport":"desktop","title":"Slow network: 'Onaylanıyor…' + aria-busy + disabled, second press ignored, one POST, APPROVED; 583 ms long frame under load 13/4 (INCONCLUSIVE timing); request self-seeded","hint":"-","issue":"-","sha":"83862830"}
{"case":"R01-ADM-8","result":"SKIP","severity":"minor","viewport":"phone","title":"Not run on phone (budget; the desktop half covers the double-press guard)","hint":"-","issue":"-","sha":"83862830"}
```
