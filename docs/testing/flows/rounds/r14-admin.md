# R14 · admin · exam capacity, slow network 2.5 s, reduced motion (TR, light)

Snapshot ff67dabe (shared stack web :3814 / API :8814) · 2026-12-30 · load 9 at start, 12-13 at end on 4 cores · Chromium from /opt/pw-browsers
`reducedMotion: reduce` emulated; the Görünüm switch was not used. Transform animation durations were not measured. Primary actions ran under the 2.5 s delay unless noted. No AI key.
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-14/admin/shots/`.

Left on the stack: season profile 1 (PC rooms, max 2 active bookings per person) active; 2027-BAHAR weeks 10-11 (5-18 Apr) marked exam (R14-USR-4, hand-over written);
exam-period mode `slots` with A 105 + Z 999; room Z 999 (A Blok, exam capacity 20); A 105 exam capacity 25; 2026-FINAL run 8 published with one forced-capacity note
("R14 test geri alma", from restoring a test move); planner requests 10-12 on Z 999, 24 Feb, approved; uncommitted onboarding jobs (40-row masked CSV).

| Case | Viewport | Result | Note |
|---|---|---|---|
| R14-USR-4 setup | desktop | PASS | week range and profile draft in the UI; the overlay itself only through `PUT /seasons/profiles/1` (006) |
| R14-ADM-1 | desktop, phone | FAIL | saved; cards show seats only (005). Phone M-10: 16 px, 44 px, numeric, no sideways scroll |
| R14-ADM-2 | desktop, phone | PASS | exam weeks are a read-only list; choices save at once; Z 999 listed only after it got a group |
| R14-ADM-3 | desktop | FAIL | run 8 604/609; exams move freely (001); no "sınav kapasitesi" reason (002, 003) |
| R14-ADM-4 | desktop, phone | PASS | PTL252 "okunmadı", MBG224 "kural, açık"; wrong explanation line (004) |
| R14-ADM-5 | desktop | PASS | one `POST /runs/8/activate`, "Yayınlanıyor…" + `aria-busy`, `run-published-check`. M-05 not read |
| R14-ADM-6 | desktop | PASS | sibling sum missing: fit reads 150/156, joint is 175 (known, R13-ADM-3) |
| R14-ADM-7 | desktop | PASS | one job, second drop impossible while sending; 008, 009. File was a 40-row masked copy of Job B |
| R14-ADM-8 | phone | PASS | 3-slot submission: one bulk call, "Onaylanıyor…", button 350x44 at y 684 (M-05 ok) |

## Re-test (fixed-pending-retest, #250-#260)

| Issue | Result | Note |
|---|---|---|
| #250 | PASS | EN shows "Sync the models first."; the routing-form row mark was not checked |
| #251 | PASS | same mask on Overview and Providers |
| #252 | PASS | save and delete on either tab show on the other without reload |
| #253 | PASS | rejected state survives reload, from either tab's test; a new key is untested |
| #254 | PASS | confirm; Cancel keeps the key |
| #255 | PASS | 0 stored as 0, hint says blocked, code refuses with `ai_user_blocked`; no live refusal (no key) |
| #256 | PASS | "Son değişiklik" is Istanbul time |
| #257 | PASS | warning in units, while typing and after reload |
| #258 | PASS | "2 questions ... (50% of all uses)"; singular not observed |
| #259 | PASS | English examples; the first is blocked |
| #260 | PASS | Overview line and Helper tab name the missing key |

Made-up key values only; all deleted. Admin language, AI limits, welcome text and the local-server switch restored.

## Findings

### FL-R14-ADM-001 (major) An exam can be moved to another day and hour with no warning
- Steps: `/timetable?run=8&day=3&week=1&view=day` → DYZ292 → "Taşı…" → change the start (or day) → pick a free room → confirm. Done twice (time, then day).
- Expected: refused: exams are never moved (case R14-ADM-3; owner decision in ROADMAP).
- Actual: "✓ Sunucu kontrolü: uygun", "DYZ292 → A 101 taşındı"; Wed 11:50 became Wed P13, then day 4. No word that the exam time changes.
- Evidence: `exam-move-day.png`, `exam-move-day-done.png`.

### FL-R14-ADM-002 (minor) Over-capacity exams are placed, not reported as "sınav kapasitesi" (needs decision)
- Steps: A 105 exam capacity 25 → generate 2026-FINAL exams → `/classes?kind=exams&q=AHP142`.
- Expected (case): unplaced with reason "sınav kapasitesi".
- Actual: AHP142 (51), BP116 (50), BP244 (55) stay in A 105 as solver rows; flagged "25 koltuk < 51 öğrenci". Probably the kept planner-room exception ("planlayıcının kilitlediği derslik … korundu").
- Evidence: `classes-ahp.png`, `run8.png`.

### FL-R14-ADM-003 (minor) Unplaced list says "choose a fix" but gives no reason and no fix
- Steps: `/runs/8` → "Tam yerleşmeyen dersler 5" → click SYB256 (two fresh pages).
- Expected: reason per class and the offered fix.
- Actual: five bare codes; clicking does nothing. Evidence: `run8-unplaced.png`.

### FL-R14-ADM-004 (minor) Exam inspector: "Belirli bir derslik istenmedi" although rooms were requested
- Steps: `/classes?kind=exams&q=PTL252` (and MBG224) → inspector → "Neden burada". Desktop and phone.
- Expected: the requested rooms, honoured or not.
- Actual: "no specific room requested" below a request reading "A 206 veya C 403-404 veya A 106-107".
- Hint: `services/calendar_views.py` `_checks` reads only `meeting_of`, which exams lack. Evidence: `insp-PTL252-desktop.png`.

### FL-R14-ADM-005 (minor) Room cards do not show the exam capacity
- Steps: `/admin/rooms` → Derslikler → set A 105 exam capacity 25, Z 999 20.
- Expected: both numbers on the card. Actual: "60 kişilik" only. A newly created room also starts with exam capacity 0, silently.
- Evidence: `card-Z999.png`, `card-phone-A105.png`.

### FL-R14-ADM-006 (minor, ux) Booking overlays of a season profile cannot be seen or set in the UI
- Steps: `/admin/weeks` → "Yeni profil"; then the active profile row and its activate confirm.
- Expected: a booking limit field; the row and confirm say which bookings the profile refuses.
- Actual: weights only. With an overlay set by API the row shows nothing, and the confirm says only that the next solve uses the weights.
- Evidence: `profile-form.png`, `profile-active.png`.

### FL-R14-ADM-007 (minor) `/classes?run=<other term's run>` shows "Dersler yüklenemedi"
- Steps: term switcher on Final 2026 → open `/classes?run=1&q=BME+102` (twice).
- Expected: switch term, or say the run belongs to another term.
- Actual: heading "Final 2026 · #1", `GET /terms/3/classes?run_id=1` 422, "Tekrar dene" cannot help. Evidence: `bme-classes.png`.

### FL-R14-ADM-008 (minor) English "starting" in the Turkish intake
- Steps: `/onboarding` → CSV → "Başlat" (twice).
- Actual: "Kural tabanlı (yapay zekâsız) · starting" while queued. Evidence: `intake-starting.png`.

### FL-R14-ADM-009 (minor) No busy label on two slow primary actions
- Steps under delay: `/onboarding` "Başlat · 1 dosya"; `/admin/weeks` → Gelişmiş → "Ekle" (week range).
- Expected: gerund label and `aria-busy`. Actual: same label, only disabled. Evidence: `intake-uploading.png`, `weeks-segment.png`.

## Friction (not bugs)
- Exam runs speak of "ders" ("604/609 ders yerleşti"); the exam inspector's note repeats in Turkish/English ("Alternatif derslikler / room alternatives").
- Phone coverage: ADM-1, 2, 4, 8 only. Taps and focus were not counted per case.

```jsonl
{"case":"R14-ADM-1","result":"FAIL","severity":"minor","viewport":"desktop+phone","title":"exam capacity not on room cards","hint":"FL-R14-ADM-005"}
{"case":"R14-ADM-2","result":"PASS","viewport":"desktop+phone","title":"exam rooms policy","hint":""}
{"case":"R14-ADM-3","result":"FAIL","severity":"major","viewport":"desktop","title":"exams can be moved","hint":"FL-R14-ADM-001,002,003"}
{"case":"R14-ADM-4","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"room hints","hint":"FL-R14-ADM-004"}
{"case":"R14-ADM-5","result":"PASS","viewport":"desktop","title":"slow publish","hint":""}
{"case":"R14-ADM-6","result":"PASS","viewport":"desktop","title":"sibling sum missing (known)","hint":"R13-ADM-3"}
{"case":"R14-ADM-7","result":"PASS","severity":"minor","viewport":"desktop","title":"slow intake","hint":"FL-R14-ADM-008,009"}
{"case":"R14-ADM-8","result":"PASS","viewport":"phone","title":"slow group approve","hint":""}
{"case":"retest","issue":250,"result":"PASS","note":"routing row not checked"}
{"case":"retest","issue":251,"result":"PASS","note":"same mask"}
{"case":"retest","issue":252,"result":"PASS","note":"both directions"}
{"case":"retest","issue":253,"result":"PASS","note":"survives reload"}
{"case":"retest","issue":254,"result":"PASS","note":"confirm and cancel"}
{"case":"retest","issue":255,"result":"PASS","note":"no live refusal without key"}
{"case":"retest","issue":256,"result":"PASS","note":"Istanbul time"}
{"case":"retest","issue":257,"result":"PASS","note":"live warning in units"}
{"case":"retest","issue":258,"result":"PASS","note":"singular not observed"}
{"case":"retest","issue":259,"result":"PASS","note":"English examples"}
{"case":"retest","issue":260,"result":"PASS","note":"missing key named"}
```
