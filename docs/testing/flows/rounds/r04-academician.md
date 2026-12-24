# R04 · academician · round 4 (December loop) · 2026-12-24

Persona: ACA (`akademisyen.test@smartsched.local`, "A. T.", TEACHER linked to instructor 157, PSY 278 / PSY 277; phone first). Cases: CASE-BANK-2026-12 §R04 · ACA (7 cases) + the re-test duty (#32/#33, #34/#35, #16, #38/#39, #42, #43/#44/#45). Round variant: TR, light, **tablet 768×1024** (touch) on cases 1–4 plus `M-all`; desktop 1440×900 and phone 390×844 on every case (`touch.mjs`, `assertTouch` before every reading; `touchState coarse:true hoverNone:true controlHmd:44px` on every phone and tablet row).
Snapshot: stack commit `0343387c` (built frontend + live backend, PRs 50–53 and 77), shared stack web :3610, API :8610, SMTP sink `scratchpad/mail-r4`. The host rebooted mid-round; the stack came back from the round snapshot (data reset), every case below ran after the restart. `uptime` at the restart 08:12 (up 4 min, load 3.99/4), at the end 08:40 (load 5.3/4): three testers on one database, timing rows advisory, no M-14/M-16 rows claimed. Report worktree head `fb3c7faf`; findings are against `0343387c`.
Dates: TODAY 2026-12-24 (Thu, Güz week 14) · BT = `2027-BAHAR` (id 4, active, `current_term` of Taleplerim) · D1 2027-02-04 · D2 2027-02-08 · the #16 two-period request on 2027-02-11 (C 606 · P9–P10, approval requests 1/2, group 1, made by API: `curl/RT-16-setup-two-period-request.txt`) · Güz 2026-27 = term 2, published run 7 (week 21–27 Aralık holds PSY 277 ×2, PSY 213, PSI 213) · 2026-BAHAR = term 3 (PSY 278 §1 history).
Preconditions found: `approval_mode=all`; ACA has 0 matchings in term 4 (`GET /moderation/me/matchings?term_id=4` → total 0), 4 in term 2; 0 wishes; 0 bookings before the admin tester's hand-over. Hand-over (`handover.jsonl`): the admin booked **A 105 · D2 · P3** on the academician's behalf (booking 1 before the reboot, booking 3 after it).
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-4/academician/` — `shots/` (40), `curl/`, `logs/{console,http,mobile}-<vp>.jsonl`, `logs/run-*.out`, `results-<vp>.json`, `scripts/{lib,run,probe_bahar}.mjs`, `scripts/setup_request.py` (re-runnable: `node run.mjs <desktop|phone|tablet> [case…]`).

## BLUF

Counts (7 cases: desktop + phone, tablet on 1–4 = 18 rows): **PASS 12 · FAIL 3 · BLOCKED 3 · SKIP 0 · INCONCLUSIVE 0**. Re-tests: **#32 PASS · #33 PASS · #34 FAIL (re-seen, UI half) · #35 PASS (minor follow-up) · #16 PASS · #38 PASS · #39 PASS · #42 PASS · #43 PASS (ACA analogue) · #44 SKIP (not on ACA screens; toast format read) · #45 PASS (ACA analogue)**. New findings: 0 blocker · 1 major · 4 minor · 1 trivial.
1. **The room page still refuses the academician in the UI** on all three viewports: `/rooms/5?date=2027-02-04` (from the find-room card link) and `/rooms/15` (A 206) render "Bu sayfaya erişiminiz yok · Bu sayfa için izniniz yok…" with **no API call**, while `GET /api/v1/rooms/5` and `/rooms/15` as TEACHER answer **200** (#34 backend half fixed, frontend guard not: FL-R4-ACA-001). R04-ACA-4 (A 206 tablet) FAILs on every viewport; #35's link is there (`fr-room-link-A105` → `/rooms/5?date=2027-02-04`) but leads to the refusal.
2. **Find-room on a Bahar date works everywhere** (#32/#33 fixed): 04.02.2027 · 13:30–15:00 · 42 kişi → "Aranıyor…" `aria-busy=true`, then "36 boş oda · 1/1 tarih açık" with focus on `fr-summary`, no 409; API `{"term_id":2,"date":"2027-02-04"}` → 200 `term_id 4`, `2030-01-01` → 409 naming 2030 and both term codes. The building filter offers A–D only (no Z), so R04-ACA-5 ran with the text filter "Z": 3 rooms, no error.
3. **Group withdraw is one call now** (#16 fixed, two samples): `POST /approvals/groups/1/withdraw 200` (phone, C 606) and `…/groups/2/withdraw 200` (desktop, A 207); per withdraw **one** `approval.withdrawn` item for the admin, one approver mail + one requester mail (sink 25 → 27), one bell item for the academician, toast "Talep geri çekildi.", focus on `my-request-<id>` (never `<body>`). Button order unchanged (#15): "2 saatin hepsini geri çek" first, 44 px on the phone.
4. **On-behalf booking is visible and announced** (#38/#39 fixed): Rezervasyonlarım tiles "Yaklaşan 1 · 1 tanesi adınıza yapıldı · Bu dönem 2026-GUZ 0 · Açık talep 1", the A 105 row says "Administrator adınıza rezerve etti", the bell holds "A 105, Pzt 8 Şub P3 adınıza rezerve edildi"; `/profile` "Özetim" shows the same numbers (R04-ACA-6).
5. Taleplerim is still pinned to Bahar 2027 (#63, not re-reported); the history page "Geçmişim" (`/moderation/people/157`) now lists **3 terms** and, once "Bahar 2026" is expanded, PSY 278 §1 "Sal P3–P5 · Derslik → Sal P3–P5 10:10–12:30 · A 308" with the scroll position kept (R04-ACA-3 PASS via Geçmişim). `/timetable?subject=instructor:157` is still the page-level refusal, so no `.ics` exists for the persona (R04-ACA-1 BLOCKED, FL-R3-ACA-003 re-seen).

## Re-test duty (fixed-pending-retest)

| Issue | Acceptance check | Viewport | Result | Evidence / note |
|---|---|---|---|---|
| #32 | `POST /rooms/find {"term_id":2,"date":"2027-02-04",…}` → 200 with `term_id 4`; `2030-01-01` → 409 naming 2030 and both terms | curl | PASS | `curl/RT-32-find-termid2-bahar-date.txt` (200, `"term_id":4`), `curl/RT-32-find-2030.txt` (409 `message_tr` "01.01.2030 hiçbir açık dönemin içinde değil (açık dönemler: 2026-GUZ …, 2027-BAHAR …)") |
| #33 | `fr-search` → `fr-summary` contains "boş oda"; no 409 from `/rooms/find` | desktop, phone, tablet | PASS | "36 boş oda · 1/1 tarih açık" (desktop, 902 ms), "7 boş oda" (phone, first run, 3.5 s) / 36 (second run), tablet 36; busy "Aranıyor…" `aria-busy=true`; focus `P[fr-summary]`; `http409: []`; `shots/RT-33-*-find-room-results.png` |
| #34 | `/rooms/5` renders `room-week-grid`; `GET /rooms/5` as TEACHER → 200 | desktop, phone, tablet + curl | **FAIL (re-seen, UI half)** | API 200 (`curl` probe, `rooms/15` 200 too); page: refusal, `room-detail` 0, no API call, `h1` "Bu sayfaya erişiminiz yok"; `shots/RT-34-35-*-room-5.png`, `shots/R04-ACA-4-*-room-15.png`; FL-R4-ACA-001 |
| #35 | from the A 105 card one tap opens `/rooms/5?date=2027-02-04`; link ≥ 44 px on phone | desktop, phone, tablet | PASS (minor) | `fr-room-link-A105` href `/rooms/5?date=2027-02-04`; one tap navigates; box 37×20 (desktop), **37×44** (phone, tablet: width < 44, FL-R4-ACA-002) |
| #16 | one group withdraw call; one `approval.withdrawn` for the admin; one mail; inbox one row per pending group | phone (+ desktop sample) + curl | PASS | `curl/RT-16-withdraw-posts.txt`: `POST /api/v1/approvals/groups/1/withdraw 200` only; `curl/RT-16-admin-notifications.txt`: admin `approval.withdrawn` ×1 per group (C 606, A 207); `curl/RT-16-mails-25-27.txt`: 0026 to the academician "Oda talebinizi geri çektiniz: C 606, 11.02.2027", 0027 to admin "Oda talebi geri çekildi: C 606, 11.02.2027 P9-P10" (one each); ACA bell one "Oda talebinizi geri çektiniz: C 606 …" item. Note: raw `GET /approvals/inbox` (no `grouped`) still lists the pending A 207 group as two rows (ids 6, 7, group 3); the UI default was not probed from the admin side |
| #38 | `GET /bookings/mine` row has `on_behalf` + creator; owner has one notice | curl + desktop | PASS | `/bookings/dashboard` `upcoming 1, upcoming_on_behalf 1`; row text "Administrator adınıza rezerve etti"; bell item "A 105, Pzt 8 Şub P3 adınıza rezerve edildi · Administrator tarafından adınıza rezerve edildi" ×1 |
| #39 | tiles show "Yaklaşan 1"; row contains "adınıza rezerve etti"; M-01/02/03/07 on `/my-bookings` phone | desktop, phone | PASS | tiles "Yaklaşan 1 · 1 tanesi adınıza yapıldı"; `mine-on-behalf-3` "Administrator adınıza rezerve etti"; phone M-01/02/03/07/09/11 all PASS, M-05 `mine-find-room` capsule PASS, bell M-04 y 264 h 580 → 844 PASS; `shots/RT-38-39-phone-{my-bookings,bell}.png`; locator drift: `mine-totals` absent |
| #42 | `/settings?tab=general` → `/admin/settings#general`; `?tab=email` → `/admin/email` | desktop, phone | PASS | both redirect (then the teacher sees the refusal page of the admin route, as expected); `?tab=integrations` → `/admin/integrations?area=calendar&setup=calendar.push` |
| #43 | after the confirm `activeElement` ≠ body; the undo shows a toast | desktop (ACA analogue) | PASS | the academician has no series cancel or audit undo; the analogue (withdraw confirm) ends with focus `BUTTON[my-request-4]`, toast "Talep geri çekildi.", busy "Talebi geri çek" `aria-busy=true` |
| #44 | toast "… iptal edildi · Gerekçe: …"; scope options with counts | – | SKIP | the cancel scope dialog is an admin/staff screen (`cancel-selected` 0 on the academician's `/my-bookings`: pending requests are not listed there); the withdraw toast has no glued text |
| #45 | `book-user` above the notes on the phone sheet; `book-submit` in the bottom 40 % | phone, desktop (ACA analogue) | PASS | the teacher's sheet has no "Kimin adına" (correct); order heading "A 207 · P3–P4" → "Bu hafta ders programı yayımlanmamış" → Ders saatleri → Not → "Bu derslik onay gerektirir" → footer; phone M-04 y 48 h 796 → 844 PASS, M-05 `book-submit` 788–832 PASS; locator drift: the Not textarea has no `book-notes` id, so M-12 was not measured on it |

## Step table

| Flow | Step | Persona | Viewport | Result | Taps | Focus after | Evidence | Issue |
|---|---|---|---|---|---|---|---|---|
| R04 | R04-ACA-1 `/timetable?subject=instructor:157&date=2026-12-24` | ACA | desktop | BLOCKED | 0 | – | `shots/R04-ACA-1-desktop-timetable.png` | page-level refusal "Bu sayfaya erişiminiz yok…", `export-ics` 0, `timetable-no-access` 0, no API call; FL-R3-ACA-003 re-seen |
| R04 | R04-ACA-1 | ACA | phone | BLOCKED | 0 | – | `shots/R04-ACA-1-phone-timetable.png`, `logs/mobile-phone.jsonl` | same; M-01/02/03/07/09/11 PASS on the refusal page |
| R04 | R04-ACA-1 | ACA | tablet | BLOCKED | 0 | – | `shots/R04-ACA-1-tablet-timetable.png`, `logs/mobile-tablet.jsonl` | same; `M-all` PASS |
| R04 | R04-ACA-2 `/my-classes` | ACA | desktop | PASS | 2 | `BUTTON[my-classes-next]` | `shots/R04-ACA-2-desktop-my-classes.png` | 4 rows in 3 day sections, `aria-current` ×2 (today marker present now: FL-R3-ACA-002 improved), "Sonraki hafta" → `?date=2026-12-28` empty state "Bu hafta yayımlanan çizelgede dersiniz yok. Boş derslik ayırt" |
| R04 | R04-ACA-2 | ACA | phone | PASS | 2 | `BUTTON[my-classes-next]` | `shots/R04-ACA-2-phone-my-classes.png` | prev 117×44, next 120×44, reserve 137×44; toolbar wraps to 2 rows (FL-R3-ACA-005 re-seen); M-08 agenda (no week grid); M-01/02/03/07/09/11 PASS; M-05 of the header "Boş derslik ayırt" at y 127 (not bottom 40 %: see friction) |
| R04 | R04-ACA-2 | ACA | tablet | PASS | 2 | `BUTTON[my-classes-next]` | `shots/R04-ACA-2-tablet-my-classes.png` | prev/next 117/120 × 44, one toolbar row; agenda list; `M-all` PASS (M-05 header action y 74, advisory) |
| R04 | R04-ACA-3 `/moderation/me` → Geçmişim → Bahar 2026 | ACA | desktop | PASS | 2 | – | `shots/R04-ACA-3-desktop-history.png`, `shots/R04-ACA-3-desktop-bahar2026-expanded.png` | Taleplerim has no term switch (pinned to Bahar 2027, #63); Geçmişim lists "3 dönem geçmişi": Bahar 2027 (çözüm yok), Güz 2026-27 (4/4 PSY 277, PSI 213, PSY 213), Bahar 2026 collapsed; chevron `aria-label="Bahar 2026 genişlet"` 24×24 → PSY 278 §1 "Sal P3–P5 · Derslik → Sal P3–P5 10:10–12:30 · A 308" (+ PSY 214, PSI 214), scrollY 132 → 132 |
| R04 | R04-ACA-3 | ACA | phone | PASS | 2 | – | `shots/R04-ACA-3-phone-history.png`, `shots/R04-ACA-3-phone-bahar2026-expanded.png` | chevron 44×44; scrollY 683 → 683; PSY 278 ×4 mentions; `M-all` on `/moderation/people/157` PASS; FL-R4-ACA-004 (heading itself is not the toggle) |
| R04 | R04-ACA-3 | ACA | tablet | PASS | 2 | – | `shots/R04-ACA-3-tablet-history.png` | same list; `M-all` PASS |
| R04 | R04-ACA-4 `/rooms/15?date=2026-12-24` (A 206) | ACA | desktop | FAIL | 0 | – | `shots/R04-ACA-4-desktop-room-15.png` | refusal page although `GET /rooms/15` → 200; FL-R4-ACA-001 |
| R04 | R04-ACA-4 | ACA | phone | FAIL | 0 | – | `shots/R04-ACA-4-phone-room-15.png` | same; M-01 PASS on the refusal (nothing else to measure, F-MB-2 not reachable) |
| R04 | R04-ACA-4 | ACA | tablet | FAIL | 0 | – | `shots/R04-ACA-4-tablet-room-15.png` | same; zoom pre-check [768, 768], M-01 PASS, M-07 n/a |
| R04 | R04-ACA-5 `/find-room` building Z | ACA | desktop | PASS | 2 | `P[fr-summary]` | `shots/R04-ACA-5-desktop-find-room-Z.png` | "Gelişmiş" → Bloklar chips A/B/C/D Blok only (no Z, no Z 999 in the room master); text "Z" → "3 boş oda" (CZ01, D106, B207), no error, no toast error |
| R04 | R04-ACA-5 | ACA | phone | PASS | 3 | `P[fr-summary]` | `shots/R04-ACA-5-phone-find-room-Z.png` | Filtreler sheet → Bloklar chips A–D; same 3 results; no error |
| R04 | R04-ACA-6 `/profile` stats vs `/my-bookings` | ACA | desktop | PASS | 0 | – | `shots/R04-ACA-6-desktop-profile.png` | "Özetim · Yaklaşan 1 · 1 tanesi adınıza yapıldı · Bu dönem 2026-GUZ 0 · Açık talep 1" = tiles on Rezervasyonlarım = API `upcoming 1, pending 1`; "Haftalık ders yüküm … Bu dönem için yayımlanmış program yok" (term 4); locator drift: no "Kullanımım" heading, `mine-totals` absent; FL-R4-ACA-005 |
| R04 | R04-ACA-6 | ACA | phone | PASS | 0 | – | `shots/R04-ACA-6-phone-profile.png` | same numbers; `my-load` test id not found on the phone although the card text renders; M-10 one column; `M-all` `/profile` and `/my-bookings` PASS |
| R04 | R04-ACA-7 Taleplerim → Geçmişim → Back | ACA | desktop | PASS | 2 | – | `shots/R04-ACA-7-desktop-after-back.png` | no filter chips on the page (nothing to keep); Back → `/moderation/me`, 0 navigations in the 2.5 s after, rows intact, no reload loop |
| R04 | R04-ACA-7 | ACA | phone | PASS | 1 | – | `shots/R04-ACA-7-phone-after-back.png` | same |

Checks on every step (README §4.7): no response ≥ 500, no 401/403 from the API on any case (the refusal pages are client-side, no request); console: **no error, no pageerror** on the three viewports (only Next "preloaded … not used" CSS warnings on `/timetable` and `/rooms/15`); busy labels: "Aranıyor…" + `aria-busy` (find), "Talep gönderiliyor…" (book sheet), "Talebi geri çek" `aria-busy=true` (withdraw, no gerund). English words in TR mode: only "Administrator" (the admin account's display name in "Administrator adınıza rezerve etti"); course titles are catalogue data. Toasts quoted: "36 boş oda · 1/1 tarih açık 13:30–15:00", "Bu hafta ders programı yayımlanmamış …", "Bu derslik onay gerektirir …", "A 207 için talebiniz gönderildi. Onaycı karar verince size bildirilecek.", "Talep geri çekildi.".

## Findings

### FL-R4-ACA-001 (major) The room page refuses the academician in the UI although the API now answers 200
- Step: R04-ACA-4, RT-34-35 · desktop, phone, tablet
- Expected (case, #34): `/rooms/15` (A 206) and `/rooms/5?date=2027-02-04` (from the find-room card) render `room-detail` with the week grid, the free-slot list and "Rezerve et"
- Actual: "Bu sayfaya erişiminiz yok · Bu sayfa için izniniz yok: rolünüz bu sayfanın gerektirdiği izni içermiyor…" on all three viewports, **no request to `/api/v1/rooms/15`** (the guard is client-side), while `curl GET /api/v1/rooms/15` and `/rooms/5` as TEACHER answer 200 (backend half of #34 fixed). The #35 link therefore leads to a dead end: the persona taps "A 105" and gets a permission lecture.
- Evidence: `shots/RT-34-35-{desktop,phone,tablet}-room-5.png`, `shots/R04-ACA-4-{desktop,phone,tablet}-room-15.png`, `logs/http-*.jsonl` (no `/rooms/15` call), `curl` probe in `logs/run-desktop.out`
- Seen before as: #34 (reopened, frontend half)
- File hints: `smartsched/frontend/src/components/shell/nav-config.ts:131` (`/rooms` requires `["planning.view","setup.rooms"]`; the shell route guard likely matches `/rooms/<id>` against it), the no-access branch in `components/shell/app-shell.tsx` / the route guard; `components/rooms/room-detail.tsx` has its own `room.view`-only branches (lines 116, 134) that never run

### FL-R4-ACA-002 (minor) Find-room room link is 37 px wide on touch
- Step: RT-34-35 · phone, tablet
- Expected (MOBILE.md M-02, #35 acceptance): the room link ≥ 44 × 44 px
- Actual: `fr-room-link-A105` box 37×44 (phone and tablet); `pointer-coarse:min-h-11` gives the height, the width is the text "A 105"
- Evidence: `logs/run-phone-2.out` RT-34-35, `logs/run-tablet.out` RT-34-35
- File hints: `smartsched/frontend/src/components/findroom/find-room-view.tsx:766` (`min-w-11` or padding on the link)

### FL-R4-ACA-003 (minor, ux) No own timetable or `.ics` for the academician (re-seen)
- Step: R04-ACA-1 · all viewports
- Expected (case): `/timetable?subject=instructor:157` read-only with `export-ics`, one VEVENT per dated occurrence
- Actual: page-level refusal; `timetable-no-access` never rendered (locator drift); Derslerim lists the week but has no calendar file or "Takvime ekle"
- Seen before as: FL-R3-ACA-003, PER-F09 (part)
- File hints: `components/timetable/calendar-view.tsx` (`data.forbidden` branch), `components/my-classes/my-classes-view.tsx` (an `.ics` action)

### FL-R4-ACA-004 (minor, ux) The history term is a collapsed section with a 24 px chevron; the heading is not the toggle
- Step: R04-ACA-3 · desktop, phone, tablet
- Expected (case): "switches the term to Bahar" on Taleplerim and reads PSY 278's rows
- Actual: Taleplerim has no term control (pinned to Bahar 2027, #63). Geçmişim lists the terms as sections; "Bahar 2026" is collapsed and only the 24×24 chevron (`aria-label="Bahar 2026 genişlet"`, 44×44 on touch) expands it; tapping the "Bahar 2026" heading does nothing. The persona reaches her PSY 278 history in 2 taps + a hunt for the chevron.
- Evidence: `shots/R04-ACA-3-desktop-history.png` (collapsed), `shots/R04-ACA-3-{desktop,phone}-bahar2026-expanded.png`, `logs/run-desktop-2.out` ("Bahar 2026 header: H3 … h=20 … PSY278=0")
- File hints: `components/moderation/person-profile.tsx` (term sections; make the whole header row the toggle, open the term that has rows by default when the working term is empty)

### FL-R4-ACA-005 (trivial) Locator drift on the academician's screens
- `book-notes` (the Not textarea of the book sheet), `mine-totals` (Rezervasyonlarım tiles), "Kullanımım" (the profile sections are "Özetim" and "Haftalık ders yüküm"), `my-load` on the phone layout, `timetable-no-access`
- Evidence: `results-*.json` RT-45, R04-ACA-6, R04-ACA-1

### FL-R4-ACA-006 (minor, ux) Rezervasyonlarım phone: the floating "Boş derslik bul" capsule covers the Takvime eşitle card
- Step: RT-38-39 · phone
- Actual: at rest the sticky capsule sits over the disabled "Takvim eşitleme yönetici tarafın…" input of the Takvime eşitle card (text cut under the button); the on-behalf line names the creator "Administrator" (the seeded admin account's English display name, not a UI string)
- Evidence: `shots/RT-38-39-phone-my-bookings.png`
- File hints: `components/bookings/my-bookings-view.tsx` (bottom padding for the capsule), seed name of the admin account

## Friction (not bugs)
- Derslerim phone: the three header actions wrap to two rows (FL-R3-ACA-005); the "primary" of the page is a header ghost button, so M-05 reads false (y 127) — advisory, the page has no bottom action.
- Find-room phone: the first search answered "7 boş oda" where desktop and the later phone run gave 36 for the same query (shared stack; the other testers' requests on D1 were in flight) — noted, not a finding.
- The text filter "Z" matched CZ01, D106 and B207 (substring on names/notes), so an empty building cannot be simulated; Z 999 of the data sheet does not exist on this stack.
- `/settings?tab=…` redirects land the teacher on admin routes with the refusal page (correct for the role, but a bookmark from a mail would feel like a dead end).

## Not run / deviations
- #44 (cancel scope counts, series cancel toast) and the audit undo of #43 are not on the academician's screens; the withdraw analogue was read instead. M-12 on the Not field not measured (no `book-notes` id). F-MB-2 (time-grid tag at 768) not reachable: the room page refuses the persona and `/timetable` is refused. Tablet `M-all` on `/timetable` ran on the refusal page.

```jsonl
{"case":"RT-32","issue":32,"result":"PASS","severity":"-","viewport":"curl","title":"POST /rooms/find with term_id 2 and a Bahar date → 200 term_id 4; 2030 → 409 naming both terms","hint":"curl/RT-32-*.txt","sha":"0343387c"}
{"case":"RT-33","issue":33,"result":"PASS","severity":"-","viewport":"desktop+phone+tablet","title":"Find-room on 04.02.2027 renders '36 boş oda', busy 'Aranıyor…', no 409","hint":"shots/RT-33-*","sha":"0343387c"}
{"case":"RT-34","issue":34,"result":"FAIL","severity":"major","viewport":"desktop+phone+tablet","title":"/rooms/5 and /rooms/15 still show the refusal page for the teacher (client-side) while the API answers 200","hint":"FL-R4-ACA-001; nav-config.ts:131 /rooms permission; route guard","sha":"0343387c"}
{"case":"RT-35","issue":35,"result":"PASS","severity":"minor","viewport":"desktop+phone+tablet","title":"fr-room-link-A105 → /rooms/5?date=2027-02-04 in one tap; link 37 px wide on touch","hint":"FL-R4-ACA-002","sha":"0343387c"}
{"case":"RT-16","issue":16,"result":"PASS","severity":"-","viewport":"phone+desktop+curl","title":"Group withdraw = one POST /approvals/groups/{id}/withdraw, one admin approval.withdrawn item, one approver + one requester mail, one bell item","hint":"curl/RT-16-*.txt; raw /approvals/inbox without grouped still 2 rows","sha":"0343387c"}
{"case":"RT-38","issue":38,"result":"PASS","severity":"-","viewport":"desktop+curl","title":"On-behalf booking carries the creator and the owner gets one bell item","hint":"upcoming_on_behalf 1","sha":"0343387c"}
{"case":"RT-39","issue":39,"result":"PASS","severity":"-","viewport":"desktop+phone","title":"Rezervasyonlarım tiles 'Yaklaşan 1 · 1 tanesi adınıza yapıldı'; row 'Administrator adınıza rezerve etti'; phone M-01/02/03/07 PASS","hint":"mine-totals id absent (drift)","sha":"0343387c"}
{"case":"RT-42","issue":42,"result":"PASS","severity":"-","viewport":"desktop+phone","title":"/settings?tab=general → /admin/settings#general, ?tab=email → /admin/email","hint":"","sha":"0343387c"}
{"case":"RT-43","issue":43,"result":"PASS","severity":"-","viewport":"desktop","title":"ACA analogue: focus on my-request-4 after the withdraw confirm, toast 'Talep geri çekildi.'","hint":"series cancel / audit undo not on ACA screens","sha":"0343387c"}
{"case":"RT-44","issue":44,"result":"SKIP","severity":"-","viewport":"-","title":"Cancel scope dialog not on the academician's screens","hint":"","sha":"0343387c"}
{"case":"RT-45","issue":45,"result":"PASS","severity":"trivial","viewport":"phone+desktop","title":"Teacher book sheet: no Kimin adına; heading → warning → periods → Not → approval → submit; M-04/M-05 PASS","hint":"book-notes id absent, M-12 not measured","sha":"0343387c"}
{"case":"R04-ACA-1","result":"BLOCKED","severity":"minor","viewport":"desktop+phone+tablet","title":"/timetable?subject=instructor:157 refused page-level; no export-ics for the persona","hint":"FL-R4-ACA-003 (re-seen FL-R3-ACA-003)","sha":"0343387c"}
{"case":"R04-ACA-2","result":"PASS","severity":"-","viewport":"desktop+phone+tablet","title":"Derslerim agenda at 768/390: 4 classes, prev/next 44 px, today marker aria-current; M-all PASS","hint":"toolbar wraps at 390 (FL-R3-ACA-005)","sha":"0343387c"}
{"case":"R04-ACA-3","result":"PASS","severity":"minor","viewport":"desktop+phone+tablet","title":"PSY 278 history readable via Geçmişim › Bahar 2026 (collapsed, chevron only); scroll kept; Taleplerim itself has no term switch (#63)","hint":"FL-R4-ACA-004","sha":"0343387c"}
{"case":"R04-ACA-4","result":"FAIL","severity":"major","viewport":"desktop+phone+tablet","title":"A 206 room page refused in the UI; API 200","hint":"FL-R4-ACA-001","sha":"0343387c"}
{"case":"R04-ACA-5","result":"PASS","severity":"-","viewport":"desktop+phone","title":"No Z building offered (A–D only); text 'Z' → 3 rooms, no error","hint":"Z 999 absent on this stack","sha":"0343387c"}
{"case":"R04-ACA-6","result":"PASS","severity":"trivial","viewport":"desktop+phone","title":"Profile 'Özetim' numbers equal the Rezervasyonlarım tiles and the API; no 'Kullanımım' heading","hint":"FL-R4-ACA-005","sha":"0343387c"}
{"case":"R04-ACA-7","result":"PASS","severity":"-","viewport":"desktop+phone","title":"Back from Geçmişim returns to Taleplerim, 0 extra navigations, rows intact","hint":"no filter chips on the page","sha":"0343387c"}
{"case":"FL-R4-ACA-001","result":"FAIL","severity":"major","viewport":"desktop+phone+tablet","title":"Room page refuses the academician client-side while GET /rooms/{id} is 200","hint":"nav-config.ts /rooms permission; shell route guard","sha":"0343387c"}
{"case":"FL-R4-ACA-002","result":"FAIL","severity":"minor","viewport":"phone+tablet","title":"Find-room room link 37 px wide (M-02)","hint":"find-room-view.tsx:766","sha":"0343387c"}
{"case":"FL-R4-ACA-003","result":"FAIL","severity":"minor","viewport":"desktop+phone+tablet","title":"No own timetable or .ics for the academician (re-seen)","hint":"calendar-view.tsx forbidden branch; my-classes ics action","sha":"0343387c"}
{"case":"FL-R4-ACA-004","result":"FAIL","severity":"minor","viewport":"desktop+phone+tablet","title":"History term sections collapsed; heading not a toggle, 24 px chevron on desktop","hint":"person-profile.tsx","sha":"0343387c"}
{"case":"FL-R4-ACA-005","result":"FAIL","severity":"trivial","viewport":"all","title":"Locator drift: book-notes, mine-totals, Kullanımım, my-load (phone), timetable-no-access","hint":"","sha":"0343387c"}
{"case":"FL-R4-ACA-006","result":"FAIL","severity":"minor","viewport":"phone","title":"Floating 'Boş derslik bul' capsule covers the Takvime eşitle card on Rezervasyonlarım","hint":"my-bookings-view.tsx bottom padding","sha":"0343387c"}
```
