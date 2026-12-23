# R03 · naive user (USR, `personel.test`) · round 3 · 2026-12-23 · dark theme

Snapshot: stack `c72e9281` (frontend built copy and live backend; round-1 fix PRs 27–31 and PRs 1–7) · web :3620 / API :8620 shared with the ACA and ADM testers · SMTP sink `scratchpad/mail-r3`
Dates: TODAY 2026-12-23 (Wed) · BT = `2027-BAHAR` (id 4) · D1 2027-02-04 · past week read through `?date=2026-11-12` (Güz, published run #7)
Preconditions seen: staff account "P. T." TEACHER (`permissions: book_single.create, room.view, book_single.view_other_notes, book_recur.view_other_notes`, `department_id: null`), language tr, `approval_mode=all` (every cell reads "Talep et · Onay gerekir"). A 201–A 203 faculty-restricted (lock glyphs) for this account; A 105 used where a case names A 202. **Dark theme** set the persona's way (Tercihler › Görünüm → "Koyu", desktop); the phone and 200 % contexts got `localStorage.theme=dark` because the choice is not stored on the account (FL-R3-NAI-002). Playwright 1.56.1 library + `chromium_headless_shell-1243`; `touch.mjs` contexts, `assertTouch` before every M-02/M-03/M-05 reading (`controlHmd` 44px on every phone screen).
Host: `uptime` 12:49 load 1.41 (start) · 12:59 load 3.63 on 4 cores. M-14/M-16 timings not taken (shared stack).
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-3/naive/` — `shots/R03-*-{desktop,phone}.png`, `curl/R03-retest10-dates.json`, `curl/R03-THEME-profile.json`, `logs/{desk-run,desk2-run,phone-run,final-run,final3-run}.txt`, `logs/*-results.json`, `logs/*-http.json`, `logs/*-console.json`, `scripts/{lib,desk,desk2,phone,probe,probe2,final,final2,final3}.mjs`.
Hand-over: none in this block. Test data left behind (PENDING requests by P. T., for the ADM inbox): booking 3 (A 101 · P9 · 4 Şub, "Bölüm toplantısı"), booking 4 (B 201 · P1 · 24 Ara, quick reserve), booking 5 (A 101 · P4 · 4 Şub, "Ders tekrarı").

## BLUF

**7 cases × 2 viewports (USR-6 and USR-7 desktop-only): 9 PASS · 2 FAIL · 0 BLOCKED · 2 SKIP · 0 NOT RUN**, plus 11 re-test rows (9 PASS, 2 NOT RUN: admin-only screens). 5 findings: 0 blocker · 1 major · 4 minor (3 of them `ux`). Round-2 blocker FL-R2-NAI-001 (find-room 409 with a Bahar date) was **not exercised**: no case of this block searches a room; USR-6 only loads the form.

What the confused staff member experiences in dark mode on this build:
- Dark mode itself is in good shape: body `rgb(13,14,18)`, every text I measured on the no-access page, the book sheet, the receipt, the bell panel and the toasts sits at **≥ 5:1** (lowest: "Yarın 24 Ara" chip 5.04:1 light / 6.57:1 dark, "Talep et" 7.07:1, timestamps 8.26:1 at 11 px); the focus ring is a solid 2 px `rgb(108,176,255)` outline on every focused control; the sheet backdrop is `rgba(0,0,0,0.45)` over a `rgba(120,120,128,0.36)` glass panel, not pure black.
- **Derslikler does not exist for this user** (USR-3): `/rooms` is "Bu sayfaya erişiminiz yok" on both viewports, the sidebar never offers it, and `GET /rooms` answers 403 while `GET /rooms/facets` answers 200. The staff member who only wants to look up which rooms have 60 seats in A block has no screen for it (FL-R3-NAI-001, major).
- **"Koyu" is a browser setting, not an account setting**: `/auth/profile` carries no theme, so the phone opened light after the desktop choice (FL-R3-NAI-002).
- In an unpublished Bahar week the sentence "Bu hafta için yayımlanmış ders programı yok…" appears **three times at once** (page banner, sheet banner, a toast on every cell tap) (FL-R3-NAI-003).
- The **Bölüm** select on `/bookings` offers **147 departments** (with near-duplicates) to a user with no department, on the desktop toolbar and again inside the phone filters sheet (FL-R3-NAI-004).
- Phone: after "Göster" in the filters sheet, the **back button leaves `/bookings` for `/reserve`** and the filtered list is gone (FL-R3-NAI-005).
- `/timetable`, `/dashboard`, `/generate`, 404: all polite, Turkish, never blank; `/dashboard` quietly lands on Hızlı rezervasyon; no 401/403 toasts, no console errors, no 409 on any `/bookings` load (#10 fixed).

## Step table

| Flow | Step | Persona | Viewport | Result | Evidence | Issue |
|---|---|---|---|---|---|---|
| R03 | THEME (Tercihler › Görünüm → Koyu) | staff | desktop | PASS | `shots/R03-THEME-prefs-desktop.png`, `logs/desk-run.txt` (THEME) | `localStorage.theme=dark`, `<html class="… dark">`, body `rgb(13,14,18)`; focus stays on the "Koyu" segment; no toast, no PUT (FL-R3-NAI-002) |
| R03 | USR-1 | staff | desktop | PASS | `shots/R03-USR-1-timetable-desktop.png` | sidebar "Rezervasyon · Taleplerim · Boş derslik bul · Profil" (no Çizelge); `/timetable` → h1 "Bu sayfaya erişiminiz yok" + "Bu sayfa için izniniz yok: rolünüz…" (generic no-permission page, **locator drift**: no `timetable-no-access`); no planner controls; not blank; 0 responses ≥ 400 |
| R03 | USR-1 | staff | phone | PASS | `shots/R03-USR-1-timetable-phone.png`, `logs/phone-run.txt` | same page; contrast 9.57:1 body / 17.7:1 title; M-01 390=390, M-02 no small target, M-03 none < 11 px, M-09 tab bar Rezerve et · Talepler · Takvim · Oda bul (58×48, unclipped); M-08 n/a (no board for a teacher) |
| R03 | USR-2 | staff | desktop | PASS | `logs/desk-run.txt` (USR-2) | `?date=2026-11-12` → the same no-access page; no "Excel'e aktar"; Tab → focus ring `solid 2px rgb(108,176,255)` visible in dark; room filter and chips not reachable (no board), contrast judged on the page text |
| R03 | USR-2 | staff | phone | PASS | `logs/phone-run.txt` (USR-2) | same; M-01 ok; M-07 n/a |
| R03 | USR-3 | staff | desktop | FAIL | `shots/R03-USR-3-rooms-filtered-desktop.png`, `logs/desk-run.txt` (USR-3) | `/rooms` → "Bu sayfaya erişiminiz yok"; no `rooms-building`, no `rooms-seats`, 0 cards | FL-R3-NAI-001 |
| R03 | USR-3 | staff | phone | FAIL | `shots/R03-USR-3-rooms-phone.png` | same; no `rooms-filters-open`; M-01/02/03/09 of the refusal page pass | FL-R3-NAI-001 |
| R03 | M-all@/rooms | staff | phone | SKIP | – | screen not reachable for the persona |
| R03 | USR-4 | staff | desktop | PASS | `shots/R03-USR-4-sheet-dark-desktop.png`, `shots/R03-USR-4-after-esc-desktop.png`, `logs/final-run.txt`, `logs/desk2-run.txt` | `/bookings?date=2027-02-04` "Bahar 2027 · 1. hafta", groups A Blok (20) · B Blok (8) · C Blok (27) · D Blok (1); cell "A 101, P6, boş, Talep et · Onay gerekir" → side sheet (512×884) with focus on its H2 "A 101 · P6"; Esc → sheet closed, focus back on the **same cell** with a visible ring (U-08 ok); backdrop `rgba(0,0,0,.45)`, panel glass; lowest contrast in the sheet 7.07:1; toast "Bu hafta için yayımlanmış ders programı yok…" on the tap (FL-R3-NAI-003); 147-option Bölüm select (FL-R3-NAI-004) |
| R03 | USR-4 | staff | phone | PASS | `shots/R03-USR-4-bookings-list-phone.png`, `shots/R03-USR-4-sheet-phone.png`, `shots/R03-USR-4-after-esc-phone.png`, `logs/phone-run.txt` | slot list (M-08) "304 boş ders saati 17 derslikte"; tap P1 → bottom sheet y 275–844 (M-04, flush with the bottom, #14), focus on H2; `book-submit` 110×44 at y 788 (M-05 bottom 40 %); note at y 550–614 in view (#23); Esc → focus on the same `free-slot`, ring visible; M-06: sheet `bottom: 0`, no safe-area padding read (0 px inset emulated) |
| R03 | M-01/02/03/09@/bookings | staff | phone | PASS | `logs/phone-results.json` (USR-4 `m`) | sw 390 = cw 390; no target < 44 px; no text < 11 px; inputs ≥ 16 px |
| R03 | USR-5 | staff | desktop | PASS | `shots/R03-USR-5-404-desktop.png` | title "Sayfa bulunamadı · SmartSched", h1 "Sayfa bulunamadı", "Adres yanlış yazılmış ya da sayfa taşınmış olabilir.", `not-found-home` "Rezervasyonlara git" → `/bookings`; dark kept; only the expected 404 console line |
| R03 | USR-5 | staff | phone | PASS | `shots/R03-USR-5-404-phone.png` | same; `not-found-home` 163×44 at y 175 (short page, top-anchored: not in the bottom 40 %, reachable without scrolling — noted, not failed); M-01/02/03/09 ok |
| R03 | USR-6 (200 %: 720×450, dsf 2) | staff | desktop | PASS | `shots/R03-USR-6-findroom-200.png`, `logs/phone-run.txt` (USR-6) | `/find-room` scrollWidth 720 = vw 720, 0 offenders; fieldsets and inputs one column 640 px wide (x 40); "Ara" full width 676×**32** (fine pointer); F-MA-1 not reopened. Search not pressed (FL-R2-NAI-001 untouched) |
| R03 | USR-7 | staff | desktop | PASS | `shots/R03-USR-7-dashboard-desktop.png`, `shots/R03-USR-7-generate-desktop.png`, `logs/desk-run.txt` (USR-7 `http`) | `/dashboard` → redirect to `/reserve` (Hızlı rezervasyon); `/generate` → "Bu sayfaya erişiminiz yok"; network: only the shell calls (profile, me, notifications, period-grid, i18n, welcome, helper/status, me/classes/week, changelog), no planning endpoint, no 403 |
| R03 | USR-7 | staff | phone | PASS | `logs/phone-run.txt` (USR-7) | same two outcomes |
| R03 | RT #8 one-press booking | staff | desktop | PASS | `shots/R03-RT8-after-press-desktop.png`, `logs/desk2-run.txt` (RT-8-23) | "Talep et" → one click → exactly **1** `POST /bookings`, button "Talep gönderiliyor…" `aria-busy=true`, sheet closes, focus on the new cell "Talep bekliyor · Siz"; booking 3 PENDING | #8 PASS |
| R03 | RT #8 | staff | phone | PASS | `shots/R03-RT8-phone-after-phone.png`, `logs/phone-run.txt` (RT-8-14-23) | one tap → 1 POST, "Talep gönderiliyor…", toast "A 101 için talebiniz gönderildi. Onaycı karar verince size bildirilecek." (15.5:1 in dark), focus on `#free-title` | #8 PASS |
| R03 | RT #10 dates 409 | staff | curl + both | PASS | `curl/R03-retest10-dates.json`, `logs/*-http.json` | `GET /bookings/dates?term_id=4` → 200, term 4, 2027-02-01 … 2027-05-14; outside-term without term_id → 409 with `message_tr`; **zero** responses ≥ 400 on every `/bookings` and `/my-bookings` load of the hour | #10 PASS |
| R03 | RT #12 room order + one undo | staff | desktop | PASS | `shots/R03-RT12-reserve-order-desktop.png`, `shots/R03-RT12-receipt-desktop.png`, `logs/desk2-results.json` (`rt12submit`) | Yarın · P1 · 20+ → B 201 · C 205 · C 306 · C 406 · C 506 all "30 kişi" (ascending, trivially); `qr-submit` "Talep et" → receipt "Talebiniz gönderildi | B 201 · Yarın P1", exactly **1** "Talebi geri çek", focus on `qr-receipt-title`; toast "B 201 için talebiniz gönderildi." (booking 4) | #12 PASS |
| R03 | RT #13 focus after Kaydet | staff | desktop | PASS | `shots/R03-RT13-profile-save-desktop.png`, `logs/desk-run.txt` (RT-13) | `/profile` Kaydet → `PUT /auth/profile` 200, toast "Kaydedildi" (15.5:1 dark), `activeElement` = `profile-save`; no gerund seen (fast local PUT, not asserted) | #13 PASS |
| R03 | RT #14 sheets flush | staff | phone | PASS | `logs/phone-run.txt` (USR-4 `sheet`, RT-14-bell `panel`) | book sheet bottom **844** = viewport; bell panel y 306–844 ("Bildirimler, 1 okunmamış · Talebiniz alındı: A 101, 04.02.2027 P4…", 8.26:1 at 11 px); `withdraw-confirm` not opened (not in this block) | #14 PASS (2 of 3 surfaces) |
| R03 | RT #17 past day wording | staff | desktop | PASS | `shots/R03-RT17-past-day-desktop.png`, `logs/desk-run.txt` (RT-17) | `/bookings?date=2026-11-12`: first cell "A 101, P1, 08:30–09:10, **Geçmiş gün**", 25/40 cells "Geçmiş", 0 "başladı"; cell sheet "Rezerve edilemez · Geçmiş gün · Kapat", no `room-alternatives`; today (23 Ara) started periods read "Bu ders saati başladı" | #17 PASS |
| R03 | RT #18 | staff | – | NOT RUN | – | approver-side check (admin persona) |
| R03 | RT #19, #22 | – | – | NOT RUN | – | admin screens (approvals toast, Organizasyon save) |
| R03 | RT #23 sheet focus | staff | desktop + phone | PASS | USR-4 rows | focus on the sheet H2 after open (desktop H2 "A 101 · P6", phone H2 "A 101 · P1"); phone note in view without scrolling | #23 PASS |
| R03 | RT #24 remembered group + room search | staff | desktop | PASS | `logs/desk2-run.txt` (RT-24) | "C Blok (27)" → `?group=3`; `goto /bookings` → opens on C Blok (first room C 201) | #24 PASS |
| R03 | RT #24 | staff | phone | PASS | `shots/R03-RT24-filters-sheet-dark-phone.png`, `shots/R03-RT24-phone-C606-phone.png`, `logs/final3-run.txt` | filters sheet (M-04, y 68–844): "Salon grupları" is a native select on the phone (the tab buttons are display-only, hidden), "Derslik ara" input **16 px** 350×44, "606" + "Göster" → only `free-room-C606`, 18 rows, title "486 boş ders saati 27 derslikte" | #24 PASS; FL-R3-NAI-005 for the back button |
| R03 | §4.7 console / http | staff | both | PASS | `logs/desk-console.json`, `logs/phone-console.json`, `logs/*-http.json` | no pageerror, no React #418; one preload warning on `/timetable`; the only console error is the expected 404 of `/yok-boyle-sayfa`; 0 responses ≥ 400 in every run |

## Issues

### FL-R3-NAI-001 (major) "Derslikler" is refused for a staff member who holds `room.view`
- Step: R03-USR-3 · persona staff · viewport desktop, phone
- Expected (case bank): `/rooms` opens Derslikler; building "A" and seats ≥ 60 leave the cards with code, seats and features; dark hover/press states visible.
- Actual: `/rooms` renders the generic "Bu sayfaya erişiminiz yok" page on both viewports; the sidebar and the phone drawer never list Derslikler; `GET /api/v1/rooms?limit=5` as the staff token → **403**, `GET /rooms/facets` → 200. `nav-config.ts` gates `/rooms` on `planning.view | setup.rooms` (CRBS "Teacher" has `room.view`), so the only room list this persona ever sees is the booking grid. Reproduced on two fresh loads per viewport.
- Evidence: `shots/R03-USR-3-rooms-filtered-desktop.png`, `shots/R03-USR-3-rooms-phone.png`, `logs/desk-run.txt` (USR-3), curl line in `logs/desk-run.txt` header notes (`rooms as staff: 403`)
- Seen before as: – (new); MOBILE.md route matrix lists `/rooms` with persona "admin" only, so this may be an owner decision: either the case bank is wrong or `room.view` should open a read-only Derslikler
- File hints: `smartsched/frontend/src/components/shell/nav-config.ts` (`PLANNING_ROUTES` `/rooms`, nav item permission), `smartsched/backend/app/api/v1/rooms.py` (list permission vs `room.view`)

### FL-R3-NAI-002 (minor, ux) "Koyu" under Tercihler › Görünüm is a browser setting, not an account setting
- Step: THEME · persona staff · viewport desktop → phone
- Expected (case bank R03 header): dark theme "for your account"; the phone and a second browser follow.
- Actual: the segmented control writes `localStorage.theme` only; no request leaves the page; `GET /auth/profile` has `language` but no theme field; a fresh phone context opened light and had to be seeded by the tester. The user who picked Koyu on the office PC gets a white phone.
- Evidence: `logs/desk-run.txt` (THEME: no PUT in the http log), `curl/R03-THEME-profile.json`
- Seen before as: – (new)
- File hints: `components/settings/settings-view.tsx` (`useTheme` only), `backend/app/api/v1/auth.py` `/auth/profile` (no theme column)

### FL-R3-NAI-003 (minor, ux) "Bu hafta için yayımlanmış ders programı yok" three times on one screen
- Step: R03-USR-4, RT #8 · persona staff · viewport desktop, phone
- Expected: the fact that the week is unpublished is said once (the page banner) and the sheet repeats it only if it changes what happens ("Talep yine de onaycıya gider").
- Actual: the page banner, the sheet's amber banner ("Bu hafta ders programı yayımlanmamış …") and a toast fired on **every** cell tap all carry the same sentence; the toast also sits in the `[role=status]` list, so the screen reader hears it on each tap.
- Evidence: `shots/R03-USR-4-sheet-dark-desktop.png` (all three visible), `shots/R03-USR-4-sheet-phone.png`, `logs/desk2-run.txt` (USR-4 `toasts`)
- File hints: `components/bookings/bookings-view.tsx` (toast on cell open), `components/bookings/book-sheet.tsx` (`book-no-timetable-note`)

### FL-R3-NAI-004 (minor, ux) The Bölüm select on `/bookings` lists 147 departments for a user without a department
- Step: R03-USR-4 · persona staff · viewport desktop (toolbar), phone (filters sheet)
- Expected: a department lens only when it means something to the user (own department first, or hidden for `department_id: null`); no duplicates.
- Actual: `department-select` has **147** options including near-duplicates ("Amelihathane Hizmetleri" / "Ameliyathane Hizmetleri" / "Ameliyathane Hizmetleri Programı", "Ağız Ve Diş Sağlığı (iö)" / "Ağız ve Diş Sağlığı(İÖ)", "Beslenme ve Diyetetik" ×7); the legend under it says "Bu görünümde bölümü olan rezervasyon yok". The phone filters sheet repeats it under "Bölüm", below three segmented controls, the group select, the room search and the term select: the sheet needs a scroll to reach "Diğer işlemler".
- Evidence: `logs/desk2-results.json` (`deptOpts: 147`), `shots/R03-RT24-filters-sheet-dark-phone.png`
- Seen before as: PER-F07 (admin IA overwhelming) in spirit; the data duplicates belong to the importer (PER-F05)
- File hints: `components/bookings/department-lens.tsx`, `bookings-view.tsx` (filters sheet order)

### FL-R3-NAI-005 (minor, ux) Phone: the back button after "Göster" leaves the bookings page
- Step: RT #24 · persona staff · viewport phone
- Expected (persona: uses back to "undo" the last thing): back after applying filters returns to the unfiltered list, or at least stays on `/bookings`.
- Actual: the filters sheet and "Göster" push no history entry; `history.back()` lands on `/reserve` and the C 606 list is gone; a reload then stays on `/reserve`.
- Evidence: `logs/final3-run.txt` (`afterBack`, `afterReload`)
- File hints: `components/bookings/bookings-view.tsx` (`setParams` uses `replace`?), `components/timetable/calendar-view.tsx` (`filters-sheet`)

## Not run / notes
- RT #18 (approver side), #19 and #22 are admin screens: NOT RUN in this lane. RT #14's third surface (`withdraw-confirm`) is not in this block.
- FL-R2-NAI-001 (find-room 409 with a Bahar date) not re-exercised: no case here presses "Ara"; the orchestrator says it is unfixed in this build.
- Locator drift: `/timetable` for a TEACHER renders the shell's generic no-permission page (h1 "Bu sayfaya erişiniz yok"), not `timetable-no-access` (the component exists for the 403-on-runs case only).
- Friction for the enhancement list: "Ara" and the desktop `fr-search` are 32 px on a fine pointer; the 404 button is top-anchored on the phone; the `/bookings` toolbar carries 11 controls (Çizelge/Boş saatler, Güne/Salona göre, prev/date/next, Bugün, Yazdır, Takvim eşitleme, Çoklu seçim) plus the group tabs and Bölüm for a persona whose only job is "tap a free cell"; three identical "unpublished week" notices (FL-R3-NAI-003).

```jsonl
{"case":"R03-THEME","result":"PASS","severity":"minor","viewport":"desktop","title":"Koyu applies (html.dark, body rgb(13,14,18)); stored in localStorage only, not on the account","hint":"FL-R3-NAI-002; settings-view.tsx useTheme, /auth/profile","sha":"c72e9281"}
{"case":"R03-USR-1","result":"PASS","severity":"trivial","viewport":"desktop","title":"/timetable → generic 'Bu sayfaya erişiminiz yok' page (locator drift: no timetable-no-access); no planner controls; not blank","hint":"nav-config.ts PLANNING_ROUTES, components/timetable/no-access.tsx","sha":"c72e9281"}
{"case":"R03-USR-1","result":"PASS","severity":null,"viewport":"phone","title":"same refusal page; contrast 9.6:1; M-01/02/03/09 pass","hint":"","sha":"c72e9281"}
{"case":"R03-USR-2","result":"PASS","severity":null,"viewport":"desktop","title":"?date=2026-11-12 → same no-access page; no Excel menu; focus ring solid 2px rgb(108,176,255) in dark","hint":"","sha":"c72e9281"}
{"case":"R03-USR-2","result":"PASS","severity":null,"viewport":"phone","title":"same; M-01 ok","hint":"","sha":"c72e9281"}
{"case":"R03-USR-3","result":"FAIL","severity":"major","viewport":"desktop","title":"/rooms refused for TEACHER with room.view; GET /rooms 403, facets 200; no Derslikler entry in the nav","hint":"FL-R3-NAI-001; nav-config.ts /rooms permission, backend rooms.py","sha":"c72e9281"}
{"case":"R03-USR-3","result":"FAIL","severity":"major","viewport":"phone","title":"same refusal; M-all of /rooms not measurable","hint":"FL-R3-NAI-001","sha":"c72e9281"}
{"case":"R03-USR-4","result":"PASS","severity":"minor","viewport":"desktop","title":"cell → sheet focus on H2, Esc → focus back on the same cell with ring; backdrop rgba(0,0,0,.45) on glass; 'unpublished week' sentence ×3; Bölüm select 147 options","hint":"FL-R3-NAI-003, FL-R3-NAI-004; bookings-view.tsx, book-sheet.tsx, department-lens.tsx","sha":"c72e9281"}
{"case":"R03-USR-4","result":"PASS","severity":"minor","viewport":"phone","title":"slot list; bottom sheet y275–844 (M-04/#14), book-submit 110x44 at y788 (M-05), note in view (#23), Esc → focus on the slot; M-06 no safe-area padding read","hint":"FL-R3-NAI-003","sha":"c72e9281"}
{"case":"R03-USR-5","result":"PASS","severity":null,"viewport":"desktop","title":"'Sayfa bulunamadı' title+h1, not-found-home 'Rezervasyonlara git' → /bookings, dark kept","hint":"","sha":"c72e9281"}
{"case":"R03-USR-5","result":"PASS","severity":"trivial","viewport":"phone","title":"same; not-found-home 163x44 at y175 (top-anchored short page); M-01/02/03/09 ok","hint":"not-found-view.tsx","sha":"c72e9281"}
{"case":"R03-USR-6","result":"PASS","severity":"trivial","viewport":"desktop","title":"200 % (720x450 dsf2): no horizontal scroll, one column, Ara 676x32 (fine pointer); F-MA-1 not reopened","hint":"find-room-view.tsx","sha":"c72e9281"}
{"case":"R03-USR-6","result":"SKIP","severity":null,"viewport":"phone","title":"desktop-only case","hint":"","sha":"c72e9281"}
{"case":"R03-USR-7","result":"PASS","severity":null,"viewport":"desktop","title":"/dashboard → /reserve; /generate → polite refusal; only shell calls in the network log, no 403","hint":"","sha":"c72e9281"}
{"case":"R03-USR-7","result":"PASS","severity":null,"viewport":"phone","title":"same","hint":"","sha":"c72e9281"}
{"case":"R03-M-all@/rooms","result":"SKIP","severity":null,"viewport":"phone","title":"screen not reachable (FL-R3-NAI-001)","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":8,"result":"PASS","severity":null,"viewport":"desktop+phone","title":"one press → exactly one POST /bookings; 'Talep gönderiliyor…' aria-busy=true; label 'Talep et' before","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":10,"result":"PASS","severity":null,"viewport":"curl+both","title":"/bookings/dates?term_id=4 → 200 (2027-02-01…2027-05-14); outside-term w/o term_id 409 message_tr; zero ≥400 on /bookings loads","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":12,"result":"PASS","severity":null,"viewport":"desktop","title":"capacities ascending (all 30); after qr-submit exactly one 'Talebi geri çek'; focus on qr-receipt-title","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":13,"result":"PASS","severity":null,"viewport":"desktop","title":"/profile Kaydet → toast 'Kaydedildi', activeElement = profile-save","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":14,"result":"PASS","severity":null,"viewport":"phone","title":"book sheet and bell panel bottom = 844; withdraw-confirm not opened","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":17,"result":"PASS","severity":null,"viewport":"desktop","title":"2026-11-12 cells 'Geçmiş gün', no 'başladı', no room-alternatives; today's started periods 'Bu ders saati başladı'","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":18,"result":"NOT RUN","severity":null,"viewport":"-","title":"approver-side check belongs to the admin lane","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":19,"result":"NOT RUN","severity":null,"viewport":"-","title":"admin approvals toast","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":22,"result":"NOT RUN","severity":null,"viewport":"-","title":"admin Organizasyon save","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":23,"result":"PASS","severity":null,"viewport":"desktop+phone","title":"focus on the sheet H2 after open; phone note y550–614 in view; M-05 passes","hint":"","sha":"c72e9281"}
{"case":"R03-RT","issue":24,"result":"PASS","severity":"minor","viewport":"desktop+phone","title":"C Blok remembered after reload (desktop); phone filters sheet room-search 16px, '606' → only C 606 (18 rows); back after Göster leaves /bookings","hint":"FL-R3-NAI-005; bookings-view.tsx","sha":"c72e9281"}
{"case":"R03-§4.7","result":"PASS","severity":null,"viewport":"both","title":"no pageerror, no React #418, 0 responses ≥ 400 (except the 404 page itself); one CSS preload warning on /timetable","hint":"","sha":"c72e9281"}
```
