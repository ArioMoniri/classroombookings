# R04 · naive user (USR, `personel.test`) · round 4 · 2026-12-24 · TR, tablet on cases 1–4

Snapshot: stack `0343387c` (frontend built copy and live backend; round-2 fix PRs 50–53, PR 77) · web :3610 / API :8610 shared with the ACA and ADM testers · SMTP sink `scratchpad/mail-r4`
Dates: TODAY 2026-12-24 (stack clock; the desktop run started 2026-12-23 23:30 before the host reboot) · BT = `2027-BAHAR` (id 4) · D1 2027-02-04 · D2 2027-02-08 · BT holiday Fri 2027-04-23 "Ulusal Egemenlik ve Çocuk Bayramı"
Preconditions seen: staff "P. T." TEACHER, language tr, `approval_mode=all` (every cell "Talep et · Onay gerekir"); A 201–A 203 faculty-restricted (lock glyphs, "Rezerve etme izniniz yok"); A 105 used for A 202. Playwright 1.56.1 library + `chromium_headless_shell-1243`; `touch.mjs` contexts, `assertTouch` before every M-02/M-03/M-05 reading (`controlHmd` 44px on every phone and tablet screen).
Host: `uptime` 23:24 load 1.88 (start, 4 cores) · host rebooted mid-round, stack restored from the snapshot (data back at round start) · 08:12 load 3.99 after the restart. M-14/M-16 timings not taken (shared stack).
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-4/naive/` — `shots/R04-*-{desktop,phone,tablet}.png`, `curl/R04-RT32-find-term2.json`, `curl/R04-RT37-find-200{,-ui}.json`, `curl/R04-USR-1-export-api.txt`, `logs/{desk,desk2,phone,tablet}-run.txt`, `logs/*-results.json`, `logs/*-http.json`, `logs/*-console.json`, `scripts/{lib,m,desk,desk2,phone,tablet}.mjs`.
Hand-over: none in this block. Test data left behind: booking 4 PENDING by P. T. (A 105 · P2 · 4 Şub, "Bölüm toplantısı"; booking 7 of the pre-reboot run is gone with the restore).

## BLUF

**7 cases → 16 case rows (6 desktop · 6 phone · 4 tablet): 7 PASS · 9 FAIL · 0 BLOCKED · 0 SKIP · 0 NOT RUN**, plus 13 `M-all` screen rows (12 PASS, 1 FAIL) and 12 re-test rows (9 PASS, 1 FAIL, 2 NOT RUN admin-only). 6 findings: 0 blocker · 3 major · 3 minor. No console error, no pageerror, no React #418, **0 responses ≥ 400** in every run, no English word on any surface.

What the confused staff member meets on this build:
- **"Dışa aktar" does not exist for her** (USR-1, all three viewports): `/my-bookings` has no `export-csv`, and `GET /bookings/export.csv` as her token answers **403 `system.export_bookings`** ("Rezervasyonları dışa aktarma (CSV)" is an admin permission). PER-F22's "own bookings CSV" is not reachable (FL-R4-NAI-001).
- **The holiday is 360 grey cells** (USR-7): 23 Nisan shows every cell as "Tatil: Ulusal Egemenlik ve Çocuk Bayramı", tapping one opens a dead sheet ("Rezerve edilemez") plus the "yayımlanmış ders programı yok" toast; there is no `grid-closed-day`, no "sonraki gün" link on desktop, phone or the free-slot list (FL-R4-NAI-002).
- **"Geçmiş" says "Burada bir şey yok."** and stops (USR-6): no link to the grid; "Yaklaşan" says "Rezervasyonlar sayfasından boş bir saat seçin" without a link either (FL-R4-NAI-003).
- **Bölüm still lists 147 departments** with 15 near-duplicates and "Amelihathane Hizmetleri" (USR-3, PER-F23/U-23 reopened), and picking one does not narrow the rooms: all 17 derslik stay, other bookings turn pale; the pick is remembered and greets her as "Filtreler · 1" on the holiday page later (FL-R4-NAI-004).
- **#37 is not fixed on this build**: 200 kişi → "Bu arama için boş derslik yok." with no "En büyük derslikler" although the payload holds 50 `too_small` rows, A 204 (156) first (FL-R4-NAI-005).
- Good news: the find-room term bug is gone (#32/#33: D1 search → "3 boş oda", `POST /rooms/find` 200 with `term_id: 4`, "Aranıyor…" `aria-busy`, desktop "Ara" 44 px); room links (#35), the lean filters sheet with "Uygula" and "Arama metni" inside (#36), the feature name in the recent chip (#49), "Derslik" tab (#46), Rezervasyonlarım on first paint (#47), the 8-row phone drawer (#48) all hold. Reload mid-sheet books nothing (USR-5). Tablet: sidebar hidden, five-tab bar, every M-all row passes, grid column tags 11 px (F-MB-2 verified).

## Step table

| Flow | Step | Persona | Viewport | Result | Evidence | Issue |
|---|---|---|---|---|---|---|
| R04 | LOGIN / nav | staff | desktop | PASS | `logs/desk-run.txt` (LOGIN) | lands on `/reserve`; nav hrefs `/reserve /bookings /my-bookings /moderation/me /find-room /profile`, no `/import`, no `/onboarding`; `nav-child-my-bookings` visible on first paint (#47) |
| R04 | USR-1 | staff | desktop | FAIL | `shots/R04-USR-1-mybookings-desktop.png`, `curl/R04-USR-1-export-api.txt`, `logs/desk2-run.txt` (USR-1) | after one PENDING request (booking 4): no `export-csv`, no "Dışa aktar"/"İndir" anywhere on `/my-bookings` (buttons: Boş derslik bul, row, 3 tabs); `GET /bookings/export.csv` → **403** `system.export_bookings`, `message_tr` 'Bu işlem için "Rezervasyonları dışa aktarma (CSV)" izni gerekir' | FL-R4-NAI-001 |
| R04 | USR-1 | staff | phone | FAIL | `shots/R04-USR-1-mybookings-phone.png`, `logs/phone-run.txt` (USR-1) | same; M-02 of the export button not measurable (absent) | FL-R4-NAI-001 |
| R04 | USR-1 | staff | tablet | FAIL | `logs/tablet-run.txt` (USR-1) | same (`exportFound: 0`) | FL-R4-NAI-001 |
| R04 | USR-2 | staff | desktop | PASS | `shots/R04-USR-2-import-desktop.png`, `shots/R04-USR-2-onboarding-desktop.png` | `/import` and `/onboarding` → h1 "Bu sayfaya erişiminiz yok", polite, with the shell and a way out; nav never lists them; Back after the refusal stays on `/import` (history, not a loop); 0 responses ≥ 400 |
| R04 | USR-2 | staff | phone | PASS | `shots/R04-USR-2-import-phone.png` | same; M-01/02/03/09 pass on both refusal pages |
| R04 | USR-2 | staff | tablet | PASS | `shots/R04-USR-2-import-tablet.png` | same; `navOffers: false` |
| R04 | USR-3 | staff | desktop | FAIL | `shots/R04-USR-3-dept-desktop.png`, `logs/desk-run.txt` (USR-3) | `department-select` **147** options, 15 near-duplicates ("Ağız ve Diş Sağlığı" ×3 spellings, "… Programı" twins ×9, "Podoloji (İ.Ö.)"/"Podoloji(İ.Ö.)"), misspelt "Amelihathane Hizmetleri"; first pick "Adli Bilimler Tezli Yüksek Lisans" → all 20 A-block rooms stay, legend "…rezervasyonları renkli, diğer rezervasyonlar soluk gösteriliyor. … bu dönemde rezervasyonu ya da dersi yok."; focus → BODY after the pick | FL-R4-NAI-004 (PER-F23 / U-23 reopened) |
| R04 | USR-3 | staff | phone | FAIL | `shots/R04-USR-3-lens-sheet-phone.png`, `shots/R04-USR-3-after-phone.png` | "Filtreler" → sheet y 68–844 (M-04 pass, scrolls inside), Bölüm select at y 653 reachable without scrolling, 16 px, 44 px; "Göster" → "Filtreler · 1", 153 boş ders saati 17 derslikte: nothing narrowed; the pick persists to later visits | FL-R4-NAI-004 |
| R04 | USR-3 | staff | tablet | PASS | `shots/R04-USR-3-dept-tablet.png`, `logs/tablet-run.txt` (USR-3) | filters open as a **side sheet** x 312 w 448 h 1008 (M-04 tablet rule), select 16 px / 44 px; grid scrolls inside (1747 > 720) with a sticky first column (M-07); column tags **11 px** (F-MB-2 verified); M-01/02/03/09 pass; same data issue as desktop, counted once |
| R04 | USR-4 | staff | tablet | PASS | `shots/R04-USR-4-mybookings-tablet.png`, `logs/tablet-run.txt` (USR-4) | `/my-bookings` at 768: sidebar hidden, 5-tab bar 57×48 unclipped; Özetim tiles "Yaklaşan 0 · Bu dönem · 2026-GUZ 0 · Açık talep 1", "Taleplerim 1 bekliyor" row, tabs Yaklaşan/Geçmiş/İptal edilen; no table rendered (no BOOKED row: pinned column not measurable); M-01 768=768, M-02 none < 44, M-03 none < 11 px, M-10 n/a |
| R04 | USR-5 | staff | desktop | PASS | `shots/R04-USR-5-after-reload-desktop.png`, `logs/desk-run.txt` (USR-5) | `/bookings?date=2027-02-08` → cell "A 101, P6, boş" (A 105 P6 not matched by label on this run; A 105 used on phone) → sheet H2 "A 101 · P6", note "Ders tekrarı" typed → reload → 0 dialogs, URL still `?date=2027-02-08`, no stale note, **0 POST**, `/bookings/mine` has nothing on D2 |
| R04 | USR-5 | staff | phone | PASS | `logs/phone-run.txt` (USR-5) | slot "P6 12:40" (A 105 row) → bottom sheet y 275–844 → note → reload → 0 dialogs, same date, 0 POST |
| R04 | USR-6 | staff | desktop | FAIL | `shots/R04-USR-6-past-empty-desktop.png`, `logs/desk2-run.txt` (USR-6) | tab "Geçmiş" (a button, focus stays on it) → "Burada bir şey yok." — a sentence, no table, but **no link** to the grid; only the page-level "Boş derslik bul" link exists | FL-R4-NAI-003 |
| R04 | USR-6 | staff | phone | FAIL | `shots/R04-USR-6-past-empty-phone.png` | same text; M-01 390=390 pass | FL-R4-NAI-003 |
| R04 | USR-7 | staff | desktop | FAIL | `shots/R04-USR-7-desktop.png`, `shots/R04-USR-7-free-desktop.png`, `logs/desk2-run.txt` (USR-7) | `?date=2027-04-23`: subtitle "Bahar 2027 · 12. hafta · Ulusal Egemenlik ve Çocuk Bayramı"; **no `grid-closed-day`, no `grid-closed-day-next`**; 360 cells `data-status=unavailable` "A 101, P1, …, Tatil: Ulusal Egemenlik ve Çocuk Bayramı"; a click opens the sheet "Rezerve edilemez · Tatil: …" plus the unpublished-week toast; `lens=free` shows no slots and no notice | FL-R4-NAI-002 |
| R04 | USR-7 | staff | phone | FAIL | `shots/R04-USR-7-closed-phone.png`, `logs/phone-run.txt` (USR-7) | slot list: "Bu hafta için yayımlanmış ders programı yok…" banner + "Bu gün rezerve edebileceğiniz boş ders saati yok."; no holiday sentence in the list, no next-day link (M-05 target absent); the USR-3 department pick still applied ("Filtreler · 1"); M-01/02/03/09 pass | FL-R4-NAI-002 |
| R04 | M-all@/reserve | staff | phone+tablet | PASS | `logs/phone-run.txt`, `logs/tablet-run.txt` (LOGIN) | 390/768 no sideways scroll, 0 targets < 44, 0 text < 11 px, inputs ≥ 16 px, tab bar 5 × 58×48 unclipped |
| R04 | M-all@/find-room (form, filters sheet, results) | staff | phone | FAIL | `logs/phone-run.txt` (RT-36-33-35 `formM`, `sheetM`, `resM`), `shots/R04-RT36-filters-sheet-phone.png`, `shots/R04-RT33-results-phone.png` | form and sheet pass (M-04 y 248–844, 0 inputs < 16 px); results: `fr-room-link-A103/A105/B207` **37 × 44 px** (M-02 width) | FL-R4-NAI-006 |
| R04 | M-all@/my-bookings | staff | phone+tablet | PASS | `logs/phone-run.txt` (USR-1 `m`), `logs/tablet-run.txt` (USR-4 `m`) | all pass |
| R04 | M-all@/import, @/onboarding | staff | phone+tablet | PASS | `logs/phone-run.txt`, `logs/tablet-run.txt` (USR-2) | refusal pages pass M-01/02/03/09 |
| R04 | M-all@/bookings (+filters sheet, + closed day) | staff | phone+tablet | PASS | `logs/phone-run.txt` (USR-3 `m`, `sheetM`, USR-7 `m`), `logs/tablet-run.txt` (USR-3 `m`) | all pass; tablet filters = side sheet; grid inner scroll with sticky first column |
| R04 | RT #32 | staff | curl | PASS | `curl/R04-RT32-find-term2.json` | `{"term_id":2,"date":"2027-02-04",…,"headcount":42}` → **200**, `term_id: 4`, "36 boş oda · 1/1 tarih açık"; `date 2030-01-01` → 409 `message_tr` "01.01.2030 hiçbir açık dönemin içinde değil (açık dönemler: 2026-GUZ …, 2027-BAHAR …)" + `message_en` |
| R04 | RT #33 | staff | desktop+phone | PASS | `shots/R04-RT33-results-desktop.png`, `shots/R04-RT33-results-phone.png`, `logs/desk-run.txt` (RT-33-32-35-49) | D1 · P7–P8 · 42 · "Bilgisayar laboratuvarı" → "Ara" 328×44 (desktop), "Aranıyor…" `aria-busy=true`, `fr-summary` "3 boş oda · 1/1 tarih açık", A 103 · A 105 · B 207, no `fr-date-error`, **no 409** in the log, focus → `fr-summary`; phone identical, `fr-search` capsule y 714 h 44 fixed (M-05) |
| R04 | RT #35 | staff | desktop+phone | PASS | same rows | `fr-room-link-A105` href `/rooms/5?date=2027-02-04`, name "A 105 sayfasını aç"; phone 44 px tall (37 px wide, see FL-R4-NAI-006) |
| R04 | RT #36 | staff | phone | PASS | `shots/R04-RT36-filters-sheet-phone.png` | "Filtreler" → chip → **"Uygula"** → `fr-p1`/`fr-p2` still 7/8, period mode kept, exactly 1 `POST /rooms/find` per "Ara"; `fr-text` visible inside the sheet (not on the form — the miss sentence not typed) |
| R04 | RT #37 | staff | desktop | FAIL | `shots/R04-RT37-largest-desktop.png`, `curl/R04-RT37-find-200-ui.json`, `logs/desk2-run.txt` (RT-37) | 200 kişi (P7–P8 and the fresh-page 10:10–12:30): `fr-none` = "Bu arama için boş derslik yok." only, `fr-largest` count 0, no "156" on the page; the same query by curl: 50 rows all `too_small`, A 204 156 · C 201 126 · A 207 120 | FL-R4-NAI-005 |
| R04 | RT #39 | staff | desktop+phone | PASS | `logs/desk2-run.txt` (USR-1, RT-39) | tiles "Yaklaşan 0 · Bu dönem · 2026-GUZ 0 · Açık talep 1" agree with the list (1 PENDING under "Taleplerim 1 bekliyor", `/bookings/dashboard` pending 1, upcoming 0); the term is named. **Locator drift**: no `mine-totals`, the tiles are `my-stats` / `my-stat-active|term|open`. The on-behalf line could not be exercised (no admin booking in P. T.'s name on this stack) |
| R04 | RT #46 | staff | phone | PASS | `logs/phone-run.txt` (LOGIN `rt46_tab`) | tab label "Derslik" (7 letters, unclipped, 58×48); the drawer link reads "Boş derslik bul" |
| R04 | RT #47 | staff | desktop | PASS | `logs/desk-run.txt` (LOGIN) | `nav-child-my-bookings` visible on first paint, 0 clicks |
| R04 | RT #48 | staff | phone | PASS | `shots/R04-RT48-drawer-phone.png` | drawer y 246–844: 3 nav rows (Rezervasyonlarım, Profil, Tercihler) + Yardımcıya sor, Turu yeniden başlat, Yenilikler, dil (Türkçe/English), Tema, Çıkış yap = 8 rows; none of the 5 tab routes repeated |
| R04 | RT #49 | staff | desktop | PASS | `logs/desk-run.txt` (RT-33-32-35-49 `recentFirst`) | first chip "04.02.2027 · P7–P8 · 42 kişi · Bilgisayar laboratuvarı" |
| R04 | RT #22, #20 | – | – | NOT RUN | – | admin screens (Organizasyon save, approvals inbox) |
| R04 | §4.7 console / http | staff | all | PASS | `logs/*-console.json`, `logs/*-http.json` | no pageerror, no console error, 0 responses ≥ 400 in every run; focus after the booking press → `book-submit` "Talep gönderiliyor…"; after the department pick → BODY (minor, noted) |

## Issues

### FL-R4-NAI-001 (major) A staff member cannot export her own bookings: no "Dışa aktar", API 403
- Step: R04-USR-1 · persona staff · viewport desktop, phone, tablet
- Expected (case bank, PER-F22): `/my-bookings` offers "Dışa aktar" / `export-csv`; the CSV has Turkish headers, a UTF-8 BOM, one row per booking.
- Actual: `ExportCard` renders only with `caps.exportBookings`; the staff role has no `system.export_bookings`, so the page has no export control at all, and `GET /api/v1/bookings/export.csv` → **403** `{"code":"forbidden","permission":"system.export_bookings","message_tr":"Bu işlem için \"Rezervasyonları dışa aktarma (CSV)\" izni gerekir"}`. The permission is the admin-wide "all bookings" export; an "own bookings" export does not exist.
- Evidence: `curl/R04-USR-1-export-api.txt`, `shots/R04-USR-1-mybookings-desktop.png`, `logs/desk2-run.txt` (USR-1 `api`, `tids`)
- Seen before as: PER-F22 (own export) — the case bank treats it as built
- File hints: `smartsched/backend/app/api/v1/bookings.py:785` (`/export.csv` requires `system.export_bookings`; an own-scope export for `book_single.create` holders, or scope the endpoint to `user_id = me` without the permission), `smartsched/backend/app/services/bookings_perms.py:24,98,205`, `smartsched/frontend/src/components/bookings/my-bookings-view.tsx:203` (`caps.exportBookings ? <ExportCard />`), `:328`

### FL-R4-NAI-002 (major) A holiday renders 360 dead "Tatil" cells instead of the closed-day notice; no "sonraki gün"
- Step: R04-USR-7 · persona staff · viewport desktop, phone
- Expected: `grid-closed-day` with the holiday's name and a `grid-closed-day-next` "sonraki gün" link; nothing bookable; on the phone the next link in the bottom 40 %.
- Actual: the day grid draws every room × period as `unavailable` "Tatil: Ulusal Egemenlik ve Çocuk Bayramı"; a click opens a sheet "Rezerve edilemez · Tatil: …" and fires the unpublished-week toast; the free-slot list (phone default, `lens=free`) shows only "Bu gün rezerve edebileceğiniz boş ders saati yok." under the unpublished banner, without the holiday name or a next-day link. `isClosedDay(g)` is `g.periods.length === 0`, but the grid API returns the 18 periods for a holiday (cells carry the reason), so the notice never shows.
- Evidence: `shots/R04-USR-7-desktop.png`, `shots/R04-USR-7-free-desktop.png`, `shots/R04-USR-7-closed-phone.png`, `logs/desk2-run.txt` (USR-7 `statuses`, `clickedCell`), `logs/phone-run.txt` (USR-7 `main`, `m05.found false`)
- Seen before as: – (new); `closed-day.tsx` exists since the F-01 rounds for a day without periods
- File hints: `smartsched/frontend/src/components/bookings/closed-day.tsx:12` (`isClosedDay`: also true when every cell's reason is `holiday`/closed, or when the grid payload says `closed`/`holiday`), `bookings-view.tsx:715`, the free-slot list empty state (same file, "Bu gün rezerve edebileceğiniz…"); backend `bookings_calendar.py` grid payload (a `holiday` field is already in `/bookings/dates`)

### FL-R4-NAI-003 (minor, ux) The empty "Geçmiş" and "Yaklaşan" states tell the user where to go but give no link
- Step: R04-USR-6 · persona staff · viewport desktop, phone
- Expected: a sentence and a link to the grid, not an empty table.
- Actual: "Geçmiş" → "Burada bir şey yok." (no link, no hint); "Yaklaşan" → "Yaklaşan rezervasyonunuz yok. Rezervasyonlar sayfasından boş bir saat seçin." names the page but is plain text. The only link nearby is the header's "Boş derslik bul". No empty table (good).
- Evidence: `shots/R04-USR-6-past-empty-desktop.png`, `logs/desk2-run.txt` (USR-6 `linksNear`)
- File hints: `smartsched/frontend/src/components/bookings/my-bookings-view.tsx:167` (`crbs.mine.empty` / `emptyUpcoming` → a `<Link href="/bookings">` 44 px on touch), `messages/tr.json:1241-1242`, `en.json`

### FL-R4-NAI-004 (minor, reopened PER-F23 / U-23) Bölüm: 147 departments with 15 near-duplicates and a typo; a pick dims instead of filtering; the pick sticks
- Step: R04-USR-3 · persona staff · viewport desktop, phone, tablet
- Expected (case bank): department rooms only; no duplicated or misspelt departments.
- Actual: 147 options (user has `department_id: null`); near-duplicates "Ağız ve Diş Sağlığı" / "Ağız Ve Diş Sağlığı (iö)" / "Ağız ve Diş Sağlığı(İÖ)", "Ameliyathane Hizmetleri" / "… Programı", "Anestezi" / "Anestezi (İÖ)", "Aşçılık" / "… Programı", "Eczacılık" / "… Programı", "Podoloji (İ.Ö.)" / "Podoloji(İ.Ö.)" (15 pairs), typo "Amelihathane Hizmetleri". Picking "Adli Bilimler Tezli Yüksek Lisans" keeps every room and says "… rezervasyonları renkli, diğer rezervasyonlar soluk gösteriliyor. … bu dönemde rezervasyonu ya da dersi yok." — a highlight lens, not a room filter; it is remembered, so the holiday page later opens with "Filtreler · 1". Focus → BODY after the change.
- Evidence: `logs/desk-run.txt` (USR-3 `nearDups`, `misspelt`, `rooms`), `shots/R04-USR-3-dept-desktop.png`, `shots/R04-USR-3-after-phone.png`, `logs/phone-run.txt` (USR-7 `main`)
- Seen before as: PER-F23 / U-23 (duplicates), FL-R3-NAI-004 (147 options for a user without a department)
- File hints: importer department normalisation (`smartsched/backend/app/services/import*/departments`), `smartsched/frontend/src/components/bookings/department-lens.tsx:90` (hide for `department_id: null` or default to "Tüm bölümler" and do not persist), legend wording ("rooms" vs "bookings")

### FL-R4-NAI-005 (major) #37 not fixed on this build: 200 kişi shows no "En büyük derslikler"
- Step: RT #37 (R02-USR-3 acceptance) · persona staff · viewport desktop
- Expected: `fr-none` lists the 3 largest `too_small` rooms (A 204 156 · C 201 126 · A 207 120) with the split hint "200 kişi için tek derslik yok…".
- Actual: `fr-none` = "Bu arama için boş derslik yok." only; `fr-largest` absent; `POST /rooms/find` 200 with 50 `results` all `status: "too_small"` (`curl/R04-RT37-find-200-ui.json`, the UI's own query echo). Reproduced twice (P7–P8 and 10:10–12:30), once before and once after the stack restore. The source at `0343387c` has `largest = result && !free.length && headcount > 0 ? largestTooSmall(results) : []` and renders `fr-largest` at `:535-540`, so either the built copy predates it or `result` is cleared before `fr-none` renders.
- Evidence: `shots/R04-RT37-largest-desktop.png`, `logs/desk2-run.txt` (RT-37 `largestCount 0`, `has156 false`), `curl/R04-RT37-find-200-ui.json`
- File hints: `smartsched/frontend/src/components/findroom/find-room-view.tsx:209-217`, `:535-540`; `find-room-model.ts:303` (`largestTooSmall`); check the stack's built bundle contains `wave1.find.largest`

### FL-R4-NAI-006 (minor) Find-room result links are 37 px wide on the phone (M-02)
- Step: M-all@/find-room results · persona staff · viewport phone
- Expected: `fr-room-link-*` ≥ 44 × 44 on touch (#35 acceptance).
- Actual: `fr-room-link-A103/A105/B207` 37–38 × 44 px; the hit-area probe (±22 px) fails on the sides. Desktop 20 px tall (fine pointer, ok).
- Evidence: `logs/phone-run.txt` (RT-36-33-35 `links`, `resM.m02.bad`), `shots/R04-RT33-results-phone.png`
- File hints: `smartsched/frontend/src/components/findroom/find-room-view.tsx` `ResultRow` link (`pointer-coarse:min-w-11` / padding)

## Not run / notes
- RT #22 and #20 are admin screens: NOT RUN in this lane. RT #39's on-behalf line needs an admin booking in P. T.'s name (none on this stack).
- USR-4's "pinned first column" could not be measured: no BOOKED row exists for the persona (only a PENDING request, which lives under "Taleplerim").
- Host reboot mid-round: the desktop run of USR-1/5/6/7 and RT-37 was repeated after the restore (`desk2`); the phone and tablet runs are post-restore. Booking id differs (7 → 4).
- Friction for the enhancement list (`minor`, `ux`): the booking sheet still raises the same "yayımlanmış ders programı yok" sentence three times per tap (FL-R3-NAI-003 unchanged); a Bölüm select of 147 entries for a user without a department, in the toolbar and again in the phone sheet; the holiday page keeps the previous visit's department filter; "Geçmiş"/"Yaklaşan" empty states without a link; a dead "Rezerve edilemez" sheet on holiday cells where a one-line notice would do; focus falls to BODY after the department change.

```jsonl
{"case":"R04-USR-1","result":"FAIL","severity":"major","viewport":"desktop","title":"no export-csv for staff; GET /bookings/export.csv 403 system.export_bookings","hint":"FL-R4-NAI-001; backend bookings.py:785, bookings_perms.py, my-bookings-view.tsx:203","sha":"0343387c"}
{"case":"R04-USR-1","result":"FAIL","severity":"major","viewport":"phone","title":"same; M-02 export not measurable","hint":"FL-R4-NAI-001","sha":"0343387c"}
{"case":"R04-USR-1","result":"FAIL","severity":"major","viewport":"tablet","title":"same","hint":"FL-R4-NAI-001","sha":"0343387c"}
{"case":"R04-USR-2","result":"PASS","severity":null,"viewport":"desktop","title":"/import and /onboarding → polite 'Bu sayfaya erişiminiz yok'; nav never offers them; 0 ≥400","hint":"","sha":"0343387c"}
{"case":"R04-USR-2","result":"PASS","severity":null,"viewport":"phone","title":"same; M-01/02/03/09 pass","hint":"","sha":"0343387c"}
{"case":"R04-USR-2","result":"PASS","severity":null,"viewport":"tablet","title":"same","hint":"","sha":"0343387c"}
{"case":"R04-USR-3","result":"FAIL","severity":"minor","viewport":"desktop","title":"147 departments, 15 near-dups, 'Amelihathane'; pick dims bookings, rooms not narrowed; focus → BODY","hint":"FL-R4-NAI-004 (PER-F23/U-23 reopened); department-lens.tsx:90, importer normalisation","sha":"0343387c"}
{"case":"R04-USR-3","result":"FAIL","severity":"minor","viewport":"phone","title":"filters sheet M-04 pass, Bölüm at y653 16px/44px; same data issue; pick remembered as 'Filtreler · 1'","hint":"FL-R4-NAI-004","sha":"0343387c"}
{"case":"R04-USR-3","result":"PASS","severity":null,"viewport":"tablet","title":"side sheet 448 px (M-04 tablet), grid inner scroll + sticky first column, column tags 11 px (F-MB-2 verified), M-all pass","hint":"","sha":"0343387c"}
{"case":"R04-USR-4","result":"PASS","severity":null,"viewport":"tablet","title":"/my-bookings at 768: sidebar hidden, 5-tab bar, tiles + request row; M-01/02/03/09 pass; no BOOKED row so pinned column n/a","hint":"","sha":"0343387c"}
{"case":"R04-USR-5","result":"PASS","severity":null,"viewport":"desktop","title":"sheet + note → reload: 0 dialogs, same date, 0 POST, nothing on D2","hint":"","sha":"0343387c"}
{"case":"R04-USR-5","result":"PASS","severity":null,"viewport":"phone","title":"same (bottom sheet y275–844)","hint":"","sha":"0343387c"}
{"case":"R04-USR-6","result":"FAIL","severity":"minor","viewport":"desktop","title":"'Geçmiş' → 'Burada bir şey yok.' without a link to the grid; no empty table","hint":"FL-R4-NAI-003; my-bookings-view.tsx:167, tr.json crbs.mine.empty","sha":"0343387c"}
{"case":"R04-USR-6","result":"FAIL","severity":"minor","viewport":"phone","title":"same; M-01 pass","hint":"FL-R4-NAI-003","sha":"0343387c"}
{"case":"R04-USR-7","result":"FAIL","severity":"major","viewport":"desktop","title":"holiday: 360 'Tatil' cells, dead sheet on click, no grid-closed-day / next link; free lens empty","hint":"FL-R4-NAI-002; closed-day.tsx:12 isClosedDay, bookings-view.tsx:715","sha":"0343387c"}
{"case":"R04-USR-7","result":"FAIL","severity":"major","viewport":"phone","title":"slot list: 'Bu gün rezerve edebileceğiniz boş ders saati yok.' + unpublished banner; no holiday name, no next link (M-05 absent)","hint":"FL-R4-NAI-002","sha":"0343387c"}
{"case":"R04-M-all@/reserve","result":"PASS","severity":null,"viewport":"phone+tablet","title":"M-01/02/03/09 pass","hint":"","sha":"0343387c"}
{"case":"R04-M-all@/find-room","result":"FAIL","severity":"minor","viewport":"phone","title":"form and filters sheet pass; result room links 37×44 (M-02 width)","hint":"FL-R4-NAI-006; find-room-view.tsx ResultRow link","sha":"0343387c"}
{"case":"R04-M-all@/my-bookings","result":"PASS","severity":null,"viewport":"phone+tablet","title":"M-01/02/03/09 pass","hint":"","sha":"0343387c"}
{"case":"R04-M-all@/import+/onboarding","result":"PASS","severity":null,"viewport":"phone+tablet","title":"refusal pages pass","hint":"","sha":"0343387c"}
{"case":"R04-M-all@/bookings","result":"PASS","severity":null,"viewport":"phone+tablet","title":"grid/list, filters sheet, closed day: M-01/02/03/04/09 pass","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":32,"result":"PASS","severity":null,"viewport":"curl","title":"term_id 2 + 2027-02-04 → 200 term_id 4, 36 free; 2030 → 409 message_tr with both terms + message_en","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":33,"result":"PASS","severity":null,"viewport":"desktop+phone","title":"D1 search → '3 boş oda', no 409, Aranıyor… aria-busy, Ara 44 px desktop, fr-search capsule M-05 on phone","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":35,"result":"PASS","severity":"minor","viewport":"desktop+phone","title":"fr-room-link-A105 → /rooms/5?date=2027-02-04 'A 105 sayfasını aç'; phone 37×44 (width under 44)","hint":"FL-R4-NAI-006","sha":"0343387c"}
{"case":"R04-RT","issue":36,"result":"PASS","severity":null,"viewport":"phone","title":"'Uygula'; P7/P8 and period mode survive the sheet; 1 POST per Ara; fr-text visible inside the sheet","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":37,"result":"FAIL","severity":"major","viewport":"desktop","title":"200 kişi → fr-none only, no fr-largest although 50 too_small rows (A 204 156) in the payload","hint":"FL-R4-NAI-005; find-room-view.tsx:217,:535","sha":"0343387c"}
{"case":"R04-RT","issue":39,"result":"PASS","severity":"trivial","viewport":"desktop+phone","title":"tiles 'Yaklaşan 0 · Bu dönem · 2026-GUZ 0 · Açık talep 1' match the list; locator drift: my-stats/my-stat-* not mine-totals; on-behalf line not reproducible","hint":"my-stats.tsx testids","sha":"0343387c"}
{"case":"R04-RT","issue":46,"result":"PASS","severity":null,"viewport":"phone","title":"tab 'Derslik' 58×48 unclipped; drawer 'Boş derslik bul'","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":47,"result":"PASS","severity":null,"viewport":"desktop","title":"nav-child-my-bookings visible on first paint","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":48,"result":"PASS","severity":null,"viewport":"phone","title":"drawer 8 rows (3 nav + 5 utility), no tab route repeated","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":49,"result":"PASS","severity":null,"viewport":"desktop","title":"first chip ends with 'Bilgisayar laboratuvarı'","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":22,"result":"NOT RUN","severity":null,"viewport":"-","title":"admin Organizasyon save","hint":"","sha":"0343387c"}
{"case":"R04-RT","issue":20,"result":"NOT RUN","severity":null,"viewport":"-","title":"admin approvals inbox","hint":"","sha":"0343387c"}
{"case":"R04-§4.7","result":"PASS","severity":null,"viewport":"all","title":"no pageerror/console error, 0 responses ≥ 400 in every run, no English words","hint":"","sha":"0343387c"}
```
