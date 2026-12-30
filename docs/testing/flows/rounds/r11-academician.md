# R11 · academician · admin setup, policies, integrations, identity providers (TR)

Snapshot: ecfab292 · web :3811, API :8811 (stack shared with the admin and naive testers) · load 14.9 at start, 9.5 at end (4 cores)
Run 2026-12-30 (stack clock) · booking term `BT` = Bahar 2027 · D1 2027-02-04 · D2 2027-02-08 · D3 2027-02-18 · D5 2027-03-04 · Chromium 1243 (`/opt/pw-browsers/chromium`)
Viewports: desktop 1440x900, phone 390x844 (touch; coarse, hoverNone, controlHmd 44px). Re-test duty skipped (brief).
Evidence: `$SCR/round-11/academician/` (`shots/`, scripts in `s/`), mail in `$SCR/mail-r11/`; `$SCR` = session scratch folder.

## Cases

| Case | Viewport | Result | Taps | Notes / evidence | Issue |
|---|---|---|---|---|---|
| R11-ACA-1 | desktop, phone | PASS | 2 | Lab room (A 103, A 104): 202 PENDING, sheet says "Bu derslik onay gerektirir". Other room (A 106, A 107): 201 BOOKED. Focus not on body; `shots/ACA1-*` | - |
| R11-ACA-2 | desktop, phone | PASS | 1 | D5 closed with reason, next-day link (44 px on phone) works. Series preview not applicable: a teacher has no recurring permission (403 `book_recur.create`); `shots/ACA2-*` | FL-RT-ACA-005 |
| R11-ACA-3 | desktop, phone | PASS | 0 | P11 reads 16:50-17:20 in grid and Rezervasyonlarım; earlier booking #1 keeps period 11; 30 min block ticks drawn; `shots/ACA3-*` | FL-RT-ACA-004 |
| R11-ACA-4 | phone, desktop | FAIL | 2 | Invite mail had no link. After the admin tester set the public URL and resent it, set-password (count 3/12) and login worked. Used or unknown token: "Bu davet artık geçerli değil."; `shots/ACA4-*` | 001, 002, 003 |
| R11-ACA-5 | desktop, phone | PASS | 0 | Three providers configured, all disabled (entra, google_workspace, oidc): none shown on `/login`. The "3 buttons + Diğer giriş yolları" layout cannot be seen with disabled providers; `shots/ACA5-*` | - |
| R11-ACA-6 | desktop, phone | PASS | 0 | No webhook or integration control; `/admin/integrations` refused with a sentence; `GET /webhooks` 403; `shots/ACA6-*` | 006 |
| R11-ACA-7 | desktop, phone | PASS | 3 | Renamed department shows once under the new name, old name gone; `shots/ACA7-*`. Old duplicates remain (PER-F23, reopened) | PER-F23 |
| M-01/02 `/login` | phone | PASS | - | no sideways scroll, no target under 44 px, inputs 16 px, submit at y=359 of 844 | - |
| M-01/02 `/bookings`, `/settings` | phone | PASS | - | first screen only | - |
| M-12 set-password | phone | NOT RUN | - | the invite link is single use and was consumed before the keyboard step | - |

Every finding below was seen twice unless its block says otherwise.

## Issues

### FL-RT-ACA-001 (major) Invite e-mail is sent without any link when the panel public URL is empty
- Steps: stack with `integrations.public_url` / `PUBLIC_URL` empty; admin invites `davet.test@smartsched.local` (local password); open the mail. Resend once (same result).
- Expected: the mail carries the `/login?invite=` link, or sending is refused with "set the public URL first".
- Actual: API answers `{"sent":true,"status":"SENT"}`, invite has `link: null`; neither the text nor the HTML part has a URL, yet it says "Açılan sayfada ... parolanızı belirlersiniz". The invitee cannot get in.
- Evidence: `shots/ACA4-invite-mail-no-link.png`, mail 0007.eml and 0008.eml.
- Hint: `backend/app/services/identity/invites.py` `invite_link` / `send_invite_email`.

### FL-RT-ACA-002 (minor) Common passwords are refused only by the browser, and the list is very short
- Steps: (1) on the invite page type `aaaaaaaaaaaa`, press "Parolayı kaydet ve giriş yap"; (2) `POST /auth/change-password` with `123456789012`.
- Expected: the page promises "sık kullanılan parolalar kabul edilmez"; both refused.
- Actual: (1) accepted, login works; (2) 200 although the browser list contains that value. The server checks length only.
- Evidence: `shots/ACA4-phone-loggedin-weakpw.png`, `s/inv3.mjs`, `s/pw.mjs`.
- Hint: `frontend/src/components/auth/set-password-form.tsx` `COMMON`; `backend/app/services/mfa.py` `check_password_length`.

### FL-RT-ACA-003 (minor) English role name on the Turkish invite page
- Steps: open a valid invite link in a fresh context (TR).
- Expected: "Rol: Öğretim elemanı".
- Actual: "Rol: Teacher". Seen on one live visit (single-use link); confirmed in code: the banner returns the raw `role.name`.
- Also (ux): the page shows the set-password form and the full login form under one "Giriş yap" heading.
- Evidence: `shots/ACA4-phone-setpw.png`. Hint: `backend/app/services/sso.py` `public_invite` (`role_name`).

### FL-RT-ACA-004 (minor) Phone top bar of /settings reads "settings"
- Steps: phone, TR, open `/settings`, tap "Görünüm", scroll down.
- Expected: compact title "Tercihler".
- Actual: "settings" in the sticky header.
- Evidence: `shots/settings-phone-title-1.png`, `-2.png`. Hint: the phone header title map in `components/shell`.

### FL-RT-ACA-005 (minor, ux) Phone week view drops a holiday without a word
- Steps: phone, `/bookings?date=2027-03-03&scope=week` with a holiday on Thu 4 Mar.
- Expected: a "Per 4 Mar · Deneme tatili" row, as on desktop.
- Actual: Çar 3 is followed by Cum 5; neither the day nor the holiday name appears anywhere.
- Evidence: `shots/ACA2-phone-week.png`, `shots/ACA2-phone-week-gap-repeat.png`.

### FL-RT-ACA-006 (minor) Teacher is offered administrator-only notification switches
- Steps: academician, `/profile`, Bildirimler, group "Diğer".
- Expected: no admin events.
- Actual: "Sistem uyarıları (yöneticiler)", "Entegrasyon hataları (yöneticiler)", "Süresi dolacak gizli anahtarlar (yöneticiler)" with working switches.
- Evidence: `shots/ACA6-desktop-_profile.png`, `shots/ACA6-desktop-admin-notif-rows.png`.

### FL-RT-ACA-007 (minor) Restricted-room label breaks the desktop grid row
- Steps: desktop 1440, `/bookings?date=2027-02-04`, A Blok, rows A 201 to A 203.
- Expected: a short label, lock cells filling the row.
- Actual: "Yalnızca Tıp Fakültesi rezerve edebilir" wraps one word per line; the row grows to about 100 px and the lock cells fill only its lower part.
- Evidence: `shots/ACA3-desktop-before.png`, `shots/locked-row-desktop-repeat.png`.

### PER-F23 (reopened) Duplicate department names in the "Bölüm görünümü" list
- "Tıbbi Laboratuvar Teknikleri (İ.Ö.)" and "Tıbbi Laboratuvar Teknikleri İ.Ö." both listed; "Bahar" is listed as a department. Evidence: `shots/ACA7-desktop-renamed.png`, `s/a8.mjs`.

## Shared-stack notes
- The admin tester's script also approved booking #1 (B 406, D1 P11); it stayed on period 11.
- Left on the stack: bookings #1, #5-#8; the password of `davet.test` was changed by the tests.
- Lab-room sheets name the step ("1 adımlı onay: atanmış yönetici onaylar") but not the rule.

```jsonl
{"case":"R11-ACA-1","result":"PASS","severity":null,"viewport":"desktop,phone","title":"approval rule by room type","hint":""}
{"case":"R11-ACA-2","result":"PASS","severity":"minor","viewport":"desktop,phone","title":"holiday closes D5; phone week view hides it","hint":"bookings week list"}
{"case":"R11-ACA-3","result":"PASS","severity":"minor","viewport":"desktop,phone","title":"P11 17:20 follows; settings header reads 'settings'","hint":"components/shell"}
{"case":"R11-ACA-4","result":"FAIL","severity":"major","viewport":"phone,desktop","title":"invite mail without link; weak password accepted; Rol: Teacher","hint":"services/identity/invites.py"}
{"case":"R11-ACA-5","result":"PASS","severity":null,"viewport":"desktop,phone","title":"disabled providers hidden","hint":""}
{"case":"R11-ACA-6","result":"PASS","severity":"minor","viewport":"desktop,phone","title":"webhooks hidden and 403; admin notification rows shown","hint":"notification preferences"}
{"case":"R11-ACA-7","result":"PASS","severity":"minor","viewport":"desktop,phone","title":"rename applied; PER-F23 duplicates remain","hint":"departments data"}
```
