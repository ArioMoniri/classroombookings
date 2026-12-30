# R12 · academician · 2026-12-30

Snapshot: 742fdf90 · stack web :3812 API :8812 (TTL stack :4012/:9012 for repeats and #229) · load 10.6 to 14.2 on 4 cores (`uptime` 13:00 and 13:20 UTC)
Account: A. T. (`akademisyen.test`) · keyboard only · Turkish · tablet 768×1024 touch context (`touchState`: coarse, hoverNone, 44px); phone 390×844 for ACA-3 and ACA-5
Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-12/academician/shots/` (not committed)

Harness notes: Chromium 158 from `/opt/pw-browsers` (the 1194 build of README §3 is not on this host). The stack reports `passkeys_available: false` (no public URL), so for #230/#231 and FL-R12-ACA-002 that one flag was forced in the browser, on `localhost`, with a virtual authenticator. For the "required" half of #231 the `required` flag was forced in the same way. M-12 was emulated by a 768×700 viewport.

## Steps

| Case / step | Viewport | Result | Keys | Focus after the main action | Evidence | Issue |
|---|---|---|---|---|---|---|
| ACA-1 enrol 2FA | tablet | PASS | 11 Tab + Enter to open | recovery-codes heading, then "Yönet" | – | – |
| ACA-1 wrong code ×2, wrong recovery code | tablet | PASS (clock hint from the 2nd) | 6 digits | stays in the field | `aca1-verify-wrong-tablet.png` | – |
| ACA-1 recovery code once, then again | tablet | PASS (second use refused) | Tab to "Başka bir yöntem" | recovery field | `aca1-recovery-reuse-tablet.png` | – |
| ACA-1 "Bu cihazı 30 gün hatırla" | tablet | PASS (next login skips `/login/verify`) | Space | – | – | – |
| ACA-1 M-all@/login/verify, M-12 | tablet | PASS (no sideways scroll; button bottom 507 of 700) | – | code field | `aca1-verify-tablet.png`, `aca1-m12-verify-tablet.png` | – |
| ACA-2 forced change, cannot skip (5 URLs, Back, API 403), M-05 | tablet | PASS | 3 Tab to reach fields | `<body>` on arrival | `aca2-change-tablet.png` | 005 |
| ACA-2 "Kaydet ve devam et" | tablet | **FAIL** | Enter | `<body>` on `/login` | `aca2-after-change-expired-tablet.png`, `aca2-profile-change-after-tablet.png` | 001 |
| ACA-3 reduced motion: login hero | desktop, tablet, phone | PASS (frames identical over 3 s; desktop without the setting moves) | – | – | `aca3-login-*.png` | – |
| ACA-3 "Diğer" sheet | tablet, phone | PASS (opens; only fades of 180 ms or less; Esc returns focus) | Enter, Esc | "Kapat", then "Diğer" | `aca3-sheet-*.png` | – |
| ACA-4 start redirect | tablet | PASS (configured tenant, PKCE S256, state, nonce) | 1 Tab + Enter | – | `aca4-login-sso-tablet.png` | – |
| ACA-4 forged, reused and missing state; cancelled | tablet | PASS | – | `signin-error-focus`; cancelled is a status | `aca4-forged-state-tablet.png`, `aca4-cancelled-tablet.png` | – |
| ACA-4 bad ticket | tablet, API | PASS (401, same answer twice); reuse of a real ticket NOT RUN (no tenant) | – | `signin-error-focus` | `aca4-bad-ticket-tablet.png` | – |
| ACA-5 list and end the other session, M-07 | phone + tablet | PASS (other context signed out; rows show browser and last activity) | Enter | `<body>` | `aca5-sessions-phone.png`, `aca5-end-phone.png`, `aca5-A-signed-out-tablet.png` | 004 |

No English words seen in Turkish mode (product names aside). Desktop passes of ACA-1, 2, 4, 5 and the M-02/M-03 readings on the phone were NOT RUN.

## Re-tests

| Issue | Result | Note |
|---|---|---|
| #228 | PASS | A 204 feed: 243 confirmed events, 243 distinct start+title; FIZ 111 on 5 October once; 12 of 12 events shared with the Psikoloji department feed have the same UID. "After a programme joins" NOT RUN |
| #229 | PASS | P. T. (no department): "Bölümümün dersleri · Hesabınız bir bölüme bağlı değil; planlama ofisine başvurun." |
| #230 | PASS | 3 passkeys: removal moves focus to the next row's menu, then the previous one's, then the add button |
| #231 | PASS | Optional: "girişte yalnızca parolanız sorulur". Required: says to add another method first, no "Kaldır" button |

## Issues

### FL-R12-ACA-001 (major) With 2FA on, changing the password signs the person out with "your session has expired"
- Steps: turn on the authenticator app; (a) admin sets "force password change", sign in, enter a new password twice, "Kaydet ve devam et"; or (b) `/profile` → Parola → "Parolayı değiştir". Seen with both.
- Expected: "Parola değiştirildi" and the next page (`/my-bookings`, or stay on `/profile`); or a sign-in page that says the password was changed and asks for the code.
- Actual: `/login?next=…&reason=expired`, "Oturumunuzun süresi doldu…". The password was changed.
- Cause (read in the code): `changePassword` in `frontend/src/lib/api/shell-extra.ts` signs in again with `POST /auth/login`, which answers with a second-step challenge (200), and treats that as signed in.
- Evidence: `aca2-after-change-expired-tablet.png`, `aca2-profile-change-after-tablet.png`

### FL-R12-ACA-002 (major) First passkey: the recovery-codes dialog opens but the keyboard stays on the page behind it
- Steps: account without 2FA, `/profile` → "Geçiş anahtarı ekle". Done twice (both stacks).
- Expected: focus inside the modal "Kurtarma kodlarınızı kaydedin" and kept there.
- Actual: focus is on the passkey name field behind the dialog (off screen); typing changes the name; Tab walks the page; 86 to 88 Tab presses to reach the dialog. The codes are shown only once.
- Evidence: `passkey-first-focus.png`, `passkey-first-focus-repeat.png`. File hint: `components/profile/security/passkeys-list.tsx`

### FL-R12-ACA-003 (major) "Bölüm takvimi" offers every department but gives a dead link for the ones you may not export
- Steps: `/my-bookings` → "Takvime eşitle" → create links → "Bölüm seçin" → "Fizyoterapi" → open the web link. Seen on both stacks (Psikoloji answers 200).
- Expected: only departments the person may export, or a sentence saying why not.
- Actual: all 146 departments are listed, copy buttons are active, the link answers 404 "Takvim akışı bulunamadı."
- Evidence: `dept-feed-404.png`. File hint: `components/bookings/calendar-sync.tsx` (compare `calendar_classes.department_allowed`)

### FL-R12-ACA-004 (minor) Focus drops to `<body>` after ending a session and after turning 2FA off
- Steps: (a) `/profile` with two sessions → "Oturumu kapat"; (b) "Yönet" → "Kapat" → code → confirm. Each done twice.
- Expected: focus on the next row or "Diğer cihazlardan çıkış yap"; after (b) on "Aç".
- Actual: `<body>` both times. The session also ends without a confirm.
- Evidence: `aca5-end-phone.png`, `2fa-off-focus.png`

### FL-R12-ACA-005 (minor, ux) The forced password change page has no way to sign out
- Steps: forced change pending → `/login/change-password`; `/login` and Back lead back to it.
- Expected: a "Çıkış yap" action (shared computer, wrong account).
- Actual: only the form, language and theme.
- Evidence: `aca2-change-tablet.png`

## State left behind
A. T.: password back to the seed value, 2FA off, no passkeys, no remembered devices (10 unused recovery codes remain after removing the last passkey; no factor uses them). Calendar-sync consent given and one private link created on each stack; extra sessions remain in the list. The feed probe ran into the calendar rate limit (429) for a few minutes on the shared stack. Calendar sync on :3812 was switched off by someone else during the run.

```jsonl
{"case":"R12-ACA-1","result":"PASS","severity":"-","viewport":"tablet","title":"2FA login: wrong code, recovery once, remember device","hint":"","sha":"742fdf90"}
{"case":"R12-ACA-2","result":"FAIL","severity":"major","viewport":"tablet","title":"Password change with 2FA ends in session expired","hint":"FL-R12-ACA-001","sha":"742fdf90"}
{"case":"R12-ACA-3","result":"PASS","severity":"-","viewport":"desktop+tablet+phone","title":"Reduced motion: hero still, sheets open","hint":"","sha":"742fdf90"}
{"case":"R12-ACA-4","result":"PASS","severity":"-","viewport":"tablet","title":"SSO guards hold","hint":"real ticket reuse not run","sha":"742fdf90"}
{"case":"R12-ACA-5","result":"PASS","severity":"minor","viewport":"phone+tablet","title":"Other session ended; focus drops","hint":"FL-R12-ACA-004","sha":"742fdf90"}
{"case":"R12-ACA-1","issue":228,"result":"PASS","note":"one event per lecture, same UID in room and department feed"}
{"case":"R12-ACA-1","issue":229,"result":"PASS","note":"full sentence with the reason"}
{"case":"R12-ACA-1","issue":230,"result":"PASS","note":"next, previous, add button"}
{"case":"R12-ACA-1","issue":231,"result":"PASS","note":"both policy sentences right"}
{"case":"R12-ACA-extra","result":"FAIL","severity":"major","viewport":"tablet","title":"Focus stays behind recovery-codes modal","hint":"FL-R12-ACA-002","sha":"742fdf90"}
{"case":"R12-ACA-extra","result":"FAIL","severity":"major","viewport":"tablet","title":"Department calendar link 404","hint":"FL-R12-ACA-003","sha":"742fdf90"}
{"case":"R12-ACA-extra","result":"FAIL","severity":"minor","viewport":"tablet","title":"No sign out on forced change page","hint":"FL-R12-ACA-005","sha":"742fdf90"}
```
