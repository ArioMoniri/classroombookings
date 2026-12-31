# R02 · naive user (USR, `personel.test`) · round 2 · 2026-12-23

Snapshot: stack `465f94de` (frontend built copy and live backend; PRs 1–7: hub sidebar, 5-item phone tab bar, booker home `/reserve`, "Tercihler" under the user menu) · web :3610 / API :8610 shared with the ACA and ADM testers · SMTP sink `scratchpad/mail-r2`
Dates: TODAY 2026-12-23 (Wed) · BT = `2027-BAHAR` (id 4) · D1 2027-02-04 · D2 2027-02-08 · D3 2027-02-18 · D4 2027-02-25 · D5 2027-03-04 · D6 2027-03-11
Preconditions seen: `approval_mode=all` the whole hour (`GET /org/settings` as admin; the case bank asks for `rules` on USR-1…5 but the stack is shared and was not switched; USR-4 is judged against `all`), staff account "P. T." TEACHER with `department_id: null`, language tr. A 201–A 203 are faculty-restricted (TIP) for this account; the series room A 202 is replaced by A 105 where a case names it. Playwright 1.56.1 library + `chromium_headless_shell-1243`; `touch.mjs` contexts, `assertTouch` before every M-02/M-03/M-05 reading (`controlHmd` 44px on every phone screen).
Host: `uptime` 12:13 load 1.82 (start) · 12:31 load 3.01 · 12:39 load 2.55 on 4 cores. M-14/M-16 timings not taken (shared stack, three browsers in the hour).
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-2/naive/` — `shots/R02-<case>-*-<vp>.png`, `curl/*.json|txt`, `logs/{desk-run*.txt,phone-run.txt,phone-results.json,phone-console.json}`, `scripts/{lib,desk,phone,probe,probe2,probe3}.mjs`.
Hand-over: nothing to hand over from this block; `round-2/handover.jsonl` held no R02-ADM-2 series by 12:38 (only R02-ACA-1), so USR-6 ran on `?series=1` as a fallback.

## BLUF

**7 cases × 2 viewports: 1 PASS · 5 FAIL · 4 BLOCKED · 1 SKIP · 2 INCONCLUSIVE · 1 NOT RUN**, plus the navigation check (PASS on both, one wording finding). 5 findings: 0 blocker · 1 major · 3 minor · 1 trivial. Round-1 items re-checked: FL-R1-NAI-003 **reopened** (same 409-on-load pattern, now also on `/rooms/find`), FL-R1-NAI-001/004/005 not reached (the reserve sheet never opened, see below).

What the confused staff member experiences on this build:
- Signs in and lands on **Hızlı rezervasyon** (`/reserve`) with a short sidebar: Rezervasyon › Takvim · Rezervasyonlarım, Taleplerim, Boş derslik bul, Profil. **Rezervasyonlarım** is one click, **Boş derslik bul** one click, **Tercihler** two clicks (bottom-left "Hesap" block → menu). On the phone the tab bar reads Rezerve et · Talepler · Takvim · **Oda bul** · Diğer; Rezervasyonlarım and Tercihler are two taps through "Diğer". All within two taps, good. But the thing the sidebar calls "Boş derslik bul" is "Oda bul" in the tab bar, and the "Bugün" strip the round brief promises is not on the page at all for this account (no `today-strip*` element).
- Opens **Boş derslik bul**, types the date the way the field shows it (`gg.aa.yyyy` → `04.02.2027`), picks "Ders saati" 7–8, 42 kişi, presses **Ara** — and gets a small lowercase toast **"bu tarih için açık bir dönem yok"** and no results. On the desktop and on the phone, every time. The page sends the *Güz* term id (`term_id: 2`) with the Bahar date and the API refuses with 409 "04.02.2027 is outside term 2026-GUZ"; the same search without `term_id` succeeds (A 103 · A 105 · B 207). The user has no idea what "açık bir dönem" means and nothing on the form is highlighted (**FL-R2-NAI-001, major**). That one bug blocks USR-1 (UI half), USR-3, USR-4, USR-5 and the phone half of USR-2.
- The PC feature chips and "Arama metni" are folded under a collapsed **"Gelişmiş"** on the desktop; the case bank and F-03 S01 expect them on the form (FL-R2-NAI-002, minor ux).
- **Rezervasyonlarım** shows **"Etkin 0 · Bu dönem 0 · Açık talep 0"** above a list that contains one upcoming, BOOKED reservation (A 202 · P5 · 4 Şubat, made for this user by an admin); the numbers and the list disagree (FL-R2-NAI-003, minor).

## Step table

| Flow | Step | Persona | Viewport | Result | Evidence | Issue |
|---|---|---|---|---|---|---|
| R02 | NAV (new navigation, 5 min) | staff | desktop | PASS | `shots/R02-NAV-landing-desktop.png`, `shots/R02-NAV-user-menu-desktop.png`, `shots/R02-NAV-prefs-desktop.png`, `logs/desk-run.txt` (NAV) | lands `/reserve`; sidebar hub "Rezervasyon" open with children Takvim · Rezervasyonlarım; Rezervasyonlarım **1 click**, Boş derslik bul **1 click**, Tercihler **2 clicks** (`user-menu` "Hesap" 200×44 at y 840 → "Tercihler · Profil · Klavye kısayolları · Yardım · Yardımcıya sor · Turu yeniden başlat · Başlarken listesi (2 / 5) · Çıkış yap"); `/settings` h1 "Tercihler", tabs Genel · Görünüm; EN scan clean; no `today-strip` element (INCONCLUSIVE whether it needs linked classes); link textContent "RezervasyonGsonraB" (shortcut hint text in the DOM, aria-label is clean, FL-R2-NAI-005) |
| R02 | NAV | staff | phone | PASS | `shots/R02-NAV-landing-phone.png`, `shots/R02-NAV-drawer-phone.png`, `shots/R02-NAV-prefs-phone.png`, `logs/phone-run.txt` (NAV) | tab bar Rezerve et · Talepler · Takvim · **Oda bul** · Diğer (58×48 each, labelled, M-09); Rezervasyonlarım **2 taps** (Diğer → drawer row), Oda bul **1 tap**, Tercihler **2 taps** (Diğer → "Tercihler" 374×44, y 646, thumb zone); drawer lists Başlarken 2/5 · Rezervasyon · Takvim · Rezervasyonlarım · Taleplerim · Boş derslik bul · Profil · Tercihler · Yardım · Yardımcıya sor · Turu yeniden başlat · Yenilikler · TR/EN (13 rows, FL-R2-NAI-004 wording "Oda bul" vs "Boş derslik bul") |
| R02 | M-01/02/03/09@/reserve | staff | phone | PASS | `logs/phone-run.txt` (NAV) | sw 390 = cw 390; only the 1×1 skip link below 44 px; no text < 11 px; `controlHmd` 44px |
| R02 | USR-1 (API oracle) | staff | – | PASS | `curl/R02-USR-1-oracle.json` | `POST /rooms/find {date D1, start 7, end 8, headcount 42, features:[{field:1}]}` (no `term_id`) → 200, term_id 4, "3 boş oda · 1/1 tarih açık", order **A 103 (47) · A 105 (60) · B 207 (60)**, all `requestable` ("Onay gerekli: talep oluşturulur" + "Kapasite 60: 42 kişi için %30 boş koltuk"), A 104 `too_small` "41 kişilik; 42 kişi sığmaz", 7 rooms `feature_missing`, `faculty_hidden: 3` |
| R02 | USR-1 | staff | desktop | FAIL | `shots/R02-USR-1-filled-desktop.png`, `shots/R02-USR-1-results-desktop.png`, `shots/R02-USR-1-probe-desktop.png`, `logs/desk-run4.txt`, probe3 output in `logs/` | h1 "Boş derslik bul", empty state "Ne zaman ve kaç kişi olduğunu seçip arayın." ok; "Ara" in view without scrolling (y 712–744 of 900, PER-F08 ok) but **32 px high** on a fine pointer; features/text under collapsed "Gelişmiş" (FL-R2-NAI-002); Ara → no gerund, `aria-busy` null, **toast "bu tarih için açık bir dönem yok"**, 0 cards, focus stays on `fr-search`; request body `{"term_id":2,"date":"2027-02-04","start":7,"end":8,"headcount":42,…}` → 409 `calendar` "04.02.2027 is outside term 2026-GUZ (21.09.2026-27.12.2026)" (FL-R2-NAI-001; FL-R1-NAI-003 reopened) |
| R02 | USR-1 | staff | phone | FAIL | `shots/R02-USR-1-filled-phone.png`, `shots/R02-USR-1-filters-sheet-phone.png`, `shots/R02-USR-1-results-phone.png`, `logs/phone-results.json` | same toast and 0 results (FL-R2-NAI-001); "Filtreler" opens `fr-filters-sheet` (bottom sheet y 248–844, 390 wide, M-04) with the chip "Bilgisayar laboratuvarı 4" 162×44 and its own "Ara" 128×44 at y 784; the sheet's "Ara" also runs the search; after the sheet the time mode is back to "Saat" (`fr-start`/`fr-end` clock inputs again): a pick made before opening the sheet is lost (FL-R2-NAI-002) |
| R02 | M-01/02/03@/find-room | staff | phone | PASS | `logs/phone-results.json` | sw 390 = cw 390; only the skip link < 44; inputs `fr-date`, `fr-start`, `fr-end`, `fr-headcount` 16 px; no text < 11 px |
| R02 | M-05@/find-room `fr-search` | staff | phone | PASS | `logs/phone-results.json` | page capsule fixed, 358×56 at y 708–764 (bottom 40 %) |
| R02 | M-07@/find-room | staff | phone | SKIP | – | no result cards rendered (FL-R2-NAI-001); 0 tables on the page |
| R02 | USR-2 | staff | desktop | FAIL | `shots/R02-USR-2-none-desktop.png`, `logs/desk-run4.txt` | "Gelişmiş" opened, chip cleared, text "yüzme havuzu", Ara → the same 409 toast instead of "Metinle eşleşen derslik yok: “yüzme havuzu”."; no `fr-clear-text` on the page; no error toast other than the term one (FL-R2-NAI-001 masks the case) |
| R02 | USR-2 | staff | phone | BLOCKED | `logs/phone-run.txt` | `fr-text` is on the page but never visible at 390 (not in the form, not in the filters sheet; `scrollIntoViewIfNeeded` timed out) — F-03 S03's note says it stays on the form; BLOCKED: field not reachable + FL-R2-NAI-001 |
| R02 | M-01@/find-room after text | staff | phone | PASS | `logs/phone-results.json` (USR-1 m01) | no overflow on the page that was reached |
| R02 | USR-3 | staff | desktop | FAIL | `shots/R02-USR-3-1000-desktop.png`, `logs/desk-run4.txt` | headcount 1000 → the same 409 toast; 0 "Küçük", no largest-rooms alternative (FL-R2-NAI-001 masks the case); the API with no `term_id` was not re-run for 1000 (time) |
| R02 | USR-3 | staff | phone | SKIP | – | case is desktop-only ("–") |
| R02 | USR-4 | staff | desktop | BLOCKED | `logs/desk-run4.txt` (USR-4 error "fr-date"), `curl/R02-USR-1-oracle.json` | no result card, so no `fr-reserve-<code>` to press; the oracle says the reserve would be a *request* (approval mode `all`, "Onay gerekli"), i.e. the case's "Onaylandı/Rezerve" cannot occur on this stack anyway |
| R02 | USR-4 | staff | phone | BLOCKED | `logs/phone-run.txt` (USR-4 error "book-sheet") | same; M-05 `fr-reserve-<code>` not measurable |
| R02 | USR-5 | staff | desktop | BLOCKED | – | the two-tab race needs a result list in both tabs (FL-R2-NAI-001); the admin API half was not fired (no RX to take) |
| R02 | USR-5 | staff | phone | SKIP | – | case is desktop-only ("–") |
| R02 | USR-6 | staff | desktop | NOT RUN | – | out of time (60-minute budget) |
| R02 | USR-6 | staff | phone | INCONCLUSIVE | `shots/R02-USR-6-series-phone.png`, `logs/phone-console.json`, `curl/R02-USR-6-mine-vs-series.txt` | no ADM-2 series in `handover.jsonl` → opened `/my-bookings?series=1`: **no React #418, no pageerror** on this load (F-RF2-2: one clean load, not a verification); page shows totals "Etkin 0 · Bu dönem 0 · Açık talep 0" and one Yaklaşan card "A 202 · P5 11:50 · Perşembe 4 Şubat 2027 · Bölüm toplantısı" (`GET /bookings/mine` → booking 2, BOOKED, `is_owner: true`, created 12:17 by an admin on behalf of P. T.; the `?series=1` filter is ignored by the API: same body with and without it; `GET /bookings/series/1` 404) → FL-R2-NAI-003; grouping not testable without a series |
| R02 | M-01/02/03/07@/my-bookings?series=1 | staff | phone | PASS | `logs/phone-results.json` | no overflow; only the skip link < 44; card list, 0 tables; one checkbox input at 14 px (checkbox, not a text input: M-03 ok) |
| R02 | USR-7 | staff | desktop | NOT RUN | – | out of time |
| R02 | USR-7 | staff | phone | INCONCLUSIVE | `shots/R02-USR-7-selected-phone.png`, `shots/R02-USR-7-dialog-phone.png`, `logs/phone-run.txt` | the D1 card's checkbox ticked → `cancel-selected-capsule` → bottom sheet "1 rezervasyon iptal edilsin mi?" / "Artık iptal edilemeyenler (başlamış olanlar) olduğu gibi bırakılır." / "Gerekçe" textarea (focused) / **"İptal et"** (danger, full width) / "Vazgeç" (M-04 ok); "Vazgeç" closed it and the script went on; the real cancel was **not pressed** (my locator could not match the Turkish capital İ of "İptal et"), so the toast/undo half is NOT RUN; note the row is an admin-made BOOKED booking on a room this user may not book herself |
| R02 | §4.7 console | staff | both | FAIL | `logs/phone-console.json` (16 entries), `logs/desk-run4.txt` | "Failed to load resource: 409 (Conflict)" on every `/rooms/find` with the Bahar date, plus the `/bookings/dates?term_id=4` 409 of round 1 on `/my-bookings` loads (FL-R1-NAI-003 reopened); no pageerror, no 5xx |

## Issues

### FL-R2-NAI-001 (major) "Boş derslik bul" cannot search a Bahar date: the page sends the Güz `term_id` and shows "bu tarih için açık bir dönem yok"
- Step: R02-USR-1, USR-2, USR-3 (and blocks USR-4/5) · persona staff · viewport desktop, phone
- Expected: typing `04.02.2027` (the field's own `gg.aa.yyyy` hint), "Ders saati" 7–8, 42 kişi, Ara → "3 derslik", cards A 103 · A 105 · B 207 (the oracle); if a date is not inside any term, the date field is marked and the sentence names the date and the terms.
- Actual: `POST /rooms/find` carries `"term_id": 2` (the current Güz term from the page context) next to `"date": "2027-02-04"`; the API answers 409 `{"code":"calendar","message":"04.02.2027 is outside term 2026-GUZ (21.09.2026-27.12.2026)","message_tr":"bu tarih için açık bir dönem yok"}` and the UI shows that `message_tr` as a lowercase toast; no field is highlighted, "Ara" shows no busy state (`aria-busy` null, label stays "Ara"), results stay empty. The same body without `term_id` returns term 4 and the rooms. Reproduced three times on the desktop (fill and keystroke typing) and once on the phone. Side effect: every attempt logs a console 409.
- Evidence: `shots/R02-USR-1-results-desktop.png`, `shots/R02-USR-1-results-phone.png`, probe3 output in `logs/` (request bodies), `curl/R02-USR-1-oracle.json`
- Seen before as: FL-R1-NAI-003 (same term/date mismatch on `/bookings/dates?term_id=4`, reopened); case bank §0.3 "booking cases use D1…D6 inside BT"
- File hints: `smartsched/frontend/src/components/findroom/find-room-view.tsx` (the search body adds the active `term_id`; drop it or resolve the term from the date), `smartsched/backend/app/services/find_room.py` / `app/api/v1/find_room.py` (409 `calendar`; prefer resolving the term from the date when both are given), `messages/tr.json` (a sentence with the date and the term list instead of "bu tarih için açık bir dönem yok")

### FL-R2-NAI-002 (minor, ux) Feature chips and "Arama metni" hide under a collapsed "Gelişmiş"; the phone filters sheet resets the time mode
- Step: R02-USR-1, USR-2 · persona staff · viewport desktop, phone
- Expected (F-03 S01): the form shows Ne zaman, Saat/Ders saati, Kaç kişi, **Özellikler**, **Binalar**, **Arama metni**; on the phone "Arama metni" stays on the form (F-03 S03 note).
- Actual: desktop: `fr-advanced` (`<details>`) is closed by default; the PC chip and the text field are inside it, so the naive user never sees them; the first probe of the hour had it open (the welcome tour anchors it), the next loads did not. Phone: the chips live in `fr-filters-sheet` (fine), but after the sheet's "Ara" the form shows the clock inputs `fr-start`/`fr-end` again, i.e. the "Ders saati" pick made before opening the sheet is gone; `fr-text` exists in the DOM but is never visible at 390.
- Evidence: `shots/R02-USR-1-filled-desktop.png`, `shots/R02-USR-1-filters-sheet-phone.png`, `logs/phone-results.json` (USR-1 `m03_inputs`), `logs/phone-run.txt` (USR-2 error)
- Seen before as: HX12B-F02 / PER-F08 decided "date, time and head count stay; the rest waits behind Gelişmiş" (code comment) — the case bank still expects the chips on the form: owner decision needed
- File hints: `find-room-view.tsx` (`advOpen` default, `compact` branch, `fr-filters-sheet` state handling)

### FL-R2-NAI-003 (minor) Rezervasyonlarım totals read 0 · 0 · 0 above a BOOKED upcoming reservation
- Step: R02-USR-6, USR-7 · persona staff · viewport phone
- Expected (F-04 S03): `mine-totals` "{active} etkin · bu dönem {session} · toplam {all}" matches the API; one upcoming BOOKED booking → Etkin 1.
- Actual: "Etkin 0 · Bu dönem 0 · Açık talep 0" while "Yaklaşan" lists "A 202 · P5 · Perşembe 4 Şubat 2027" (`GET /bookings/mine` → id 2, BOOKED, term 4). "Bu dönem" probably counts the Güz session and "Etkin" something else; the naive user reads "I have nothing" and then sees a row. Also `?series=1` is silently ignored by `/bookings/mine` (same list with and without it).
- Evidence: `shots/R02-USR-6-series-phone.png`, `curl/R02-USR-6-mine-vs-series.txt`
- Seen before as: – (new)
- File hints: `smartsched/frontend/src/components/bookings/my-bookings-view.tsx` (totals), `backend/app/api/v1/bookings.py` (`/bookings/mine` counts and `series` filter)

### FL-R2-NAI-004 (minor, ux) The same page is "Boş derslik bul" in the sidebar/drawer and "Oda bul" in the phone tab bar
- Step: NAV · persona staff · viewport phone
- Expected: one name for one page; the first-time user looks for the words the brief (and the desktop) uses.
- Actual: tab bar label `nav.tab.findRoom` = "Oda bul", drawer and sidebar `wave1.nav.findRoom` = "Boş derslik bul"; the drawer repeats the whole sidebar (13 rows incl. Başlarken, Yardım, Turu yeniden başlat, Yenilikler, TR/EN) for a user who only needs two of them.
- Evidence: `shots/R02-NAV-landing-phone.png`, `shots/R02-NAV-drawer-phone.png`
- Seen before as: – (new; F-MA-2 "tab labels clipped" is the reason for the short label)
- File hints: `messages/tr.json` (`nav.tab.findRoom`), `components/shell/mobile-drawer.tsx`

### FL-R2-NAI-005 (trivial) Shortcut hint text sits in the sidebar links' DOM text
- Step: NAV · persona staff · viewport desktop
- Expected: the link text is the label; the "G sonra B" hint is `aria-hidden` and not part of `textContent` used by tests/screen readers that read text.
- Actual: `textContent` of `nav-hub-bookings` is "RezervasyonGsonraB", of `nav-child-my-bookings` "RezervasyonlarımGsonraM" (the `aria-label` is clean, so screen readers are fine; `getByRole("link", { name: /^Rezervasyonlarım$/ })` still matches by aria-label).
- Evidence: `logs/desk-run.txt` (NAV `names`)
- File hints: `components/shell/sidebar.tsx` (kbd hint rendering)

## Not run / notes
- Precondition `approval_mode=rules` was not applied (shared stack, `all` all hour); USR-4's "Onaylandı/Rezerve" expectation cannot hold here, and the oracle marks every room `requestable`.
- USR-6 desktop, USR-7 desktop: NOT RUN (budget). USR-7 phone's real cancel: NOT RUN (tester locator, Turkish İ).
- Round-1 items: FL-R1-NAI-001 (two-press "Yine de rezerve et") and FL-R1-NAI-004 (room order) not reached because no reserve sheet opened; FL-R1-NAI-005 (silent preference save) not in this block's path; FL-R1-NAI-003 reopened (above).
- Friction for the enhancement list: the phone drawer has 13 rows for a two-page user; the desktop "Ara" is 32 px high; the error toast is lowercase and names no field; "Son aramalar" already lists this tester's API oracle ("04.02.2027 · P7–P8 · 42 kişi"), i.e. API-made searches appear as the user's own.

```jsonl
{"case":"R02-NAV","result":"PASS","severity":"trivial","viewport":"desktop","title":"Rezervasyonlarım 1 click, Boş derslik bul 1 click, Tercihler 2 clicks via Hesap menu; no today-strip; kbd hint in link text","hint":"FL-R2-NAI-005; sidebar.tsx, today-strip.tsx","sha":"465f94de"}
{"case":"R02-NAV","result":"PASS","severity":"minor","viewport":"phone","title":"tab bar 5 items; Rezervasyonlarım and Tercihler 2 taps via Diğer drawer (13 rows); 'Oda bul' vs 'Boş derslik bul'","hint":"FL-R2-NAI-004; tr.json nav.tab.findRoom, mobile-drawer.tsx","sha":"465f94de"}
{"case":"R02-USR-1","result":"FAIL","severity":"major","viewport":"desktop","title":"find-room posts Güz term_id with the Bahar date → 409, toast 'bu tarih için açık bir dönem yok', no results; chips under collapsed Gelişmiş","hint":"FL-R2-NAI-001, FL-R2-NAI-002; find-room-view.tsx, find_room.py","sha":"465f94de"}
{"case":"R02-USR-1","result":"FAIL","severity":"major","viewport":"phone","title":"same 409 toast; filters sheet M-04 ok, chip 162x44, capsule Ara fixed 56px; sheet resets Ders saati pick","hint":"FL-R2-NAI-001, FL-R2-NAI-002","sha":"465f94de"}
{"case":"R02-USR-2","result":"FAIL","severity":"major","viewport":"desktop","title":"text 'yüzme havuzu' hits the same 409 toast; no 'Metinle eşleşen derslik yok' sentence, no fr-clear-text","hint":"FL-R2-NAI-001","sha":"465f94de"}
{"case":"R02-USR-2","result":"BLOCKED","severity":"minor","viewport":"phone","title":"fr-text never visible at 390 (not on the form, not in the sheet) + FL-R2-NAI-001","hint":"FL-R2-NAI-002; find-room-view.tsx compact branch","sha":"465f94de"}
{"case":"R02-USR-3","result":"FAIL","severity":"major","viewport":"desktop","title":"headcount 1000 → same 409 toast; no Küçük / largest-rooms explanation reachable","hint":"FL-R2-NAI-001","sha":"465f94de"}
{"case":"R02-USR-3","result":"SKIP","severity":null,"viewport":"phone","title":"desktop-only case","hint":"","sha":"465f94de"}
{"case":"R02-USR-4","result":"BLOCKED","severity":null,"viewport":"desktop","title":"no result card to reserve (FL-R2-NAI-001); approval_mode=all so the outcome would be a request anyway","hint":"FL-R2-NAI-001","sha":"465f94de"}
{"case":"R02-USR-4","result":"BLOCKED","severity":null,"viewport":"phone","title":"no result card; M-05 fr-reserve not measurable","hint":"FL-R2-NAI-001","sha":"465f94de"}
{"case":"R02-USR-5","result":"BLOCKED","severity":null,"viewport":"desktop","title":"two-tab race needs results in both tabs (FL-R2-NAI-001)","hint":"FL-R2-NAI-001","sha":"465f94de"}
{"case":"R02-USR-5","result":"SKIP","severity":null,"viewport":"phone","title":"desktop-only case","hint":"","sha":"465f94de"}
{"case":"R02-USR-6","result":"NOT RUN","severity":null,"viewport":"desktop","title":"out of time","hint":"","sha":"465f94de"}
{"case":"R02-USR-6","result":"INCONCLUSIVE","severity":"minor","viewport":"phone","title":"no ADM-2 series in handover; ?series=1 ignored by API; no React #418 on one load; totals 0·0·0 above a BOOKED row; M-01/02/03/07 pass","hint":"FL-R2-NAI-003; my-bookings-view.tsx, bookings.py mine","sha":"465f94de"}
{"case":"R02-USR-7","result":"NOT RUN","severity":null,"viewport":"desktop","title":"out of time","hint":"","sha":"465f94de"}
{"case":"R02-USR-7","result":"INCONCLUSIVE","severity":null,"viewport":"phone","title":"capsule → bottom sheet 'İptal et'/'Vazgeç' (M-04 ok), Vazgeç closes it; real cancel not pressed (tester locator, Turkish İ)","hint":"my-bookings-view.tsx cancel dialog","sha":"465f94de"}
{"case":"R02-§4.7","result":"FAIL","severity":"minor","viewport":"both","title":"console 409s: /rooms/find with Bahar date (new) and /bookings/dates?term_id=4 (FL-R1-NAI-003 reopened)","hint":"FL-R2-NAI-001, FL-R1-NAI-003","sha":"465f94de"}
```
