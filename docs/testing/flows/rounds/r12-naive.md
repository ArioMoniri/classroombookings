# Round 12 · naive user (staff account) · sign-in, password, expiry, language · TR · keyboard only · 2026-12-30

Stack: web :3812, API :8812, TTL stack web :4012 (2 min tokens), snapshot 742fdf90 (shared with the admin and academician testers) · uptime at start load 10.60 9.95 11.26, near the end 12.61 13.12 13.99 (4 cores)
Chromium 1243 headless, `tr-TR`, Europe/Istanbul. Touch contexts read coarse true, hoverNone true, maxTouchPoints 1, control height 44px.
Evidence root: `E=/tmp/claude-0/s/763982244560/scratchpad/round-12/naive` (shots in `E/shots`, scripts in `E/scripts`).
Cases ran with the keyboard only. Re-tests also used pointer clicks.
Test data: the staff password was changed twice (profile, reset code) and set back each time; the seed password signs in at the end. The profile language went to EN and back to `tr`. Calendar consent was given and then withdrawn, which removes the links made here. Each change is noted in `handover.jsonl`.
Not run: phone and desktop passes of USR-3, -4 and -5 beyond the one viewport in the table.

## Cases

| Case | Viewport | Result | Keys/steps | Focus after main action | Note |
|---|---|---|---|---|---|
| R12-USR-1 sign-in errors | tablet, phone, desktop | PASS | type, Enter | first empty field; then the error box | Field errors, one generic sentence, "Caps Lock açık". No target under 44 px, no sideways scroll. Long frames while typing: 2 of about 55 ms (tablet) |
| R12-USR-2 login, logout | tablet, phone | PASS | logout: account menu, arrows, Enter | page body on `/login` | Lands on `/reserve` (the case text says `/bookings`; `/reserve` is the built home). "Çıkış yaptınız.", old token 401, Back stays on login |
| R12-USR-3 password change | tablet | PASS | 1 button, 3 fields, Enter | repeat field | Short, mismatch and wrong current password refused; toast "Parola değiştirildi"; the other session lands on login with the expiry sentence. The "too short" bubble is the browser's own and follows the browser language |
| R12-USR-4 expiry | tablet (TTL) | FAIL | – | page body on `/login` | One sentence, no toasts, back to the same page. The page redirects by itself after about 2 min, and typed text is lost (NAI-003) |
| R12-USR-5 forgot password | phone | FAIL | 5 to reset | page body after "Kod gönder" and "Kodum var" | Code arrives, resets once, signs in. Wrong-code message is wrong (NAI-002, NAI-005) |
| R12-USR-6 language | desktop | FAIL | select, Kaydet | Kaydet | `lang` follows. One Turkish line in EN (NAI-001), tab title lags (NAI-006) |
| R12-USR-7 390 px with keyboard | phone 390x508, 390x440 | PASS | – | password | Submit stays visible (bottom 346 of 508, 312 of 440). Keyboard simulated by a shorter viewport |

## Re-tests

| Issue | Result | Note |
|---|---|---|
| #213 link list on Profile | PASS | Listed; "Bağlantıyı yenile" and "Kaldır" work |
| #214 next term | PASS | `/reserve` opens 1 Feb 2027; totals read "Bahar 2027" |
| #215 session label | PASS | "Chrome · Linux", "Bu cihaz" |
| #216 focus after consent step | FAIL | After consent and after a create without consent: on the new link (ok). After "Şimdi değil": `<body>` (NAI-004) |
| #217 reset cancel | PASS | Vazgeç, × and Escape keep "Gelişmiş" open with focus on the button |
| #218 card titles | PASS | "Derslik takvimi", "Bölüm takvimi"; full titles in EN too |
| #219 toast over tab bar | PASS | 768 px: toast ends at 948, tab bar starts at 960 (consent and reset) |

## Findings (each seen at least twice)

### FL-R12-NAI-001 (major) In English, the "no term covers this day" line is Turkish
- Repro: Profile → Language English → Save → Bookings (`/bookings`), on a day between terms (30.12.2026).
- Expected: "No term covers 30.12.2026."
- Actual: "30.12.2026 hiçbir dönemin içinde değil." above the English buttons "Back to 25 December" and "Go to Bahar 2027". The API answer carries both `message_tr` and `message_en`.
- Hint: `components/bookings/booking-errors.ts` guesses the language with `translate("tr", ...)`; `grid-refused.tsx` passes no `locale`. Probably the TR catalogue is not loaded on an EN page (not verified).
- Evidence: `E/shots/u6r-EN-bookings.png`, `E/shots/u6-EN-bookings-desktop.png`

### FL-R12-NAI-002 (major) A mistyped reset code says the link expired and sends the user to an administrator
- Repro: `/reset-password` → request a code → "Kodum var" → type a wrong code (also a short one, or a used one) and a new password → Enter.
- Expected: "The code is wrong or expired; check it or ask for a new one".
- Actual: "Bu bağlantının süresi dolmuş ya da daha önce kullanılmış. Yöneticinizden yeni bir bağlantı isteyin ya da "Parolamı unuttum" adımını kullanın." The user typed a code, not a link, and needs no administrator: "Kod istiyorum" is on the same card.
- Evidence: `E/shots/u5-wrongcode-phone.png`

### FL-R12-NAI-003 (major) Session expiry throws away what was typed, without a warning
- Repro (TTL stack): sign in → `/profile` → type `1234` in "Dahili telefon" → wait about 2 minutes. Also `/reserve`: type in the "Ne istediğinizi yazın" box and wait.
- Expected: the text survives the new sign-in, or a warning comes first (F-12 S08).
- Actual: the page goes to `/login` by itself (no key pressed). After signing in the same page opens and the field is empty.
- Evidence: `E/shots/u4r-before-profile.png`, `E/shots/u4r-after-profile.png`, `E/shots/u4r-relogin-profile.png`

### FL-R12-NAI-004 (minor) "Şimdi değil" in the calendar consent step drops the focus (#216 not done)
- Repro: no calendar consent → `/my-bookings` → "Özel bağlantılarımı oluştur" (Enter) → Tab to "Şimdi değil" → Enter.
- Expected: focus back on "Özel bağlantılarımı oluştur".
- Actual: focus on `<body>`. Seen in TR twice and in EN once.
- Evidence: `E/shots/r216-decline-tr.png`, `E/shots/r216-decline-en.png`

### FL-R12-NAI-005 (minor) The reset-password steps drop the focus
- Repro: `/reset-password` → type the e-mail → Enter; then Tab to "Kodum var" → Enter.
- Expected: focus on the answer, then on the code field.
- Actual: `<body>` both times. The next Tab after "Kodum var" does reach the code field; the answer has `role="status"`.
- Evidence: `E/shots/u5-sent-phone.png`, `E/shots/u5-havecode-phone.png`

### FL-R12-NAI-006 (minor) After saving a new language the browser tab title stays in the old one
- Repro: `/profile` → Language → Kaydet. The page turns to the new language.
- Expected: title follows ("Profil · SmartSched" in TR).
- Actual: `lang="tr"` with title "Profile · SmartSched" (and the reverse going to EN) until the next navigation.
- Evidence: `E/shots/u6r-switched-TR.png`

## Friction (not filed as bugs)
- Profile has a floating "Kaydet" that does not save the password form beside it; the password form has its own button.
- On `/reserve` in EN the two room features read "Bilgisayar laboratuvarı" and "Tıp Fakültesi dersliği" (they look like stored data, not interface text).

```jsonl
{"case":"R12-USR-1","result":"PASS","severity":null,"viewport":"tablet,phone,desktop","title":"sign-in errors and Caps Lock","hint":""}
{"case":"R12-USR-2","result":"PASS","severity":null,"viewport":"tablet,phone","title":"login, landing, logout","hint":""}
{"case":"R12-USR-3","result":"PASS","severity":null,"viewport":"tablet","title":"password change","hint":""}
{"case":"R12-USR-4","result":"FAIL","severity":"major","viewport":"tablet","title":"typed text lost on expiry","hint":"session expiry redirect"}
{"case":"R12-USR-5","result":"FAIL","severity":"major","viewport":"phone","title":"wrong reset code message; focus lost","hint":"reset-password"}
{"case":"R12-USR-6","result":"FAIL","severity":"major","viewport":"desktop","title":"Turkish calendar refusal in EN; stale tab title","hint":"booking-errors.ts"}
{"case":"R12-USR-7","result":"PASS","severity":null,"viewport":"phone","title":"login with keyboard open","hint":""}
{"case":"RETEST","issue":213,"result":"PASS","note":"list, renew, remove work"}
{"case":"RETEST","issue":214,"result":"PASS","note":"next term opens"}
{"case":"RETEST","issue":215,"result":"PASS","note":"browser label shown"}
{"case":"RETEST","issue":216,"result":"FAIL","note":"decline in consent step leaves focus on body"}
{"case":"RETEST","issue":217,"result":"PASS","note":"section stays open, focus on button"}
{"case":"RETEST","issue":218,"result":"PASS","note":"full titles TR and EN"}
{"case":"RETEST","issue":219,"result":"PASS","note":"toast above tab bar at 768"}
```
