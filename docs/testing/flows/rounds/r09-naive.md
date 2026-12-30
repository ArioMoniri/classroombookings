# Round 09 · naive user (staff account) · KVKK screens, public pages · TR · 2026-12-30

Stack: web :3790, API :8790, snapshot 03580411 (shared with the admin and academician testers) · uptime at start 9.47 11.28 10.76, later 5.04 5.59 8.22 (4 cores)
TODAY 2026-12-30 · Chromium 1243 (the brief's 1194 is not installed; `executablePath=/opt/pw-browsers/chromium`)
Viewports: desktop 1440×900 and phone 390×844 touch; public pages also on tablet 768×1024.
Phone touchState: coarse true, hoverNone true, maxTouchPoints 1, control height 44px. M-01 and M-03 clean on every phone screen measured.
Evidence root: `E=/tmp/claude-0/s/763982244560/scratchpad/round-9/naive` (shots in `E/shots`, scripts in `E/scripts`, export zips in `E/logs`).
Re-test duty for `fixed-pending-retest` issues: skipped (round 8 does it).
Test data left on the stack: one PENDING request (A 105, 2027-02-01 P3, booking id 2) and three data exports of `personel.test`; the v1 notice is acknowledged for that account.

## Cases

| Case | Viewport | Result | Clicks | Focus after main action | Note |
|---|---|---|---|---|---|
| R09-USR-1 notice at sign-in | desktop | FAIL | 2 (sign out) | login field | no `signin-kvkk` link, before and after the notice was published (NAI-001) |
| R09-USR-1 | phone | FAIL | 2 | body (login page) | same |
| R09-USR-2 my data export | desktop | PASS | 2 | `privacy-request-send`, then download button | self-service zip; toast "İndirmeniz hazır"; second export holds the booking, the approval, consents and the notice acknowledgement |
| R09-USR-2 | phone | PASS | 2 | same | zip downloads |
| R09-USR-3 public day view | desktop, phone, tablet | PASS | 1 | – | off before, on during ADM-7, off after. XYZ gives `public-not-found`. No person names. See notes |
| R09-USR-4 kiosk | desktop, phone | PASS | 2 | `kiosk-next` | clock, date, prev/next; reload keeps the date; back returns to the building; only `/public` links. M-02 probe: no failures (`kiosk-back` is 18 px high but has a larger hit area) |
| R09-USR-5 decline consent | desktop, phone | PASS | 2 | body (NAI-002) | "Şimdi değil": no link made, consent list identical |
| R09-USR-6 admin pages by URL | desktop, phone | PASS | 0 | – | `/admin/kvkk` and `/admin/audit`: "Bu sayfaya erişiminiz yok" |
| R09-USR-7 old history | desktop, phone | PASS | 1 | "Geçmiş" tab | no rows that old exist on this stack; empty state has a sentence; no error; reload returns to "Yaklaşan" |

Notes on PASS rows:
- USR-3: the case expects `public-no-signoff` when off. The public page shows `public-not-found` ("Bu sayfa kullanılamıyor"), one message for every refusal; `public-no-signoff` is on the admin card. Locator drift, not a defect.
- USR-3: no published classes fall in the 120-day window that I checked (2026-12-30, 2027-02-01/02/04) and my booking is only a pending request, so "no names" was never tested against a day with occupancy.
- `?date=2026-03-10` shows the unavailable page with the 7-day / 120-day sentence. `?date=abc` falls back to today.
- Back after sign-out goes to `/login?next=/profile`; no private content.
- After publication the signed-in notice sheet appeared with only "Okudum"; Escape and reload keep it (intended). The profile then shows "Sürüm 1 · 30 Ara 2026" and "Okundu".
- Console: only the expected 404 resource errors from the public API. No page errors, no 5xx.
- English in TR mode: none seen apart from the TR/EN switch (export README is bilingual on purpose).

## Findings (each seen twice)

### FL-R9-NAI-001 (major) The sign-in page never shows the KVKK notice link
- Repro: publish a TR and EN notice in `/admin/kvkk` (ADM-2, 11:46). Sign out, open `/login` on desktop or phone.
- Expected: a `signin-kvkk` link that opens the current notice in TR with version or date.
- Actual: the footer has only TR/EN and theme; the only link on the page is "Parolamı unuttum". A person cannot read the notice before signing in.
- Hint: the frontend renders the link from `org.kvkk_notice_url` (`components/auth/signin-shell.tsx`, `sign-in-page.tsx`, `lib/api/identity.ts`), and `grep -r kvkk_notice_url smartsched/backend` finds nothing, so the API never sends it. There is also no public page that shows the notice text.
- Evidence: `E/shots/usr1-login-repeat-desktop.png`, `E/shots/usr1-login-repeat-phone.png`

### FL-R9-NAI-002 (minor) "Şimdi değil" on the calendar consent drops focus and says nothing
- Repro: `/my-bookings` → "Özel bağlantılarımı oluştur" → "Şimdi değil".
- Expected: focus returns to the opening button; a short line says that no link was made.
- Actual: `document.activeElement` is `BODY` (desktop and phone); the card just returns to "Henüz özel bağlantınız yok."
- Hint: `calendar-consent-step` / `calendar-consent-cancel`.
- Evidence: `E/shots/usr5-declined-desktop.png`, `E/shots/usr5-declined-phone.png`

### FL-R9-NAI-003 (minor) Calendar dialog shows a sentence with the department name missing
- Repro: as `personel.test` (no department), `/profile` → "Takvimime ekle", step 1.
- Expected: a full sentence, or the "Bölümümün dersleri" card hidden or explained for a person without a department.
- Actual: the card reads "bölümünün tüm dersleri" (lower-case start, no name), then "Bu bölümün derslerini dışa aktarma yetkiniz yok." although there is no department.
- Evidence: `E/shots/calendar-dialog-phone.png`, `E/shots/calendar-dialog-desktop.png`

### FL-R9-NAI-004 (minor, ux) Consent switches do not say what I agree to
- Repro: `/profile` → "Gizlilik" → "Açık rızalar", nothing granted.
- Expected: each row says what turning it on allows.
- Actual: SMS, photo and calendar rows only describe what happens on withdrawal ("Geri aldığınızda …") although they read "Verilmedi"; the voice row has no description at all. Only the AI row explains the consent. By code (`privacy-section.tsx`, `run(c, true)`) switching on grants at once, with no confirmation (not clicked).
- Hint: add a purpose sentence per consent; `CONSEQUENCE` has no `voice` entry.
- Evidence: `E/shots/consents-desktop.png`, `E/shots/profile-privacy-phone.png`

### FL-R9-NAI-005 (minor, ux) A real date outside the window is called invalid on the kiosk
- Repro: turn the public view on, open `/public/rooms/A105`, type `01.01.2030` in "Tarih", press Enter.
- Expected: the sentence about the 7-day / 120-day window.
- Actual: "Geçersiz tarih"; the field keeps 01.01.2030 while the page below still shows 30 Aralık 2026.
- Evidence: `E/shots/kiosk-invalid-desktop.png`, `E/shots/kiosk-invalid-phone.png`

### FL-R9-NAI-006 (minor, ux) Floating "Kaydet" lies over the privacy section on a phone
- Repro: phone, `/profile`, change nothing, scroll to "Gizlilik".
- Expected: the profile save button does not cover another card, or appears only after a change.
- Actual: "Kaydet" floats over the data-request select and its explanation; it looks as if it saves the consents or the request.
- Evidence: `E/shots/profile-privacy-phone.png`

## Friction (not counted as defects)
- Two calendar paths disagree for the same user: `/my-bookings` offers "Özel bağlantılarımı oluştur" and asks for consent, while the profile wizard (step 2) says a subscription link needs the administrator to set the panel address. I declined the consent, so whether the first path then works is not verified.
- The data export is a zip with a long list of CSV and JSON files, many of them empty; a naive user will not know which one to open.
- Export requests in "Veri taleplerim" differ only by the expiry time.

## Rows

```jsonl
{"case":"R09-USR-1","result":"FAIL","severity":"major","viewport":"desktop+phone","title":"No KVKK notice link on /login after a notice is published","hint":"API never sends org.kvkk_notice_url"}
{"case":"R09-USR-2","result":"PASS","severity":null,"viewport":"desktop+phone","title":"Self-service data export works","hint":""}
{"case":"R09-USR-3","result":"PASS","severity":null,"viewport":"desktop+phone+tablet","title":"Public view off/on/off; unknown room not found; no names","hint":"occupied day not available; off state shows public-not-found"}
{"case":"R09-USR-4","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"Kiosk works; out-of-window typed date says Geçersiz tarih","hint":"NAI-005"}
{"case":"R09-USR-5","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"Decline creates nothing; focus goes to body","hint":"NAI-002"}
{"case":"R09-USR-6","result":"PASS","severity":null,"viewport":"desktop+phone","title":"Admin KVKK and audit refused","hint":""}
{"case":"R09-USR-7","result":"PASS","severity":null,"viewport":"desktop+phone","title":"Past tab empty with a sentence","hint":"no data older than retention"}
```
