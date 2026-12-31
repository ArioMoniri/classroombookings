# R20 admin persona: release candidate sweep (EN, light, desktop + phone + tablet)

Stack: http://127.0.0.1:3865 and API 8865, snapshot 632d3ce1, shared with four other testers. Stack date 2026-12-31.
Uptime at start: 01:38 UTC, up 7:16, load 3.9 / 3.3 / 3.6 (up to 7.5 during the run).
Terms: BT `2027-BAHAR` (bookings), published board `2026-GUZ` run #7.
Account: an own ADMIN account "R. A." with language `en`, made for this run so that the shared admin's language could
not flip under other testers (deviation from the brief; deactivated at the end). `approval_mode=all`, not changed.
Desktop 1440x900 (mouse), phone 390x844 and tablet 768x1024 (touch, `coarse true`).
Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-20/admin/` (`shots/`, `curl/`, scripts in `s/`).

A case is PASS only when every acceptance line of its flow was seen to hold. A case with lines that were not exercised
is INCONCLUSIVE, also when nothing in it failed. Taps and clicks were not counted in this run.

## Cases

| Case | Result | Seen (expected = actual unless said) | Not exercised / failed |
|---|---|---|---|
| R20-ADM-1 F-02 + F-06 | INCONCLUSIVE | F-02: on-behalf booking; series preview per date, "5 dates booked, 1 skipped"; edit "This and later" = 5; cancel counts per scope (1 / 2 / 5); cancel 1 then 2; audit Undo restores; whole series; replace cancels the P. T. booking with reason and notification; planner series is PENDING and approved. F-06: accept gives one soft weight-5 constraint, undo deletes it, reject stays away after refresh, planner reset 403 | S06 partial approval, S12 (today outside every term), snooze, reset, erase; sheets not measured on touch. Focus after actions stayed on a control |
| R20-ADM-2 F-07 + F-08 | INCONCLUSIVE | Wizard steps 1-2 on tablet with listed errors; planning list upload, 1,525 meetings, 25 findings, diff preview "database did not change" in 12 s; commit button at y=890/1024 | Fresh stack BLOCKED (not allowed to start one); commit, generate, publish not run on the shared data |
| R20-ADM-3 F-09 + F-10 | FAIL | Week-3 run #8 (523 of 528, unplaced reasons readable), not published; Excel export of week 3; move on desktop and tablet, toast names day and time, Undo works, focus kept | Tablet `/timetable`: week scrubber under the tab bar (ADM-002). Publish not pressed |
| R20-ADM-4 F-11 + F-12 | INCONCLUSIVE | New user / group / rule dialogs on tablet: no small control, Esc returns focus to the opener; room Z 998 and a rule created and deleted, duplicate 409; planner creating an admin 403; wrong password and disabled account give the same message; `next=` to another site ignored; logout, Back and direct URL lead to login; forged SSO callback to `/login?error=failed` | S18 SSO round trip BLOCKED; password change, reset codes, KVKK and roles steps not run |
| R20-ADM-5 route matrix at 390 | FAIL | 58 routes: no sideways scroll, no 5xx, no page error; primary actions in the bottom 40 % on users, rooms, rules, roles, programs, generate, runs, invigilation, moderation, departments | M-02: `/profile` link 83x16, `/admin/authentication` file input 302x18 (ADM-004). M-05: `/admin/schedules` "Add" at y=2022. M-15 layout shift (ADM-003) |
| R20-ADM-6 sanity | PASS | heatmap, forecast, compare (mismatched pair refused with a clear reason), invigilation, advisor, integrations, ops, KVKK, faculty AI load | M-15 within 0.1 on these |
| R20-ADM-7 re-check | INCONCLUSIVE | F-MB-1 verified (`/admin` 0, `/dashboard` 0.04-0.06, integrations 0.02, invigilation 0); F-RF2-1 verified (Save y=710/844); T-R2-25 empty search verified ("No people match these filters"); PER-F07 verified (6 groups); PER-F05 verified (findings in English) | F-CH-1/2/4, F-WG-1, HB-23c, BME 102 move-together, AS-12/15 NOT RUN |
| R20-ADM-8 ops | PASS | Cards honest (Grafana, Prometheus, Loki "Off"); thrown browser error appeared as one group (then set Resolved); `/metrics` 200 `text/plain` on the API | No metrics link on the panel while observability is off; logs Fetch not pressed |

English sweep: one Turkish product string (ADM-001). Other Turkish text is data (names, course, programme, holiday,
role and schedule names) or the signed-out login page, which follows the organisation default `tr`.

## Findings

### FL-R20-ADM-001 (minor) Turkish greeting toast after sign-in for an English user
Repro, seen three times: signed out (login page in Turkish), sign in as a user whose profile language is `en`.
Expected: "Welcome, ...". Actual: toast "Hoş geldiniz, R." over the English dashboard and welcome sheet.
Hint: the login toast is built with the login page's locale (`messages/tr.json` "welcome"). Evidence: `shots/home.png`.

### FL-R20-ADM-002 (major) Tablet timetable: the week scrubber sits under the tab bar
Repro: 768x1024 touch, open `/runs/7`, then `/timetable` (Board).
Expected: the bottom week capsule clears the tab bar. Actual: the tab bar covers it; its "Next" is hit-tested to the
tab bar's Search button, the week strip is hidden. The arrows at the top still change the week.
Hint: bottom offset of `components/timetable/week-scrubber.tsx` / `calendar-view.tsx` at 768. Evidence: `shots/tt-tablet.png`.

### FL-R20-ADM-003 (major) Admin settings screens jump while loading
Repro: phone, fresh load. CLS (limit 0.1): `/settings?tab=ai` 0.81-0.90, `/admin/planning` 0.61-0.81, `/admin/schedules`
0.49, `/admin/ai` 0.49, `/admin/authentication` 0.43, `/rooms/1` 0.33, `/admin/email` 0.2 (learning and reserve 0.14).
Tablet: planning 0.61, authentication 0.54, AI 0.41. Cause seen: cards painted, then replaced when data arrives.
Hint: reserve height or keep one skeleton until all queries of the page settle. Evidence: `curl/sweep-phone.json`.

### FL-R20-ADM-004 (minor) Touch targets under 44 px
Tablet: column sort buttons on `/rooms` and `/runs` (16 px high); free cells on `/rooms/1` 36x28; date cells on
`/admin/sessions` 41x44 and "Paint the week" 28x44; timetable "+1 conflict" 88x20; wizard "Programme preview" 32 px.
Phone and tablet: "Go to Privacy" on `/profile`, bulk-invite file input on `/admin/authentication` (18 px).
Evidence: `curl/sweep-tablet.json`.

### FL-R20-ADM-005 (minor, ux) Singular counts read as plural
"1 processes", "1 new error groups", "1 groups seen in 24 h", "1 times" (`/admin/ops`), "1 files read" (`/onboarding`).
Hint: ICU plural in `messages/en.json`. Evidence: `shots/ops.png`.

### FL-R20-ADM-006 (minor) Operations charts: y-axis labels overlap
`/admin/ops` 1440: "1K 800 600 400 200" and "1.8K 1.5K 1.2K 900" are printed on top of each other. `shots/ops.png`.

### FL-R20-ADM-007 (minor, ux) Onboarding file table at 768
The Name column is so narrow that the file name is cut and the notes wrap one or two words a line, while Route is wide.
Evidence: `shots/f08-diff.png`.

### FL-R20-ADM-008 (minor, ux) The planning list proposes a new term "BAHAR"
With `2026-BAHAR` and `2027-BAHAR` present, the diff screen says "There is no term called BAHAR: writing creates a new
term". Expected: an existing Bahar term offered for choice, to avoid a duplicate term.

## State left on the shared stack
- Run #8 (Güz, week 3), not published. Onboarding job #1, not committed.
- Learning refresh on 2026-BAHAR (suggestions now exist; none left accepted, one reject restored). Not reversible.
- All test bookings cancelled; test rule and room deleted; users "R. A." and "T. M." deactivated.
- Error group #1 (the probe) set to Resolved. P. T. has a few notifications from the F-02 steps.
- Timetable move undone on both viewports.

```jsonl
{"case":"R20-ADM-1","result":"INCONCLUSIVE","severity":null,"viewport":"desktop","title":"F-02/F-06 lines seen hold; reset, erase, past period not run","hint":""}
{"case":"R20-ADM-2","result":"INCONCLUSIVE","severity":null,"viewport":"tablet","title":"wizard and intake partial; fresh stack blocked","hint":""}
{"case":"R20-ADM-3","result":"FAIL","severity":"major","viewport":"tablet","title":"week scrubber under the tab bar","hint":"components/timetable/week-scrubber.tsx"}
{"case":"R20-ADM-4","result":"INCONCLUSIVE","severity":null,"viewport":"tablet","title":"F-11/F-12 lines seen hold; S18 blocked, reset/KVKK not run","hint":""}
{"case":"R20-ADM-5","result":"FAIL","severity":"major","viewport":"phone","title":"layout shift on admin settings routes, a few small targets","hint":"skeletons on /settings?tab=ai, /admin/planning"}
{"case":"R20-ADM-6","result":"PASS","severity":null,"viewport":"phone","title":"analytics, exams, integrations load","hint":""}
{"case":"R20-ADM-7","result":"INCONCLUSIVE","severity":null,"viewport":"phone","title":"five items verified, rest not run","hint":""}
{"case":"R20-ADM-8","result":"PASS","severity":null,"viewport":"desktop","title":"ops panel honest, error grouped","hint":""}
```
