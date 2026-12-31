# R09 · academician · KVKK screens, public pages, audit (TR) · 2026-12-30

Snapshot: 03580411 (shared round-9 stack) · web http://127.0.0.1:3790 · API :8790 · load at end: 5.44, 5.16, 7.42
Browser: Playwright 1.56.1 with chromium_headless_shell-1243 (1194 is not installed on this host) · desktop 1440x900, phone 390x844 touch
(`controlHmd` 44px on every phone reading) · account akademisyen.test (initials A. T., linked instructor S. E.).
Re-test duty: skipped (round 8 does it). Evidence root: `/tmp/claude-0/s/763982244560/scratchpad/round-9/academician/shots/`

## Steps

| Case | Viewport | Result | Taps | Focus after main action | Notes |
|---|---|---|---|---|---|
| R09-ACA-1 consents | phone (calendar), desktop (voice) | PASS | 3 | consent switch | grant and withdraw dated "30 Ara 2026"; own feed 200 before, 404 after withdraw; confirm sheet buttons 44 px |
| R09-ACA-2 public pages, no personal data | desktop, phone | FAIL | 1 | n/a | no names, no notes; a section number is printed as a course code (001). 2026-03-10 is outside the 7/+120 day window, so 2026-12-23 was used |
| R09-ACA-3 after erasure of P1 | desktop | PASS | 1 | n/a | own history and pending wish untouched; P1 page is 403 for the academician |
| R09-ACA-4 own history | phone, desktop | FAIL | 1 | body (new page) | only own data, other person 403; no dates (002) |
| R09-ACA-5 /public while signed in | desktop, phone | PASS | 0 | n/a | same content as signed out, no app shell; no link to /public found in the app source; M-01 390/390 |
| R09-ACA-6 notice language | phone | PASS | 2 | main (after "Okudum") | EN notice shown, "Version 1 · published Dec 30, 2026"; no Turkish left on the EN profile. TR fallback not testable (EN exists). Sign-in page has no notice link (003) |
| R09-ACA-7 erasure request | phone (+ duplicate on desktop) | PASS | 3 | send button | OPEN in admin queue (id 5), due in 30 days, account still works; second request refused in TR; button at y 546 of 844 |

MOBILE readings: M-01 passed on /profile, /moderation/me, history, /public and room pages (scrollWidth 390). M-02: one small link (004).
M-03 (input size) and M-05 (beyond ACA-7) were not measured separately.

## Findings

### FL-R9-ACA-001 (major) Public room page prints the section number as a second course code
- Repro: admin switches the public view on; signed out, open `/public/rooms/A204?date=2026-12-23`.
- Expected: "HEM 421" at 15:10-17:30.
- Actual: "HEM 421 / HEM 80". There is no course HEM 80: 80 is the section (`sections.source_key` HEM421|hemşirelik|80). Also "HEM 333 / HEM 90" on 2026-12-24.
  Seen signed in and out, desktop and phone, and in the public API.
- Hint: `services/public_schedule._class_label` runs `extract_course_codes` on a label made of code + section; `extract_course_codes("HEM 421 80")` returns HEM421 and HEM80.
- Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-9/academician/shots/pub-a204-phone-out.png`

### FL-R9-ACA-002 (minor) "Geçmişim" shows no dates
- Repro: `/moderation/me` > "Geçmişim" (`/moderation/people/157`), with one pending wish.
- Expected: own wish and request history with dates.
- Actual: rows grouped by term only; the wish "PSY 213: derslik tercihi A 307" has no sent date, although `/moderation/me` shows "Gönderildi: 30 Ara 14:52".
- Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-9/academician/shots/aca4-history-desktop.png`, `/tmp/claude-0/s/763982244560/scratchpad/round-9/academician/shots/aca4-history-phone.png`

### FL-R9-ACA-003 (major) A published privacy notice is not linked from the sign-in page
- Repro: publish a TR + EN notice in `/admin/kvkk`; open `/login` signed out (loaded three times, desktop and phone).
- Expected: a link to the notice (`signin-kvkk`) that opens it before any personal data is typed.
- Actual: no link. It only appears when the separate setting `kvkk_notice_url` is filled (null here), so publishing a notice changes nothing on `/login`.
- Hint: `login/*` pass `org.kvkk_notice_url` to `SignInFooter`; `GET /public/privacy-notice` has no frontend caller although its docstring says the login page links to it.
- Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-9/academician/shots/aca6-login-nolink-desktop.png`, `/tmp/claude-0/s/763982244560/scratchpad/round-9/academician/shots/aca6-login-nolink-phone.png`

### FL-R9-ACA-004 (minor) "Gizlilik bölümüne git" is 125 x 16 px on the phone
- Repro: calendar consent not granted; phone `/profile`, calendar connections consent block (seen in two fresh sessions).
- Expected: 44 px target (M-02). Actual: 16 px high link at the end of a paragraph in a `div`.
- Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-9/academician/shots/m02-gizlilik-link-phone.png`

### FL-R9-ACA-005 (minor, ux) Voice consent does not say what it covers or what withdrawing does
- Repro: `/profile` > "Açık rızalar" > "Sesimin yazıya dökülmesi (sesli giriş)".
- Expected: an explanation line like the other consents. Actual: only the title and the date / "Verilmedi".
- Hint: `CONSEQUENCE` in `components/privacy/privacy-section.tsx` has no `voice` entry.
- Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-9/academician/shots/aca1-consents-desktop.png`

## Friction and notes (not defects, or outside this case's expectation)
- ACA-1: helper memory is not in the consent list; it is a separate switch under "Yardımcı neleri hatırlıyor?" with no date.
- ACA-2: the public page shows the course code only, not the programme that the case expects. The case date (2026-03-10) needs updating.
- ACA-3: the erasure keeps P1's instructor record (teaching data); the admin's page for P1 shows no sign that the account was erased.
- Calendar: `/profile` "Takvimime ekle" offers only a file download (no panel address set) while `/my-bookings` "Takvime eşitle" creates subscription links; the profile footer still sends the reader to "Rezervasyonlarım" for the link.
- History of another person: the refusal's button says "Kişilere dön" but leads an academician back to "Taleplerim".

## State left on the shared stack
Erasure request id 5 of akademisyen.test is OPEN (do not complete); wish id 85 pending; calendar and voice consents withdrawn; language TR; notice v1 acknowledged.

```jsonl
{"case":"R9-ACA-1","result":"PASS","severity":null,"viewport":"phone,desktop","title":"consents dated, withdraw kills feed","hint":""}
{"case":"R9-ACA-2","result":"FAIL","severity":"major","viewport":"phone,desktop","title":"section number shown as course code on public page","hint":"public_schedule._class_label"}
{"case":"R9-ACA-3","result":"PASS","severity":null,"viewport":"desktop","title":"own data untouched after P1 erasure","hint":""}
{"case":"R9-ACA-4","result":"FAIL","severity":"minor","viewport":"phone,desktop","title":"history without dates","hint":"moderation/people/[personId]"}
{"case":"R9-ACA-5","result":"PASS","severity":null,"viewport":"phone,desktop","title":"public pages same signed in","hint":""}
{"case":"R9-ACA-6","result":"PASS","severity":null,"viewport":"phone","title":"EN notice shown","hint":""}
{"case":"R9-ACA-7","result":"PASS","severity":null,"viewport":"phone,desktop","title":"erasure request queued, nothing deleted","hint":""}
{"case":"R9-ACA-6","result":"FAIL","severity":"major","viewport":"phone,desktop","title":"FL-R9-ACA-003 no notice link on /login","hint":"SignInFooter uses kvkk_notice_url only","kind":"finding"}
{"case":"R9-ACA-1","result":"FAIL","severity":"minor","viewport":"phone","title":"FL-R9-ACA-004 16 px privacy link","hint":"calendar-connections consent","kind":"finding"}
{"case":"R9-ACA-1","result":"FAIL","severity":"minor","viewport":"desktop","title":"FL-R9-ACA-005 voice consent has no explanation","hint":"privacy-section CONSEQUENCE","kind":"ux"}
```
