# R07 · academician · round 7 (December loop) · 2026-12-30

Persona: ACA (`akademisyen.test@smartsched.local`, "A. T.", TEACHER, instructor 157, shown as "Dr. Öğr. Üyesi S. E."). Cases: CASE-BANK-2026-12 §R07 · ACA (7) plus the re-test duty for wishes, suggestions, habits, memory, notifications, Taleplerim and own-classes screens. Round variant: **reduced motion and reduced transparency on every context** (`emulateMedia`, CDP `prefers-reduced-transparency`, and the in-app Görünüm prefs in localStorage; `<html data-motion=reduced data-transparency=reduced>` read back). Desktop 1440×900 and phone 390×844 (`touch.mjs`); no tablet this round.
Snapshot: `f7d0e4e3` (shared stack web :3620, API :8620). Browser: `/opt/pw-browsers/chromium_headless_shell` (build 1243; the Playwright default 1194 is not installed). `uptime` at start 08:49 (load 5.74 7.06 9.38), at end 09:10 (6.57 7.93 8.60): no timing gate was judged.
Dates: TODAY 2026-12-30 (outside every term) · BT `2027-BAHAR` · D2 2027-02-08 · Güz 2026-27 read by date (`?date=2026-11-09`) · Bahar 2026 run 1.
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-7/academician/` (`shots/`, `logs/`, `curl/`, `scripts/`).

## BLUF

7 cases × 2 viewports = 14 rows: **PASS 11 · FAIL 1 · BLOCKED 2 · SKIP 0**. Re-tests: **PASS #103 #116 #117 #123 #124 #127 #140 #144 · FAIL #115 (suggestion cards) · SKIP #147** (today is in no term). Reduced motion held everywhere probed: 0 animations over 1 ms and no moving frames on week change, history toggle, find-room results, bell open/close; backdrop blur gone from the bell.
1. #115 is not fixed for suggestion cards: after Reject, Snooze or Undo with the keyboard, focus ends on `<body>` (FL-R7-ACA-001).
2. Withdrawing a wish leaves focus on `<body>` (FL-R7-ACA-002).
3. "Aç" on a Taleplerim class row opens Derslerim on today's empty week, not the class (FL-R7-ACA-003).
4. R07-ACA-3 cannot be done as a teacher: `/timetable` is refused and calendar export is off in this org (known FL-R3-ACA-003). The admin's `.ics` for instructor 157 has correct UTC times.
5. Find-room's "Uymayan 3 derslik" disclosure is 26 px tall on the phone (FL-R7-ACA-004).

## Step table

| Flow | Step | Persona | Viewport | Result | Clicks / taps | Focus after | English in TR | Evidence | Issue |
|---|---|---|---|---|---|---|---|---|---|
| R07 | ACA-1 week change on `/my-classes` | ACA | desktop | PASS | 1 per week | the arrow pressed | – | `shots/ACA1-desktop.png` | – |
| R07 | ACA-1 | ACA | phone | PASS | 1 per week | the arrow pressed | – | `shots/ACA1-phone.png`; M-01/02/03/05/07/09/11 PASS | – |
| R07 | ACA-2 `/exams/invigilation` | ACA | desktop | PASS (refused) | 0 | – | – | `shots/ACA2-desktop.png` | – |
| R07 | ACA-2 | ACA | phone | PASS (refused) | 0 | – | – | `shots/ACA2-phone.png`; M-01/02/03/07/09/11 PASS | – |
| R07 | ACA-3 own `.ics` for Bahar | ACA | desktop | BLOCKED | 1 | – | – | `shots/recon-tt.png`, `ACA3-desktop-sheet.png` | known FL-R3-ACA-003 |
| R07 | ACA-3 | ACA | phone | BLOCKED | 1 | – | – | `shots/ACA3-phone-{timetable,sheet}.png`; M-04 PASS | known FL-R3-ACA-003 |
| R07 | ACA-4 expand/collapse (history term rows) | ACA | desktop | PASS | 1 | the term toggle | – | `shots/ACA4-desktop-*.png` | – |
| R07 | ACA-4 | ACA | phone | PASS | 1 | the term toggle | – | `shots/ACA4-phone-*.png`; toggle 44 px; M-all PASS | – |
| R07 | ACA-5 find-room 200 people, D2 08:30–09:10 | ACA | desktop | PASS | 4 fields + 1 | `fr-summary` | – | `shots/ACA5-desktop.png` | – |
| R07 | ACA-5 | ACA | phone | FAIL (M-02) | 4 fields + 1 | `fr-summary` | – | `shots/ACA5-phone.png`; M-01/03/05/07 PASS | FL-R7-ACA-004 |
| R07 | ACA-6 `/public` signed in | ACA | desktop | PASS | 0 | – | – | `shots/ACA6-desktop.png` | – |
| R07 | ACA-6 | ACA | phone | PASS | 0 | – | – | `shots/ACA6-phone.png`; M-01/02/03/07/11 PASS | – |
| R07 | ACA-7 bell | ACA | desktop | PASS | 1 | "Tümünü okundu say", bell after Esc | – | `shots/ACA7-desktop.png` | – |
| R07 | ACA-7 | ACA | phone | PASS | 1 | same | – | `shots/ACA7-phone.png`; M-04 PASS (y 642, h 202) | – |

Notes per case:
- ACA-3: the teacher has no `export-ics` (page-level refusal). Derslerim › "Takvime ekle" stops at step 1/3 with "Takvim aktarımı kurumunuzda kapalı." I did not change the org setting on the shared stack. As admin, `/timetable?subject=instructor:157&run=1` downloaded 60 VEVENTs: PSY 278 §1 (30), PSY 214 and PSI 214 (15 each), all her classes; 10:10 → `071000Z`, 16:00 → `130000Z` (`curl/ACA3-admin-instructor157.ics`).
- ACA-4: `/moderation/me` has no expandable wish rows; the expand/collapse with a chevron is the history page's term toggle. Chevron rotates −90° with no animation.
- ACA-5: 200 people returns no "alternatives" list, only "En büyük derslikler" with the reason in words ("156 kişilik; 200 kişi sığmaz").
- ACA-6: shows "Bu sayfa kullanılamıyor" (`public-not-found`), no crash; the only console error is the expected 404 of `/public/schedule`.

## Re-test duty

| Issue | Viewport | Result | Note |
|---|---|---|---|
| #103 history term header is the toggle | desktop, phone | PASS | whole header, 32 / 44 px, `aria-expanded` flips, both terms open by default |
| #115 focus after moderation actions | desktop, phone | **FAIL** | priority save PASS (focus on `priority-trigger`, toast), habit save PASS (`habit-edit`), duplicate wish PASS (not `<body>`); suggestion Reject / Snooze / Undo end on `<body>`: FL-R7-ACA-001 |
| #116 "Diğer neden" chip | desktop, phone | PASS | `dismiss-other` → field focused → audit reason "Room changed"; 44 px chips on the phone |
| #117 snooze and weight menus | desktop, phone | PASS | phone: bottom sheets (y 571, h 273, w 390); desktop: menus |
| #123 change list collapses | desktop | PASS | one row "PSY 277: talep önceliği Yüksek · 5 kayıt", badge "1 değişiklik yayında değil" (request level only; the two-request section label was not exercised) |
| #124 field above the keyboard line | phone | PASS | priority note bottom 386 of 500, Save 468; reset word bottom 372, confirm 428 |
| #127 My-requests rows open | desktop, phone | PASS | room request "Aç" → `/my-bookings?booking=<id>`, class "Aç" → `/my-classes`; 47×44 on the phone (see FL-R7-ACA-003) |
| #140 no false refusal after a wish | desktop, phone | PASS | 201, no further `dry_run`, no error node seen by a MutationObserver |
| #144 focus after reset undo | desktop | PASS | focus on `reset-row`, toast "Sıfırlama geri alındı", no undo left |
| #147 term tile in words | desktop, phone | SKIP | `session_term` is null on 30 Dec, the tile reads "Bu dönem 0"; no term code shown |

Data touched on the shared stack: own wishes (A 105) sent and withdrawn; two A 105 requests for D2 P1 (ids 3, 4) withdrawn; one learning refresh (version 1, 23 suggestions, 2026-GUZ); one person memory reset, undone; suggestion 10454 decided and restored (open); habit 185 saved unchanged; PSY 277 priority set High/Low and back to Normal, which leaves "1 değişiklik yayında değil" on Güz moderation.

## Issues

### FL-R7-ACA-001 (major) Reject, Snooze and Undo on a suggestion card drop focus to `<body>` (#115 reopened)
- Step: RT-115 · persona admin · desktop, keyboard
- Repro: `/moderation/people/80` (one open suggestion, Güz) → Enter on Reddet → a reason chip; or Ertele → a menu item; or Kabul et → Geri al
- Expected (#115): the next card, or the list heading when none
- Actual: Reject and Snooze empty the list, the "Öneriler" section unmounts with the heading that was to take the focus → `BODY`. Undo: focus stays on `suggestion-undo`, the receipt is replaced by the restored card → `BODY` 8 s later
- Evidence: `shots/RT115-reject-after.png`, `RT115-snooze-after.png`, `undo-8s.png`
- File hints: `moderation/person-profile.tsx` ~150 (`openSugg > 0 ? <SuggestionList compact>` unmounts the list at 0), `learning/suggestion-list.tsx` (focus after restore)

### FL-R7-ACA-002 (minor) Withdrawing a wish drops focus to `<body>`
- Step: RT-127 clean-up · persona ACA · desktop (keyboard), phone
- Repro: `/moderation/me` with one pending wish → Enter on "Geri çek" → Enter on the confirm
- Expected: focus on the next wish, or the "Tercihlerim" heading / "Tercih ekle"
- Actual: `document.activeElement === document.body` (3 of 3 runs)
- Evidence: `shots/wish-withdraw-focus.png`, `scripts/run7.mjs`
- File hints: `moderation/my-wishes.tsx:53` (`confirm`: no focus target after the row unmounts)

### FL-R7-ACA-003 (minor) "Aç" on a class row lands on an empty week
- Step: RT-127 · persona ACA · desktop, phone
- Repro: `/moderation/me` (term Güz 2026-27) → "Aç" on PSY 277
- Expected: Derslerim on a week that holds the class, with the class in view
- Actual: `/my-classes` with no date: "28 Aralık – 3 Ocak … Bu hafta yayımlanan çizelgede dersiniz yok."
- Evidence: `shots/RT127-phone.png`, `scripts/run6.mjs` output
- File hints: the class-row link in `moderation/moderation-console.tsx` (`mine-class-open`): pass `?date=` of the term's first or current week

### FL-R7-ACA-004 (minor) Find-room's "Uymayan 3 derslik" disclosure is 26 px on touch
- Step: R07-ACA-5 · M-02@/find-room · phone
- Expected: ≥ 44 px, like "Gelişmiş" on the same page
- Actual: 358 × 26 (2 of 2 runs)
- Evidence: `logs/mobile-phone.jsonl` case ACA5
- File hints: `findroom/find-room-view.tsx:697-698` (`summary` lacks `pointer-coarse:min-h-11`; check `fr-feature-missing` at ~680 too)

## Friction (enhancements, `minor`, `ux`)
- "0 boş derslik · 1/1 tarih açık": "açık" reads as "a room is open".
- `/public` for a signed-in user has no way back to the app (only TR / EN).
- Calendar export off: the teacher learns it only after opening the sheet; the button could say so.
- Outside every term, the "Bu dönem" tile names no term.

## jsonl
```jsonl
{"case": "R07-ACA-1", "result": "PASS", "severity": "-", "viewport": "desktop", "title": "Week change is instant under reduced motion; focus stays on the arrow", "hint": "", "sha": "f7d0e4e3"}
{"case": "R07-ACA-2", "result": "PASS", "severity": "-", "viewport": "desktop", "title": "Invigilation refused to a teacher, no controls", "hint": "", "sha": "f7d0e4e3"}
{"case": "R07-ACA-3", "result": "BLOCKED", "severity": "minor", "viewport": "desktop", "title": "Teacher has no export-ics and calendar export is off", "hint": "known FL-R3-ACA-003", "sha": "f7d0e4e3"}
{"case": "R07-ACA-4", "result": "PASS", "severity": "-", "viewport": "desktop", "title": "Term toggle flips without animation, chevron state changes", "hint": "", "sha": "f7d0e4e3"}
{"case": "R07-ACA-5", "result": "PASS", "severity": "-", "viewport": "desktop", "title": "Reasons are text", "hint": "", "sha": "f7d0e4e3"}
{"case": "R07-ACA-6", "result": "PASS", "severity": "-", "viewport": "desktop", "title": "/public says not available, no crash", "hint": "", "sha": "f7d0e4e3"}
{"case": "R07-ACA-7", "result": "PASS", "severity": "-", "viewport": "desktop", "title": "Bell panel appears without animation, opaque, readable", "hint": "", "sha": "f7d0e4e3"}
{"case": "R07-ACA-1", "result": "PASS", "severity": "-", "viewport": "phone", "title": "Week change is instant under reduced motion; focus stays on the arrow", "hint": "", "sha": "f7d0e4e3"}
{"case": "R07-ACA-2", "result": "PASS", "severity": "-", "viewport": "phone", "title": "Invigilation refused to a teacher, no controls", "hint": "", "sha": "f7d0e4e3"}
{"case": "R07-ACA-3", "result": "BLOCKED", "severity": "minor", "viewport": "phone", "title": "Teacher has no export-ics and calendar export is off", "hint": "known FL-R3-ACA-003", "sha": "f7d0e4e3"}
{"case": "R07-ACA-4", "result": "PASS", "severity": "-", "viewport": "phone", "title": "Term toggle flips without animation, chevron state changes", "hint": "", "sha": "f7d0e4e3"}
{"case": "R07-ACA-5", "result": "FAIL", "severity": "minor", "viewport": "phone", "title": "Reasons are text; Uymayan disclosure 26 px (M-02)", "hint": "FL-R7-ACA-004", "sha": "f7d0e4e3"}
{"case": "R07-ACA-6", "result": "PASS", "severity": "-", "viewport": "phone", "title": "/public says not available, no crash", "hint": "", "sha": "f7d0e4e3"}
{"case": "R07-ACA-7", "result": "PASS", "severity": "-", "viewport": "phone", "title": "Bell panel appears without animation, opaque, readable", "hint": "", "sha": "f7d0e4e3"}
{"case": "RT-103", "issue": 103, "result": "PASS", "severity": "-", "viewport": "desktop+phone", "title": "History term header toggles", "hint": "", "sha": "f7d0e4e3"}
{"case": "RT-115", "issue": 115, "result": "FAIL", "severity": "major", "viewport": "desktop", "title": "Suggestion Reject/Snooze/Undo still drop focus to body", "hint": "FL-R7-ACA-001", "sha": "f7d0e4e3"}
{"case": "RT-116", "issue": 116, "result": "PASS", "severity": "-", "viewport": "desktop+phone", "title": "Other-reason chip reaches the audit", "hint": "", "sha": "f7d0e4e3"}
{"case": "RT-117", "issue": 117, "result": "PASS", "severity": "-", "viewport": "desktop+phone", "title": "Phone menus are bottom sheets", "hint": "", "sha": "f7d0e4e3"}
{"case": "RT-123", "issue": 123, "result": "PASS", "severity": "-", "viewport": "desktop", "title": "One row per subject in the change list", "hint": "request level only", "sha": "f7d0e4e3"}
{"case": "RT-124", "issue": 124, "result": "PASS", "severity": "-", "viewport": "phone", "title": "Priority note and reset word stay visible", "hint": "", "sha": "f7d0e4e3"}
{"case": "RT-127", "issue": 127, "result": "PASS", "severity": "-", "viewport": "desktop+phone", "title": "My-requests rows have Open links", "hint": "class link week: FL-R7-ACA-003", "sha": "f7d0e4e3"}
{"case": "RT-140", "issue": 140, "result": "PASS", "severity": "-", "viewport": "desktop+phone", "title": "No dry run after a sent wish", "hint": "", "sha": "f7d0e4e3"}
{"case": "RT-144", "issue": 144, "result": "PASS", "severity": "-", "viewport": "desktop", "title": "Focus and toast after reset undo", "hint": "", "sha": "f7d0e4e3"}
{"case": "RT-147", "issue": 147, "result": "SKIP", "severity": "-", "viewport": "desktop+phone", "title": "Today is in no term", "hint": "", "sha": "f7d0e4e3"}
{"case": "FL-R7-ACA-002", "result": "FAIL", "severity": "minor", "viewport": "desktop+phone", "title": "Wish withdraw drops focus to body", "hint": "moderation/my-wishes.tsx", "sha": "f7d0e4e3"}
{"case": "FL-R7-ACA-003", "result": "FAIL", "severity": "minor", "viewport": "desktop+phone", "title": "Class row Open lands on an empty week", "hint": "moderation-console.tsx mine-class-open", "sha": "f7d0e4e3"}
```
