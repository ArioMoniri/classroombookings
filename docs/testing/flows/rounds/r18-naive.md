# Round 18 · naive user (personel.test) · R18, reload and back · TR, dark

Snapshot: 52770e23 (shared stack, web :3861, API :8861) · Chromium 1243 · desktop 1440x900, phone 390x844 touch · load 9.8 to 17 on 4 cores
Stack clock: Istanbul 2026-12-31 (outside every term); booking term Bahar 2027. approval_mode=all. Theme: Koyu (stored in the browser).
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-18/naive/` (`shots/`, `scripts/`, `logs/mobile.json`); below `E/`.
The admin and academician accounts were used only to set up and check the re-test issues.
Put back: test blackout (10 May 2027) deleted each time, profile language TR, own requests withdrawn, own approved booking cancelled.

## Re-test

| Issue | Verdict | Evidence |
|---|---|---|
| #330 room page "Bu dersliği rezerve et" | FIXED | Academician, desktop and phone: opens the booking sheet (A 101, P1, "Talep et"); free times listed by day. `E/shots/330-*` |
| #331 washed-out layer at low height | FIXED | 720x450 and 844x390, light and dark: header 48 px high, both material spans the same size. `E/shots/331-*` |
| #334 date bar empty between terms | FIXED | Date and picker shown, 28-31 Dec disabled, arrows lead to 25 Dec and 1 Feb, no legend; desktop and phone. `E/shots/334-*` |
| #276 blackout day not shown as closed | STILL OPEN (quick reserve only) | Grid, phone list, find-room (0/1, "Kapalı: Bakım") and date picker are right. Quick reserve: see FL-R18-NAI-001. #395 is not in this build |
| #322 "Başka bir tarih" name | FIXED | Accessibility tree: textbox "Başka bir tarih". |
| #353 Taleplerim jumps on slow load | FIXED | Academician, phone, API +2.5 s: layout shift 0.000 in two runs |
| #320 request drawer clips period | FIXED | 390 and 320 px: P5 visible in the strip, Reddet and Onayla on one row. `E/shots/320-*` |
| #321 tab bar changes while loading | FIXED | API +2.5 s: Takvim's place is empty first, then filled; no other tab moves. `E/shots/321-*` |
| #270 tour rings "Diğer" silently | FIXED (TR) | Step 3: "Rezervasyonlarım sayfası Diğer sekmesinin içindedir." EN not checked |
| #272 drop on lower half of helper | FIXED | CSV dropped on the search field: file card and answer (desktop, synthetic drop). `E/shots/272-*` |
| #271 "remember this" links wrong page | FIXED (TR) | Link "Profil › Gizlilik", lands on `/profile#privacy`. `E/shots/271-*` |
| #261 guide drops the period | FIXED | "A 206 yarın P3", "A 206 tomorrow P3", "a206 4 şubat 3. saat", "saat 10:10" keep the time; on 1 Jan the form keeps 10:10 and says why at the date. `E/shots/261-*` |
| #262 "cancel my booking" finds nothing | FIXED | Card "0 yaklaşan · 1 onay bekliyor" with "Geri çek". `E/shots/262-*` |
| #263 "Booked" for a waiting request | FIXED (TR) | "Onay bekliyor", "onaylandı", "reddedildi", "geri çekildi" each correct. `E/shots/263-*` |

## Cases

| Flow | Step | Persona | Viewport | Result | Evidence | Issue |
|---|---|---|---|---|---|---|
| R18 | USR-1 book sheet reload (3 actions) | staff | desktop | PASS | no new request, no sheet, grid on 15 Feb; `E/shots/U1-*` | NAI-004 (back) |
| R18 | USR-1 | staff | phone | PASS | same | NAI-004 |
| R18 | USR-2 `/my-bookings?series=1` reload x5 | staff | desktop | PASS | no console error | – |
| R18 | USR-2 | staff | phone | PASS | no console error | – |
| R18 | USR-3 quick reserve back (5 taps to receipt) | staff | desktop | FAIL | day and slot lost, twice; no duplicate request | FL-R18-NAI-003 |
| R18 | USR-3 | staff | phone | FAIL | same; "Rezerve et" capsule is in the thumb zone (M-05 ok) | FL-R18-NAI-003 |
| R18 | USR-4 find-room back (4 actions) | staff | desktop | FAIL | results and headcount gone; `E/shots/U4-*` | FL-R18-NAI-002 |
| R18 | USR-4 | staff | phone | FAIL | same | FL-R18-NAI-002 |
| R18 | USR-5 lens reload | staff | desktop | PASS | `lens=free` kept. There is no "Ay" view; Boş saatler used | – |
| R18 | USR-5 | staff | phone | PASS | filters open as a bottom sheet; week scope kept in the address (`scope=week`) | – |
| R18 | USR-6 save language, back (4 actions) | staff | desktop | PASS | no prompt, English stays; restored to TR | – |
| R18 | USR-6 | staff | phone | PASS | same | – |
| R18 | USR-7 calendar consent, back (2 actions) | staff | desktop | PASS | dialog closed, card unchanged ("Henüz ... eklemediniz") | NAI-004 |
| R18 | USR-7 | staff | phone | PASS | same | NAI-004 |

Phone readings (`/bookings`, `/reserve`, `/find-room`, `/my-bookings`, `/profile`): touch state coarse=true, hoverNone=true, controlHmd 44px;
M-01 390/390 on all; M-02 no offender except three inline text links on `/profile` (not counted); M-03 no text under 11 px, no input under 16 px.
Dark theme: no surface seen that stayed light and no unreadable text. English words in TR mode: only key names (Ctrl, Shift, Enter, Esc).
Focus target after the main action was not recorded.

## Issues

### FL-R18-NAI-001 (major) Quick reserve on a closed day shows 18 "Kapalı" slots and no reason (part of #276)
- Repro: admin adds a blackout "Bakım" for 2027-05-10; staff opens `/reserve?date=2027-05-10`, or `/reserve` > "Tarih seç…" > 10.05.2027 > Enter.
- Expected: the day, "Kapalı: Bakım" and the next open day in place of the slot list.
- Actual: P1-P18 all "Kapalı", no reason, no next day; by address no day chip is selected. With the date field the room list still shows rooms under the closed slots.
- Evidence: `E/shots/276-qr-url-phone.png`, `276-qr-field2-desktop.png`. #395 (merged after this build) claims the fix: re-test on a newer build.
- File hints: `components/quick-reserve/quick-reserve-view.tsx` (`dayShut`).

### FL-R18-NAI-002 (major) Back from a room page throws away the find-room results and filters
- Repro: `/find-room`, type 42 in "Kaç kişi", "Ara", open a room in the results, browser back. Desktop and phone.
- Expected: results, filters and scroll position kept.
- Actual: the empty form; "Kaç kişi" is blank and there are no results. The address is `/find-room` without the search.
- Evidence: `E/shots/U4-results-desktop.png`, `scripts/c3.mjs`.
- File hints: the search state of `/find-room` is not in the address or in history state.

### FL-R18-NAI-003 (minor) Quick reserve forgets the chosen day and time after back
- Repro: `/reserve`, choose "Sal 2 Şub" and P7, open "Boş derslik bul" from the menu, browser back.
- Expected: Sal 2 Şub and P7 still chosen. Actual: Pzt 1 Şub and P1. The receipt is also gone after back and forward (no duplicate is made).
- File hints: `quick-reserve-view.tsx` (`pickedDay`, `pickedSlot` live only in component state).

### FL-R18-NAI-004 (minor, ux) Back with a sheet open leaves the page
- Repro: open the booking sheet (or "Takvimime ekle"), press the phone's back. Expected by a naive user: the sheet closes. Actual: the previous page.
- Nothing is saved either way.

### FL-R18-NAI-005 (minor, ux) The helper says "Salon" where the app says "Derslik"
- "Salon ayır: A 206 · …", field label "Salon" in the helper's booking form and card.

### FL-R18-NAI-006 (minor, ux) "Son işlemler" wording
- A rejected request reads "Talebiniz reddedildi … · Yapıldı" ("Done").
- One withdrawal through the helper gives two rows "Talep geri çekildi" (with and without the time).

### FL-R18-NAI-007 (minor, ux) At the first day of Bahar the "Önceki gün" arrow is dead
- From the break the arrow leads to 1 Feb, but from 1 Feb there is no arrow back; only the date picker or filters.

Seen once, not verified (shared stack): for the staff account every slot of A 202 read "Bu dersliği rezerve etme izniniz yok".

```jsonl
{"case": "R18-USR-1", "result": "PASS", "severity": null, "viewport": "desktop", "title": "book sheet reload", "hint": ""}
{"case": "R18-USR-1", "result": "PASS", "severity": null, "viewport": "phone", "title": "book sheet reload", "hint": ""}
{"case": "R18-USR-2", "result": "PASS", "severity": null, "viewport": "desktop", "title": "series reload x5", "hint": ""}
{"case": "R18-USR-2", "result": "PASS", "severity": null, "viewport": "phone", "title": "series reload x5", "hint": ""}
{"case": "R18-USR-3", "result": "FAIL", "severity": "minor", "viewport": "desktop", "title": "quick reserve forgets day and slot", "hint": "quick-reserve-view.tsx"}
{"case": "R18-USR-3", "result": "FAIL", "severity": "minor", "viewport": "phone", "title": "quick reserve forgets day and slot", "hint": "quick-reserve-view.tsx"}
{"case": "R18-USR-4", "result": "FAIL", "severity": "major", "viewport": "desktop", "title": "find-room results lost on back", "hint": "find-room state not in URL"}
{"case": "R18-USR-4", "result": "FAIL", "severity": "major", "viewport": "phone", "title": "find-room results lost on back", "hint": "find-room state not in URL"}
{"case": "R18-USR-5", "result": "PASS", "severity": null, "viewport": "desktop", "title": "lens reload", "hint": ""}
{"case": "R18-USR-5", "result": "PASS", "severity": null, "viewport": "phone", "title": "lens reload", "hint": ""}
{"case": "R18-USR-6", "result": "PASS", "severity": null, "viewport": "desktop", "title": "profile save then back", "hint": ""}
{"case": "R18-USR-6", "result": "PASS", "severity": null, "viewport": "phone", "title": "profile save then back", "hint": ""}
{"case": "R18-USR-7", "result": "PASS", "severity": null, "viewport": "desktop", "title": "calendar consent back", "hint": ""}
{"case": "R18-USR-7", "result": "PASS", "severity": null, "viewport": "phone", "title": "calendar consent back", "hint": ""}
{"case": "retest-330", "issue": 330, "result": "PASS", "severity": null, "viewport": "desktop+phone", "title": "booking sheet opens", "hint": ""}
{"case": "retest-331", "issue": 331, "result": "PASS", "severity": null, "viewport": "desktop", "title": "header spans match", "hint": ""}
{"case": "retest-334", "issue": 334, "result": "PASS", "severity": null, "viewport": "desktop+phone", "title": "picker and arrows work", "hint": ""}
{"case": "retest-276", "issue": 276, "result": "FAIL", "severity": "major", "viewport": "desktop+phone", "title": "quick reserve still shows no reason; fix #395 not in build", "hint": ""}
{"case": "retest-322", "issue": 322, "result": "PASS", "severity": null, "viewport": "desktop", "title": "name is the visible label", "hint": ""}
{"case": "retest-353", "issue": 353, "result": "PASS", "severity": null, "viewport": "phone", "title": "CLS 0.000 twice", "hint": ""}
{"case": "retest-320", "issue": 320, "result": "PASS", "severity": null, "viewport": "phone", "title": "period visible, one row", "hint": ""}
{"case": "retest-321", "issue": 321, "result": "PASS", "severity": null, "viewport": "phone", "title": "no tab moves", "hint": ""}
{"case": "retest-270", "issue": 270, "result": "PASS", "severity": null, "viewport": "phone", "title": "TR text names Diğer", "hint": ""}
{"case": "retest-272", "issue": 272, "result": "PASS", "severity": null, "viewport": "desktop", "title": "drop works", "hint": ""}
{"case": "retest-271", "issue": 271, "result": "PASS", "severity": null, "viewport": "desktop", "title": "links Privacy", "hint": ""}
{"case": "retest-261", "issue": 261, "result": "PASS", "severity": null, "viewport": "desktop", "title": "period kept", "hint": ""}
{"case": "retest-262", "issue": 262, "result": "PASS", "severity": null, "viewport": "desktop", "title": "waiting request listed", "hint": ""}
{"case": "retest-263", "issue": 263, "result": "PASS", "severity": null, "viewport": "desktop", "title": "four states worded", "hint": ""}
```
