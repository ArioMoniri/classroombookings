# R08 · academician · round 8 (December loop) · 2026-12-30

Persona: ACA (`akademisyen.test@smartsched.local`, "A. T.", TEACHER). Cases: CASE-BANK-2026-12 §R08 · ACA (7) and the re-test duty. Variant: dark theme on every context, tablet on cases 1-4. Desktop 1440×900, phone 390×844, tablet 768×1024 (`touch.mjs`).
Snapshot `03580411` · shared stack web :3780 (opened as `localhost`), API :8780 · `uptime` 11:24 load 7.24 7.71 7.99, 11:55 load 4.90 4.99 7.47 (no timing gate judged) · TODAY 2026-12-30 · BT 2027-BAHAR.
Calendar sync was off at the start and switched on by ADM-1 at 11:24:19. Evidence (scratch): `/tmp/claude-0/s/763982244560/scratchpad/round-8/academician/`; screenshot paths below are relative to it.

## BLUF
Cases: **PASS 4 · FAIL 1 · BLOCKED 1 · SKIP 1**. Re-tests: **11 PASS, 0 FAIL, 2 SKIP**.
1. Profile › Takvim cannot read the link list once a private link exists from Rezervasyonlarım (FL-R8-ACA-001, major).
2. Outside every term, Hızlı rezervasyon opens on the latest term (autumn 2027) instead of the next one (FL-R8-ACA-002, major).
3. Room and department feeds list a joint lecture once per programme (FL-R8-ACA-003).

## Step table

| Step | Viewport | Result | Clicks / taps | Focus after main action | English in TR | Evidence / note | Issue |
|---|---|---|---|---|---|---|---|
| ACA-1 subscription links, revocation | tablet (+desktop, phone for reset) | FAIL | 1 create; reset 2 | create: `<body>`; reset: new URL field | – | `shots/ACA1-*.png`, `ACA2-links-tablet.png`. Old link 404, new 200 (3 viewports). Google / Outlook / Apple hrefs present. Derslerim offers only a `.ics` file (no public URL on this stack); file has 48 events, published Güz only | 001, 004 |
| ACA-2 A 204 + department feed | tablet | PASS | 2 selects | select | – | `curl/sync-url-room.ics`, `sync-url-department.ics`: 200, Europe/Istanbul, no ORGANIZER / ATTENDEE / names; department default "Bölüm seçin" | 003 |
| ACA-3 sync off → 404 | – | BLOCKED | – | – | – | ADM-2's off window (11:51:51-11:52:17) passed before this lane fetched; I did not switch the org setting myself | – |
| ACA-4 passkey | tablet | PASS (harness) | add 1, rename 3, remove 3 | rename: row menu; remove: `<body>` | – | `shots/ACA4-*.png`. Enrol, 10 recovery codes (first time), rename, sign out, sign in with the passkey as second step ("Son kullanım" updates), remove asks confirm. M-04 dialog 384 px, M-02 none | 004, 005 |
| ACA-5 notification prefs | desktop, phone | PASS | 1 per switch | the switch | – | `shots/ACA5-*.png`. Approve + reject after saving: no decision mail in the sink (>15 min), two bell items; bell item opens `/my-bookings?request=5` with focus on the row. M-01/02 phone PASS | – |
| ACA-6 publish digest mail | – | SKIP | – | – | – | no publish happened on this stack, so there is no digest mail in the sink | – |
| ACA-7 dark status chips | desktop, phone | PASS | 0 | – | – | `shots/ACA7-*.png`. Contrast Bekliyor 5.5, Reddedildi 6.6, Onaylandı 7.0; each has icon + word; 11 px. M-01/02/03 PASS | – |

ACA-4 harness note: without `PUBLIC_URL`, `GET /auth/mfa` says `passkeys_available: false` even on localhost, where the register calls work. The test forced only that flag in the browser. Passwordless first-factor sign-in is off by policy and was not tested.

## Re-test duty

| Issue | Viewport | Result | Note |
|---|---|---|---|
| #115 (academician part: duplicate wish) | desktop, phone | PASS | second identical wish is stopped by the preview, focus not on `<body>` |
| #145 room page week link | desktop, phone | PASS | "Dersliğin haftasını aç" opens the room view; 44 px on phone |
| #188 approval deadline | desktop, phone | PASS | P3 10:10 reads "son: Pzt 8 Şub 10:10"; API `+03:00` |
| #195 focus after withdraw | desktop, phone | PASS | focus on the "Tercihlerim" heading |
| #196 "Aç" on a class | desktop, phone | PASS | `/my-classes?date=2026-09-23`, 4 classes visible |
| #197 find-room disclosure | phone | PASS | 44 px |
| #199 date before the term | desktop, phone | PASS | offers "21 Eylül gününe git" (but see FL-R8-ACA-002 on which term) |
| #200 toast blur | desktop, phone | PASS | `backdrop-filter: none` |
| #203 back button on bookings | desktop, phone | PASS | returns to the previous date |
| #204 one approval sentence | desktop, phone | PASS | badge and one line |
| #205 export off said on Derslerim | desktop | PASS | visible without a click; phone and tablet NOT RUN (sync was already on) |
| #128 pill dismiss on phone | phone | SKIP | no checklist pill on the phone routes visited |
| #198 term heat percentages | – | SKIP | a teacher does not get the term strip |

Other fixed-pending-retest issues are on admin or planner screens and were not run.

## Issues

### FL-R8-ACA-001 (major) Profile › Takvim cannot show or remove calendar links after a private link was made on Rezervasyonlarım
- Step: ACA-1 · desktop, phone (also seen on tablet)
- Repro: `/my-bookings` → "Özel bağlantılarımı oluştur" → open `/profile`, section "Takvim"
- Expected: the list shows the link with a remove action
- Actual: "İşlem sunucuda tamamlandı ama yanıtı okunamadı. Sayfayı yenileyin." and no rows; reload does not help, so the link cannot be revoked from here. Deleting the link by API brings the list back
- Cause (read in code): `GET /calendar/subscriptions` returns `scope_kind: null` for the legacy link; `lib/api/calendar-export.ts` `Subscription.scope_kind` is `z.string()`
- Evidence: `shots/FL-cal-manage-error-desktop.png`, `-phone.png`

### FL-R8-ACA-002 (major) Outside every term, quick reserve opens on the latest term, not the next one
- Step: RT-199 · desktop, phone
- Precondition: today 2026-12-30; Bahar 2027 active (from 1 Feb); a later `2027-GUZ` exists, not active (created by ADM-4 this round)
- Repro: teacher → `/reserve`
- Expected: Bahar 2027
- Actual: day strip 21-27 Eyl 2027 and "Sal 21 Eyl için saat kalmadı; Çar 22 Eyl seçildi". `GET /bookings/context` gives `current_term_id` = 2027-GUZ
- Cause: `api/v1/bookings.py:273` falls back to `sessions[0]` (latest first) when no term holds today; `services/terms.py current_term` would pick the active or next term
- Evidence: `shots/FL-reserve-term-desktop.png`, `-phone.png`

### FL-R8-ACA-003 (minor) A joint lecture appears several times in room and department feeds
- Step: ACA-2
- Repro: `/my-bookings` → choose A 204 under "Abone olunacak derslik" → fetch the feed
- Expected: one event per lecture and time
- Actual: 568 confirmed events for 352 distinct start + title pairs; 132 pairs repeat (e.g. FIZ 111 on 5 Oct 09:20, one event per programme, differing only in "Bölüm:"). Fetched twice
- Evidence: `curl/sync-url-room.ics`, `curl/room13-repeat.txt`, `shots/ACA2-links-tablet.png`

### FL-R8-ACA-004 (minor) Focus drops to `<body>` after creating the private links and after removing a passkey
- Repro A (3 of 3 viewports, twice): `/my-bookings` → "Özel bağlantılarımı oluştur". Expected: the new URL field (as after reset)
- Repro B (3 of 3): `/profile` → passkey menu → remove → "Kaldır". Expected: "Geçiş anahtarı ekle" or the next row
- Evidence: `shots/ACA2-links-tablet.png`, `shots/ACA4-remove-confirm-second-tablet.png`, `scripts/a4.mjs`, `a8.mjs`

### FL-R8-ACA-005 (minor) Passkey removal warns of a forced set-up that does not happen
- Repro: TEACHER, 2FA policy "optional", one passkey, no authenticator app → remove it
- Expected: says that two-step sign-in will be off
- Actual: "Bu, son ikinci adım yönteminiz. Kaldırırsanız bir sonraki girişte yeniden kurmanız gerekir." The next sign-in asks for the password only
- File hint: `components/profile/security/passkeys-list.tsx:42` (`isLastFactor` ignores whether the policy requires 2FA for the role)
- Evidence: `shots/ACA4-remove-confirm-second-tablet.png`

## Friction and observations (`minor`, `ux`)
- Derslerim's sheet says subscription links need the administrator's panel address, while Rezervasyonlarım hands out subscription links.
- A teacher's notification matrix lists admin-only events (system warnings, integration errors, expiring secrets).
- Before the list in 001 failed, the same "yanıtı okunamadı" text reads as if a save went wrong, although nothing was saved.

## Data touched on the shared stack
Three A 204 requests on 8 Feb 2027 (ids 4-6: approved then cancelled, rejected, withdrawn); wishes sent and removed; calendar links made and removed (consent recorded); passkey added and removed (2FA off again); notification switches restored.

## jsonl
```jsonl
{"case":"R08-ACA-1","result":"FAIL","severity":"major","viewport":"tablet+desktop+phone","title":"Links reset works; Profile list unreadable","hint":"FL-R8-ACA-001","sha":"03580411"}
{"case":"R08-ACA-2","result":"PASS","severity":"minor","viewport":"tablet","title":"Feeds include classes, no names; joint lectures repeat","hint":"FL-R8-ACA-003","sha":"03580411"}
{"case":"R08-ACA-3","result":"BLOCKED","severity":"-","viewport":"-","title":"Off window of ADM-2 missed","hint":"","sha":"03580411"}
{"case":"R08-ACA-4","result":"PASS","severity":"minor","viewport":"tablet","title":"Passkey enrol, rename, sign-in, remove (status flag forced)","hint":"FL-R8-ACA-005","sha":"03580411"}
{"case":"R08-ACA-5","result":"PASS","severity":"-","viewport":"desktop+phone","title":"In-app only decisions send no mail","hint":"","sha":"03580411"}
{"case":"R08-ACA-6","result":"SKIP","severity":"-","viewport":"-","title":"No digest mail in the sink","hint":"","sha":"03580411"}
{"case":"R08-ACA-7","result":"PASS","severity":"-","viewport":"desktop+phone","title":"Dark status chips readable","hint":"","sha":"03580411"}
{"case":"RT-115","issue":115,"result":"PASS","sha":"03580411","title":"Duplicate wish keeps focus (academician part only)"}
{"case":"RT-145","issue":145,"result":"PASS","sha":"03580411","title":"Room week link"}
{"case":"RT-188","issue":188,"result":"PASS","sha":"03580411","title":"Deadline equals period start"}
{"case":"RT-195","issue":195,"result":"PASS","sha":"03580411","title":"Focus on heading after withdraw"}
{"case":"RT-196","issue":196,"result":"PASS","sha":"03580411","title":"Open shows the class"}
{"case":"RT-197","issue":197,"result":"PASS","sha":"03580411","title":"Disclosure 44 px"}
{"case":"RT-199","issue":199,"result":"PASS","sha":"03580411","title":"Offers first day"}
{"case":"RT-200","issue":200,"result":"PASS","sha":"03580411","title":"No toast blur"}
{"case":"RT-203","issue":203,"result":"PASS","sha":"03580411","title":"Back returns to the previous day"}
{"case":"RT-204","issue":204,"result":"PASS","sha":"03580411","title":"One approval line"}
{"case":"RT-205","issue":205,"result":"PASS","sha":"03580411","title":"Off reason visible (desktop only)"}
{"case":"RT-128","issue":128,"result":"SKIP","sha":"03580411","title":"No pill on phone routes"}
{"case":"RT-198","issue":198,"result":"SKIP","sha":"03580411","title":"No term strip for a teacher"}
```
