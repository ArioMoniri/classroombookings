# R01 · naive user (USR, `personel.test`) · round 1 · 2026-12-23

Snapshot: frontend `83862830` (built copy) · backend `6920600e` (live checkout) · stack web :3610 / API :8610 (shared with the ACA and ADM testers) · SMTP sink `scratchpad/mail-base`
Dates: TODAY 2026-12-23 (Wed) · BT = `2027-BAHAR` (id 4) · D1 2027-02-04 · D2 2027-02-08 · D3 2027-02-18 · D4 2027-02-25 · D5 2027-03-04 · D6 2027-03-11
Preconditions seen: `approval_mode=all` (`GET /org/settings`), BT session open, staff account "P. T." TEACHER, language tr. Playwright 1.56.1 library with the installed `chromium_headless_shell-1243` (the `-1194` build is not on this host; `executablePath` set by hand). `touch.mjs` contexts; `assertTouch` before every M-02/M-03/M-05 reading (`controlHmd` 44px on every phone screen).
Host: `uptime` 07:46 load 7.10 (desktop part) · the host rebooted mid-round (stack restored from the round snapshot: data reset, request ids changed) · 11:42–11:52 load 0.3 → 19.8 (phone part). Timing readings (M-14/M-16) not taken: load above the core count the whole time (README §8).
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-1/naive/` — `shots/R01-USR-<n>-*-<vp>.png`, `curl/*.txt`, `logs/*.json|txt`, `scripts/*.mjs` (`s1-desktop`, `s2-desktop`, `s5-desktop`, `s6-prefs`, `phone`, `phone2`).
Hand-over: `round-1/handover.jsonl` — the staff request for R01-ADM-2 is on **A 101 · D1 · P5** (A 202 is not bookable by this persona, FL-R1-NAI-002); after the reboot its approval id is 3 (booking id 3).

## BLUF

**7 cases × 2 viewports: 6 PASS · 7 FAIL · 0 BLOCKED · 1 SKIP** (USR-7 is phone-only; its phone run is SKIP: no "Ay" view exists). 8 findings: 0 blocker · 2 major · 5 minor · 1 trivial.

What a confused staff member actually experiences on this build:
- Logs in, lands on **Rezervasyonlar** for today, in Turkish, no console error; desktop gets a welcome dialog with four big cards, the phone gets the free-slot list straight away. Fine.
- Taps a free cell, types the note, presses the big blue **"Talep et"** — and nothing is sent. The button quietly turns into **"Yine de rezerve et"** because the Bahar week has no published timetable. Only a second press sends the request, and that second press promises "rezerve" although it is a request (FL-R1-NAI-001). On the phone the same.
- Cannot use **A 202** at all: the row is a line of lock icons, the reason is a hover tooltip on desktop and nothing on the phone (the room is simply missing from the free-slot list) (FL-R1-NAI-002).
- Double submit is handled: the second tab gets "Bu talep zaten var ve onay bekliyor. Talebi aç" (409), exactly one request in Rezervasyonlarım, status **Bekliyor**, timeline "Onaycı bekleniyor".
- Hızlı rezervasyon works in 5 taps from `/reserve` (6 from `/bookings`), says **"Talebiniz gönderildi"**, busy label "Talep gönderiliyor…", undo once ("Talebi geri çek" → `withdraw` 200). But the rooms are not in capacity order (PER-F13 reopened, FL-R1-NAI-004).
- Profil › Bildirimler: the switch toggles and saves (API reflects it) but there is **no toast** and on desktop the focus falls to `<body>` (FL-R1-NAI-005).

## Step table

| Flow | Step | Persona | Viewport | Result | Evidence | Issue |
|---|---|---|---|---|---|---|
| R01 | USR-1 | staff | desktop | PASS | `shots/R01-USR-1-landing-desktop.png`, `logs/usr1-desktop-*.json` | welcome dialog over the grid ("SmartSched'e hoş geldiniz, P.", "Sonra" dismisses); 255 available cells; 0 console errors; EN scan clean |
| R01 | USR-1 | staff | phone | PASS | `shots/R01-USR-1-landing-phone.png`, `logs/phone-results.json` | lands on `/bookings`, free-slot list (`free-slots`), no welcome dialog on the phone (desktop had one; INCONCLUSIVE whether by design) |
| R01 | M-01@/bookings | staff | phone | PASS | `logs/phone-results.json` | sw 390 = cw 390 |
| R01 | M-02@/bookings | staff | phone | PASS | `logs/phone-results.json` | only the 1×1 skip link below 44 px; cells 64×44; toolbar buttons 44×44 |
| R01 | M-03@/bookings | staff | phone | PASS | – | no text under 11 px; note textarea 16 px |
| R01 | M-08@/bookings | staff | phone | PASS | `shots/R01-USR-1-landing-phone.png` | slot list "305 boş ders saati 17 derslikte · her talep önce onaya gider" |
| R01 | M-09@/bookings | staff | phone | PASS | `logs/phone-results.json` | tab bar: Rezerve et · Takvim · Benim · Talepler · Diğer, 58×48 each, labelled |
| R01 | USR-2 | staff | desktop | FAIL | `shots/R01-USR-2-grid-D1-desktop.png`, `shots/R01-USR-2-sheet-desktop.png`, `shots/R01-USR-2-after-first-press-desktop.png`, `shots/R01-USR-2-after-submit-desktop.png`, `logs/usr2-4-desktop-out.json` | A 202 not bookable (FL-R1-NAI-002) → run on A 101 D1 P5: sheet "Bu derslik onay gerektirir", button "Talep et"; first press → "Yine de rezerve et", no POST (FL-R1-NAI-001); second press → 202, toast "A 101 için talebiniz gönderildi. Onaycı karar verince size bildirilecek.", cell "Talep bekliyor · Siz · Bölüm toplantısı"; focus on the sheet container, not body; `aria-busy=true` but the label stays "Yine de rezerve et" (no gerund) |
| R01 | USR-2 | staff | phone | FAIL | `shots/R01-USR-2-sheet-phone.png`, `shots/R01-USR-2-after-first-press-phone.png`, `shots/R01-USR-2-after-submit-phone.png` | same two-press path (FL-R1-NAI-001); busy "Gönderiliyor…" + `aria-busy`; 202; focus → `free-title`; A 202 absent from the free-slot list |
| R01 | M-04@book-sheet | staff | phone | PASS | `shots/R01-USR-2-sheet-phone.png` | bottom sheet 390 wide, top 48, height 796 |
| R01 | M-05@book-sheet | staff | phone | PASS | `logs/phone-results.json` | `book-submit` y 788, 44 px, bottom 40 %, stays there after the "Yine de" swap |
| R01 | M-12@book-sheet | staff | phone | PASS | `shots/R01-USR-2-M12-keyboard-phone.png`, `logs/phone2-results.json` | note top 228 / bottom 292 in a 508 px viewport, uncovered; submit at y 452; meta `interactive-widget=resizes-content` |
| R01 | USR-3 | staff | desktop | PASS | `shots/R01-USR-3-same-cell-desktop.png`, `shots/R01-USR-3-stale-tab-duplicate-desktop.png` | same cell → detail sheet `booking-sheet` with `booking-pending` "Onay bekliyor" + "Talebi Rezervasyonlarım'da görün"; stale tab, two fast presses → one 409, "Bu talep zaten var ve onay bekliyor. Talebi aç" (`book-duplicate-link` → `/my-bookings?request=1`), no success toast; one request in `/approvals/mine` |
| R01 | USR-3 | staff | phone | PASS | `shots/R01-USR-3-same-cell-phone.png`, `curl/R01-USR-3-approvals-mine.txt` | locator drift: in the free-slot lens the pending slot reads "talebiniz bekliyor, talebi aç" and tapping it opens `/my-bookings` with the request expanded (no `booking-sheet`); exactly one request (id 3) |
| R01 | M-02@duplicate link | staff | phone | PASS | `shots/R01-USR-4-my-bookings-phone.png` | the "Talebi geri çek" capsule in the expanded card is full width × 44 |
| R01 | USR-4 | staff | desktop | PASS | `shots/R01-USR-4-my-bookings-desktop.png`, `logs/usr4-desktop-body.txt` | "Taleplerim · 1 bekliyor", one row "A 101 · Bekliyor · Per 4 Şub · P5 (11:50–12:30)"; expanded: "P. T. talep etti", "Onaycı bekleniyor", "Onaycılar: Administrator" (FL-R1-NAI-008) |
| R01 | USR-4 | staff | phone | PASS | `shots/R01-USR-4-my-bookings-phone.png` | tab "Benim" → `/my-bookings`; one card; no second row (T-R1-13 n/a for one period) |
| R01 | M-01/02/03/07@/my-bookings | staff | phone | PASS | `logs/phone-results.json` | no overflow; cards not tables; no small targets or text |
| R01 | USR-5 | staff | desktop | FAIL | `shots/R01-USR-5-reserve-landing-desktop.png`, `shots/R01-USR-5-reserve-filled-desktop.png`, `shots/R01-USR-5-receipt-desktop.png`, `shots/R01-USR-5-after-undo-desktop.png`, `curl/R01-USR-5-approvals-mine-after-undo-desktop.txt` | 6 clicks from `/bookings` (Hızlı rezervasyon, Yarın, P7, 20+ kişi, room, Rezerve et); rooms carry a "Talep" badge; busy "Talep gönderiliyor…" + `aria-busy`; 202; receipt "Talebiniz gönderildi · A 204 · Yarın P7 · 13:30–14:10"; focus on `qr-receipt-title`; undo → `withdraw` 200, WITHDRAWN; **rooms not in capacity order** (FL-R1-NAI-004); two undo controls at once (receipt + toast, FL-R1-NAI-007) |
| R01 | USR-5 | staff | phone | FAIL | `shots/R01-USR-5-reserve-filled-phone.png`, `shots/R01-USR-5-receipt-phone.png`, `shots/R01-USR-5-after-undo-phone.png` | 6 taps from the tab bar; `qr-approval` "Bu derslik onay gerektirir. Talebiniz onaylanınca rezervasyon kesinleşir."; receipt C 201, undo 151×44 works once, then gone; order 126 · 60 · 80 · 72… (FL-R1-NAI-004) |
| R01 | M-02@/reserve feature chips | staff | phone | PASS | `logs/phone-results.json` | `qr-feature-1/2` 162×44 and 152×44 (PER-F15 verified) |
| R01 | M-05@/reserve | staff | phone | PASS | `logs/phone-results.json` | `qr-submit` fixed, y 696, 48 px |
| R01 | M-01/03/09@/reserve | staff | phone | PASS | – | no overflow, no small text, tab bar labelled |
| R01 | USR-6 | staff | desktop | FAIL | `shots/R01-USR-6-profile-desktop.png`, `shots/R01-USR-6-after-save-desktop.png`, `curl/R01-USR-6-prefs-after-desktop.txt` | "Bildirimler" is a per-event grid (19 events × Uygulama içi / E-posta, 38×22 switches); switched "Talebim onaylandı: E-posta" off, in-app on; "Kaydet" → `PUT /auth/profile` 200, `GET /me/notification-preferences` shows `approval.approved email:false`; survives reload; **no toast, focus on `<body>`, no busy label** (FL-R1-NAI-005) |
| R01 | USR-6 | staff | phone | FAIL | `shots/R01-USR-6-after-save-phone.png`, `curl/R01-USR-6-prefs-after-phone.txt`, `logs/phone2-results.json` | saved (API `email:false`), focus stays on `profile-save`; no toast (FL-R1-NAI-005) |
| R01 | M-05@/profile | staff | phone | PASS | `logs/usr6-phone-out.json` | `profile-save` sticky bar, y 704, 44 px |
| R01 | M-10@/profile | staff | phone | PASS | `logs/phone2-results.json` | form grids 326 px one column |
| R01 | USR-7 | staff | desktop | SKIP | – | phone-only case |
| R01 | USR-7 | staff | phone | SKIP | `shots/R01-USR-7-lens-menu-open-phone.png`, `shots/R01-USR-7-after-Gn-phone.png` | there is no lens menu and no "Ay" view on the phone: "Filtreler" opens the sheet "Görünüm ve filtreler" (Çizelge/Boş saatler · Güne göre/Salona göre · Gün/Hafta + three selects + Takvim eşitleme/Yazdır + "Göster"); a pick keeps the sheet open until "Göster" (RF-M #5: the menu it described no longer exists, re-check moot); M-01 ok after "Gün" (FL-R1-NAI-006) |
| R01 | M-01/M-11@/bookings filters | staff | phone | PASS | `logs/phone-results.json` | no overflow; the sheet needs no hover |
| R01 | §4.7 console | staff | both | FAIL | `logs/usr2-4-desktop-http.json`, `logs/phone-http.json`, `curl/R01-USR-2-dates-409.txt` | `GET /bookings/dates?term_id=4` → 409 on every `/bookings?date=D1` load (FL-R1-NAI-003) |

## Issues

### FL-R1-NAI-001 (major) "Talep et" needs two presses and the second press is labelled "Yine de rezerve et"
- Step: R01-USR-2 · persona staff · viewport desktop, phone
- Expected: one press of `book-submit` sends the request (202) and the toast "… talebiniz gönderildi" appears; if a warning needs confirming, the button must say so before the first press and keep the "talep" wording.
- Actual: the sheet shows the warning "Bu hafta ders programı yayımlanmamış" (no published timetable in BT). The first press makes no request; the button silently changes to "Yine de rezerve et" and a line "Yine de rezerve etmek istiyorsanız 'Yine de rezerve et' düğmesine bir kez daha basın." appears below the fold. The naive user reads "nothing happened". The second press sends a *request* (202) under a *reserve* label. During the wait the label stays "Yine de rezerve et" with `aria-busy=true` on desktop (no gerund); on the phone it reads "Gönderiliyor…".
- Evidence: `shots/R01-USR-2-after-first-press-desktop.png`, `shots/R01-USR-2-after-first-press-phone.png`, `logs/usr2-4-desktop-out.json` (`afterFirstPress`, `posts`)
- Seen before as: – (new; the warning itself is the "unpublished week" guard)
- File hints: `smartsched/frontend/src/components/bookings/book-sheet.tsx` (the "Yine de" confirm state), `messages/tr.json` (`reserve.book.*` / `wave1.book.*` confirm strings)

### FL-R1-NAI-002 (major) A 202 (A 201, A 203) cannot be booked by the staff persona and the reason is hover-only / invisible
- Step: R01-USR-2 · persona staff · viewport desktop, phone
- Expected: the case-bank series room A 202 is bookable by staff; if a room is reserved to a faculty the cell/row says so visibly and offers an alternative.
- Actual: `restricted_room_ids` blocks every room with an `owner_faculty_id` (A 202 carries tag `TIP`) for a user without a faculty (`personel.test` has `department_id: null`). Desktop: the three rows are lock icons; the reason "Bu salonu rezerve etme izniniz yok" is only in the `aria-label`/tooltip (M-11). Phone: the rooms are simply missing from the free-slot list. The round's hand-over (ADM-2 approves "A 202 D1 P5") cannot be produced by this persona; the request was made on A 101 instead.
- Evidence: `shots/R01-USR-2-grid-D1-desktop.png`, `curl/grid-D1-staff.json` (slots `reason:"permissions"` for rooms 10, 11, 12)
- Seen before as: owner report item 2 (faculty rooms), case bank §0.4 names A 202 as "series room, A block"
- File hints: `smartsched/backend/app/services/room_faculty.py::restricted_room_ids`, `app/services/bookings.py` (reason `permissions`), `frontend/src/components/bookings/booking-grid.tsx`; seed/case bank: give `personel.test` a faculty or pick a non-faculty room

### FL-R1-NAI-003 (minor) `GET /bookings/dates?term_id=4` answers 409 on every D1 page load
- Step: R01-USR-2 · persona staff · viewport desktop, phone
- Expected: no request ≥ 400 and no console error on `/bookings?date=2027-02-04`.
- Actual: the page asks `/bookings/dates?term_id=4` without a date and gets 409 `{"code":"calendar","message":"23.12.2026 is outside term 2027-BAHAR (01.02.2027-14.05.2027)"}`; Chromium logs "Failed to load resource: 409". The grid still renders.
- Evidence: `curl/R01-USR-2-dates-409.txt`, `logs/usr2-4-desktop-console.json`, `logs/phone-http.json`
- Seen before as: – (new)
- File hints: `frontend/src/components/bookings/bookings-view.tsx` (`dates` query with `term` but without `date`), `backend/app/api/v1/bookings.py` dates endpoint

### FL-R1-NAI-004 (minor) Quick reservation rooms are not offered in capacity order (PER-F13 reopened)
- Step: R01-USR-5 · persona staff · viewport desktop, phone
- Expected: rooms ordered by capacity (PER-F13).
- Actual: desktop for "Yarın · P7 · 20+ kişi": A 204 156 · C 201 126 · A 207 120 · A 105 60 · B 207 60 · A 102 96 · A 205 94 · A 206 92; phone: 126 · 60 · 80 · 72 · 72 …
- Evidence: `shots/R01-USR-5-receipt-desktop.png`, `shots/R01-USR-5-reserve-filled-phone.png`, `logs/usr5-6-desktop-out.json`
- Seen before as: PER-F13 (reopened)
- File hints: `frontend/src/components/quick-reserve/quick-reserve-view.tsx` (room list ordering), `backend/app/api/v1/find_room.py`

### FL-R1-NAI-005 (minor) Notification preferences save without a toast; desktop focus lands on `<body>`
- Step: R01-USR-6 · persona staff · viewport desktop, phone
- Expected: toast "Kaydedildi", busy label on "Kaydet", focus on the save button or a heading.
- Actual: `PUT /auth/profile` 200 and the API reflects the change, but no toast text appears (the status regions stay empty), "Kaydet" shows no gerund/`aria-busy`, and on desktop `document.activeElement` is `BODY` afterwards (phone: stays on `profile-save`). The user cannot tell whether the save happened.
- Evidence: `shots/R01-USR-6-after-save-desktop.png`, `shots/R01-USR-6-after-save-phone.png`, `curl/R01-USR-6-prefs-after-desktop.txt`, `logs/usr6-desktop-out.json`
- Seen before as: – (new)
- File hints: `frontend/src/components/admin/profile-view.tsx` (`profile-save`, save mutation), `components/notifications/preferences-panel.tsx`

### FL-R1-NAI-006 (minor, ux) Phone "Görünüm ve filtreler" sheet: no month view, nine controls, picks do not apply until "Göster"
- Step: R01-USR-7 · persona staff · viewport phone
- Expected: a lens menu with "Ay"/"Gün" that closes on each pick; month view readable.
- Actual: no lens menu on the phone; "Filtreler" opens a sheet with three segmented rows (Çizelge/Boş saatler, Güne göre/Salona göre, Gün/Hafta), three selects (Salon grupları, Dönem, Bölüm with ~100 options) and two actions, closed by "Göster". No "Ay". The naive user does not know a pick is pending until "Göster".
- Evidence: `shots/R01-USR-7-lens-menu-open-phone.png`, `shots/R01-USR-7-after-Gn-phone.png`
- Seen before as: RF-M #5 (the described menu no longer exists)
- File hints: `frontend/src/components/bookings/bookings-view.tsx` (`filters-sheet`)

### FL-R1-NAI-007 (minor, ux) Book sheet friction for a first-time user
- Step: R01-USR-2, R01-USR-5 · persona staff · viewport desktop, phone
- Expected: the sheet opens with focus on the heading or the note; the primary action is one step away; one undo control.
- Actual: focus lands on the P1 chip (desktop); 18 period chips sit between the title and the note (phone: the note is below the fold, the approval notice below that); after a quick reservation there are two "Talebi geri çek" buttons at once (receipt card and toast). The desktop checklist "Başlarken 0 / 5" and the welcome dialog add a third layer of guidance on the first screen.
- Evidence: `shots/R01-USR-2-sheet-phone.png`, `shots/R01-USR-5-receipt-desktop.png`, `logs/usr2-4-desktop-out.json` (`active after open`)
- Seen before as: – (new)
- File hints: `frontend/src/components/bookings/book-sheet.tsx`, `components/quick-reserve/quick-reserve-view.tsx`

### FL-R1-NAI-008 (trivial) "Administrator" shown as the approver name in TR
- Step: R01-USR-4 · persona staff · viewport desktop, phone
- Expected: no English word on the screen in TR mode.
- Actual: the timeline line "Onaycılar: Administrator · son: Per 4 Şub 14:50" uses the admin account's display name.
- Evidence: `shots/R01-USR-4-my-bookings-phone.png`
- Seen before as: – (new; seed name of the admin account)
- File hints: `scripts/record/stack.sh` seed (admin display name) or `backend/app/services/bookings_perms.py` ROLE_DEFAULTS "Administrator"

## Not run / notes
- M-14/M-16 timing: not taken (load 7–20 on 4 cores).
- The desktop part ran before the host reboot; its request (approval id 1) was lost with the snapshot restore and recreated on the phone (approval id 3, booking id 3). Both are on A 101 · D1 · P5.
- USR-3 "two taps on the button": done on the stale desktop tab (one 409, no second POST) and on the phone sheet (one 202, no second POST).

```jsonl
{"case":"R01-USR-1","result":"PASS","severity":null,"viewport":"desktop","title":"lands on /bookings in TR, welcome dialog, no console error","hint":"","sha":"6920600e"}
{"case":"R01-USR-1","result":"PASS","severity":null,"viewport":"phone","title":"lands on the free-slot list; tab bar labelled; M-01/02/03/08/09 pass","hint":"","sha":"6920600e"}
{"case":"R01-USR-2","result":"FAIL","severity":"major","viewport":"desktop","title":"first press of Talep et sends nothing; second press labelled 'Yine de rezerve et'; A 202 faculty-blocked, hover-only reason","hint":"FL-R1-NAI-001, FL-R1-NAI-002; book-sheet.tsx, room_faculty.py","sha":"6920600e"}
{"case":"R01-USR-2","result":"FAIL","severity":"major","viewport":"phone","title":"same two-press path on the phone; A 202 absent from the slot list; M-04/05/12 pass","hint":"FL-R1-NAI-001, FL-R1-NAI-002","sha":"6920600e"}
{"case":"R01-USR-3","result":"PASS","severity":null,"viewport":"desktop","title":"duplicate refused: 409 + book-duplicate-link; one request in my bookings","hint":"","sha":"6920600e"}
{"case":"R01-USR-3","result":"PASS","severity":"trivial","viewport":"phone","title":"pending slot deep-links to /my-bookings instead of a detail sheet (locator drift)","hint":"free-slots-list.tsx","sha":"6920600e"}
{"case":"R01-USR-4","result":"PASS","severity":"trivial","viewport":"desktop","title":"one row Bekliyor with timeline; 'Administrator' English leak","hint":"FL-R1-NAI-008","sha":"6920600e"}
{"case":"R01-USR-4","result":"PASS","severity":null,"viewport":"phone","title":"card list, one request, M-01/02/03/07 pass","hint":"","sha":"6920600e"}
{"case":"R01-USR-5","result":"FAIL","severity":"minor","viewport":"desktop","title":"quick reservation 202 receipt + undo ok; rooms not in capacity order (PER-F13 reopened); two undo controls","hint":"FL-R1-NAI-004, FL-R1-NAI-007; quick-reserve-view.tsx","sha":"6920600e"}
{"case":"R01-USR-5","result":"FAIL","severity":"minor","viewport":"phone","title":"6 taps, qr-approval text, chips 44 px, submit fixed; rooms not in capacity order","hint":"FL-R1-NAI-004","sha":"6920600e"}
{"case":"R01-USR-6","result":"FAIL","severity":"minor","viewport":"desktop","title":"preferences saved in the API but no toast, no busy label, focus on body","hint":"FL-R1-NAI-005; profile-view.tsx","sha":"6920600e"}
{"case":"R01-USR-6","result":"FAIL","severity":"minor","viewport":"phone","title":"saved, focus on profile-save, no toast; M-05/M-10 pass","hint":"FL-R1-NAI-005","sha":"6920600e"}
{"case":"R01-USR-7","result":"SKIP","severity":null,"viewport":"desktop","title":"phone-only case","hint":"","sha":"6920600e"}
{"case":"R01-USR-7","result":"SKIP","severity":"minor","viewport":"phone","title":"no lens menu / no 'Ay' view; filters sheet with nine controls applies on 'Göster' only","hint":"FL-R1-NAI-006; bookings-view.tsx","sha":"6920600e"}
{"case":"R01-§4.7","result":"FAIL","severity":"minor","viewport":"both","title":"GET /bookings/dates?term_id=4 → 409 'outside term' on every D1 load (console error)","hint":"FL-R1-NAI-003; bookings-view.tsx dates query","sha":"6920600e"}
```
