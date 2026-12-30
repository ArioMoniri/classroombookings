# Round 10 · naive user (staff account) · helper guide mode, chat, welcome guide · EN · 2026-12-30

Stack: web :3800, API :8800, snapshot ecfab292 (shared with the admin and academician testers) · uptime at start load 10.68 7.11 6.34, at end 14.96 15.54 14.88 (4 cores)
TODAY 2026-12-30 · Chromium 1243 (`executablePath=/opt/pw-browsers/chromium`) · profile language `en`
Viewports: desktop 1440x900 and phone 390x844 touch. Phone touchState: coarse true, hoverNone true, maxTouchPoints 1, control height 44px.
M readings on the welcome sheet, tour card, checklist and helper sheet: no sideways scroll, no target under 44 px (`helper-status` is 24 px high with a 44 px hit area), guide input 16 px.
Evidence root: `E=/tmp/claude-0/s/763982244560/scratchpad/round-10/naive` (shots in `E/shots`, scripts in `E/scripts`).
Re-test duty: skipped (round brief). No AI key: chat is SKIP.
Test data: one request (A 206, 2027-02-01 P3) made through the helper, then withdrawn. One helper note saved, then deleted. AI consent granted, then withdrawn. The account language stays `en`.

## Cases

| Case | Viewport | Result | Clicks | Focus after main action | Note |
|---|---|---|---|---|---|
| R10-USR-1 welcome guide | desktop, phone | FAIL | sheet to tour end 5; Later 1 | page h1 after tour; `open-drawer` after Later on phone | Staff sheet, 4 tour steps and Later work. The profile row of the checklist cannot be done by the user (NAI-004). The filter and booking rows tick |
| R10-USR-2 helper guide mode | desktop, phone | PASS | 2 (account menu, Ask the helper) | `helper-guide-input` | `helper-trigger` opens the command palette, which also searches. No `ai_usage` rows for the account |
| R10-USR-3 "A 206 yarın P3" | desktop, phone | FAIL | 3 to the form, 6 to sent | room field | P3 is lost (NAI-001). "Tomorrow" has no term, so the date had to be changed |
| R10-USR-4 CSV drop | desktop | PASS | 1 drop | – | On the upper area: file card. On the search field: nothing happens (NAI-006). `/import` and `/onboarding`: "You do not have access to this page" |
| R10-USR-5 remember this | desktop, phone | PASS | 2 after consent | `helper-card-result` | No consent question in the helper; it only names the page (NAI-005). After consent: confirm card, note in `helper-memory` |
| R10-USR-6 chat | – | SKIP | – | – | No AI key. `/chat` and `/ai/chat` are 404 |
| R10-USR-7 `/ai/faculty` | desktop, phone | PASS | 0 | – | Refused, as are `/admin/ai`, `/import`, `/onboarding` |

## Findings (each seen twice)

### FL-R10-NAI-001 (major) The helper drops the period from "A 206 yarın P3"
- Repro: account menu (phone: More) → Ask the helper → type `A 206 yarın P3` (or `A 206 tomorrow P3`) → "Book a room: A 206 · tomorrow".
- Expected: room, date and period pre-filled.
- Actual: room and date are filled, "Start" is empty, and the shortcut label has no P3. "Continue" then says "Fill in the required fields". The user has to know that P3 is 10:10.
- Evidence: `E/shots/usr3-result1-desktop.png`, `E/shots/usr3-result1-phone.png`

### FL-R10-NAI-002 (major) "Cancel my booking" says there is nothing while a request is waiting
- Repro: send a request for A 206 through the helper (1 Feb 2027 10:10, it needs approval) → helper → type `cancel my booking` → "Cancel my booking".
- Expected: the waiting request with a way to withdraw it, or a link to My requests.
- Actual: "My bookings · 0 upcoming / You have no upcoming bookings." No link. The user thinks the request is gone or was never sent.
- Evidence: `E/shots/usr3-cancel-desktop.png`, `E/shots/usr3-cancel-phone.png`

### FL-R10-NAI-003 (major) The helper history says "Booked" for a request that is only waiting
- Repro: same request → close and reopen the helper → "Recent actions".
- Expected: "Requested: A 206 ..." while the approver has not decided.
- Actual: "Booked: A 206 · 01.02.2027 10:10 · Done". `/moderation/me` shows "Waiting" at the same time.
- Evidence: `E/shots/usr-recent-booked-desktop.png`, `E/shots/usr-recent-booked-phone.png`

### FL-R10-NAI-004 (major) "Complete your profile: Department and language" cannot be completed
- Repro: Getting started list → "Complete your profile".
- Expected: a department field on `/profile`, or a row that asks only for what the user can change.
- Actual: `/profile` has name, e-mail, phone and language, no department. The row stays open, so the list stays below 5 of 5 until an administrator sets a department.
- Hint: `services/welcome.py` marks `profile` done only when `user.department_id` is set.
- Evidence: `E/shots/usr1-row-profile-desktop.png`, `E/shots/usr1-row-profile-phone.png`

### FL-R10-NAI-005 (minor) The "remember this" refusal points to one page and links another
- Repro: without AI consent, helper → `remember this: I prefer A block` → the remember row.
- Expected: the consent question once, or a button to Profile › Privacy.
- Actual: "Notes need your AI consent under Profile › Privacy.", and the link below is "What the helper remembers / Profile › Helper". The note form on the profile does have "Open Profile › Privacy". The consent is named "AI assistant" although the helper says "AI off".
- Evidence: `E/shots/usr5-after-desktop.png`, `E/shots/usr5-after-phone.png`

### FL-R10-NAI-006 (minor) A file dropped on the lower half of the helper is ignored without a word
- Repro: helper in guide mode → drop a CSV on the search field (checked with a synthetic drop and with a CDP file drag).
- Expected: the file card, or a sentence that files are not accepted there.
- Actual: nothing happens. Only the upper area takes the file.
- Hint: `SheetDropZone` wraps only the log in `helper-sheet.tsx`.
- Evidence: `E/shots/usr4-real-helper-guide-input-desktop.png` (compare `usr4-real-helper-log-desktop.png`)

### FL-R10-NAI-007 (minor) Turkish words in the English interface
- Repro: `/reserve` → feature chips; open a waiting request → "Room".
- Actual: chips "Bilgisayar laboratuvarı", "Tıp Fakültesi dersliği"; room line "A Blok · 92 seats". These look like imported names with no English form.
- Evidence: `E/shots/usr1-tour1-desktop.png`, `E/shots/wd-open-desktop.png`

### FL-R10-NAI-008 (minor, ux) Tour step "My bookings" points at "More"
- Repro: phone → More → Restart the tour → Start tour → step 3.
- Actual: the card says "My bookings", the ring is on "More", and no words say it is inside.
- Evidence: `E/shots/usr1-tour3-phone.png`

### FL-R10-NAI-009 (minor, ux) Smaller confusions
- The helper writes dates as "31.12.2026" and "01.02.2027" in English; other screens write "1 Feb". `E/shots/usr3-card-desktop.png`
- The checklist row "Add your bookings to your calendar / From My bookings" opens Profile. `E/shots/usr1-row-calendar_bookings-desktop.png`

```jsonl
{"case":"R10-USR-1","result":"FAIL","severity":"major","viewport":"desktop+phone","title":"Profile checklist row cannot be completed: no department field","hint":"services/welcome.py profile fact"}
{"case":"R10-USR-2","result":"PASS","severity":null,"viewport":"desktop+phone","title":"Guide search works; no AI usage","hint":""}
{"case":"R10-USR-3","result":"FAIL","severity":"major","viewport":"desktop+phone","title":"Period P3 dropped from the booking shortcut","hint":"NAI-001; also NAI-002, NAI-003"}
{"case":"R10-USR-4","result":"PASS","severity":"minor","viewport":"desktop","title":"CSV drop gives a file card; lower area ignores it","hint":"NAI-006"}
{"case":"R10-USR-5","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"Note saved after consent; refusal links the wrong page","hint":"NAI-005"}
{"case":"R10-USR-6","result":"SKIP","severity":null,"viewport":"-","title":"Chat needs AI","hint":"no key"}
{"case":"R10-USR-7","result":"PASS","severity":null,"viewport":"desktop+phone","title":"/ai/faculty refused","hint":""}
```
