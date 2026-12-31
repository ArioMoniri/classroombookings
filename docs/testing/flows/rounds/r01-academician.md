# R01 · academician · round 1 (December loop) · 2026-12-23

Persona: ACA (`akademisyen.test@smartsched.local`, "A. T.", TEACHER linked to instructor 157, PSY 278 / PSY 277). Cases: CASE-BANK-2026-12 §R01 · ACA (7 cases), TR, light, desktop 1440×900 + phone 390×844 (touch, `touch.mjs`, `assertTouch` before every reading).
Snapshot: frontend `83862830` (built copy) · backend `6920600e` (live checkout) · shared stack web :3610, API :8610, SMTP sink dir `scratchpad/mail-base` · `uptime` at start 07:45 (up 37 min, load 7.29/4 cores); the host rebooted mid-round, stack restored from the round snapshot, resumed 11:45 (up 3 min, load 8.23/4 cores). Timing rows are advisory.
Dates: TODAY 2026-12-23 · BT = `2027-BAHAR` (id 4, 1 Feb–14 May 2027) · D1 2027-02-04 (Thu) · D2 2027-02-08 · D3 2027-02-18 · D4 2027-02-25 · D5 2027-03-04 · D6 2027-03-11 · Chromium headless shell 1243 (the 1194 build README §3 names is not installed; `executablePath` set), Playwright library 1.56.1.
Preconditions found: `approval_mode=all`, personas seeded, BT active; **no published run on any term** (`published_run_id: null` for Güz, Bahar 2026, Final): G0 / B0 of README §4.2 are absent, so every case that reads the published timetable is BLOCKED (see "Not run").
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-1/academician/` — `shots/`, `curl/`, `logs/{console,http,mobile}-<vp>.jsonl`, `results-<vp>.json`, `scripts/{lib,run}.mjs` (re-runnable: `node run.mjs <desktop|phone> [case…]`).
Shared stack: the admin tester reacted to the hand-over (A 207 request rejected with "Oda uygun değil: Oda o gün bakımda") during the run; the C 606 · D2 · P1 slot was taken by an approved ACA booking between the desktop and the phone pass (see ACA-4/5 phone).

## BLUF

Counts (cases × viewports, 14 rows): **PASS 8 · FAIL 0 · BLOCKED 5 · INCONCLUSIVE 1** · 10 findings: 0 blocker · 1 major · 8 minor · 1 trivial.
The academician can request a room (one or two periods), read it in Taleplerim, see the bell, withdraw, and switch language on both viewports. What hurts:
1. React #418 (hydration mismatch) on `/moderation/me` on desktop, 3 of 4 loads (FL-R1-ACA-003).
2. A request in a BT week needs **two presses**, and the second button says "Yine de rezerve et" under approval-first, although it sends a request (FL-R1-ACA-001).
3. Every `/bookings` load for a BT date logs a 409 console error (`/bookings/dates?term_id=4`: today is outside the term) (FL-R1-ACA-002).
4. Phone sheets (book sheet, bell panel, withdraw confirm) sit 40 px below the viewport bottom; the M-04 reading fails on every sheet (FL-R1-ACA-005).
5. Taleplerim offers "Yalnız P3 saatini geri çek" before "2 saatin hepsini geri çek": the persona withdrew half a request (FL-R1-ACA-006).

## Step table

| Flow | Step | Persona | Viewport | Result | Taps | Focus after | Evidence | Issue |
|---|---|---|---|---|---|---|---|---|
| R01 | login (+ welcome dialog "SmartSched'e hoş geldiniz, A.", dismissed with "Sonra") | ACA | desktop | PASS | 3 (+1) | – | `shots/R01-ACA-1-desktop-exception.png` (welcome) | – |
| R01 | login | ACA | phone | PASS | 3 | – | `logs/mobile-phone.jsonl` (landing battery all PASS) | – |
| R01 | R01-ACA-1 `/my-classes` | ACA | desktop | BLOCKED | 7 | BODY (after 6× prev) | `shots/R01-ACA-1-desktop-guz.png`, `-bt.png` | no G0: `/me/classes/week` returns `classes: []` for 2026-11-09 … ; BT week shows `my-classes-empty` ("Bu hafta yayımlanan çizelgede dersiniz yok."), no error — that half PASS |
| R01 | R01-ACA-1 `/my-classes` | ACA | phone | BLOCKED | 8 | BODY | `shots/R01-ACA-1-phone-guz.png`, `-bt.png` | as desktop; Derslerim is under "Diğer" (FL-R1-ACA-007) |
| R01 | M-all@/my-classes | ACA | phone | PASS | – | – | `logs/mobile-phone.jsonl` case R01-ACA-1 | M-01/02/03/07/09/11 PASS; `touchState {coarse:true, hoverNone:true, maxTouchPoints:1, controlHmd:"44px"}` |
| R01 | R01-ACA-2 A 207 · D1 · P3–P4 "Telafi dersi" | ACA | desktop | PASS | 5 | grid cell `A 207, P3 … Talep bekliyor · Siz` | `shots/R01-ACA-2-desktop-sheet.png`, `-after.png`, `curl/R01-ACA-2-desktop-post-bookings.txt` | 202 via `POST /bookings/multi` + `/multi/{id}/create`, two PENDING bookings in group 2; heading "A 207 · P3–P4", button "2 ders saati için talep et"; FL-R1-ACA-001, FL-R1-ACA-002 |
| R01 | R01-ACA-2 | ACA | phone | PASS | 5 | `P` "303 boş ders saati 17 derslikte…" (slot list summary, not BODY) | `shots/R01-ACA-2-phone-sheet.png`, `-after.png`, `curl/R01-ACA-2-phone-post-bookings.txt` | 202, group 3; slot label "A 207, Per 4 Şub, P3 10:10–10:50 için talep et (onay gerekir)"; FL-R1-ACA-001 |
| R01 | M-04/M-05/M-10/M-12@/bookings book sheet | ACA | phone | PASS (M-04 FAIL) | – | – | results-phone.json R01-ACA-2 notes | M-05 `book-submit` top 788 / bottom 832 free at every scroll; M-12 note field top 228 bottom 292 of 508 uncovered, meta has `interactive-widget=resizes-content`, primary visible; M-10 one column; M-04 box y 88 h 796 → bottom 884 > 844 (FL-R1-ACA-005) |
| R01 | R01-ACA-3 `/moderation/me` | ACA | desktop | PASS | 1 | – | `shots/R01-ACA-3-desktop.png` | room requests first ("Taleplerim · 1 bekliyor"), **one row** "A 207 Bekliyor Per 4 Şub · P3–P4 (10:10–11:40)" (T-R1-13 verified); "Ders planlama taleplerim: Talep yok", "Tercihlerim 0/0/0" below; no "bağlı değil"; PSY 277 wishes absent (no data on this stack); FL-R1-ACA-003, FL-R1-ACA-010 |
| R01 | R01-ACA-3 | ACA | phone | PASS | 1 | – | `shots/R01-ACA-3-phone.png` | same list as cards; rows for the rejected and withdrawn A 207 requests show status + reason inline |
| R01 | M-all@/moderation/me | ACA | phone | PASS | – | – | `logs/mobile-phone.jsonl` case R01-ACA-3 | M-01/02/03/07/09/11 PASS |
| R01 | R01-ACA-4 C 606 · D2 · P1 "Ders tekrarı" + bell | ACA | desktop | PASS | 5 (+1 group) | grid cell (sheet closed) | `shots/R01-ACA-4-desktop-sheet.png`, `-after.png`, `-bell.png`, `curl/R01-ACA-4-desktop-post-bookings.txt` | 202, booking 9 PENDING; toast "C 606 için talebiniz gönderildi. Onaycı karar verince size bildirilecek."; bell panel: "Talebiniz alındı: C 606, 08.02.2027 P1…", no decision; badge counts the earlier A 207 items; FL-R1-ACA-008 |
| R01 | R01-ACA-4 | ACA | phone | BLOCKED | 1 | – | `shots/R01-ACA-4-phone-nocell.png` | shared stack: C 606 D2 P1 already **approved** for ACA (another tester's action) → no free slot; bell half run: bell 44×44, panel "Talebiniz alındı: A 207…", no decision on the new request (PASS); M-04 panel box y 304 h 580 → 884 (FL-R1-ACA-005) |
| R01 | R01-ACA-5 withdraw C 606 | ACA | desktop | PASS | 3 | `BUTTON[my-request-8]` (the row) | `shots/R01-ACA-5-desktop-confirm.png`, `-after.png`, `curl/R01-ACA-5-desktop-withdraw.txt`, `curl/R01-ACA-5-admin-inbox.txt` | `POST /approvals/8/withdraw` 200; toast "Talep geri çekildi."; row "C 606 Geri çekildi … Geri çekildi Çar 23 Ara 14:55"; admin inbox before `[8 C 606 PENDING]`, after `[9, 10 A 207 PENDING]` |
| R01 | R01-ACA-5 (deviation: A 207 group, no pending C 606) | ACA | phone | PASS | 3 | `BUTTON[my-request-9]` | `shots/R01-ACA-5-phone-confirm.png`, `-after.png`, `curl/R01-ACA-5-phone-withdraw.txt` | first visible button "Yalnız P3 saatini geri çek" → row becomes MIXED "P3 Geri çekildi · P4 Bekliyor" (FL-R1-ACA-006); M-05 confirm top 738 free; M-04 box bottom 884 (FL-R1-ACA-005) |
| R01 | R01-ACA-6 `/bookings?date=2026-11-12` blocked cell | ACA | desktop | INCONCLUSIVE | 1 | – | `shots/R01-ACA-6-desktop.png` | no timetable block (no G0); all 360 cells `unavailable`, label "Bu ders saati başladı"; sheet "Rezerve edilemez · Bu ders saati başladı · Bu saatte boş derslikler · Kapat", no `book-submit` (nothing to book: PASS half); wording FL-R1-ACA-009 |
| R01 | R01-ACA-6 | ACA | phone | BLOCKED | 0 | – | `shots/R01-ACA-6-phone.png` | slot list says "Bu gün rezerve edebileceğiniz boş ders saati yok." — no cell to tap; nothing offered (good), no "Ders programı" reason to read |
| R01 | R01-ACA-7 language EN → `/my-bookings` → TR | ACA | desktop | PASS | 4 | BODY after save | `shots/R01-ACA-7-desktop-profile-en.png`, `-mybookings-en.png`, `-mybookings-tr.png` | `PUT /auth/profile` 200 ×2; toasts "Saved" / "Kaydedildi"; EN screens: no Turkish word; TR screens: no English word; FL-R1-ACA-004 |
| R01 | R01-ACA-7 | ACA | phone | PASS | 4 | `BUTTON[profile-save]` "Save" | `shots/R01-ACA-7-phone-*.png` | same; M-03 no text < 11 px in either language, inputs ≥ 16 px |
| R01 | M-all@/my-bookings (EN and TR) | ACA | phone | PASS | – | – | `logs/mobile-phone.jsonl` case R01-ACA-7 | M-01/02/03/07/11 PASS; M-09 in EN: no `aria-current` tab (`present` but `pass:null`, see FL-R1-ACA-010 note) |

Checks on every step (README §4.7): no response ≥ 500; no unexpected 401/403; console errors: the 409 of FL-R1-ACA-002 on every BT `/bookings` load, React #418 on `/moderation/me` desktop; no English word in TR mode on any touched surface (the bell item "Administrator talebinizi reddetti" carries the admin account's display name, not a UI string). Busy labels: "Geri çekiliyor…" with `aria-busy` on the withdraw confirm (seen in the DOM, not timed). M-14 not run (load > cores on the shared host).

## Findings

### FL-R1-ACA-001 (minor, ux) Request in an unpublished week needs two presses and the second button says "rezerve et"
- Step: R01-ACA-2, R01-ACA-4 · desktop, phone
- Expected: one press of "2 ders saati için talep et" / "Talep et" sends the request (202) and a toast confirms; any warning about the missing timetable is shown before, in the sheet, not as a second press
- Actual: first press shows "Bu hafta ders programı yayımlanmamış … Yine de rezerve etmek istiyorsanız "Yine de rezerve et" düğmesine bir kez daha basın." and the button relabels to **"Yine de rezerve et"**; only the second press posts. Under `approval_mode=all` the verb is wrong (it is a request, the cell itself says "Talep et · Onay gerekir"); the blue "Bu derslik onay gerektirir" card appears at the same time, so the persona reads two notices and one misleading button. The paragraph carries `data-testid=book-no-timetable-confirm` although it is not the control.
- Evidence: `shots/R01-ACA-2-desktop-after.png` (first press state), `results-desktop.json` R01-ACA-2 notes
- Seen before as: T-R2-16 (helper text promises a request) — the confirm step was not covered
- File hints: `smartsched/frontend/src/components/bookings/book-sheet.tsx` (no-timetable confirm, `bookVerbKey`), `messages/tr.json` `reserve.book.noTimetable*`

### FL-R1-ACA-002 (minor) 409 console error on every `/bookings` load for a BT date
- Step: R01-ACA-2, R01-ACA-4 · desktop, phone
- Expected: no console error; the term's dates are requested for the selected date
- Actual: `GET /api/v1/bookings/dates?term_id=4` → 409 `{"code":"calendar","message":"23.12.2026 is outside term 2027-BAHAR (01.02.2027-14.05.2027)"}` on each load of `/bookings?date=2027-02-0x`; the grid still renders. The message is English only.
- Evidence: `logs/http-desktop.jsonl`, `logs/http-phone.jsonl` (`"s":409`), `logs/console-*.jsonl`
- Seen before as: – (new)
- File hints: `smartsched/frontend/src/lib/api/*` dates query (sends no `date`), `smartsched/backend/app/api/v1/bookings.py` `/dates`

### FL-R1-ACA-003 (major) React #418 hydration error on `/moderation/me` (desktop)
- Step: R01-ACA-3, R01-ACA-5 · desktop (3 of 4 loads; not seen on phone)
- Expected: no `pageerror` / console error on the academician's main screen
- Actual: "Minified React error #418 … args[]=HTML" after navigation to Taleplerim; the page renders correctly afterwards
- Evidence: `logs/console-desktop.jsonl` (case R01-ACA-5)
- Seen before as: F-RF2-2 (same error on `/my-bookings?series=1`) — `reopened` on a second route
- File hints: `smartsched/frontend/src/components/moderation/moderation-console.tsx` (`MyRequests`), `components/approvals/my-requests.tsx` (date formatting on the server vs client?)

### FL-R1-ACA-004 (minor) Focus falls to `<body>` after the profile save on desktop
- Step: R01-ACA-7 · desktop (phone keeps focus on `profile-save`)
- Expected: after "Kaydet" focus stays on the save button or moves to a heading (README §4.7, U-07)
- Actual: `document.activeElement` = BODY after the toast "Kaydedildi"; also BODY after six `my-classes-prev` presses on `/my-classes` (both viewports)
- Evidence: `results-desktop.json` R01-ACA-7 `focus`, R01-ACA-1 `focus`
- Seen before as: R1-A-15 (October) — `reopened` for the profile save on desktop
- File hints: `smartsched/frontend/src/components/profile/*` save handler; `components/my-classes/my-classes-view.tsx` week nav

### FL-R1-ACA-005 (minor, M-04) Phone sheets extend 40 px below the viewport
- Step: R01-ACA-2 (book sheet), R01-ACA-4 (bell panel), R01-ACA-5 (withdraw confirm) · phone
- Expected: M-04 — the sheet's bottom edge equals the viewport bottom (±2 px)
- Actual: every `[role=dialog]` box ends at y 884 on an 844 px viewport (book sheet y 88 h 796; bell panel y 304 h 580; confirm y 671 h 213). The primary actions stay visible (M-05 PASS), so this is a hidden 40 px tail (bounce padding or safe-area inset applied twice), but the snippet and a landscape/short viewport would show cut content.
- Evidence: `results-phone.json` R01-ACA-2/4/5 notes (`M-04 …`), `shots/R01-ACA-2-phone-sheet.png`
- Seen before as: – (new)
- File hints: `smartsched/frontend/src/components/ui/sheet.tsx` / dialog popup `bottom`/`pb-safe` classes

### FL-R1-ACA-006 (minor, ux) Per-period withdraw comes before "withdraw all" on a two-period request
- Step: R01-ACA-5 · phone (desktop row for a single request has only "Talebi geri çek")
- Expected: the row's first action withdraws the whole request; the per-period variant is secondary or asked in the confirm ("hepsi / yalnız P3")
- Actual: the expanded A 207 P3–P4 row shows "Yalnız P3 saatini geri çek" first and "2 saatin hepsini geri çek" below; the persona taps the first one, the row turns into a MIXED "P3 Geri çekildi · P4 Bekliyor" and the admin inbox keeps a half request (ids 9 withdrawn, 10 pending)
- Evidence: `shots/R01-ACA-5-phone-after.png`, `curl/R01-ACA-5-admin-inbox.txt`
- Seen before as: T-R1-13 follow-up (two-period rows)
- File hints: `smartsched/frontend/src/components/approvals/my-requests.tsx` (`WithdrawButton` order, lines ~127–130)

### FL-R1-ACA-007 (minor, ux) "Derslerim" is two taps away on the phone
- Step: R01-ACA-1 · phone
- Expected: the academician's own classes reachable from the tab bar or the first screen
- Actual: tab bar = Rezerve et · Takvim · Benim · Talepler · Diğer; Derslerim only under "Diğer" (2 taps), and the welcome card lists Hızlı rezervasyon / Taleplerim / Rezervasyonlarım / Takvimime ekle but not Derslerim. Enhancement: swap "Rezerve et" or put Derslerim into "Benim".
- Evidence: `logs/mobile-phone.jsonl` landing M-09 items, `results-phone.json` R01-ACA-1 notes
- File hints: `smartsched/frontend/src/components/shell/tab-bar.tsx`, `nav-config.ts`

### FL-R1-ACA-008 (minor, ux) Booking a C-block room starts on A Blok; the phone slot list for C Blok has 485 entries
- Step: R01-ACA-4 · desktop (1 extra tap: group chip "C Blok (27)"), phone
- Expected: a room can be reached by typing its code or the grid remembers the last group; the phone slot list offers a room filter
- Actual: `/bookings` always opens on "A Blok (20)"; the persona must know the block; on the phone the C Blok free-slot list is 485 buttons long with no room search ("Filtreler" has no room field), so C 606 is a long scroll
- Evidence: `shots/R01-ACA-4-desktop-nocell.png` (A/C chips), `results-phone.json` R01-ACA-4 notes
- File hints: `smartsched/frontend/src/components/bookings/bookings-view.tsx` (group default), `free-slots-list.tsx`

### FL-R1-ACA-009 (minor) Past day cells say "Bu ders saati başladı" and offer alternatives
- Step: R01-ACA-6 · desktop
- Expected: a cell six weeks in the past explains the day is past (U-04), offers nothing
- Actual: every cell of 2026-11-12 reads "A 101, P1, 08:30–09:10, Bu ders saati başladı"; the slot sheet says "Rezerve edilemez · Bu ders saati başladı" and still shows the "Bu saatte boş derslikler" link, which leads to a search for a past slot. Nothing can be booked (good). The phone says "Bu gün rezerve edebileceğiniz boş ders saati yok." — the better wording.
- Evidence: `shots/R01-ACA-6-desktop.png`, `results-desktop.json` R01-ACA-6 notes
- Seen before as: PER-F10 (reason wording for past periods) — `reopened` for past days
- File hints: `smartsched/frontend/src/components/bookings/grid-model.ts` reason mapping, `room-info-sheet.tsx` / slot info alternatives

### FL-R1-ACA-010 (trivial) Count badges read without a separator; EN tab bar has no current tab on `/my-bookings`
- Step: R01-ACA-3 (headings "Taleplerim2 bekliyor"), R01-ACA-7 phone EN (M-09 `pass:null`: items present, none `aria-current="page"` while the TR pass had one)
- Expected: "Taleplerim · 2 bekliyor" in the accessible text; the tab bar marks the current item in both languages
- Actual: as above
- Evidence: `results-desktop.json` R01-ACA-3 `headings`, `logs/mobile-phone.jsonl` R01-ACA-7 M-09
- Seen before as: T-R2-25 ("PSY 277Teori")
- File hints: `components/moderation/moderation-console.tsx` heading badge; `components/shell/tab-bar.tsx` `aria-current` in EN

## Not run / blocked

- R01-ACA-1 (both viewports) and R01-ACA-6 (phone; desktop INCONCLUSIVE): **no published run** on the shared stack (`published_run_id: null` on every term; runs 1–6 are grid imports, none published). `/my-classes` cannot show PSY 277 and `/bookings?date=2026-11-12` has no "Ders programı" block. The BT-week empty state and the past-day refusal were checked and pass.
- R01-ACA-4 phone: C 606 · D2 · P1 was already an approved ACA booking when the phone pass reached it (created and approved by another tester during the run); the request half is BLOCKED, the bell half PASS.
- R01-ACA-5 phone: run on the phone's own A 207 request instead of C 606 (deviation noted in the row).
- Hand-over: `handover.jsonl` row `R01-ACA-2` (approval group 2, ids 4/5, A 207 D1 P3–P4) — the admin rejected it during the run ("Oda uygun değil: Oda o gün bakımda" seen in Taleplerim and in the bell). For R01-ADM-8 the pending A 207 P4 request (approval id 10) remains; C 606 D2 P1 cannot be re-requested (slot approved).
- M-13, M-14, M-15, M-16 not run (shared host, load > cores). Tablet not in this round.

## Enhancement rows (not bugs)

- Welcome dialog on first desktop login (4 cards + tour) before the first screen; "Sonra" dismisses; the sidebar keeps a "Başlarken 2/5" card. Fine for a first visit; the persona would like a "Derslerim" card in it (FL-R1-ACA-007).
- The two-period request needs 5 taps (cell, P4 chip, note, press, press). Without FL-R1-ACA-001 it would be 4.
- Taleplerim keeps withdrawn and rejected rows of the same slot in the same list (3 × "A 207 Per 4 Şub · P3–P4" after the round); a "Geçmişim" split for decided rows would shorten the list.

```jsonl
{"case":"R01-ACA-1","persona":"academician","viewport":"desktop","result":"BLOCKED","severity":"-","title":"no published Güz run: /my-classes empty for 2026-11-09; BT week shows my-classes-empty","hint":"precondition G0 missing on the shared stack","evidence":["shots/R01-ACA-1-desktop-guz.png","shots/R01-ACA-1-desktop-bt.png"],"sha":"6920600e"}
{"case":"R01-ACA-1","persona":"academician","viewport":"phone","result":"BLOCKED","severity":"minor","title":"same; Derslerim only under Diğer (2 taps)","issue":"FL-R1-ACA-007","hint":"components/shell/tab-bar.tsx","evidence":["shots/R01-ACA-1-phone-guz.png"],"sha":"6920600e"}
{"case":"R01-ACA-2","persona":"academician","viewport":"desktop","result":"PASS","severity":"minor","title":"202, two periods one row; second press 'Yine de rezerve et' under approval-first; 409 console error","issue":"FL-R1-ACA-001, FL-R1-ACA-002","hint":"components/bookings/book-sheet.tsx","evidence":["shots/R01-ACA-2-desktop-after.png","curl/R01-ACA-2-desktop-post-bookings.txt"],"sha":"6920600e"}
{"case":"R01-ACA-2","persona":"academician","viewport":"phone","result":"PASS","severity":"minor","title":"202; M-05/M-10/M-12 PASS; M-04 sheet bottom 40 px below viewport","issue":"FL-R1-ACA-001, FL-R1-ACA-005","hint":"components/ui/sheet.tsx","evidence":["shots/R01-ACA-2-phone-sheet.png","curl/R01-ACA-2-phone-post-bookings.txt"],"sha":"6920600e"}
{"case":"R01-ACA-3","persona":"academician","viewport":"desktop","result":"PASS","severity":"major","title":"one row for P3–P4 (T-R1-13 verified); React #418 on /moderation/me","issue":"FL-R1-ACA-003, FL-R1-ACA-010","hint":"components/approvals/my-requests.tsx hydration","evidence":["shots/R01-ACA-3-desktop.png","logs/console-desktop.jsonl"],"sha":"6920600e"}
{"case":"R01-ACA-3","persona":"academician","viewport":"phone","result":"PASS","severity":"-","title":"cards, M-all PASS","evidence":["shots/R01-ACA-3-phone.png","logs/mobile-phone.jsonl"],"sha":"6920600e"}
{"case":"R01-ACA-4","persona":"academician","viewport":"desktop","result":"PASS","severity":"minor","title":"202 C 606; bell shows 'Talebiniz alındı', no decision; grid opens on A Blok (extra tap)","issue":"FL-R1-ACA-008","hint":"components/bookings/bookings-view.tsx group default","evidence":["shots/R01-ACA-4-desktop-after.png","shots/R01-ACA-4-desktop-bell.png"],"sha":"6920600e"}
{"case":"R01-ACA-4","persona":"academician","viewport":"phone","result":"BLOCKED","severity":"minor","title":"slot already approved by another tester; bell 44 px, panel M-04 bottom 884","issue":"FL-R1-ACA-005","hint":"shared stack","evidence":["shots/R01-ACA-4-phone-nocell.png","shots/R01-ACA-4-phone-bell.png"],"sha":"6920600e"}
{"case":"R01-ACA-5","persona":"academician","viewport":"desktop","result":"PASS","severity":"-","title":"withdraw 200, 'Talep geri çekildi.', focus on the row, admin inbox cleared","evidence":["shots/R01-ACA-5-desktop-after.png","curl/R01-ACA-5-desktop-withdraw.txt","curl/R01-ACA-5-admin-inbox.txt"],"sha":"6920600e"}
{"case":"R01-ACA-5","persona":"academician","viewport":"phone","result":"PASS","severity":"minor","title":"deviation (A 207); per-period withdraw listed first → half request withdrawn","issue":"FL-R1-ACA-006","hint":"components/approvals/my-requests.tsx WithdrawButton order","evidence":["shots/R01-ACA-5-phone-after.png"],"sha":"6920600e"}
{"case":"R01-ACA-6","persona":"academician","viewport":"desktop","result":"INCONCLUSIVE","severity":"minor","title":"no timetable block (no G0); past cells 'Bu ders saati başladı' + alternatives link","issue":"FL-R1-ACA-009","hint":"components/bookings/grid-model.ts reasons","evidence":["shots/R01-ACA-6-desktop.png"],"sha":"6920600e"}
{"case":"R01-ACA-6","persona":"academician","viewport":"phone","result":"BLOCKED","severity":"-","title":"no cell to tap; 'Bu gün rezerve edebileceğiniz boş ders saati yok.'","evidence":["shots/R01-ACA-6-phone.png"],"sha":"6920600e"}
{"case":"R01-ACA-7","persona":"academician","viewport":"desktop","result":"PASS","severity":"minor","title":"EN/TR switch clean; focus BODY after save","issue":"FL-R1-ACA-004","hint":"components/profile save handler","evidence":["shots/R01-ACA-7-desktop-mybookings-en.png"],"sha":"6920600e"}
{"case":"R01-ACA-7","persona":"academician","viewport":"phone","result":"PASS","severity":"trivial","title":"EN/TR clean, M-03 PASS both; EN tab bar without aria-current","issue":"FL-R1-ACA-010","hint":"components/shell/tab-bar.tsx","evidence":["shots/R01-ACA-7-phone-mybookings-en.png","logs/mobile-phone.jsonl"],"sha":"6920600e"}
```
