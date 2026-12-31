# Round 20, re-test list B: timetable moves, administration, keyboard

- Snapshot 632d3ce1; shared stack (web :3865, API :8865). Desktop Chromium 1366x850, mouse and keyboard; 390 px touch where said.
- Load (`uptime`): 3.68 at the start, peak 8.57, 4.29 at the end (4 cores).
- Accounts: admin and planner. Interface language as each profile had it (Turkish; admin English); planner switched to English for one pass and back.
- Result: 21 of 23 issues FIXED (one of them, #396, with a stated limit); 2 STILL OPEN (#398, #400). Two new findings (RTB-003, RTB-004).

## Table

| Issue | Result | Evidence (seen in the browser) |
|---|---|---|
| #396 | FIXED (limit) | ING 301 (A 101 + A 105): day-only move on desktop and 390 px keeps both rooms; "Kontrol ediliyor…" until the answer, no stale "uygun". Imported exam board moves one cell only, as the acceptance says. A multi-room exam of a solver run was not tried. |
| #397 | FIXED | Exam move dialog TR and EN: no English word, no `:Y2`; "Fizyoterapi ve Rehabilitasyon 2. sınıf"; picker "Çalıştırma #5 · Dersler", runs list "İçe aktarılan çizelge #6". |
| #398 | STILL OPEN | FL-R20-RTB-001. Class move: one sentence, suffixes right. Exam move to another day: two capacity sentences. |
| #399 | FIXED | Cancel on a pending booking: 409 `pending_approval` with a withdraw sentence; bulk cancel skips with the same reason (called from the browser page). |
| #400 | STILL OPEN | FL-R20-RTB-002. Publish dialog and tab count are right; seven problem-group texts of an exam run still say "ders". |
| #401 | FIXED | Clearing exam capacity in the edit sheet saves; `PUT` with null gives 422 with a plain sentence. |
| #408 | FIXED | Toast "ING 301 → A 101 + A 105, Cmt 10:10–12:30 taşındı"; its undo names the same. |
| #409 | FIXED | Image-only PDF, AI off: "AI off, not read", nothing to review, no term proposed. |
| #410 | FIXED | New room with empty seats is refused with a sentence; audit: "Booking: approval mode", "Mail server: port", "C 306 · 02/02/2027 · P1 · #17". |
| #411 | FIXED | Draft run, one-week forced move: the panel shows the moved week's room (A 102) and its conflict. |
| #412 | FIXED | Solver exam run: heading and text of "Periyotları kısmen kapsayan sınavlar" say "sınav" (see RTB-004 for imported runs). |
| #416 | FIXED | Confirmation from the booking sheet: reason, Vazgeç, İptal, Kapat cycle inside; Esc returns to "Cancel booking". |
| #417 | FIXED | `l`, `t` do nothing on a button, in the account menu and on the page; `g` does nothing in a dialog; the switch turns `g`/`?` off and survives reload; theme and language are in the account menu. |
| #418 | FIXED | Enter on Önceki / Sonraki gün outside a term keeps the focus on the arrow. |
| #419 | FIXED | 18 chips are one tab stop; arrows, Home, End move without choosing; Space and Enter toggle. |
| #420 | FIXED | `?` lists the grid keys, the date picker keys and the chip keys. |
| #422 | FIXED | Empty search: "Check the spelling or try something shorter: a page name, a room (A 206) or the code of a course". |
| #423 | FIXED | Delete room: next "Edit" button; Enter on a person: the name heading; term change: the term field; CRBS import: the step heading. |
| #424 | FIXED | "Blocked" confirmation opens with "Fix first" focused. |
| #425 | FIXED | Palette "Son işlemler": "Talep gönderildi … · Reddedildi" / "· Geri çekildi", one "Talep geri çekildi" with day and time (actions confirmed through the helper API). |
| #427 | FIXED | Arrows, Home and End walk the notification rows. |
| #428 | FIXED | Palette to heatmap and to conflicts: the new page's H1 has the focus. |
| #429 | FIXED | A 201 in English: "Medical (TIP)". |

## Extra looks

| Look | Result |
|---|---|
| Holiday column, hatched day (Güz week 6, A 101 week view) | OK: "Cumhuriyet Bayramı" under Per 29, column hatched. |
| Move onto a holiday | OK: "29.10.2026 (Cumhuriyet Bayramı) tatil: tatil gününe taşınamaz", nothing sent. |
| Calendar intake review page | OK for the scan case (#409). A readable calendar file was NOT RUN. |
| Exam boards linked to the exam list | An unplaced exam of run #6 gives its reason and "Talebi aç". Following the link was NOT RUN. |
| New room form and intake start at 390 px | OK: no control under 44 px, inputs 16 px, no sideways scroll. |
| Passkeys | NOT TESTABLE: profile says the panel's public https address must be set. |

## Findings

### FL-R20-RTB-001 (Minor) #398: an exam's capacity sentence still stands twice
- Repro: planner, Final 2026, run #6, FZT264 in A 106, "Taşı…", Gün = Salı.
- Expected: one capacity sentence.
- Actual: "Kesin kural bozulur (kapasite): A106 · 1. hafta Sal P1: 58 öğrenci, 30 sınav yeri (FZT264)" and under it "58 öğrenci 30 sınav koltuklu A 106'ya sığmaz". English the same ("Breaks a hard rule (capacity)…" plus "58 students do not fit A 106…").
- File hint: `components/timetable/move-dialog.tsx` (the browser's own sentence near line 150 is not dropped when the server already names capacity).

### FL-R20-RTB-002 (Minor) #400: problem groups of an exam run still say "ders"
- Repro: planner, a solver exam run of Final 2026, Sorunlar, Veri notları.
- Expected: "sınav" everywhere in an exam run.
- Actual: "Aynı program ve sınıfın iki sabit saatli dersi…", "Aynı öğretim elemanının iki sabit saatli dersi…", "Ders listede var ama bu gün ve saatte değil…", "Öğrenci sayısı girilmemiş dersler", "Listede iki kez yazılmış dersler", "Panoda derse küçük gelen derslikler", "Kilidi veya yerleşimi isteğe aykırı dersler".
- File hint: `backend/app/services/data_issues.py` (titles and hints around line 100; only `time_snapped` has an exam wording).

### FL-R20-RTB-003 (Major) The entries of "+N conflicts" on the board do not open their class
- Repro: admin, /timetable (Güz, week 1, Monday), press "+1 conflict" in A 102, click "MBG 109". Tried on two runs.
- Expected: the panel of that class opens.
- Actual: a mouse click does nothing, the list stays. Enter on a focused entry opens a panel, once of another class (focus on "ING 301", panel "BCT 133 §1" in A 101), so the key seems to reach the grid behind.
- File hint: `components/timetable` board overflow list; like #416, events of a portal reaching the grid.

### FL-R20-RTB-004 (Major) "Veri notları N" is an empty card on imported-board runs
- Repro: planner, /runs/6, Sorunlar: the card reads "Veri notları 99" with no group, no download button. Seen on two fresh pages.
- Expected: the groups, as on a solver run (17 groups there).
- Actual: empty. `GET /runs/6/data-issues` answers 200 with `totals.events_total`, `placed`, `unplaced` = null.
- File hint: `frontend/src/lib/api/shell-extra.ts`, `DataIssues.totals` uses `z.number().default(0)`, which refuses null (cause by reading the code, not proven).

## Left on the shared stack
- ING 301 of run #7 is back on Monday, both rooms, unlocked; its history holds the test moves and its origin reads "by hand".
- Bookings in D 106 on 4 and 11 Feb 2027 are cancelled, rejected or withdrawn. One intake job with `scan-r20.pdf` (not committed).
- Rooms A 991 and A 992 were created and deleted. Draft runs made by these tests were deleted. A slot-display setting was flipped and put back (two audit rows).
- Screenshots and scripts: tester scratch folder `round-20/retest-b/` (not committed).
