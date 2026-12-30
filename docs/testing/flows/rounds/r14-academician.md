# R14 · academician · persona round (reduced motion, 2.5 s API delay)

Snapshot: ff67dabe · web :3814 · API :8814 · 2026-12-30 · load 9.2 at start, 10.7 at end (4 cores) · Chromium 1243
Conditions: TR, light, `reducedMotion: reduce` plus Görünüm "Hareketi azalt"; desktop 1440x900 and phone 390x844 (touch).
Timing other than the added delay is not reported. Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-14/academician/shots/` (initials only).

## Steps

| Case | Viewport | Result | Note | Evidence |
|---|---|---|---|---|
| R14-ACA-1 | desktop, phone | PASS | NUT401 oral rows are not turned into an amphitheatre need; the teacher gets a 403 page on exam lists; "Sınav görevlerim" says "Yaklaşan etkinlik yok" | ACA1-*.png |
| R14-ACA-2 | desktop, phone | PASS | two presses, one POST; "Gönderiliyor…", aria-busy; focus on `wish-sent` | ACA2-*.png |
| R14-ACA-3 | phone | FAIL | skeleton shown, then CLS 0.222 (limit 0.1), twice; desktop 0.073 passes | ACA3-*.png |
| R14-ACA-4 | desktop, phone | FAIL | old week stays, but no busy state at all for 2.5 s | ACA4-mid-desktop.png |
| R14-ACA-5 | desktop | PASS | export .ics under delay: 48 VEVENT open and close, ends with END:VCALENDAR; phone not measured (API-level case) | ACA5-*.png |
| R14-ACA-6 | desktop, phone | PASS | "Sınav" switch uses exam capacity; A 105 (exam 25) is left out for 60 | ACA6-exam-*.png |
| R14-ACA-7 | desktop, phone | PASS | labels change once; EN stays after reload, no mixed state | ACA7-*.png |
| RT #221 | desktop, phone | PASS | A204 and building A, 23 and 24 Dec: "HEM 421", "HEM 333" only; no joint lecture in those days to check | 221-*.png |
| RT #226 | desktop, phone | PASS | all 8 request rows show "Kaydedildi: 30 Ara 2026", both wishes "Gönderildi: 30 Ara 2026" | 226-*.png |
| RT #115 | desktop (+ phone for priority, wish) | PASS | reject, snooze, accept and Geri al never drop focus; priority save, habit save, duplicate wish keep it | 115-*.png |

## Issues

### FL-R14-ACA-001 (major) Taleplerim jumps on the phone while it loads slowly
- Repro: phone 390x844, academician, delay every `/api/v1/**` call by 2.5 s, open `/moderation/me`, record `layout-shift` entries. Repeated in two fresh pages.
- Expected: skeleton, then rows, CLS <= 0.1 (M-15).
- Actual: CLS 0.222 both times. `moderation-skeleton` moves from y=125 to y=283 (0.146) when content appears above it; then `my-wishes` is drawn at y=709 and pushed out (0.053 + 0.022).
- Evidence: /tmp/claude-0/s/763982244560/scratchpad/round-14/academician/shots/ACA3-skeleton-phone.png, /tmp/claude-0/s/763982244560/scratchpad/round-14/academician/shots/ACA3-rows-phone.png
- Hint: `components/moderation/moderation-console.tsx` (`ConsoleSkeleton` inside `MyRequests`).

### FL-R14-ACA-002 (major) A week change in Derslerim shows nothing for as long as the request takes
- Repro: academician, `/my-classes?date=2026-11-11`, wait for the classes, add the 2.5 s delay, press "Sonraki hafta". Same on desktop and phone.
- Expected: the old week stays with a busy state until the new one arrives.
- Actual: the old week (9-15 Kasım) stays unchanged: no `aria-busy`, no spinner, no dimming, header unchanged at 200, 1200 and 2000 ms. The press looks ignored.
- Evidence: /tmp/claude-0/s/763982244560/scratchpad/round-14/academician/shots/ACA4-mid-desktop.png, /tmp/claude-0/s/763982244560/scratchpad/round-14/academician/shots/ACA4-mid-phone.png
- Hint: `components/my-classes/my-classes-view.tsx:56` uses `keepPreviousData` and never reads `isPlaceholderData` / `isFetching`.

### FL-R14-ACA-003 (minor) EN chosen under Tercihler > Genel is not saved to the account
- Repro: academician, `/settings`, press "EN", then open `/profile` and read `GET /auth/profile`. Run twice.
- Expected: one language for the account (the profile says it is used for SmartSched and e-mails).
- Actual: the screen is English, the profile field still says Türkçe and the API returns `language: "tr"`; only a cookie changes, so e-mails and other devices stay Turkish.
- Evidence: /tmp/claude-0/s/763982244560/scratchpad/round-14/academician/shots/ACA7-profile-mismatch-0.png
- Hint: `components/shell/locale-toggle.tsx` calls `setLocale` only.

## Friction (ux, minor)
- Habit editor on `/moderation/learning` opens with "Bu alışkanlık bir daha önerilmez" preselected: "Düzenle" then "Kaydet" switches the habit off.
- Exam search with 60 people returns 3 rooms; rooms without an exam capacity (29) or too small drop out without a word.

## Shared stack changes made and undone
- Two wishes withdrawn; ACU 314 priority override cleared (twice); three suggestion decisions undone; Sosyoloji building habit override cleared.
- Public view switched on for #221 and off again (a sign-off record with `enabled:false` remains).
- Not undone: `POST /learning/refresh` for terms 1 and 2 (there were no suggestions to test #115 with).

```jsonl
{"case": "R14-ACA-1", "result": "PASS", "severity": null, "viewport": "desktop+phone", "title": "exam duties: clear absence; A-09 holds", "hint": null}
{"case": "R14-ACA-2", "result": "PASS", "severity": null, "viewport": "desktop+phone", "title": "one wish on double press", "hint": null}
{"case": "R14-ACA-3", "result": "FAIL", "severity": "major", "viewport": "phone", "title": "/moderation/me CLS 0.222 under delay", "hint": "FL-R14-ACA-001"}
{"case": "R14-ACA-4", "result": "FAIL", "severity": "major", "viewport": "desktop+phone", "title": "no busy state on week switch", "hint": "FL-R14-ACA-002"}
{"case": "R14-ACA-5", "result": "PASS", "severity": null, "viewport": "desktop", "title": "ics complete", "hint": null}
{"case": "R14-ACA-6", "result": "PASS", "severity": null, "viewport": "desktop+phone", "title": "exam capacity used", "hint": null}
{"case": "R14-ACA-7", "result": "PASS", "severity": null, "viewport": "desktop+phone", "title": "labels change once", "hint": null}
{"case": "R14-ACA-7-note", "result": "FAIL", "severity": "minor", "viewport": "desktop", "title": "Tercihler language not saved to the account", "hint": "FL-R14-ACA-003"}
{"issue": 221, "result": "PASS", "note": "public page shows course codes only"}
{"issue": 226, "result": "PASS", "note": "history rows carry dates"}
{"issue": 115, "result": "PASS", "note": "focus kept after all five decisions"}
```
