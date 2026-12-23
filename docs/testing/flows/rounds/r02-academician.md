# R02 · academician · round 2 (December loop) · 2026-12-23

Persona: ACA (`akademisyen.test@smartsched.local`, "A. T.", TEACHER linked to instructor 157, PSY 278 / PSY 277). Cases: CASE-BANK-2026-12 §R02 · ACA (7 cases) + 5 minutes of first-time navigation on the new shell (sidebar / tab bar / "Bugün" strip). TR, light, desktop 1440×900 + phone 390×844 (touch via `touch.mjs`, `assertTouch` before every reading).
Snapshot: stack commit `465f94de` (built frontend + live backend, PRs 1–7), shared stack web :3610, API :8610, SMTP sink `scratchpad/mail-r2`. `uptime` at start 12:13 (up 31 min, load 1.82/4 cores); 12:26 load 5.39 (three testers + two overlapping browser runs of this lane, see "Not run"). Timing rows are advisory. Report worktree head `f29413b6` (PRs 8–27 merged after the stack snapshot; findings are against `465f94de`).
Dates: TODAY 2026-12-23 · BT = `2027-BAHAR` (id 4, active) · D1 2027-02-04 (Thu) · D2 2027-02-08 · D3 2027-02-18. Deviation date `DV` = 2026-12-24 (Thu, inside Güz, run 3 active) used only where the D1 search is impossible (FL-R2-ACA-001); every DV row says so.
Preconditions found: `approval_mode=all` (the ACA block asks for `rules` while R02-ACA-1 asks for `all`; the shared stack was left on `all`, which is what every row below ran under). Features catalogue: `GET /rooms/facets` = [1 "Bilgisayar laboratuvarı" (PC tag), 2 "Tıp Fakültesi dersliği"]. Güz run 3 is active; its PSY 277 rows carry `instructors: []` (see FL-R2-ACA-003).
Oracle (`curl/R02-oracle-42pc.json`, D1 P7–P8, 42, feature 1): A103 (47) · A105 (60) · B207 (60), all `requestable`; `curl/R02-oracle-200.json` (D1 P1, 200): 0 free, 50 `too_small`, 0 alternatives.
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-2/academician/` — `shots/`, `curl/`, `logs/{console,http,mobile}-<vp>.jsonl`, `results-<vp>[-dev].json`, `scripts/{lib,run}.mjs` (re-runnable: `node run.mjs <desktop|phone> [case…]`, `DEV_DATE=2026-12-24` for the deviation).

## BLUF

Counts (cases × viewports, 14 rows): **PASS 5 · FAIL 7 · BLOCKED 0 · INCONCLUSIVE 2 · NOT RUN 0** (plus 2 DV rows PASS) · 9 findings: 1 blocker · 2 major · 5 minor · 1 trivial. Round-1 re-checks: FL-R1-ACA-003 **reopened** (React #418 on /moderation/me, both viewports now), FL-R1-ACA-005 **reopened** (filters sheet 26 px below the viewport), FL-R1-ACA-006 **reopened** on `465f94de` (per-period withdraw first; PR #27 after the snapshot claims the fix), FL-R1-ACA-001 **not reproduced** on a published-week date (no second press), FL-R1-ACA-002 not touched this round (no `/bookings` visit).
1. **Boş derslik bul cannot search in the booking term**: the page pins `current_term_id` (Güz) on every `POST /rooms/find`, so every D1 search answers 409 "bu tarih için açık bir dönem yok" although `2027-BAHAR` exists and the same body without `term_id` succeeds (FL-R2-ACA-001). Cases 1, 4, 5 are dead on D1 on both viewports; the recent-search chip replays the same 409.
2. The academician cannot open a room page: `/rooms/5` says "Bu sayfaya erişiminiz yok", `GET /rooms/5` 403 (`RoomsReader` = planning.view | setup.rooms), and the result card has no link to it anyway (FL-R2-ACA-002).
3. Derslerim and the "Bugün" strip are empty although Güz run 3 is active and holds ten PSY 277 rows: the grid import carries no instructor on them (FL-R2-ACA-003); the persona reads "Bu hafta yayımlanan çizelgede dersiniz yok" every week.
4. On the DV date the flow is good: order = oracle, "Onay gerekir" + helper text before the tap, "A 105 için talep et", 202 (two PENDING bookings, group 1), toast "A 105 için talebiniz gönderildi…", focus on `fr-summary`; Rezervasyonlarım shows "Taleplerim · 1 bekliyor", expand 120 ms.
5. New navigation: 5 sidebar rows / 4 tabs + Diğer read well; "Dersler" and "Oda bul" are one tap. Rezervasyonlarım is two clicks on desktop (collapsed hub child) and under "Diğer" on the phone; the features of find-room sit behind "Gelişmiş" / "Filtreler" (one extra tap, the sheet's apply button is a second "Ara").

## Step table

| Flow | Step | Persona | Viewport | Result | Taps | Focus after | Evidence | Issue |
|---|---|---|---|---|---|---|---|---|
| R02 | login (no welcome dialog this time; lands on `/reserve`) | ACA | desktop, phone | PASS | 3 | – | `results-*.json` login | – |
| R02 | nav 5 min: sidebar, tab bar, Bugün strip | ACA | desktop | PASS | 2 | – | `shots/R02-ACA-nav-desktop-reserve.png`, `-my-classes.png` | sidebar = Rezervasyon › (Takvim, Rezervasyonlarım) · Taleplerim · Derslerim · Boş derslik bul · Profil; strip "Bugün · 23 Ara Çar · Bugün dersiniz veya rezervasyonunuz yok · 16:00 Sıradaki boş saat · Rezerve et"; FL-R2-ACA-003, -007 |
| R02 | nav 5 min | ACA | phone | PASS | 2 | – | `shots/R02-ACA-nav-phone-reserve.png`, `logs/mobile-phone.jsonl` | tabs Rezerve et* · Talepler · Dersler · Oda bul · Diğer (M-09 PASS); M-01/02/03/05/07/11 PASS on `/reserve`, `qr-submit` in the thumb zone |
| R02 | R02-ACA-1 42 · PC · D1 P7–P8, request 2nd result | ACA | desktop | FAIL | 9 | – | `shots/R02-ACA-1-desktop-results.png`, `logs/http-desktop.jsonl` (409) | FL-R2-ACA-001: `POST /rooms/find {term_id:2, date:"2027-02-04"…}` → 409, banner "bu tarih için açık bir dönem yok", no results |
| R02 | R02-ACA-1 **DV** 2026-12-24 | ACA | desktop | PASS | 12 | `P[fr-summary]` "2 boş oda · 1/1 tarih açık" | `shots/R02-ACA-1-desktop-results.png` (dev run), `-sheet.png`, `-after.png`, `curl/R02-ACA-1-desktop-post-bookings.txt` | order A103 · A105 · B207 = oracle; card 2 reads "Onay gerekir", "Onay gerekli: talep oluşturulur", "Bu dersliği bir onaycı onaylar: rezervasyonunuz talep olur." before the tap; button "Talep et" / "A 105 için talep et"; sheet "A 105 · P7–P8", "2 ders saati için talep et", **one press** (FL-R1-ACA-001 not reproduced); 202, bookings 12/13 PENDING group 1; toast "A 105 için talebiniz gönderildi. Onaycı karar verince size bildirilecek."; card turns "Talebiniz bekliyor" + `fr-mine-A105`; hand-over row written (`handover.jsonl`) |
| R02 | R02-ACA-1 | ACA | phone | FAIL | 10 | – | `logs/http-phone.jsonl` (409 ×2) | FL-R2-ACA-001; filters sheet "Filtreler" → M-04 box y 274 h 596 → bottom 870 (FL-R1-ACA-005 reopened); apply button in the sheet reads "Ara" (FL-R2-ACA-006); M-05 `fr-search` capsule top 714 bottom 758 free at every scroll (PASS) |
| R02 | R02-ACA-1 **DV** | ACA | phone | PASS | 13 | `P[fr-summary]` "1 boş oda · 1/1 tarih açık" | `shots/R02-ACA-1-phone-results.png`, `-sheet.png`, `-after.png`, `curl/R02-ACA-1-phone-post-bookings.txt` | own pending A 105 now reads "Talebiniz bekliyor · Talebi aç" and sorts last, so the 2nd free card is B 207: "Onay gerekir" + helper before the tap, button "Talep et" 95×44 (M-02); 202, bookings 14/15 PENDING group 2; toast "B 207 için talebiniz gönderildi. Onaycı karar verince size bildirilecek."; M-05 `fr-search` capsule 714–758 free; filters sheet M-04 bottom 879 (FL-R1-ACA-005) |
| R02 | R02-ACA-2 make-up shortcut on `/my-classes`, `/moderation/me` | ACA | desktop | PASS (absent, enhancement) | 3 | – | `shots/R02-ACA-2-desktop-myclasses.png`, `-moderationme.png`, `-myclassesdate.png` | only "Boş derslik ayırt" → `/reserve[?date=week]`: no class, size or length prefill, no per-class action; PSY 277 nowhere on screen (FL-R2-ACA-003); React #418 on `/moderation/me` (FL-R1-ACA-003 reopened); FL-R2-ACA-005 |
| R02 | R02-ACA-2 | ACA | phone | PASS (absent) | 3 | – | `shots/R02-ACA-2-phone-*.png` | same; #418 also on the phone this round |
| R02 | R02-ACA-3 recent searches after reload | ACA | desktop | FAIL | 1 | `BUTTON` "04.02.2027 · P7–P8 · 42 kişi" | `shots/R02-ACA-3-desktop-recent.png`, `-after.png` | `fr-recent` lists 3 rows (date · periods · people, no feature named); tapping refills date/P7/P8/42 + feature chip and re-runs → **409** (FL-R2-ACA-001); chips 360×30 (desktop) |
| R02 | R02-ACA-3 | ACA | phone | PASS | 1 | `P[fr-summary]` | `shots/R02-ACA-3-phone-recent.png`, `-after.png` | 5 rows (the DV searches now first), chips 358×44 (M-02 PASS, `touchState coarse:true controlHmd:44px`); tapped "24.12.2026 · P7–P8 · 42 kişi" → form 24.12.2026 / P7 / P8 / 42 / "Filtreler · 1", auto-search 200, "2 boş oda · 1/1 tarih açık" |
| R02 | R02-ACA-4 200 people · D1 P1 | ACA | desktop | FAIL | 6 | – | `shots/R02-ACA-4-desktop.png` | FL-R2-ACA-001 (409 banner, nothing else) |
| R02 | R02-ACA-4 **DV** | ACA | desktop | PASS (enh.) | 6 | – | `results-desktop-dev.json` R02-ACA-4 | summary "0 boş oda · 1/1 tarih açık", `fr-none` "Bu arama için boş derslik yok."; **no** alternatives, no "Küçük"/largest-room rows, no split hint although the API returns 50 `too_small` rows (FL-R2-ACA-004) |
| R02 | R02-ACA-4 | ACA | phone | FAIL | 6 | – | `shots/R02-ACA-4-phone.png`, `logs/mobile-phone.jsonl` | FL-R2-ACA-001; M-all@/find-room: M-01/02/03/05/07/09/11 PASS (no sideways scroll, inputs ≥ 16 px) |
| R02 | R02-ACA-5 room detail of A 105 from the card | ACA | desktop | FAIL | 8 | – | `shots/R02-ACA-5-desktop.png`, `curl` (`GET /rooms/5` 403) | card has no link to `/rooms/[id]`; `/rooms/5` → "Bu sayfaya erişiminiz yok", API 403 (FL-R2-ACA-002); `room-week-grid`, photo, "Rezerve et" unreachable |
| R02 | R02-ACA-5 | ACA | phone | FAIL | 8 | – | `shots/R02-ACA-5-phone.png` | same refusal ("Bu sayfaya erişiminiz yok", API 403), no card link (FL-R2-ACA-002) |
| R02 | R02-ACA-6 Rezervasyonlarım, expand the request | ACA | desktop | PASS | 2 | `BUTTON[my-request-2]` | `shots/R02-ACA-6-desktop-expanded.png`, `-desktop.png` | 2 clicks (Rezervasyon hub › Rezervasyonlarım, FL-R2-ACA-007); "Özetim · Açık talep 1", "Taleplerim1 bekliyor" (FL-R1-ACA-010 still), row "A 105 Bekliyor Per 24 Ara · P7–P8 (13:30–15:00)"; expand 64→464 px, transition 0.12 s, settled +89/+153 ms (A-32 PASS); expanded: per period "A. T. talep etti … Onaycı bekleniyor · Onaycılar: Administrator · son: …"; buttons **"Yalnız P7 saatini geri çek", "Yalnız P8 saatini geri çek", "2 saatin hepsini geri çek"** (FL-R1-ACA-006 reopened on this snapshot) |
| R02 | R02-ACA-6 | ACA | phone | PASS | 2 | `BUTTON[my-request-2]` | `shots/R02-ACA-6-phone-expanded.png`, `logs/mobile-phone.jsonl` | via Diğer › Rezervasyonlarım (2 taps, FL-R2-ACA-007); expand 64→500 px, settled +132 ms; same three withdraw buttons (FL-R1-ACA-006); M-01/02/03/07/09/11 PASS on `/my-bookings` |
| R02 | R02-ACA-7 P8–P7 and headcount 0 | ACA | desktop | INCONCLUSIVE | 5 | `BUTTON[fr-search]` | `shots/R02-ACA-7-desktop.png` (first run) | in the default "Saat" (clock) mode "7"/"8" give the inline Turkish error "Başlangıcı 10:10 gibi yazın." + the same text as a toast, **no** `POST /rooms/find` (good); the "Ders saati" selects (P8 then P7) were not reached by the script (locator drift: `fr-start`/`fr-end` exist only in clock mode; the period mode uses `#fr-p1`/`#fr-p2`); headcount 0 is a legal "fark etmez" by design |
| R02 | R02-ACA-7 | ACA | phone | INCONCLUSIVE | – | – | – | same script limit; M-03 of the form read on ACA-4 (inputs ≥ 16 px) |

Checks on every step (README §4.7): no response ≥ 500; 403 on `/rooms/5` (FL-R2-ACA-002); 409 on every D1 `/rooms/find` (FL-R2-ACA-001); console errors: React #418 on `/moderation/me` (both viewports), "Failed to load resource 409" per search; no English word in TR mode on any touched surface (the approver name "Administrator" is the admin account's display name). Busy label: "Ara" never showed "Aranıyor…"/`aria-busy` within 120 ms (the search answers in ~60 ms; not a finding).

## Findings

### FL-R2-ACA-001 (blocker) Boş derslik bul pins the current term and refuses every booking-term date
- Step: R02-ACA-1, -3, -4, -5 · desktop, phone
- Expected: a search for D1 (`2027-02-04`, inside `2027-BAHAR`) returns the oracle's rooms; the term follows the date (the API does this when `term_id` is absent: `curl/R02-oracle-42pc.json` 200)
- Actual: the page sends `{"term_id":2,"date":"2027-02-04",…}` (`ctx.current_term_id` = Güz, since today is inside Güz) and gets 409 `{"code":"calendar","message":"04.02.2027 is outside term 2026-GUZ…","message_tr":"bu tarih için açık bir dönem yok"}`; the banner says there is no open term for that date, which is false. The recent-search chip replays the same body and the same 409. Until 27 Dec the academician cannot look for a room in the spring term at all.
- Evidence: `logs/http-desktop.jsonl` / `logs/http-phone.jsonl` rows `"s":409` with `req`, `shots/R02-ACA-4-desktop.png`
- Seen before as: FL-R1-ACA-002 (the mirror case: `/bookings/dates?term_id=4` 409 while today is in Güz)
- File hints: `smartsched/frontend/src/components/findroom/find-room-view.tsx` (`termId = ctx.data?.current_term_id`, `buildQuery(next, termId, kinds)`); backend `app/api/v1/rooms.py` find / `app/services/find_room.py` (resolve the term from the date, or 409 only when no term covers it)

### FL-R2-ACA-002 (major) The academician cannot open a room page, and the result card does not link to it
- Step: R02-ACA-5 · desktop (phone identical by role)
- Expected: `/rooms/[id]` with `room-week-grid`, the photo and a "Rezerve et" that respects the approval mode; a link from `fr-room-A105`
- Actual: `fr-room-A105` has no link or button except "Talep et"; `/rooms/5` renders "Bu sayfaya erişiminiz yok · Bu sayfa için izniniz yok…", `GET /api/v1/rooms/5` 403 (`RoomsReader = require_permission("planning.view", "setup.rooms")`). README §2 lists `room.view` for the Teacher role, which this endpoint ignores.
- Evidence: `shots/R02-ACA-5-desktop.png`
- Seen before as: – (new)
- File hints: `smartsched/backend/app/api/v1/rooms.py:24` (`RoomsReader`), `app/(app)/rooms/[id]/page.tsx` route guard, `components/findroom/find-room-view.tsx` `ResultRow` (room link)

### FL-R2-ACA-003 (major) Derslerim and the Bugün strip stay empty although the Güz board is published
- Step: nav, R02-ACA-2 · desktop, phone
- Expected: with run 3 active on Güz, `/my-classes` for 9–15 Kasım lists PSY 277 (Tue P3, A 308 per `curl/R02-run3-assignments.json`), and the strip lists today's class when there is one
- Actual: `GET /me/classes/week?date=2026-11-12` → `linked: true, classes: []`; every PSY 277 row of run 3 has `instructors: []` (grid import without an instructor column), so nothing is "mine". The UI says "Bu hafta yayımlanan çizelgede dersiniz yok." in every week, which the persona reads as "my class is not scheduled". Taleplerim shows the link "Dr. Öğr. Üyesi S. E." (instructor 157) correctly.
- Evidence: `curl/R02-run3-assignments.json`, `shots/R02-ACA-2-desktop-myclassesdate.png`, `shots/R02-ACA-nav-*-reserve.png`
- Seen before as: PER-F09 (R01-ACA-1 BLOCKED for "no published run"; now the run is there and the link is the gap)
- File hints: grid import instructor mapping (`smartsched/backend/app/services/grid*`), `app/services/class_context.py` `select_classes`; a UI hint when the board holds no instructor data ("çizelgede eğitmen bilgisi yok")

### FL-R2-ACA-004 (minor, ux) 200 people: "Bu arama için boş derslik yok." and nothing else
- Step: R02-ACA-4 DV · desktop
- Expected (F-03 S08 / R02-USR-3): the largest rooms as "Küçük" alternatives, or a splitting hint, or another period
- Actual: the API returns 50 `too_small` rows (A 204 156 seats first) and 0 alternatives; the UI drops the too-small rows and shows only the sentence. The persona has to guess the campus maximum.
- Evidence: `results-desktop-dev.json` R02-ACA-4, `curl/R02-oracle-200.json`
- File hints: `components/findroom/find-room-view.tsx` (`fr-none` branch; show the top 3 `too_small` rows with "Küçük"), `app/services/find_room.py` alternatives for `headcount > max capacity`

### FL-R2-ACA-005 (minor, ux) No make-up shortcut from a class (persona-academician Enh. #2 still open)
- Step: R02-ACA-2 · both viewports
- Actual: Derslerim and Taleplerim offer "Boş derslik ayırt" → `/reserve` (with the week's Monday as `date`), nothing per class, no headcount/length/feature prefill. Recorded as the absence the case allows.
- File hints: `components/my-classes/my-classes-view.tsx` (per-row action → `/find-room?headcount=&start=&end=&date=`)

### FL-R2-ACA-006 (minor, ux) Features sit behind "Gelişmiş" / "Filtreler", and the phone sheet's apply button is a second "Ara"
- Step: R02-ACA-1 · desktop (+1 click), phone (+2 taps)
- Actual: desktop: the PC chip is inside the `fr-advanced` disclosure; phone: "Filtreler" opens a sheet whose confirm button reads "Ara" (it searches from the sheet), then the page's own "Ara" capsule runs the search again. The sheet box ends at y 870 on an 844 px viewport (FL-R1-ACA-005 reopened, 26 px).
- Evidence: `results-phone.json` R02-ACA-1 notes (`M-04 filters sheet … pass:false`)
- File hints: `components/findroom/find-room-view.tsx` (`fr-filters-search` label → "Uygula"), `components/ui/sheet.tsx`

### FL-R2-ACA-007 (minor, ux) Rezervasyonlarım is two clicks on desktop and under "Diğer" on the phone
- Step: R02-ACA-6
- Actual: the sidebar hub "Rezervasyon" is collapsed; Rezervasyonlarım is its child (2 clicks); the tab bar has no "Benim". The persona looked for "my requests" under Taleplerim first (where the room request also appears, with the same per-period withdraw order).
- File hints: `components/shell/nav-config.ts` (hub children), `tab-bar.tsx`

### FL-R2-ACA-008 (trivial) `fr-start` / `fr-end` exist only in clock mode; the period mode has `#fr-p1` / `#fr-p2` without testids
- Step: R02-ACA-7 · locator drift; `fr-recent` rows name no feature ("04.02.2027 · P7–P8 · 42 kişi" although the PC filter is part of the search)
- File hints: `components/findroom/find-room-view.tsx` lines ~370–385

### Re-checks of round 1
- FL-R1-ACA-003 **reopened**: React #418 on `/moderation/me`, desktop and phone (`logs/console-*.jsonl`, case R02-ACA-2).
- FL-R1-ACA-005 **reopened**: find-room filters sheet bottom 870 > 844 (phone).
- FL-R1-ACA-006 **reopened on 465f94de**: "Yalnız P7 saatini geri çek" before "2 saatin hepsini geri çek" in Rezervasyonlarım › Taleplerim (PR #27, merged after the snapshot, says it reorders; re-verify next round).
- FL-R1-ACA-001 not reproduced on a published-week date (one press, 202). The D1 path could not be reached (FL-R2-ACA-001).
- FL-R1-ACA-010 still: "Taleplerim1 bekliyor" without a separator in the accessible text.

## Not run / blocked

- D1 on every find-room case (1, 3-replay, 4, 5): FL-R2-ACA-001; the DV rows on 2026-12-24 are a documented deviation, not a pass of the D1 case.
- The second desktop run and the deviation run overlapped for ~3 minutes (host load 5.4); the timing numbers of ACA-6 are advisory.
- R02-ACA-7 period-mode half (P8 before P7) on both viewports: script locator drift; the clock-mode validation and "no request sent" halves were checked.
- Hand-over: `handover.jsonl` rows R02-ACA-1 (booking 12 group 1 A 105, booking 14 group 2 B 207, both 2026-12-24 P7–P8); no admin reaction polled (not a hand-over case in the bank).
- M-13 … M-16 not run (shared host); tablet not in this round.

## Enhancement rows (not bugs)

- "Bugün" strip is good for a first-time user: date, "dersiniz veya rezervasyonunuz yok", next free hour with a one-tap "Rezerve et". It would be better with the reason when classes are missing (FL-R2-ACA-003) and with a link to Derslerim when there are rows.
- `/reserve` shows 36 visible controls above the fold on desktop (3 date chips, 9 period chips, 5 size chips, 2 features, 5 room rows, "Tümünü göster (53)", "Daha fazla seçenek", the Başlarken checklist); the "3. Onayla" step is below. Fine on the phone (28 controls, one column).
- A two-period request from find-room needs 12 taps on desktop (nav, date, mode, P7, P8, people, Gelişmiş, chip, Ara, Talep et, note, submit); a "Ders saati" default and features outside "Gelişmiş" would make it 10.

```jsonl
{"case":"R02-ACA-nav","persona":"academician","viewport":"desktop","result":"PASS","severity":"major","title":"sidebar/strip readable; Derslerim + Bugün strip empty (grid import has no instructors)","issue":"FL-R2-ACA-003","hint":"backend grid import instructor mapping","evidence":["shots/R02-ACA-nav-desktop-reserve.png"],"sha":"465f94de"}
{"case":"R02-ACA-nav","persona":"academician","viewport":"phone","result":"PASS","severity":"-","title":"tab bar Rezerve et·Talepler·Dersler·Oda bul·Diğer; M-all@/reserve PASS","evidence":["shots/R02-ACA-nav-phone-reserve.png","logs/mobile-phone.jsonl"],"sha":"465f94de"}
{"case":"R02-ACA-1","persona":"academician","viewport":"desktop","result":"FAIL","severity":"blocker","title":"find-room sends term_id=2 with a BT date → 409 'bu tarih için açık bir dönem yok'; DV date passes (202, order = oracle, approval wording before tap)","issue":"FL-R2-ACA-001","hint":"components/findroom/find-room-view.tsx termId","evidence":["logs/http-desktop.jsonl","curl/R02-ACA-1-desktop-post-bookings.txt"],"sha":"465f94de"}
{"case":"R02-ACA-1","persona":"academician","viewport":"phone","result":"FAIL","severity":"blocker","title":"same 409; filters sheet M-04 bottom 870; sheet apply reads 'Ara'","issue":"FL-R2-ACA-001, FL-R2-ACA-006, FL-R1-ACA-005","hint":"find-room-view.tsx, ui/sheet.tsx","evidence":["logs/http-phone.jsonl","results-phone.json"],"sha":"465f94de"}
{"case":"R02-ACA-2","persona":"academician","viewport":"desktop","result":"PASS","severity":"minor","title":"no make-up shortcut (only 'Boş derslik ayırt' → /reserve); React #418 on /moderation/me","issue":"FL-R2-ACA-005, FL-R1-ACA-003","hint":"components/my-classes/my-classes-view.tsx","evidence":["shots/R02-ACA-2-desktop-myclasses.png","logs/console-desktop.jsonl"],"sha":"465f94de"}
{"case":"R02-ACA-2","persona":"academician","viewport":"phone","result":"PASS","severity":"minor","title":"same; #418 on the phone too","issue":"FL-R2-ACA-005, FL-R1-ACA-003","hint":"components/moderation/moderation-console.tsx","evidence":["shots/R02-ACA-2-phone-moderationme.png","logs/console-phone.jsonl"],"sha":"465f94de"}
{"case":"R02-ACA-3","persona":"academician","viewport":"desktop","result":"FAIL","severity":"blocker","title":"recent chip refills the form but replays the 409 for the D1 search","issue":"FL-R2-ACA-001, FL-R2-ACA-008","hint":"find-room-view.tsx recent replay","evidence":["shots/R02-ACA-3-desktop-after.png"],"sha":"465f94de"}
{"case":"R02-ACA-3","persona":"academician","viewport":"phone","result":"PASS","severity":"-","title":"5 recent rows, chips 358×44, DV chip refills date/P7/P8/42/Filtreler·1 and searches (200)","evidence":["shots/R02-ACA-3-phone-after.png"],"sha":"465f94de"}
{"case":"R02-ACA-4","persona":"academician","viewport":"desktop","result":"FAIL","severity":"blocker","title":"409 on D1; DV: 'Bu arama için boş derslik yok.' with no largest-room/split alternatives","issue":"FL-R2-ACA-001, FL-R2-ACA-004","hint":"find-room-view.tsx fr-none branch; services/find_room.py alternatives","evidence":["shots/R02-ACA-4-desktop.png","curl/R02-oracle-200.json"],"sha":"465f94de"}
{"case":"R02-ACA-4","persona":"academician","viewport":"phone","result":"FAIL","severity":"blocker","title":"409 on D1; M-all@/find-room PASS (no sideways scroll)","issue":"FL-R2-ACA-001","hint":"find-room-view.tsx","evidence":["shots/R02-ACA-4-phone.png","logs/mobile-phone.jsonl"],"sha":"465f94de"}
{"case":"R02-ACA-5","persona":"academician","viewport":"desktop","result":"FAIL","severity":"major","title":"/rooms/5 refused for TEACHER (API 403 RoomsReader); no room link on the result card","issue":"FL-R2-ACA-002","hint":"backend app/api/v1/rooms.py:24","evidence":["shots/R02-ACA-5-desktop.png"],"sha":"465f94de"}
{"case":"R02-ACA-5","persona":"academician","viewport":"phone","result":"FAIL","severity":"major","title":"same role refusal (403), no card link","issue":"FL-R2-ACA-002","hint":"backend app/api/v1/rooms.py:24","evidence":["shots/R02-ACA-5-phone.png"],"sha":"465f94de"}
{"case":"R02-ACA-6","persona":"academician","viewport":"desktop","result":"PASS","severity":"minor","title":"request row expands in 120 ms with status/room/periods/withdraw; per-period withdraw listed first; 2 clicks to reach","issue":"FL-R1-ACA-006, FL-R2-ACA-007, FL-R1-ACA-010","hint":"components/approvals/my-requests.tsx; shell/nav-config.ts","evidence":["shots/R02-ACA-6-desktop-expanded.png"],"sha":"465f94de"}
{"case":"R02-ACA-6","persona":"academician","viewport":"phone","result":"PASS","severity":"minor","title":"expand 132 ms, status/room/periods/withdraw; under Diğer (2 taps); per-period withdraw first; M-all PASS","issue":"FL-R1-ACA-006, FL-R2-ACA-007","hint":"components/approvals/my-requests.tsx","evidence":["shots/R02-ACA-6-phone-expanded.png","logs/mobile-phone.jsonl"],"sha":"465f94de"}
{"case":"R02-ACA-7","persona":"academician","viewport":"desktop","result":"INCONCLUSIVE","severity":"trivial","title":"clock mode: inline TR error 'Başlangıcı 10:10 gibi yazın.', no request sent; period-mode P8–P7 not reached (locator drift)","issue":"FL-R2-ACA-008","hint":"find-room-view.tsx fr-p1/fr-p2 testids","evidence":["shots/R02-ACA-7-desktop.png"],"sha":"465f94de"}
{"case":"R02-ACA-7","persona":"academician","viewport":"phone","result":"INCONCLUSIVE","severity":"trivial","title":"same script limit; inputs ≥ 16 px (M-03 PASS on ACA-4)","issue":"FL-R2-ACA-008","hint":"find-room-view.tsx","evidence":["logs/mobile-phone.jsonl"],"sha":"465f94de"}
```
