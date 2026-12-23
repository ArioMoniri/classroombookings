# R03 · academician · round 3 (December loop) · 2026-12-23

Persona: ACA (`akademisyen.test@smartsched.local`, "A. T.", TEACHER linked to instructor 157, PSY 278 / PSY 277; phone first). Cases: CASE-BANK-2026-12 §R03 · ACA (7 cases) + the re-test duty (issues #9, #13, #14, #15/#16, #26). Round variant: **dark theme** (Tercihler › Görünüm → Koyu, set through the UI in every context; contrast of toasts, sheets, chips and focus rings read with a WCAG probe). TR, desktop 1440×900 + phone 390×844 (touch via `touch.mjs`, `assertTouch` before every reading; `touchState coarse:true controlHmd:44px` on every phone row).
Snapshot: stack commit `c72e9281` (built frontend + live backend, PRs 1–7 and 27–31), shared stack web :3620, API :8620, SMTP sink `scratchpad/mail-r3`. `uptime` at start 12:49 (up 1:07, load 1.45/4), at the end 13:11 (load 3.16); three testers on one database, timing rows advisory. Report worktree head `f7684d12`; findings are against `c72e9281`.
Dates: TODAY 2026-12-23 (Wed, Güz week 14) · BT = `2027-BAHAR` (id 4, active, `current_term` of Taleplerim) · Güz 2026-27 = term 2, published full-term run 7 (`is_active`). The find-room 409 on a Bahar date (FL-R2-ACA-001) was **not exercised** this round (no `/rooms/find` search in the ACA block); the two-period request of the re-tests was made on the Güz date 2026-12-24 through the API.
Preconditions found: `approval_mode=all`; ACA has **no classes in term 4** (`GET /moderation/me/matchings` → total 0; `?term_id=2` → 4 PSY items, run 7); 0 wishes before the round. The two-period pending request for #9/#14/#15/#16 was created by API (C 606 · 24.12.2026 P9–P10, bookings 1/2, group 2, approval requests 1/2; A 207 P3–P4 was taken by run 7: `curl/RT-setup-two-period-request.txt`).
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-3/academician/` — `shots/` (34), `curl/`, `logs/{console,http,mobile}-<vp>.jsonl`, `results-<vp>.json` (`results-desktop-light-run1.json` = the first desktop pass before the theme switch took), `scripts/{lib,run}.mjs` (re-runnable: `node run.mjs <desktop|phone> [case…]`).

## BLUF

Counts (7 cases × 2 viewports = 14 rows): **PASS 8 · FAIL 0 · BLOCKED 6 · SKIP 0 · INCONCLUSIVE 0** (R03-ACA-4, -5, -7 blocked on both viewports: see 1 and 4). Re-tests (6 issues): **#9 PASS · #13 PASS · #14 PASS (bell panel, withdraw confirm; book sheet not reached on the phone) · #15 PASS · #16 FAIL (re-seen) · #26 PASS**. New findings: 0 blocker · 1 major · 4 minor.
1. **Taleplerim is pinned to the active term Bahar 2027, where the academician has no classes**: the page says "Talep yok … Bahar 2027 döneminde planlama talebiniz yok", renders no "Tercih ekle", and the wish made for PSY 277 (Güz) through the API (id 74, pending, `enabled:false`, visible to the coordinator) does not appear under "Tercihlerim" ("0 bekliyor") although `GET /moderation/me/preferences` returns it (FL-R3-ACA-001). R03-ACA-4 and -5 are BLOCKED in the UI on both viewports; their API halves pass (pending, never applied; 600-character note refused with "Not en çok 500 karakter olabilir").
2. The group withdraw is still one call per period: `POST /approvals/1/withdraw` + `POST /approvals/2/withdraw`, 2 approver mails ("Oda talebi geri çekildi: C 606, 24.12.2026 P9" / "… P10"), 2 requester mails and 2 bell items for the academician (issue #16 re-seen). The order is fixed (#15): "2 saatin hepsini geri çek" is the first button, the per-period ones come under their periods, 44 px each on the phone.
3. Dark theme reads well on every screen visited: text contrast 9.6–17.7:1 (body on card 15.3:1, secondary 12-px text 8.4–9.6:1), toasts "Kaydedildi" / "Talep geri çekildi." 15.2:1, pills 11.5–13.6:1, focus ring `solid 2px rgb(108,176,255)` with 2 px offset (≈ 8:1 on the page). No white flash, no console error, no English word on any touched surface.
4. Derslerim and the Bugün strip now show the classes (issue #26 fixed): week 21–27 Aralık lists PSY 277 ×2, PSY 213, PSI 213 with rooms; the strip reads "Bugün · 23 Ara Çar 13:30–15:50 PSI 213 A 207 · Sıradaki boş saat · Rezerve et". But the week has no today marker and past days look like today (FL-R3-ACA-002). R03-ACA-7 stayed BLOCKED: no admin publish hand-over row arrived within the hour.
5. `/timetable`, `/classes`, `/runs`, `/runs/compare` all answer the same page-level "Bu sayfaya erişiminiz yok …" for the teacher: no planner control leaks, no 403 toast stack, no API call (PASS per F-10 S10); the own read-only timetable the case hoped for, and an `.ics` for the subject, do not exist (FL-R3-ACA-003, enhancement).

## Re-test duty (fixed-pending-retest)

| Issue | Acceptance check | Viewport | Result | Evidence / note |
|---|---|---|---|---|
| #9 | `/moderation/me` ×5 fresh loads, no `pageerror` / console error with "418" or "Hydration", one pending request on the page | desktop, phone | PASS | `results-*.json` RT-9 `hits [0,0,0,0,0]` both; `logs/console-*.jsonl` empty for the case; `shots/RT-9-*-moderation-me.png` |
| #13 | after `profile-save` + "Kaydedildi" toast `activeElement` = `profile-save`; after 6× `my-classes-prev` the button keeps focus | desktop, phone | PASS | focus `BUTTON[profile-save] "Kaydet"` (desktop: `aria-busy=true` at +120 ms, label stays "Kaydet", no gerund); `/my-classes?date=2026-12-07` focus `BUTTON[my-classes-prev]`; `shots/RT-13-*-profile-after-save.png` |
| #14 | phone `[role=dialog]` bottom = 844 ± 2: bell panel, withdraw confirm, book sheet | phone | PASS (2 of 3) | bell panel y 350 h 494 → 844 (`pass:true`); withdraw confirm y 638 h 206 → 844 (bottom flush; width 376 < 390, see FL-R3-ACA-004); book sheet **not measured**: phone `/bookings?date=2026-12-24` renders "Hızlı rezervasyon · Boş derslik bul · Filtreler" and no free-cell locator matched (desktop side sheet y 8 h 884 for reference) |
| #15 | first `button[data-testid^="withdraw"]` in the expanded two-period row is `withdraw-group-*`; after the group withdraw both rows "Geri çekildi" | desktop (order), phone (withdraw) | PASS | DOM order `withdraw-group-2` "2 saatin hepsini geri çek" (y 300, h 44) → `withdraw-1` "Yalnız P9 saatini geri çek" → `withdraw-2`; confirm "C 606 talebi geri çekilsin mi? Onaycılara bildirilir ve saat serbest kalır.", busy "Geri çekiliyor…" `aria-busy=true`, toast "Talep geri çekildi.", focus `BUTTON[my-request-1]`, rows "C 606 Geri çekildi Per 24 Ara · P9–P10"; `shots/RT-15-phone-{expanded,confirm,after}.png` |
| #16 | one withdraw call for the group, one approver notice, one mail | phone + curl | **FAIL (re-seen)** | `curl/RT-15-withdraw-posts.txt`: `POST /api/v1/approvals/1/withdraw 200`, `POST /api/v1/approvals/2/withdraw 200`; sink 16 → 20 mails: 0018/0020 to admin "Oda talebi geri çekildi: C 606, 24.12.2026 P9" / "… P10", 0017/0019 to the academician; ACA bell: two items "Oda talebinizi geri çektiniz: … P10" / "… P9" (`curl/RT-16-admin-after-withdraw.txt`) |
| #26 | `GET /me/classes/week` for the linked user lists PSY 277 with rooms; `/my-classes` and the Bugün strip show them | desktop, phone | PASS | 4 rows `linked_by:"request"` (A 308, A 105, A 207, A 207); strip `today-row` ×1 "13:30–15:50 PSI 213 A 207"; `shots/RT-26-*-{my-classes,reserve-strip}.png` |

## Step table

| Flow | Step | Persona | Viewport | Result | Taps | Focus after | Evidence | Issue |
|---|---|---|---|---|---|---|---|---|
| R03 | login → `/reserve`, Tercihler › Görünüm → Koyu | ACA | desktop | PASS | 1 (+ URL: no nav link to `/settings`, see FL-R3-ACA-005) | `BUTTON[role=tab] "Koyu"` | `shots/SETUP-desktop-appearance-dark.png` | theme control is `role=tab`, 22 px tall on desktop; `html.dark`, `color-scheme: dark`, body `rgb(13,14,18)`, `localStorage.theme=dark` |
| R03 | same | ACA | phone | PASS | 1 | same | `shots/SETUP-phone-appearance-dark.png` | segments Sistem/Açık/Koyu 63×44, accent radios 44×44, density 57×44 (M-02 PASS) |
| R03 | R03-ACA-1 `/timetable?subject=instructor:157&date=2026-11-12` | ACA | desktop | PASS | 0 | – | `shots/R03-ACA-1-desktop.png` | page-level refusal "Bu sayfaya erişiminiz yok · Bu sayfa için izniniz yok: rolünüz bu sayfanın gerektirdiği izni içermiyor…"; no "Taşı…", no export, **no API call**; locator drift: `timetable-no-access` absent (F-10 S10 accepts the no-access page); FL-R3-ACA-003 |
| R03 | R03-ACA-1 | ACA | phone | PASS | 0 | – | `shots/R03-ACA-1-phone.png` | same refusal; M-08 n/a (no board), M-11 `hiddenControls:[] titleOnly:[]` |
| R03 | R03-ACA-2 `/classes?q=PSY 277` | ACA | desktop | PASS | 0 | – | `shots/R03-ACA-2-desktop.png` | same refusal page; `selection-bar` 0, no bulk buttons, PSY 277 not on screen |
| R03 | R03-ACA-2 | ACA | phone | PASS | 0 | – | `shots/R03-ACA-2-phone.png`, `logs/mobile-phone.jsonl` | M-01/02/03/07/09/11 PASS on the refusal page |
| R03 | R03-ACA-3 `/my-classes` dark | ACA | desktop | PASS (enh.) | 0 | – | `shots/R03-ACA-3-desktop-dark.png` | rows 15.3:1, headings 17.7:1, buttons 15.5:1; **no today marker** (no `aria-current`/badge, 23 Aralık heading same colour as 21/22), no unplaced chip to read (0 unplaced); FL-R3-ACA-002 |
| R03 | R03-ACA-3 | ACA | phone | PASS (enh.) | 0 | – | `shots/R03-ACA-3-phone-dark.png`, `logs/mobile-phone.jsonl` | battery M-01/02/03/07/09/11 PASS, `inputsUnder16:[]`; toolbar wraps to two rows ("Sonraki hafta" alone, FL-R3-ACA-005); focus ring on the bell `solid 2px rgb(108,176,255)` offset 2 px |
| R03 | R03-ACA-4 wish PSY 277, "A blok", "Laboratuvara yakın" | ACA | desktop | BLOCKED | 0 | – | `shots/R03-ACA-4-desktop-no-wish-open.png`, `curl/R03-ACA-4-api-wish-dryrun.txt`, `curl/R03-ACA-4-5-api-wishes.txt`, `curl/R03-ACA-4-admin-side.txt` | `wish-open` not rendered (term 4, 0 classes); API half: dry run 200 "PSY 277: A blok tercihi · Koordinatör onaylarsa … bölüm talebinden sonra", POST 201 id 74 `status:pending enabled:false`; admin `GET /terms/2/moderation/teacher-preferences` lists 74 under instructor 157; FL-R3-ACA-001 |
| R03 | R03-ACA-4 | ACA | phone | BLOCKED | 0 | – | `shots/R03-ACA-4-phone-no-wish-open.png` | same; "Tercihlerim 0 bekliyor · 0 kabul · 0 ret", `my-wish` cards 0 although wish 74 exists; empty-state text 8.4–15.5:1 |
| R03 | R03-ACA-5 600-character note | ACA | desktop, phone | BLOCKED | 0 | – | `curl/R03-ACA-4-5-api-wishes.txt` | UI unreachable (as -4); API: `POST /moderation/me/preferences` with 599 chars + emoji → **422** `{"code":"note","message_tr":"Not en çok 500 karakter olabilir"}` (limit 500; the sheet has a counter `NOTE_MAX`, unverified) |
| R03 | R03-ACA-6 `/runs`, `/runs/compare` | ACA | desktop | PASS | 0 | – | `shots/R03-ACA-6-desktop-{runs,runscompare}.png` | both: refusal page, `run-publish` 0, no publish control, no API call |
| R03 | R03-ACA-6 | ACA | phone | PASS | 0 | – | `shots/R03-ACA-6-phone-*.png` | same |
| R03 | R03-ACA-7 bell after ADM publishes | ACA | desktop | BLOCKED | 1 | – | `shots/R03-ACA-7-desktop-bell.png` | no admin hand-over row in `handover.jsonl` at 13:11; panel (dark) shows "Yeni bir cihazdan giriş yapıldı" + "Talebiniz alındı: C 606, 24.12.2026 P9-P10"; text 17.7:1 |
| R03 | R03-ACA-7 | ACA | phone | BLOCKED | 1 | – | `shots/R03-ACA-7-phone-bell.png` | same + the two withdraw items; M-04 bell y 350 h 494 → 844 PASS |

Checks on every step (README §4.7): no response ≥ 500, no 401/403 in the browser (the refusal pages are client-side, no API call); console: **no error on any case, both viewports** (incl. #418); busy labels: "Geri çekiliyor…" + `aria-busy` on the withdraw; "Kaydet" shows `aria-busy=true` but no gerund (desktop; the phone save answered before +120 ms). English words in TR mode: none (course titles "Statistical Applications in Psychology I" are catalogue data). Toasts quoted: "Kaydedildi", "Talep geri çekildi.".

## Findings

### FL-R3-ACA-001 (major) Taleplerim is pinned to the active term and hides the academician's classes and wishes
- Step: R03-ACA-4, R03-ACA-5 · desktop, phone
- Expected: on 23 Dec the academician opens Taleplerim and sees her Güz classes (PSY 277 ×2, PSY 213, PSI 213: run 7 is published and Derslerim lists them), "Tercih ekle" is offered, and a saved wish shows under "Tercihlerim · 1 bekliyor"
- Actual: the console takes `current_term` = Bahar 2027 (id 4, `is_active`) and shows "Ders planlama taleplerim · Talep yok · Bahar 2027 döneminde planlama talebiniz yok." with no `wish-open` (`canWish` false: 0 matchings). A wish made for PSY 277 through the API (id 74, term 2, pending) is visible to the coordinator (`GET /terms/2/moderation/teacher-preferences`) but not to its owner: "Tercihlerim 0 bekliyor · 0 kabul · 0 ret", 0 `my-wish` cards, while `GET /moderation/me/preferences` (no term filter) returns it with `counts.pending 1`. The persona reads "I have no classes and no wishes" in the week she teaches four classes. No term switch on the page.
- Evidence: `shots/R03-ACA-4-{desktop,phone}-no-wish-open.png`, `curl/R03-ACA-4-api-wish-dryrun.txt`, `curl/R03-ACA-4-5-api-wishes.txt`, `curl/R03-ACA-4-admin-side.txt`
- Seen before as: – (new; the term clock of §0.3 makes it visible: BT active while today is in Güz)
- File hints: `smartsched/frontend/src/components/moderation/moderation-console.tsx` (`MyRequests`: term from `/moderation/current-term`, `canWish`), `components/moderation/my-wishes.tsx` (query with the console's term), backend `app/api/v1/moderation.py` `/moderation/me` `current_term` (prefer the term that covers today, or offer both terms with classes)

### FL-R3-ACA-002 (minor, ux) Derslerim has no today marker and no past-day styling
- Step: R03-ACA-3 · desktop, phone
- Expected (case): "the today marker visible"; U-04: past days read as past
- Actual: the week 21–27 Aralık renders three day sections with identical headings (`rgb(245,245,247)`), no `aria-current="date"`, no "Bugün" badge, and the two finished days look like today. The only "today" cue is the tab-bar highlight.
- Evidence: `shots/R03-ACA-3-phone-dark.png`, `results-*.json` R03-ACA-3 `today marker candidates`
- File hints: `smartsched/frontend/src/components/my-classes/my-classes-view.tsx` (`byDay` sections; the API already returns `today`)

### FL-R3-ACA-003 (minor, ux) No read-only own timetable or `.ics` for the academician
- Step: R03-ACA-1 · both viewports
- Expected (case, first branch): `/timetable?subject=instructor:157` shows the own classes read-only with an `.ics` export; F-10 S10 also accepts the no-access page
- Actual: a page-level refusal (same screen as `/classes`, `/runs`); the `timetable-no-access` component is never reached (locator drift). Derslerim covers the week list, but there is no week grid, no term view and no calendar file for the persona.
- Evidence: `shots/R03-ACA-1-{desktop,phone}.png`
- Seen before as: PER-F09 (part), FL-R2-ACA-003 follow-up
- File hints: route guard of `app/(app)/timetable/page.tsx` / `components/timetable/calendar-view.tsx` (`data.forbidden` branch), `components/my-classes/my-classes-view.tsx` (an "Takvime ekle" / `.ics` action)

### FL-R3-ACA-004 (minor) Phone withdraw confirm is a 376-px centred alert, not a full-width bottom sheet
- Step: RT-15 / #14 · phone
- Expected (MOBILE.md M-04): width ≥ 388 at 390, anchored to the bottom
- Actual: `withdraw-confirm` box y 638 h 206 w 376 (bottom flush at 844, so issue #14 passes); 7 px side gutters, rounded floating card
- Evidence: `shots/RT-15-phone-confirm.png`, `results-phone.json` RT-15 `M-04 withdraw confirm`
- File hints: `components/ui/responsive-dialog.tsx` (alertdialog variant on phone)

### FL-R3-ACA-005 (minor, ux) Reaching Görünüm and the two-row Derslerim toolbar
- Step: SETUP, R03-ACA-3 · desktop, phone
- Actual: no visible link to `/settings` in the sidebar or tab bar (only the "Hesap" avatar menu); the theme segment is `role=tab`, 22 px tall on desktop (44 px on touch, fine). On the phone the Derslerim header actions wrap into two rows ("Boş derslik ayırt · Önceki hafta" / "Sonraki hafta"), the ghost "Boş derslik ayırt" reads as plain text next to two outlined buttons.
- Evidence: `shots/SETUP-desktop-appearance-dark.png`, `shots/R03-ACA-3-phone-dark.png`
- File hints: `components/shell/nav-config.ts`, `components/my-classes/my-classes-view.tsx` (`PageHeader actions`)

## Friction (not bugs)
- Tercihler › Görünüm: 1 tap once on the page, but the page itself is 2 taps away (avatar menu); the three segmented rows (tema, vurgu, yoğunluk) on one card are fine.
- Taleplerim shows "Geçmişim" and a reserve shortcut before the empty state; the empty state's advice "Bir dersin satırından ya da “Tercih ekle” düğmesiyle ekleyin" names a button that is not on the page (FL-R3-ACA-001).
- After the withdraw the academician gets two mails and two bell items for one action (#16); the bell count badge read "" with 1 unread (`aria-label` "Bildirimler, 1 okunmamış" is right).

## Not run / deviations
- R03-ACA-4/5 UI half (blocked, API half done); R03-ACA-7 (no publish hand-over within the budget; bell read in dark anyway); #14 book sheet on the phone `/bookings` (no free-cell locator at 390; the desktop side sheet measured 8 → 892). FL-R2-ACA-001 not re-checked (no find-room case in this block). Tablet: not in R03.

```jsonl
{"case":"RT-9","issue":9,"result":"PASS","severity":"-","viewport":"desktop+phone","title":"No React #418 on /moderation/me in 5/5 loads with a pending request","hint":"results-*.json RT-9 hits [0,0,0,0,0]","sha":"c72e9281"}
{"case":"RT-13","issue":13,"result":"PASS","severity":"-","viewport":"desktop+phone","title":"Focus stays on profile-save after Kaydedildi and on my-classes-prev after 6 presses","hint":"no gerund on Kaydet (aria-busy only)","sha":"c72e9281"}
{"case":"RT-14","issue":14,"result":"PASS","severity":"-","viewport":"phone","title":"Bell panel and withdraw confirm end at the viewport bottom (844); book sheet not reached on phone /bookings","hint":"withdraw confirm width 376 → FL-R3-ACA-004","sha":"c72e9281"}
{"case":"RT-15","issue":15,"result":"PASS","severity":"-","viewport":"desktop+phone","title":"Group withdraw is the first button; per-period ones under their period; both rows Geri çekildi","hint":"curl/RT-15-withdraw-posts.txt","sha":"c72e9281"}
{"case":"RT-16","issue":16,"result":"FAIL","severity":"major","viewport":"phone+curl","title":"Group withdraw still 2 POST /approvals/{id}/withdraw, 2 approver mails, 2 requester mails, 2 bell items","hint":"curl/RT-16-admin-after-withdraw.txt; mail-r3 0017–0020","sha":"c72e9281"}
{"case":"RT-26","issue":26,"result":"PASS","severity":"-","viewport":"desktop+phone","title":"Derslerim lists PSY 277/PSY 213/PSI 213 with rooms for 21–27 Aralık; Bugün strip shows 13:30 PSI 213 A 207","hint":"linked_by request","sha":"c72e9281"}
{"case":"R03-ACA-1","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"/timetable refused page-level for the teacher; no planner control, no API call; no own read-only view or .ics","hint":"FL-R3-ACA-003; locator drift timetable-no-access","sha":"c72e9281"}
{"case":"R03-ACA-2","result":"PASS","severity":"-","viewport":"desktop+phone","title":"/classes?q=PSY 277 refused politely; no bulk bar; M-all PASS on the phone","hint":"","sha":"c72e9281"}
{"case":"R03-ACA-3","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"Dark Derslerim contrast 15–18:1, focus ring visible; no today marker, past days not styled","hint":"FL-R3-ACA-002, FL-R3-ACA-005","sha":"c72e9281"}
{"case":"R03-ACA-4","result":"BLOCKED","severity":"major","viewport":"desktop+phone","title":"No Tercih ekle: Taleplerim pinned to Bahar 2027 with 0 classes; API wish 74 pending/never applied but invisible to its owner","hint":"FL-R3-ACA-001","sha":"c72e9281"}
{"case":"R03-ACA-5","result":"BLOCKED","severity":"minor","viewport":"desktop+phone","title":"Long note unreachable in UI; API refuses 600 chars with 'Not en çok 500 karakter olabilir' (422)","hint":"FL-R3-ACA-001","sha":"c72e9281"}
{"case":"R03-ACA-6","result":"PASS","severity":"-","viewport":"desktop+phone","title":"/runs and /runs/compare refused; no publish control","hint":"","sha":"c72e9281"}
{"case":"R03-ACA-7","result":"BLOCKED","severity":"-","viewport":"desktop+phone","title":"No admin publish hand-over within the hour; bell readable in dark (17.7:1), M-04 PASS","hint":"handover.jsonl empty for admin","sha":"c72e9281"}
{"case":"FL-R3-ACA-001","result":"FAIL","severity":"major","viewport":"desktop+phone","title":"Taleplerim pinned to the active term hides the academician's Güz classes and wishes","hint":"moderation-console.tsx canWish/current_term; my-wishes.tsx term filter","sha":"c72e9281"}
{"case":"FL-R3-ACA-002","result":"FAIL","severity":"minor","viewport":"desktop+phone","title":"Derslerim: no today marker, no past-day styling","hint":"my-classes-view.tsx byDay sections","sha":"c72e9281"}
{"case":"FL-R3-ACA-003","result":"FAIL","severity":"minor","viewport":"desktop+phone","title":"No read-only own timetable or .ics for the academician; timetable-no-access never reached","hint":"timetable route guard; my-classes ics action","sha":"c72e9281"}
{"case":"FL-R3-ACA-004","result":"FAIL","severity":"minor","viewport":"phone","title":"Withdraw confirm is a 376-px centred alert, not a full-width bottom sheet (M-04 width)","hint":"responsive-dialog alertdialog on phone","sha":"c72e9281"}
{"case":"FL-R3-ACA-005","result":"FAIL","severity":"minor","viewport":"desktop+phone","title":"Görünüm only via the avatar menu; Derslerim header actions wrap to two rows at 390","hint":"nav-config.ts; my-classes-view.tsx PageHeader actions","sha":"c72e9281"}
```
