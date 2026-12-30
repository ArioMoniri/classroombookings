# R08 · naive user (staff) · dark theme · 2026-12-30

Snapshot: 03580411 (shared stack web :3780, API :8780) · load 7.1 at start, 12.0 at 20 min (4 cores) · Chromium 1243 (`/opt/pw-browsers/chromium`; 1194 is not on this host).
Dark = `colorScheme: "dark"` (the app follows the system; `html.dark` confirmed), not the Ayarlar > Görünüm switch.
Account: personel.test (P. T.). Terms seen by staff: 2027-GUZ (made by the admin tester this round), Bahar 2027, Güz 2026-27; today 30.12.2026 is in none.
Evidence root: `/tmp/claude-0/s/763982244560/scratchpad/round-8/naive/` (`shots/`, `scripts/`).

## Cases

| Case | Result | Viewport | Taps | Focus after main action | Note |
|---|---|---|---|---|---|
| R08-USR-1 | SKIP | tablet | - | - | The admin had switched sync on (11:24:19Z) before the first visit, so the "off" card was not seen |
| R08-USR-2 | PASS | tablet | 2 | `body` (FL-004) | Consent asked, link made, copy works, Google/Outlook/Apple shown; feed 200, own bookings only |
| R08-USR-3 | PASS | tablet | 3 | link field | Old token 404, new 200. Cancel in the confirm: FL-005 |
| R08-USR-4 | PASS | tablet | 0 | - | Pending TENTATIVE, approved CONFIRMED, withdrawn CANCELLED |
| R08-USR-5 | PASS | desktop + phone | 4 | dialog heading, then "Yönet" | Wrong code refused (enrol and login); 10 codes, download holds all 10; login asks the code; after the admin's reset the session ends and password login works (2FA off, policy optional) |
| R08-USR-6 | PASS | phone | 1 | "close the others" button | Second browser signed out, current stays. Labels wrong: FL-003 |
| R08-USR-7 | PASS | desktop + phone | 2 | bell panel | Unread dot and text readable in dark; "Tümünü okundu say" clears the count |

MOBILE readings (touch on, `--control-h-md` 44px): M-01 no sideways scroll and M-02 no target under 44 px on `/my-bookings` (tablet), reset confirm (tablet), `/profile` (phone), 2FA sheet (phone), `/login/verify` (phone); M-03 no input under 16 px. M-05 `sync-create` is 44 px high.
English words in TR mode: none seen.

## Re-test of fixed-pending-retest (staff-reachable screens)

PASS: #188 (deadline equals period start, API `+03:00`), #197 (summary 44 px), #199 (button names the first day of the term), #200 (`backdrop-filter: none`), #203 (back returns to the previous day), #204 (badge + one sentence; the extra card per phone screen was not measured), #145 (room week opens on A 105, 0 errors, 44 px), #128 (no pill floats over phone screens; desktop sidebar has the dismiss button; dismiss not pressed).
SKIP (staff has no such screen or data): #25 #71 #74 #97 #115 #142 #143 #189 #190 #191 #192 #193 #194 #195 #196 #198 #201 #202 #205. #115 and #195 need a wish; the staff account is not linked to an instructor.

## Issues (each seen at least twice)

### FL-R8-NAI-001 (major) Profile › Takvim always says the answer could not be read once a "My bookings" link exists
- Repro: staff, any viewport: `/my-bookings` → "Özel bağlantılarımı oluştur" → consent → open `/profile`.
- Expected: the link is listed with "Kaldır" / "Bağlantıyı yenile".
- Actual: "İşlem sunucuda tamamlandı ama yanıtı okunamadı. Sayfayı yenileyin." Reload does not help; the link cannot be seen or removed there.
- Hint: `GET /calendar/subscriptions` returns the old link with `scope_kind: null`; the `Subscription` schema behind `SubscriptionsOut` (`frontend/src/lib/api/calendar-export.ts`) rejects it.
- Evidence: `shots/profile-unreadable-{desktop,tablet,phone}.png`

### FL-R8-NAI-002 (major) Between terms, the landing page opens the furthest term, not the next one
- Repro: staff, desktop + phone, today 30.12.2026, after a term 2027-GUZ (Sep 2027) was created: sign in → `/reserve`.
- Expected: Bahar 2027 (starts 1 Feb), as Find room offers.
- Actual: days of 21 Sep 2027, "Sal 21 Eyl için saat kalmadı" and "Bu gün için gösterilecek saat kalmadı" for a day 9 months ahead; nothing can be booked without picking a date. "Bu dönem" on My bookings reads 0 for the same reason.
- Hint: `backend/app/api/v1/bookings.py` context: `current_term_id` falls back to `sessions[0]` (latest start); `services/terms.current_term` picks the next upcoming.
- Evidence: `shots/reserve-default-term-{desktop,phone}.png`

### FL-R8-NAI-003 (major) A browser sign-in is listed as "Betik ya da API istemcisi" (script or API client)
- Repro: sign in with any browser (tried Firefox UA twice in the UI, Firefox and iPhone Safari UA through the web address) → Profil → "Oturumlar ve cihazlar".
- Expected: "Firefox · Windows", as the new-device bell item says for the same sign-in.
- Actual: identical "script or API client" rows; a user cannot tell which to close and may think the account is being attacked. The same request sent straight to the API stores "Firefox, Windows". A session used for some minutes showed "Chrome · Linux".
- Hint: the User-Agent is lost between the web proxy / `api/auth/mfa/login` route and the session row (`services/sessions.session_device`).
- Evidence: `shots/sessions-firefox-shows-api-phone.png`, `shots/sessions-api-label-phone.png`

### FL-R8-NAI-004 (minor) "Rıza ver ve devam et" drops the focus to `<body>`
- Repro: `/my-bookings` → create links → agree (2 of 2). Expected: focus on the new link. Evidence: `shots/USR2-consent-tablet.png`

### FL-R8-NAI-005 (minor) Cancelling the link reset closes "Gelişmiş" and drops the focus
- Repro: return visit → "Gelişmiş" → "Özel bağlantıyı sıfırla" → "Vazgeç" (2 of 2, also with ×). Expected: focus back on the button. Actual: section folded shut, focus `<body>`. Evidence: `shots/USR3-after-cancel-tablet.png`

### FL-R8-NAI-006 (minor) Room and department feed cards are titled just "dersliği" and "bölümü"
- Repro: `/my-bookings` with a fresh link, nothing chosen. Expected: a full heading ("Derslik takvimi"). Actual: a lower-case suffix left over from "{ad} dersliği". Evidence: `shots/toast-over-tabbar-tablet.png` and the calendar section.

### FL-R8-NAI-007 (minor) On tablet the toast covers half of the bottom tab bar
- Repro: tablet 768, `/my-bookings` → agree to the consent, or reset the link (2 of 2). Expected: the toast sits above the bar. Actual: "Derslik", "Diğer" and "Ara" are hidden while it shows. Evidence: `shots/toast-over-tabbar-tablet.png`

## Friction (not bugs)
- One three-period request gives three "approved" notifications.
- The return visit hides the link ("only on the device that created it") and the only way on is under "Gelişmiş".
- The new-device bell text speaks of "düğme" (a button the bell item does not have) and runs its lines together.
- The department feed list is a plain select with some 180 entries, several near-duplicates.
- The 2FA sheet shows "SmartSched (SmartSched)".

## Test data
A 108: request 4 Feb P3-P5 approved by the admin (left in place); request 11 Feb P3-P5 withdrawn. Calendar consent withdrawn once and given again; one private link exists. 2FA is off again (admin reset).

```jsonl
{"case":"R08-USR-1","result":"SKIP","severity":null,"viewport":"tablet","title":"sync already on at first visit","hint":""}
{"case":"R08-USR-2","result":"PASS","severity":null,"viewport":"tablet","title":"link, consent, copy, feed","hint":""}
{"case":"R08-USR-3","result":"PASS","severity":null,"viewport":"tablet","title":"old 404 new 200","hint":""}
{"case":"R08-USR-4","result":"PASS","severity":null,"viewport":"tablet","title":"tentative, confirmed, cancelled","hint":""}
{"case":"R08-USR-5","result":"PASS","severity":null,"viewport":"desktop+phone","title":"2FA enrol, login, admin reset","hint":""}
{"case":"R08-USR-6","result":"PASS","severity":null,"viewport":"phone","title":"other session ended","hint":""}
{"case":"R08-USR-7","result":"PASS","severity":null,"viewport":"desktop+phone","title":"bell in dark","hint":""}
{"case":"FL-R8-NAI-001","result":"FAIL","severity":"major","viewport":"all","title":"profile calendar list unreadable with legacy link","hint":"calendar-export.ts Subscription scope_kind null"}
{"case":"FL-R8-NAI-002","result":"FAIL","severity":"major","viewport":"desktop+phone","title":"between terms the furthest term is the default","hint":"bookings.py current_term_id fallback"}
{"case":"FL-R8-NAI-003","result":"FAIL","severity":"major","viewport":"all","title":"browser sessions labelled script/API","hint":"user-agent to session label"}
{"case":"FL-R8-NAI-004","result":"FAIL","severity":"minor","viewport":"tablet","title":"focus lost after consent","hint":""}
{"case":"FL-R8-NAI-005","result":"FAIL","severity":"minor","viewport":"tablet","title":"reset cancel folds Advanced, focus lost","hint":""}
{"case":"FL-R8-NAI-006","result":"FAIL","severity":"minor","viewport":"all","title":"feed card headings are bare suffixes","hint":"messages wave1 sync headings"}
{"case":"FL-R8-NAI-007","result":"FAIL","severity":"minor","viewport":"tablet","title":"toast covers the tab bar","hint":"toaster offset at 768"}
{"issue":188,"result":"PASS","note":"deadline = period start"}
{"issue":197,"result":"PASS","note":"44 px"}
{"issue":199,"result":"PASS","note":"first day of term offered"}
{"issue":200,"result":"PASS","note":"backdrop-filter none"}
{"issue":203,"result":"PASS","note":"back = previous day"}
{"issue":204,"result":"PASS","note":"one sentence per card"}
{"issue":145,"result":"PASS","note":"week link opens room view"}
{"issue":128,"result":"PASS","note":"no floating pill on phone; desktop dismiss present, not pressed"}
```
