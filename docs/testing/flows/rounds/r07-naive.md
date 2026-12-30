# R07 · naive user (USR, `personel.test`) · round 7 · 2026-12-30 · reduced motion + reduced transparency

Snapshot: round stack `f7d0e4e3` (PRs up to 183) · web :3620 / API :8620, shared with the ACA and ADM testers · SMTP sink `scratchpad/mail-r7b` (not used by these cases)
Dates: TODAY 2026-12-30 (outside every term) · term `2027-BAHAR` (1 Feb–14 May 2027, holiday Fri 23 Apr) · D1 2027-02-04 (Thu) · searches 2027-02-08
Conditions: every context had `reducedMotion: "reduce"` plus CDP `prefers-reduced-transparency: reduce`; the two Görünüm switches ("Hareketi azalt", "Saydamlığı azalt") were also on in USR-1 and USR-6, and USR-6 repeated them with the OS media off. `approval_mode` was `all` for the cases. Phone: `touch.mjs` context, `assertTouch` before the M-02/M-03 sweeps (`controlHmd` 44px).
Deviation: USR-3 names A 202, which this account may not book ("rezerve etme izniniz yok"); A 204 (desktop) and A 101 (phone) at D1 P7 were used.
Host: `uptime` 08:52 load 6.16 · 09:03 load 9.77 · 09:14 load 3.45 (4 cores).
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-7/naive/` (`shots/`, `logs/`, `scripts/`, `curl/`).

## BLUF

7 cases: 6 PASS (both viewports), 1 BLOCKED (USR-7: a teacher has no term heat). Re-tests: 10 issues, 9 PASS, 1 FAIL (#145). Findings: 1 major, 3 minor, 1 trivial, 3 friction notes.

- Reduced motion holds: no CSS or WAAPI animation and no travelling sheet, popover or toast was recorded on any tested path; search results appear without stagger; busy labels stay ("Aranıyor…", `aria-busy`).
- Reduced transparency holds: book sheet, bell and filter sheet are opaque, with no text under 4.5:1.
- The approval deadline shown to the requester is 3 hours late (FL-R7-NAI-001).

## Step table

| Flow | Step | Viewport | Result | Clicks/taps · focus after | Notes and evidence |
|---|---|---|---|---|---|
| R07 | USR-1 previous/next day, book sheet | desktop | PASS | 1 each · arrow keeps focus; sheet: its H2; Esc: the cell | no animation, `transform: none`, opacity 1, no backdrop filter; `logs/c1-desktop.txt` |
| R07 | USR-1 | phone | PASS | 1 each · same | bottom sheet 390 wide, M-04; M-14 worst LoAF 71 ms; `logs/c1-phone2.txt` |
| R07 | USR-2 find-room results | desktop | PASS | 1 (Ara) · `fr-summary` "53 boş derslik · 1/1 tarih açık" | busy "Aranıyor…" + `aria-busy` under a 2.5 s delay; all rows at the same opacity (no stagger); `logs/c2-desktop.txt` |
| R07 | USR-2 | phone | PASS | 1 · `fr-summary` | same; M-14 first run 313 ms at load ≈ 9, repeat at load 4 with a clean baseline 0 ms; M-02 clean; `logs/r7.txt` |
| R07 | USR-3 request + withdraw toasts | desktop | PASS | request 3, withdraw 4 · new cell "Talep bekliyor"; after withdraw the request row | toasts appear and leave without travel, visible about 4.0 s; `logs/c3-desktop.txt`, `c3b-desktop4.txt` |
| R07 | USR-3 | phone | PASS | 3 and 4 · free-list summary; request row | M-06: toast bottom 768 of 844; M-04 confirm sheet; `logs/c3-phone.txt`, `c3b-phone4.txt` |
| R07 | USR-4 `/analytics/heatmap` typed | desktop + phone | PASS | – | "Bu sayfaya erişiminiz yok …", no chart, no error response |
| R07 | USR-5 exports a teacher has | desktop + phone | PASS | CSV 1 on `/my-bookings` · button keeps focus | CSV with BOM and Turkish header, 220×44 on the phone. Calendar links: not offered ("Takvim eşitleme yönetici tarafından kapatıldı."). Room `.ics`: **missing** for a teacher on `/rooms/5` (PER-F22) |
| R07 | USR-6 opaque sheet and bell | desktop + phone | PASS | bell 1 · "Tümünü okundu say"; Esc: the bell | OS media and app switches separately: sheet, bell, filters opaque, `backdrop-filter: none`, contrast ≥ 4.5:1. Toasts differ (FL-R7-NAI-004) |
| R07 | USR-7 A 105 term heat | desktop + phone | BLOCKED | – | `/rooms/5` has no `room-term-heat` for a teacher (role gate, #57). Seen as admin on desktop: FL-R7-NAI-002 |

### Phone screen sweep (M-01 / M-02 / M-03 / inputs ≥ 16 px)

PASS on book sheet, `/bookings` holiday, find-room results, heatmap refusal, bell, withdraw confirm, cancel dialog, expanded request, `/my-bookings`, `/profile`, `/rooms/5`.
No English UI word seen in TR mode ("Administrator" is the approver account's display name, "Ctrl" a key cap). No page error. Console errors and responses ≥ 400: only the 409s named under #145 and #152.

## Re-tests (`fixed-pending-retest`)

| Issue | Result | One line |
|---|---|---|
| #153 | PASS | `fr-date` is empty, then 01.02.2027; 01.01.2026 never appears (2 loads × 2 viewports) |
| #152 | PASS | `/reserve` loads, no endless skeleton; `?date=2026-12-30` says why and offers a way back (still one 409 in the console; see FL-R7-NAI-003) |
| #147 | PASS | no term code; "Bahar 2027 · 2" line under "Bu dönem 0" on `/my-bookings` and `/profile`. The "Güz 2026-27" title could not be seen: today is outside every term |
| #146 | PASS | desktop keyboard: block tabs above the grid, two arrows reach C Blok, the grid reaches row C z01; nothing submitted; phone keeps the sheet |
| #145 | FAIL | the link opens the room view, but without `?date` it gets a 409 and a refused screen (FL-R7-NAI-005) |
| #139 | PASS | Enter on `export-csv`: focus stays during (`aria-busy`) and after |
| #138 | PASS | Tab: identifier → password → show → submit → "Parolamı unuttum"; type, Tab, type, Enter signs in (both viewports) |
| #125 | PASS | "606" shows "Diğer derslik gruplarında: C 606 · C Blok" (44 px); tapping it lists C 606 |
| #89 | PASS | holiday notice with name, 0 cells, no toast; phone next-day button at y 714 of 844; it skips to Mon 26 Apr |
| #43 | PASS | self cancel (desktop, phone) and admin series "Bu tarih" (desktop): toast shown, focus not on `<body>`. Audit "Geri al" not run (admin lane) |

## Issues

### FL-R7-NAI-001 (major) The approval deadline is shown 3 hours later than it is
- Step: R07-USR-3 · staff · desktop, phone
- Repro: request A 204 · Thu 4 Feb · P7 (13:30) → `/my-bookings` → open the request under "Taleplerim".
- Expected: "son: Per 4 Şub 13:30" (the request expires at the start of the booking).
- Actual: "Onaycılar: Administrator · son: Per 4 Şub 16:30", later than the class itself (13:30–14:10). `GET /approvals/mine` returns `expires_at: "2027-02-04T13:30:00"` (organisation local time, no zone), while `requested_at` is naive UTC; the UI shifts both by +3. The admin drawer formats the same field the same way (`approvals-view.tsx`, code reading only).
- Evidence: `logs/c3b-desktop3.txt`, `shots/R07-USR-3-request-desktop.png`
- File hints: `smartsched/backend/app/services/approvals.py` (`_start_of`, `expires_at` serialisation) or `smartsched/frontend/src/components/approvals/request-parts.tsx` (`e.expires`)

### FL-R7-NAI-002 (minor) Term heat shows occupancy by colour only
- Step: R07-USR-7 · seen as admin (the teacher has no heat) · desktop `/rooms/5` "Dönem doluluğu"
- Expected: readable without colour alone (labels or values).
- Actual: rows read "H1 H2 H3" and coloured squares; the percentages exist only in a hover `title` and in the row's `aria-label`. Touch has no hover.
- Evidence: `shots/R07-USR-7-heat-admin-desktop.png`, `logs/r6.txt`
- File hints: `smartsched/frontend/src/components/rooms/room-detail.tsx` (`TermStrip`: print the week's %)

### FL-R7-NAI-003 (minor) A date before the term sends the user to the term's last day
- Step: RT #152 · staff · desktop, phone
- Repro: `/reserve?date=2026-12-30` (term is 1 Feb–14 May 2027).
- Expected: "go to 1 February" (the nearest bookable day).
- Actual: "30.12.2026 tarihi Bahar 2027 döneminin dışında (01.02.2027–14.05.2027). 14 Mayıs gününe dön", 15 weeks too far; the grid request for the date also answers 409.
- Evidence: `shots/R07-RT152-desktop-_reserve_date_2026_12_30.png`, `logs/r1-desktop.txt`
- File hints: `smartsched/frontend/src/components/reserve/` (the out-of-term message)

### FL-R7-NAI-004 (trivial) Toasts keep a backdrop blur under reduced transparency
- Step: R07-USR-6 · desktop, phone
- Expected (F-13 B03): `backdrop-filter: none`.
- Actual: toast `backdrop-filter: blur(32px) saturate(1.8)`; its background is solid white, so nothing shows through.
- Evidence: `logs/c3-desktop.txt`, `logs/c3-phone.txt`
- File hints: `smartsched/frontend/src/app/globals.css` (toast material under `data-transparency` / the media query)

### FL-R7-NAI-005 (minor) "Dersliğin haftasını aç" lands on a refused screen between terms (#145)
- Step: RT #145 · staff · desktop, phone
- Repro: today outside every term → `/rooms/5` → "Dersliğin haftasını aç".
- Expected (#145): the A 105 week, no response ≥ 400.
- Actual: `GET /bookings/grid?display=room&room_id=5` → 409; "30.12.2026 hiçbir dönemin içinde değil" with "25 Aralık gününe dön" and "Bahar 2027 dönemine geç". The second button does show A 105; with `?date=2027-02-04` on the room page the link works.
- Evidence: `shots/R07-RT145-nodate-phone.png`, `logs/r2-phone.txt`, `logs/r3-phone.txt`
- File hints: `smartsched/frontend/src/components/rooms/room-detail.tsx` (pass the next bookable date and term)

## Friction (not bugs)

- Find-room result cards say approval is needed three times (badge "Onay gerekir", "Onay gerekli: talep oluşturulur", "Bu dersliği bir onaycı onaylar …") plus "Talep et"; one line would leave room for more results on the phone.
- After "Sonraki gün", the browser's back button leaves Rezervasyonlar (to the page before it) instead of returning to the previous day.
- A bell item repeats itself: title "Derslik talebinizi geri çektiniz: A 101, …" and body "Talebiniz geri çekildi: A 101, …".

## Test data

Created and then removed: two pending requests (A 204, A 101 · 4 Feb P7, withdrawn); two admin-made bookings for P. T. (A 204 P9, P10, cancelled); one admin series (A 204 P11, 4 and 11 Feb, both cancelled). The staff account had no upcoming booking at the end.

```jsonl
{"case":"R07-USR-1","result":"PASS","severity":null,"viewport":"desktop+phone","title":"no motion on day change and book sheet","hint":""}
{"case":"R07-USR-2","result":"PASS","severity":null,"viewport":"desktop+phone","title":"results without stagger, busy label shows","hint":""}
{"case":"R07-USR-3","result":"PASS","severity":null,"viewport":"desktop+phone","title":"toasts without slide, about 4 s","hint":""}
{"case":"R07-USR-4","result":"PASS","severity":null,"viewport":"desktop+phone","title":"heatmap refused politely","hint":""}
{"case":"R07-USR-5","result":"PASS","severity":null,"viewport":"desktop+phone","title":"CSV found; calendar links off by admin; room ics missing for teacher","hint":"PER-F22"}
{"case":"R07-USR-6","result":"PASS","severity":null,"viewport":"desktop+phone","title":"sheet and bell opaque, contrast ok","hint":""}
{"case":"R07-USR-7","result":"BLOCKED","severity":null,"viewport":"desktop+phone","title":"teacher has no term heat on the room page","hint":"role gate #57"}
{"case":"R07-USR-3","result":"FAIL","severity":"major","viewport":"desktop+phone","title":"FL-R7-NAI-001 approval deadline shown +3 h","hint":"approvals.py expires_at / request-parts.tsx"}
{"case":"R07-USR-7","result":"FAIL","severity":"minor","viewport":"desktop","title":"FL-R7-NAI-002 term heat colour only (seen as admin)","hint":"room-detail.tsx TermStrip"}
{"case":"R07-USR-6","result":"FAIL","severity":"trivial","viewport":"desktop+phone","title":"FL-R7-NAI-004 toast keeps backdrop blur","hint":"globals.css"}
{"issue":153,"result":"PASS","note":"date empty then 01.02.2027"}
{"issue":152,"result":"PASS","note":"picker loads; wrong way-back direction filed as FL-R7-NAI-003"}
{"issue":147,"result":"PASS","note":"no term code; current-term title not observable outside a term"}
{"issue":146,"result":"PASS","note":"block tabs by keyboard; nothing submitted"}
{"issue":145,"result":"FAIL","note":"409 and refused screen without ?date (FL-R7-NAI-005)"}
{"issue":139,"result":"PASS","note":"focus stays on export-csv"}
{"issue":138,"result":"PASS","note":"Tab goes to password"}
{"issue":125,"result":"PASS","note":"C 606 offered across groups"}
{"issue":89,"result":"PASS","note":"holiday notice, next-day in thumb reach"}
{"issue":43,"result":"PASS","note":"self and series cancel; audit undo not run"}
{"case":"RT-152","result":"FAIL","severity":"minor","viewport":"desktop+phone","title":"FL-R7-NAI-003 date before term offers the last day","hint":"reserve out-of-term message"}
{"case":"RT-145","result":"FAIL","severity":"minor","viewport":"desktop+phone","title":"FL-R7-NAI-005 room week link refused between terms","hint":"room-detail.tsx"}
{"case":"UX-1","result":"FAIL","severity":"minor","kind":"ux","viewport":"phone","title":"approval need said three times per result card","hint":"find-room result card"}
{"case":"UX-2","result":"FAIL","severity":"minor","kind":"ux","viewport":"desktop+phone","title":"back button does not return to the previous day","hint":"bookings date navigation uses replace"}
{"case":"UX-3","result":"FAIL","severity":"minor","kind":"ux","viewport":"desktop+phone","title":"bell item title and body repeat","hint":"notification texts"}
```
