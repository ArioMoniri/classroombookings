# R13 · naive user · hand-overs, dark theme · 2026-12-30
Snapshot: 742fdf90 (round stack, web :3813, API :8813) · load 11-14 on 4 cores · staff account · Turkish
Dates: D1 2027-02-04 · D2 2027-02-08 · D3 2027-02-18 · D4 2027-02-25 (term 2027-BAHAR) · approval_mode=all, then rules (ADM-7)
Re-test duty skipped on instruction. A 201-203 are locked to the Medical Faculty for this account, so USR-7 used A 206.
Screenshots (outside the repo): `scratchpad/round-13/naive/shots/`.

| Case | Viewport | Result | Note | Evidence | Issue |
|---|---|---|---|---|---|
| R13-USR-1 | desktop | PASS | A 207 D1 P2 + note; POST /bookings 202; 6 clicks; focus on 'Talebiniz gönderildi' heading | usr1-sent-d.png | - |
| R13-USR-1 M-05 | phone | PASS | 'Talep et' y696 h48 (bottom 40 %); not submitted on phone | usr1-reserve-m.png | - |
| R13-USR-2 | desktop | PASS | same reason text in /my-bookings, bell and mail | usr2-detail-d.png | - |
| R13-USR-2 M-07 | phone | PASS | 390 wide, no sideways scroll, no target under 44 px in main | usr2-detail-m.png | - |
| R13-USR-2 suggestion | desktop, phone | FAIL | suggested room link drops room and period | usr2-suggest-m.png | FL-R13-NAI-001 |
| R13-USR-3 | phone | PASS | same slot again after rejection: 202 (later approved) | usr3-mine-d.png | - |
| R13-USR-4 | desktop, phone | PASS | admin-made booking shown as 'Administrator adınıza rezerve etti'; cancel 200; 3 taps + reason; focus on page heading; 'Geri al' offered | usr4-after-m.png | - |
| R13-USR-4 M-05 | phone | PASS | cancel-selected y714 h44 | usr4-selected-m.png | - |
| R13-USR-5 | desktop | PASS | second request for A 204 allowed as pending; auto-rejected when ACA's was approved, reason 'Aynı saat başka bir talebe verildi' | usr3-mine-d.png | - |
| R13-USR-6 | desktop dark | PASS | pending: hourglass + 'Talep bekliyor' + dashed box; approved: person icon + name; rejected slot is free again | usr6-grid-d.png, usr6-approved-d.png | - |
| R13-USR-6 M-03 | phone dark | PASS | free-slot view: 390 wide, no target under 44 px; own booked slot is left out, no status cells on phone | usr6-a207-m.png | - |
| R13-USR-7 | desktop | PASS | approval_mode=rules: A 206 D4 P1 201; button 'Rezerve et', toast 'A 206 rezerve edildi' | usr7-before-d.png | - |
| R13-tab bar while loading | phone | FAIL | third tab reads 'Dersler' and 'Diğer' is lit until the profile data arrives | tabbar-loading-0.png | FL-R13-NAI-003 |
| R13-date field name | desktop | FAIL | visible label 'Başka bir tarih', accessible name 'Tarih seç…' | date-label.png | FL-R13-NAI-002 |

No page errors, console errors or 5xx seen. The only non-Turkish word seen was the account name "Administrator".

## Issues

### FL-R13-NAI-001 (minor, ux) A suggested room on a rejected request opens an empty search
- Steps: staff requests A 207, 04.02.2027 P2; admin rejects; staff opens Rezervasyonlarım, expands the rejected row, presses "Boş derslik bul" beside "C 201" under "Bunun yerine önerilen". Repeated on desktop and phone.
- Expected: C 201 and P2 are carried over (pre-filled request, or a search that shows C 201 for that slot).
- Actual: `/find-room?date=2027-02-04`; room and period are lost, the time fields show other values and no results are listed.
- Evidence: usr2-suggest-d.png, usr2-suggest-m.png
- File hint: `smartsched/frontend/src/components/approvals/my-requests.tsx` (`findHref` sets only date and headcount).

### FL-R13-NAI-002 (trivial, a11y) "Başka bir tarih" field is announced as "Tarih seç…"
- Steps: desktop `/reserve`, press "Tarih seç…", inspect the field that appears. Repeated after a fresh load.
- Expected: the accessible name contains the visible label (WCAG 2.5.3).
- Actual: textbox name is "Tarih seç…"; the visible label above it is "Başka bir tarih".
- Evidence: date-label.png

### FL-R13-NAI-003 (minor) Phone tab bar changes a tab after the page opens
- Steps: phone, staff, open `/bookings?date=2027-02-04` on a slow API (`/api/v1/**` except `/auth/me` delayed 4 s), watch the bottom bar. Seen twice without the delay and twice with it.
- Expected: the staff tabs stay the same from the first paint (or a placeholder).
- Actual: "Rezerve et / Talepler / Dersler / Derslik / Diğer" with "Diğer" lit, then "Dersler" becomes "Takvim" (lit). A tap in between goes to the wrong screen.
- Evidence: tabbar-loading-0.png, tabbar-loading-1.png

## Rows
```jsonl
{"case": "R13-USR-1", "viewport": "desktop", "result": "PASS", "severity": null, "title": "A 207 D1 P2 + note; POST /bookings 202; 6 clicks; focus on 'Talebiniz gönderildi' heading", "issue": null, "sha": "742fdf90"}
{"case": "R13-USR-1 M-05", "viewport": "phone", "result": "PASS", "severity": null, "title": "'Talep et' y696 h48 (bottom 40 %); not submitted on phone", "issue": null, "sha": "742fdf90"}
{"case": "R13-USR-2", "viewport": "desktop", "result": "PASS", "severity": null, "title": "same reason text in /my-bookings, bell and mail", "issue": null, "sha": "742fdf90"}
{"case": "R13-USR-2 M-07", "viewport": "phone", "result": "PASS", "severity": null, "title": "390 wide, no sideways scroll, no target under 44 px in main", "issue": null, "sha": "742fdf90"}
{"case": "R13-USR-2 suggestion", "viewport": "desktop, phone", "result": "FAIL", "severity": "minor", "title": "suggested room link drops room and period", "issue": "FL-R13-NAI-001", "sha": "742fdf90"}
{"case": "R13-USR-3", "viewport": "phone", "result": "PASS", "severity": null, "title": "same slot again after rejection: 202 (later approved)", "issue": null, "sha": "742fdf90"}
{"case": "R13-USR-4", "viewport": "desktop, phone", "result": "PASS", "severity": null, "title": "admin-made booking shown as 'Administrator adınıza rezerve etti'; cancel 200; 3 taps + reason; focus on page heading; 'Geri al' offered", "issue": null, "sha": "742fdf90"}
{"case": "R13-USR-4 M-05", "viewport": "phone", "result": "PASS", "severity": null, "title": "cancel-selected y714 h44", "issue": null, "sha": "742fdf90"}
{"case": "R13-USR-5", "viewport": "desktop", "result": "PASS", "severity": null, "title": "second request for A 204 allowed as pending; auto-rejected when ACA's was approved, reason 'Aynı saat başka bir talebe verildi'", "issue": null, "sha": "742fdf90"}
{"case": "R13-USR-6", "viewport": "desktop dark", "result": "PASS", "severity": null, "title": "pending: hourglass + 'Talep bekliyor' + dashed box; approved: person icon + name; rejected slot is free again", "issue": null, "sha": "742fdf90"}
{"case": "R13-USR-6 M-03", "viewport": "phone dark", "result": "PASS", "severity": null, "title": "free-slot view: 390 wide, no target under 44 px; own booked slot is left out, no status cells on phone", "issue": null, "sha": "742fdf90"}
{"case": "R13-USR-7", "viewport": "desktop", "result": "PASS", "severity": null, "title": "approval_mode=rules: A 206 D4 P1 201; button 'Rezerve et', toast 'A 206 rezerve edildi'", "issue": null, "sha": "742fdf90"}
{"case": "R13-tab bar while loading", "viewport": "phone", "result": "FAIL", "severity": "minor", "title": "third tab reads 'Dersler' and 'Diğer' is lit until the profile data arrives", "issue": "FL-R13-NAI-003", "sha": "742fdf90"}
{"case": "R13-date field name", "viewport": "desktop", "result": "FAIL", "severity": "trivial", "title": "visible label 'Başka bir tarih', accessible name 'Tarih seç…'", "issue": "FL-R13-NAI-002", "sha": "742fdf90"}
```
