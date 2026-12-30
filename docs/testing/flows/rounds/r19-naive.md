# Round 19 · naive user (staff, P. T.) · Turkish, light, keyboard only on desktop

Snapshot: 52770e23 (shared stack web :3863, API :8863) · load 11.7 at start, up to 26.7 later (4 cores) · Chromium 1243 (the README's 1194 is not on this host) · desktop 1440x900 by keyboard, phone 390x844 by touch, 720x450 for #333.
Stack clock 2026-12-31 (between terms); booking term 2027-BAHAR, D1 = 2027-02-04. approval_mode=all.
Evidence (not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-19/naive/` (`shots/`, `scripts/`). Shot names below are in `shots/`.

## Re-test

| Issue | Verdict | What I saw |
|---|---|---|
| #286 mail samples | FIXED | 38 kinds x TR/EN previews (API) name "Örnek" people only. Test mail, address empty: no button, a sentence says where to set it. Address set: links open this panel. |
| #278 30-min blocks | FIXED | Case bank R11-USR-3 now says there is no personal switch; Tercihler offers none (`278-gorunum.png`). |
| #276 closed day | STILL OPEN | Grid, phone list, picker, find-room (0/1) and quick reserve name "Kapalı: Bakım". The room's week view (`display=room`) draws the closed Monday as shield icons with no visible reason (`276-roomweek.png`). |
| #341 quotes | FIXED | “Her talep önce onaya” modunda ... (`341-end.png`). The stack had open requests, so I answered the inbox call with an empty list in my browser only. |
| #333 focus behind bars | FIXED | 720x450: focused "Tarih seç…" and recent-search row end above the fixed bars (`333-tarih.png`, `333-recent.png`). Tabbed /reserve, /find-room, /my-bookings, /bookings only, not every page. |
| #320 request drawer | FIXED | 390 and 320 px: P13-P14 inside the strip, Reddet and Onayla on one row (`320-drawer-390.png`, `-320`). |
| #269 what's new | FIXED | 0.5.0 to 0.7.0 in plain TR and EN; staff gets no admin or planner section (`269-staff.png`). |
| #267 notes audit | FIXED | One `helper.notes_deleted` entry, `notes: 2`, no text; TR title "Yardımcı notları silindi". EN title not viewed. |
| #268 My classes card | FIXED | First card "My classes", Enter opens /my-classes (the account showed EN at that time). Design text has it. |
| #270 tour on More | FIXED | "Rezervasyonlarım sayfası Diğer sekmesinin içindedir." (`270-step2.png`). |
| #357 loading states | FIXED | Bell panel shows a spinner; tiles keep their names, the term name has a placeholder (`357-tiles-loading.png`). |
| #356 exam search | FIXED | "48 dersliğin sınav kapasitesi yetmiyor, 1 dersliğin sınav kapasitesi girilmemiş." (one room set to 0 for the test, restored). |
| #334 break day | FIXED | Picker and arrows work, arrows lead to 25 Dec and 1 Feb, no grid legend. Focus side effect: FL-R19-NAI-004. |
| #330 reserve from room page | FIXED | Academician: button opens the sheet with a free time, card lists times by day; A 201 shows "yalnızca Tıp Fakültesi" and no button. Desktop and phone. |

## Cases

| Flow | Step | Persona | Viewport | Result | Evidence / counts / focus after the main action | Issue |
|---|---|---|---|---|---|---|
| F-13C | R19-USR-1 | staff | desktop | PASS | 10+ Tabs to grid (cell is stop 28 from page top); sheet->note 2, ->submit 3; focus on the pending cell; withdraw in drawer 1 Tab + confirm 1; focus ends on another request row; `usr1-submitted.png` | – |
| F-13C | R19-USR-1 | staff | phone | PASS | submit and withdraw by tap; focus on the withdrawn request row; no overflow (390=390), sheet targets >=44, input 16px, submit at 93% height; `usr1-phone-sheet.png` | – |
| F-13C | R19-USR-2 | staff | desktop | PASS | arrows, Home, End in grid; Enter opens cell info, one Esc closes, focus back on the cell. No day/week keys exist (PageUp/Down, Alt+arrows, [ ] do nothing); `usr2-info.png` | FL-R19-NAI-006 |
| F-13C | R19-USR-3 | staff | desktop | PASS | count, Enter, 2 Tabs to Talep et; 19 Tabs to note, 2 to submit; toast 'C 304 için talebiniz gönderildi...'; focus on result summary | FL-R19-NAI-005 |
| F-13C | R19-USR-4 | staff | desktop | PASS | Space selects, cancel with reason (focus on next booking); calendar link after consent; 'Kopyalandı' / 'Bağlantı kopyalandı', focus stays | – |
| F-13C | R19-USR-5 | staff | desktop | PASS | Shift+Right twice announces '3 ders saati seçildi, 13:30–15:50, A 103.'; Enter opens sheet, focus on its heading; Esc returns to the cell; `usr5-span.png` | – |
| F-13C | R19-USR-6 | staff | desktop | PASS | ring on every stop sampled: /find-room 30, /my-bookings 70, grid toolbar and cell | – |
| F-13C | R19-USR-7 | staff | desktop | PASS | Enter opens on the selected day, arrows day/week, Enter picks, focus on the date button | – |
| F-13C | shortcuts | staff | desktop | FAIL | typing with focus on a sheet button switched the UI to English; `sc-l-sheet.png` | FL-R19-NAI-001 |
| F-13C | M-01/02/03/05 booking sheet | staff | phone | PASS | scrollWidth 390; no target under 44; 16px; submit in bottom 40%; touch on (coarse, hoverNone, 44px) | – |
| F-13C | M-01/03 /my-bookings | staff | phone | PASS | scrollWidth 390; only hidden 1x1 inputs below 16px | – |

English words in TR mode: none seen, other than after the accidental switch of FL-R19-NAI-001. Page errors: none.

## Issues

### FL-R19-NAI-001 (major) Single-letter shortcuts fire on buttons and inside an open sheet; "l" switches the whole interface to English
- Step: R19-USR-1/5 · desktop
- Repro: /bookings?date=2027-02-04, Tab to a free cell, Enter; Tab once ("Daha fazla saat ekle"); press L. Same with focus on the page. It happened to me by typing "Telafi dersi" while the focus was on a time chip and not yet in the note.
- Expected: no language change from a stray letter, nothing global while a dialog is open, or a way to turn single-key shortcuts off (WCAG 2.1.4, level A).
- Actual: `lang` goes tr -> en at once, the open sheet turns English. The profile still says tr, so the person does not know why. "t" (theme) sits in the same switch (read in code, not tried). I found no setting to turn them off.
- File hint: `smartsched/frontend/src/components/shell/use-global-shortcuts.ts`, cases "t" and "l".

### FL-R19-NAI-002 (major, #276 reopened) Room week view does not say why a day is closed
- Repro: admin adds blackout "Bakım" 2027-02-08, all rooms; staff opens /bookings?display=room&room=5&date=2027-02-08.
- Expected: the day names "Bakım", as the other views do. Actual: a row of shield icons only; the legend has no shield entry either. Evidence `276-roomweek.png`. The blackout was removed afterwards.

### FL-R19-NAI-003 (minor) `PUT /rooms/{id}` with `{"exam_capacity": null}` answers 500
- Found while setting up #356 (admin API, not a screen step). Repeated twice on room 58; the room is unchanged.
- Expected: 422 (or null ignored). Actual: "Internal Server Error".
- File hint: `backend/app/schemas/catalog.py` (update schema allows None) vs `models/catalog.py` `exam_capacity` not nullable; check `capacity` too.

### FL-R19-NAI-004 (minor) On a day outside every term the focus is lost after "Önceki gün" / "Sonraki gün"
- Repro: /bookings on 31.12.2026, Tab to either arrow, Enter. The page moves to 25 Dec / 1 Feb and `document.activeElement` is BODY (seen for both arrows).

### FL-R19-NAI-005 (minor, ux) 18 Tab stops between the sheet heading and the note
- A sheet with several periods (opened from find-room, P3-P5) shows 18 period chips, each a tab stop; 19 Tabs to reach "Not". One stop with arrow keys would do.

### FL-R19-NAI-006 (minor, ux) The keyboard help does not mention the grid
- "?" lists no arrows, Shift+arrows (multi-period) or date-picker keys, and there is no key for previous/next day or week. A keyboard user has to guess.

Other friction: the first calendar link takes create -> consent notice -> "Gizlilik bölümüne git" -> switch -> back -> create -> copy.

## Not run / limits
- #276 "Haftanın boş saatleri" list under a blackout; #286 preview inside the panel (read through the API); tablet (not asked this round).
- Settings changed and put back: exam capacity of two rooms, one blackout, panel address, my AI and calendar consents. My own requests were withdrawn or cancelled. Left: the welcome guide restarted for staff and academician, one staff calendar link whose consent is withdrawn.

```jsonl
{"issue": 286, "persona": "staff", "result": "PASS", "sha": "52770e23", "note": "FIXED"}
{"issue": 278, "persona": "staff", "result": "PASS", "sha": "52770e23", "note": "FIXED"}
{"issue": 276, "persona": "staff", "result": "FAIL", "sha": "52770e23", "note": "STILL OPEN"}
{"issue": 341, "persona": "staff", "result": "PASS", "sha": "52770e23", "note": "FIXED"}
{"issue": 333, "persona": "staff", "result": "PASS", "sha": "52770e23", "note": "FIXED"}
{"issue": 320, "persona": "staff", "result": "PASS", "sha": "52770e23", "note": "FIXED"}
{"issue": 269, "persona": "staff", "result": "PASS", "sha": "52770e23", "note": "FIXED"}
{"issue": 267, "persona": "staff", "result": "PASS", "sha": "52770e23", "note": "FIXED"}
{"issue": 268, "persona": "staff", "result": "PASS", "sha": "52770e23", "note": "FIXED"}
{"issue": 270, "persona": "staff", "result": "PASS", "sha": "52770e23", "note": "FIXED"}
{"issue": 357, "persona": "staff", "result": "PASS", "sha": "52770e23", "note": "FIXED"}
{"issue": 356, "persona": "staff", "result": "PASS", "sha": "52770e23", "note": "FIXED"}
{"issue": 334, "persona": "staff", "result": "PASS", "sha": "52770e23", "note": "FIXED"}
{"issue": 330, "persona": "staff", "result": "PASS", "sha": "52770e23", "note": "FIXED"}
{"case": "R19-USR-1", "persona": "staff", "viewport": "desktop", "result": "PASS", "severity": null, "issue": null, "sha": "52770e23"}
{"case": "R19-USR-1", "persona": "staff", "viewport": "phone", "result": "PASS", "severity": null, "issue": null, "sha": "52770e23"}
{"case": "R19-USR-2", "persona": "staff", "viewport": "desktop", "result": "PASS", "severity": "minor", "issue": "FL-R19-NAI-006", "sha": "52770e23"}
{"case": "R19-USR-3", "persona": "staff", "viewport": "desktop", "result": "PASS", "severity": "minor", "issue": "FL-R19-NAI-005", "sha": "52770e23"}
{"case": "R19-USR-4", "persona": "staff", "viewport": "desktop", "result": "PASS", "severity": null, "issue": null, "sha": "52770e23"}
{"case": "R19-USR-5", "persona": "staff", "viewport": "desktop", "result": "PASS", "severity": null, "issue": null, "sha": "52770e23"}
{"case": "R19-USR-6", "persona": "staff", "viewport": "desktop", "result": "PASS", "severity": null, "issue": null, "sha": "52770e23"}
{"case": "R19-USR-7", "persona": "staff", "viewport": "desktop", "result": "PASS", "severity": null, "issue": null, "sha": "52770e23"}
{"case": "shortcuts", "persona": "staff", "viewport": "desktop", "result": "FAIL", "severity": "major", "issue": "FL-R19-NAI-001", "sha": "52770e23"}
{"case": "M-01/02/03/05 booking sheet", "persona": "staff", "viewport": "phone", "result": "PASS", "severity": null, "issue": null, "sha": "52770e23"}
{"case": "M-01/03 /my-bookings", "persona": "staff", "viewport": "phone", "result": "PASS", "severity": null, "issue": null, "sha": "52770e23"}
{"case": "finding", "persona": "staff", "viewport": "desktop", "result": "FAIL", "severity": "major", "issue": "FL-R19-NAI-002", "title": "room week hides the closed reason", "hint": "bookings grid, display=room", "sha": "52770e23"}
{"case": "finding", "persona": "staff", "viewport": "desktop", "result": "FAIL", "severity": "minor", "issue": "FL-R19-NAI-003", "title": "PUT room null exam_capacity 500", "hint": "schemas/catalog.py", "sha": "52770e23"}
{"case": "finding", "persona": "staff", "viewport": "desktop", "result": "FAIL", "severity": "minor", "issue": "FL-R19-NAI-004", "title": "focus lost after arrows in a break", "hint": "bookings-view.tsx", "sha": "52770e23"}
```
