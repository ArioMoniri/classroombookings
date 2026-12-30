# R08 · admin · 2026-12-30

Snapshot: 03580411 · web :3780 API :8780 · load 3.3-8.1 / 4 cores (`uptime` 11:23-12:10 UTC) · Chromium /opt/pw-browsers/chromium (the 1194 build named in README is not installed)
Variant: dark theme; tablet on ADM-1..5. Shared database with the other two testers. Screenshots are under `/tmp/claude-0/s/763982244560/scratchpad/round-8/admin/shots/`, scripts under `../scripts/`.

## Cases

| Case | Viewports | Result | Clicks | Focus after main action | Notes | Issue |
|---|---|---|---|---|---|---|
| ADM-1 sign-off | tablet, desktop, phone | FAIL | 3 (switch, tick, confirm) | switch | Notice, dated record with who, pill, audit row all work; confirm 155x44 (M-05). The page the legacy link and settings search open shows "Bu bağlantı bulunamadı" | 001, 009 |
| ADM-2 off / on | tablet, desktop | FAIL | off 1, on 3 | switch | Feed 200 then 404 at once; record kept with off date; on again needs a new acknowledgement; same link answers 200 again. Off has no confirmation | 005 |
| ADM-3 push card | tablet, desktop, phone | PASS | 1 | card button after close | Empty save says "İstemci kimliği gerekli". OAuth round trip SKIP (no OAuth client) | - |
| ADM-4 new term | tablet, desktop, phone | FAIL | 6 | "Yeni dönem" | Created, not active. No visible reason for an end before start; the new term took over Hızlı rezervasyon | 002, 004 |
| ADM-5 2FA policy | tablet, desktop, phone | FAIL | 6 (incl. confirm) | BODY | Policy saved, banner, audit row, CLS 0.039, "Daha sonra" works. Reverted to optional afterwards | 006 |
| ADM-6 2FA reset | desktop, tablet, phone | FAIL | 5 + reason + identity | row "işlemler" button | Confirm, reason validation, audit, mail, password-only login all work (own test user; P. T. reset for the hand-over). 2FA badge stays until reload | 003, 008 |
| ADM-7 outbox | desktop, phone | PASS | 2 | - | "Gönderilmedi" is empty, sends listed; no `mail-unsent` block when nothing waits; rows do not open | - |
| ADM-8 dark sweep | desktop, phone | PASS | - | visible outline on 8 tab stops | axe color-contrast 0 on /admin, /admin/users, /admin/audit; no light class seen; no sideways scroll | - |

## Re-test of fixed-pending-retest

| Issue | Result | Note |
|---|---|---|
| #74 | PASS | desktop: after Enter focus is on `students-cell` |
| #115 | SKIP | no class or request rows left to drive the priority, habit and wish steps; not run |
| #143 | PASS | `/timetable?week=15` and `?week=99` become week 14 |
| #188 | PASS | API only: `expires_at` ends `+03:00` and equals the period start; no pending request left to read in the UI |
| #189 | PASS | real data offers no move (608 of 609 locked, says so). Dialog checked with a mocked move: no POST, cancel returns focus, desktop + phone |
| #190 | PASS | 12 time-labelled rows, none with identical day, periods and rooms |
| #191 | PASS | 14 week rows for Güz, week 14 opens with classes. The importer itself was not re-run |
| #192 | PASS | own exam run #8: busiest 10, fair share 10, both pools |
| #193 | PASS | 20 s limit: 15 s and 21 s wall; progress never above the limit |
| #194 | PASS | empty run warns first; 0 people, `invig-empty` once, focus on the plan title, not body |
| #197 | PASS | phone summary 358x44 |
| #198 | PASS | week buttons read "H1 %39" |
| #199 | PASS | date before the term offers "21 Eylül gününe git" |
| #200 | PASS | reduced transparency: toast backdrop-filter none |
| #201 | PASS | heatmap `?week=99` shows week 14 |
| #202 | PASS | Güz exams: button disabled, reason shown, new menu path |
| #203 | PASS | back returns to the previous date, desktop + phone |
| #204 | NOT RUN | searches returned free rooms without the approval badge as admin |
| #205 | PASS | with export off `/my-classes` says so without a click |
| #25 #71 #97 #128 #142 #145 | NOT RUN | not in this lane's list or time |

## Findings

### FL-R8-ADM-001 (major) Calendar sign-off deep link opens with "Bu bağlantı bulunamadı"
- Repro: Sign in as admin, open `/settings?tab=integrations` (or the settings search entry "Takvim eşitleme").
- Expected: The calendar sheet with no warning.
- Actual: Redirects to `/admin/integrations?area=calendar&setup=calendar.push`; an amber "Bu bağlantı bulunamadı; liste yenilenmiş olabilir." sits above the KVKK card (desktop, tablet, phone).
- Evidence: ADM1-deeplink-desktop.png, ADM1-deeplink-phone.png
- File hints: no card has key `calendar.push` (cards are calendar.google / .microsoft): settings/settings-redirects.ts, settings-index.ts, admin/integrations/integrations-gallery.tsx

### FL-R8-ADM-002 (major) A new future term becomes everyone's default in Hızlı rezervasyon
- Repro: Active term Bahar 2027. `/admin/sessions` → Yeni dönem, 21.09.2027-27.12.2027, keep the defaults (Rezervasyona açık on) → Oluştur. Sign in as staff or academician, open `/reserve`.
- Expected: Quick reserve stays on the active or next term (February 2027).
- Actual: Day chips read 21-27 Eyl (September 2027), "yayımlanmış ders programı yok". Turning "Rezervasyona açık" off brings back 1 Şub. Left off on the shared stack.
- Evidence: TERM-with2027guz-phone.png, TERM-reserve-akademisyen.png, TERM-off2027guz-desktop.png
- File hints: term choice of components/quick-reserve; the new-term switch default in admin/session-forms.tsx

### FL-R8-ADM-003 (major) 2FA badge stays after "2FA'yı sıfırla" until a reload
- Repro: `/admin/users`, search a user with 2FA → row menu → 2FA'yı sıfırla → reason chip, identity → confirm. Wait 8 s.
- Expected: The "2FA" badge disappears.
- Actual: Success toast, badge still there; gone only after reload (desktop twice).
- Evidence: ADM6-done-desktop.png, ADM6-stale-tag-desktop.png
- File hints: components/admin/users-security.tsx: reset does not invalidate the identity list query

### FL-R8-ADM-004 (minor) Term end before start shows no visible message
- Repro: Yeni dönem → start 21.09.2027, end 01.09.2027, Tab.
- Expected: "Bitiş tarihi başlangıç tarihinden önce."
- Actual: Red border and a disabled "Oluştur"; the only text is a screen-reader "Geçersiz tarih". The form's own message never appears (tablet, desktop, phone).
- Evidence: ADM4-wrongend-tablet.png
- File hints: ui/date-field.tsx rejects values under `min` and never calls onChange, so `badDates` in session-forms.tsx stays false

### FL-R8-ADM-005 (minor) Switching calendar sync off has no confirmation
- Repro: Sync on → tap the switch once.
- Expected: A confirm (M-04): every subscription feed stops.
- Actual: Off at once, only a toast; feeds answer 404 immediately (tablet, desktop).
- Evidence: ADM2-off-tablet.png
- File hints: settings/calendar-sync-admin.tsx `setCalendar(false)`

### FL-R8-ADM-006 (minor) Saving the 2FA policy drops focus to the page body
- Repro: `/admin/authentication#signin-security` → change mode or grace → Kaydet (confirm if asked).
- Expected: Focus stays on the section or its save control.
- Actual: `document.activeElement` is BODY after the toast (tablet, desktop, phone, and the revert: 4 of 4).
- Evidence: ADM5-after-desktop.png
- File hints: the floating save row unmounts with the focused button

### FL-R8-ADM-007 (minor) Raw key "pool_match" as a diagnosis title in invigilation
- Repro: `/exams/invigilation` on a solved exam run → Çalıştır (default pool).
- Expected: A Turkish title.
- Actual: Tanılar lists "pool_match · 1 kayıt" (desktop, and phone after reload).
- Evidence: ADM-poolmatch-phone.png
- File hints: components/invigilation/diagnosis-list.tsx + messages for the `pool_match` code

### FL-R8-ADM-008 (minor) Users list shows no 2FA state on tablet and phone
- Repro: `/admin/users` at 768 or 390 for a user with 2FA on.
- Expected: The state is visible before opening the menu.
- Actual: The card / narrow table has no 2FA mark (`mfa-tag` is hidden).
- Evidence: ADM6-staff-before-tablet.png
- File hints: admin/users-admin.tsx hidden column

### FL-R8-ADM-009 (minor) KVKK copy says notes are sent and never sent
- Repro: Calendar sheet: read the enable notice, then "Gönderilen bilgiler".
- Expected: One statement.
- Actual: Notice: "tarih, saat, derslik ve not bilgileri ... gönderilir". Export block: "notlar hiçbir zaman gönderilmez". Booking feeds put the note in SUMMARY/DESCRIPTION (services/calendar_feeds.py ~358, read, not observed).
- Evidence: ADM1-before-tablet.png
- File hints: messages/tr.json + en.json: scope the export sentence to class and duty events

## Friction (not bugs)
- Turning 2FA to "Zorunlu" for Yönetici asks every script and new session to pass the setup page first; the page is clear.
- Sign-off record names "Administrator", the account name, so "who" is only as good as that name.

## Not run
M-01/M-02/M-03 full sweeps per screen, M-10/M-15 numbers, #115 and #204. Test data left behind: term 2027-GUZ (not open to booking), exam run #8 "R8 final exam" with invigilation plans, two empty plans on run #4. The test user X. Y. was deleted.

```jsonl
{"flow": "R08", "case": "ADM-1", "result": "FAIL", "severity": "major", "viewport": "tablet,desktop,phone", "title": "deep link shows not-found warning", "hint": "settings-redirects.ts", "sha": "03580411"}
{"flow": "R08", "case": "ADM-2", "result": "FAIL", "severity": "minor", "viewport": "tablet,desktop", "title": "off without confirm", "hint": "calendar-sync-admin.tsx", "sha": "03580411"}
{"flow": "R08", "case": "ADM-3", "result": "PASS", "severity": null, "viewport": "tablet,desktop,phone", "title": "push card; round trip SKIP", "hint": "-", "sha": "03580411"}
{"flow": "R08", "case": "ADM-4", "result": "FAIL", "severity": "major", "viewport": "tablet,desktop,phone", "title": "new term takes over quick reserve; hidden end-date error", "hint": "quick-reserve, date-field.tsx", "sha": "03580411"}
{"flow": "R08", "case": "ADM-5", "result": "FAIL", "severity": "minor", "viewport": "tablet,desktop,phone", "title": "focus on body after save", "hint": "signin-security", "sha": "03580411"}
{"flow": "R08", "case": "ADM-6", "result": "FAIL", "severity": "major", "viewport": "desktop,tablet,phone", "title": "stale 2FA badge", "hint": "users-security.tsx", "sha": "03580411"}
{"flow": "R08", "case": "ADM-7", "result": "PASS", "severity": null, "viewport": "desktop,phone", "title": "outbox empty", "hint": "-", "sha": "03580411"}
{"flow": "R08", "case": "ADM-8", "result": "PASS", "severity": null, "viewport": "desktop,phone", "title": "dark sweep", "hint": "-", "sha": "03580411"}
{"flow": "R08", "case": "finding", "result": "FAIL", "severity": "major", "viewport": "see block", "title": "Calendar sign-off deep link opens with \"Bu bağlantı bulunamadı\"", "issue_id": "FL-R8-ADM-001", "hint": "no card has key `calendar.push` (cards are calendar.google / .microsoft): settings/settings-redirects.ts, settings-index.ts, admin/integrations/integrations-gallery.tsx", "sha": "03580411"}
{"flow": "R08", "case": "finding", "result": "FAIL", "severity": "major", "viewport": "see block", "title": "A new future term becomes everyone's default in Hızlı rezervasyon", "issue_id": "FL-R8-ADM-002", "hint": "term choice of components/quick-reserve; the new-term switch default in admin/session-forms.tsx", "sha": "03580411"}
{"flow": "R08", "case": "finding", "result": "FAIL", "severity": "major", "viewport": "see block", "title": "2FA badge stays after \"2FA'yı sıfırla\" until a reload", "issue_id": "FL-R8-ADM-003", "hint": "components/admin/users-security.tsx: reset does not invalidate the identity list query", "sha": "03580411"}
{"flow": "R08", "case": "finding", "result": "FAIL", "severity": "minor", "viewport": "see block", "title": "Term end before start shows no visible message", "issue_id": "FL-R8-ADM-004", "hint": "ui/date-field.tsx rejects values under `min` and never calls onChange, so `badDates` in session-forms.tsx stays false", "sha": "03580411"}
{"flow": "R08", "case": "finding", "result": "FAIL", "severity": "minor", "viewport": "see block", "title": "Switching calendar sync off has no confirmation", "issue_id": "FL-R8-ADM-005", "hint": "settings/calendar-sync-admin.tsx `setCalendar(false)`", "sha": "03580411"}
{"flow": "R08", "case": "finding", "result": "FAIL", "severity": "minor", "viewport": "see block", "title": "Saving the 2FA policy drops focus to the page body", "issue_id": "FL-R8-ADM-006", "hint": "the floating save row unmounts with the focused button", "sha": "03580411"}
{"flow": "R08", "case": "finding", "result": "FAIL", "severity": "minor", "viewport": "see block", "title": "Raw key \"pool_match\" as a diagnosis title in invigilation", "issue_id": "FL-R8-ADM-007", "hint": "components/invigilation/diagnosis-list.tsx + messages for the `pool_match` code", "sha": "03580411"}
{"flow": "R08", "case": "finding", "result": "FAIL", "severity": "minor", "viewport": "see block", "title": "Users list shows no 2FA state on tablet and phone", "issue_id": "FL-R8-ADM-008", "hint": "admin/users-admin.tsx hidden column", "sha": "03580411"}
{"flow": "R08", "case": "finding", "result": "FAIL", "severity": "minor", "viewport": "see block", "title": "KVKK copy says notes are sent and never sent", "issue_id": "FL-R8-ADM-009", "hint": "messages/tr.json + en.json: scope the export sentence to class and duty events", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 74, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 143, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 188, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 189, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 190, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 191, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 192, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 193, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 194, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 197, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 198, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 199, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 200, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 201, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 202, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 203, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 205, "result": "PASS", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 115, "result": "SKIP", "note": "see re-test table", "sha": "03580411"}
{"flow": "R08", "case": "retest", "issue": 204, "result": "NOT RUN", "note": "see re-test table", "sha": "03580411"}
```
