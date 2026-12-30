# R16 · academician · regression round (TR, light; tablet main + desktop; 200 % zoom where the case says)

Snapshot: ff67dabe · web :3816 · API :8816 (shared stack) · Chromium 1243 · date on stack 2026-12-30 · uptime at start "load average: 9.24, 9.20, 10.07"
Order (shuffled): 5, 3, 7, 4, 6, 1, 2 (ACA-6 first export taken before the others). Re-test duty skipped by instruction. No phone run (no R16-ACA case names one). Term for bookings: 2027-BAHAR.
Evidence root: `/tmp/claude-0/s/763982244560/scratchpad/round-16/academician/` (scripts in `scripts/`). 200 % = 720x450, dsf 2. The academician account was also written to by other testers (extra requests in Taleplerim).

| Case | Viewport | Result | Taps/clicks | Focus after main action | English in TR | Note |
|---|---|---|---|---|---|---|
| R16-ACA-1 | tablet, desktop | PASS with finding | 7 (prev) | prev button; BODY after "Bu hafta" | none seen (course titles are data) | agenda readable, arrows 139x44 / 142x44, text >= 12 px; header overlap (002), fast presses (004) |
| R16-ACA-2 | 200 % | PASS | 0 | BODY (load) | none | scrollWidth 720 = clientWidth; cards, no inner sideways scroll |
| R16-ACA-3 | tablet, desktop | BLOCKED | 0 | BODY | none | /timetable refused page-level for the teacher (known FL-R3-ACA-003); board and column tag cannot be measured |
| R16-ACA-4 | tablet, desktop | FAIL | 1 | "Boş saat bulucu" heading | none | "Bu dersliği rezerve et" does nothing (001). Week link works, page not sideways. A 105 has no photo: lightbox N/A. No week grid on the room page (known FL-R6-ACA-003) |
| R16-ACA-5 | 200 % | PASS | 4 to create, 3 to withdraw (5 via "Aç") | request card | none | confirm 118x32 reachable; toast "Talep geri çekildi." |
| R16-ACA-6 | desktop | PASS | 4 | sheet step heading | none | export from Derslerim (/timetable is refused). ADM moved PSY 277 Mon 9 Nov 13:30 to Fri 13 Nov; new .ics has the Friday event, SEQUENCE 1, Monday one gone (005) |
| R16-ACA-7 | 200 % | PASS with finding | 6 | sent panel | none | note field grows 64 to 258 px, submit 115x44 visible; wish saved as pending "Tercihiniz onaya gönderildi" (003) |

## Findings

### FL-R16-ACA-001 (major) "Bu dersliği rezerve et" on the room page does nothing for a teacher
- Repro: sign in as akademisyen.test, open /rooms/5 (A 105), tap "Bu dersliği rezerve et". Repeated on tablet and desktop.
- Expected: free times to pick, or a jump to the room's week where booking works.
- Actual: URL, text, scroll and dialogs unchanged; focus moves to the "Boş saat bulucu" heading. That card shows length chips, an evening switch and "Rezerve etmek için boş bir saat seçin." with no times at all.
- Hint: components/rooms/room-detail.tsx: the free slots come from the planning run, disabled without planning.view (grid is null), but the card and the button still render.
- Evidence: shots/ACA4-room-full-tablet.png, shots/ACA4-book-tap-tablet.png, shots/ACA4-book-tap-desktop.png

### FL-R16-ACA-002 (minor) Derslerim header buttons overlap the page title on a tablet
- Repro: 768x1024, open /my-classes?date=2026-11-12 (any week that shows "Bu hafta").
- Expected: title, date range and toolbar do not touch.
- Actual: "Derslerim" runs under "Boş derslik ayırt" (title right edge 160.7 px, button left 157 px; the h1 is squeezed to 121 px for 137 px of text), the date range wraps and "Sonraki hafta" drops to a second row.
- Hint: components/my-classes/my-classes-view.tsx header row (title column needs shrink-0, or the toolbar goes under it).
- Evidence: shots/ACA1-nov-tablet.png, shots/ACA1-header-nov-tablet.png

### FL-R16-ACA-003 (minor) Wish note too long: the error appears hidden behind the sheet footer at 200 %
- Repro: 720x450, Taleplerim, "Tercih ekle", pick PSY 277, "Bina", A Blok, type more than 500 characters, tap "Onaya gönder".
- Expected: the sheet scrolls to the error or shows it next to the button.
- Actual: nothing seems to happen. "Not en çok 500 karakter olabilir." is rendered under the footer (element at y 354, covered; only the red "512 / 500" counter hints at it, and only while the field is on screen). Repeated.
- Evidence: shots/ACA7-e-overlimit-submit.png, shots/ACA7-e2-overlimit-repeat.png

### FL-R16-ACA-004 (minor, ux) Pressing "Önceki hafta" three times quickly moves one week
- Repro: /my-classes, delay /api/v1/me/classes/week by 2 s, press "Önceki hafta" three times 0.5 s apart. Tablet and desktop.
- Expected: three weeks back, or the button shows busy/disabled.
- Actual: every press asks for 2026-12-21 again; the old week stays on screen, the button has no busy or disabled state; one week moved.
- Hint: go(w.prev) reads the previous (stale) week data while the next one loads.
- Evidence: shots/ACA1-threepress-tablet.png, shots/ACA1-threepress-settled-tablet.png

### FL-R16-ACA-005 (minor, ux) Export preview says there are no events, the file holds 48
- Repro: Derslerim, "Takvime ekle", "Derslerim", "Dosya olarak indir", read step 3, download. Seen twice.
- Expected: the preview states what the file holds.
- Actual: "Bu dönemde henüz yaklaşan etkinlik yok; yayımlandıklarında eklenir." next to "Dosya bir kez indirilir; sonraki değişiklikler gelmez."; derslerim-2026-guz.ics holds 48 (past) events. A one-off file can never gain events later.
- Evidence: shots/ACA6-before-downloaded.png, ics-before.ics, ics-after.ics

## Friction (not bugs)
- Withdraw through "Aç": sheet, then "Talebi Rezervasyonlarım'da görün", then card, then "Geri çek", then confirm (5 taps); the sheet itself has no withdraw.
- Taleplerim shows the word "Taleplerim" twice (page title and section title).

```jsonl
{"case":"R16-ACA-1","result":"PASS","severity":"minor","viewport":"tablet+desktop","title":"agenda readable; header overlaps title on tablet; fast prev presses lost","hint":"components/my-classes/my-classes-view.tsx"}
{"case":"R16-ACA-2","result":"PASS","severity":"-","viewport":"zoom200","title":"cards, no sideways scroll","hint":""}
{"case":"R16-ACA-3","result":"BLOCKED","severity":"-","viewport":"tablet+desktop","title":"/timetable refused for teacher (known FL-R3-ACA-003)","hint":""}
{"case":"R16-ACA-4","result":"FAIL","severity":"major","viewport":"tablet+desktop","title":"Bu dersliği rezerve et does nothing; free-slot finder has no slots","hint":"components/rooms/room-detail.tsx"}
{"case":"R16-ACA-5","result":"PASS","severity":"-","viewport":"zoom200","title":"withdraw confirm reachable","hint":""}
{"case":"R16-ACA-6","result":"PASS","severity":"minor","viewport":"desktop","title":".ics reflects the admin move; preview wrongly says no events","hint":"components/calendar-export"}
{"case":"R16-ACA-7","result":"PASS","severity":"minor","viewport":"zoom200","title":"wish saved; over-limit error hidden behind footer","hint":"wish sheet in components/moderation"}
```
