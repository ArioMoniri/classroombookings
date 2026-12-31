# R20 · academician · 2026-12-31 (release candidate sweep)

Snapshot: 632d3ce1 · web http://localhost:3865, API :8865 (shared stack) · `uptime` start load 4.20, 3.37, 3.65; 9.03 at the mid-point; 5.52 near the end.
Account: A. T. (`akademisyen.test`), English interface (switched once on /settings), light theme, `approval_mode=all` (not changed). Desktop 1440×900 (mouse), phone 390×844 and tablet 768×1024 (touch).
Case 5 used a temporary teacher "T. T." (created, then disabled), so the shared academician account never asked the other testers for a second factor.
Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-20/academician/` (not committed).

## Cases

| Case | Viewports | Result | Taps/clicks | Focus after the main action | Note |
|---|---|---|---|---|---|
| R20-ACA-1 Taleplerim self-view | D, T, P | PASS | wish: 5; withdraw: 2 | sent: summary card; withdrawn: "My preferences" heading | 4 rows = admin oracle; other people's history 403; only own audit rows; no coordinator controls |
| R20-ACA-2 /my-classes | D, T, P | PASS | 2 to 14 Dec | stays on "Previous week" | Week survives reload and deep link. "Unplaced" list not observable: all 4 classes of this account are placed |
| R20-ACA-3 feeds | D, P (sheet also T) | PASS | download: 5 | "File downloaded" heading | Own-classes .ics: 48 events, Europe/Istanbul; A 308 feed 394, department feed 878; no honorifics, ORGANIZER or ATTENDEE; revoked link 404. See 001, 002 |
| R20-ACA-4 timetable + export | D, T, P | PASS | 1 | /timetable → home: `<body>` (004) | No-access page, no planner controls, no toast; /generate refused; run and class exports 403 |
| R20-ACA-5 2FA + passkey | P, D | BLOCKED | – | recovery codes heading; off: "Turn on" | 2FA passes; passkey add / rename / remove are not offered by the UI on this stack |
| R20-ACA-6 EN sweep | D, P | PASS | – | – | Own screens, bell and mails in English. Turkish only in data (term and course names, block names, the department's request words) and the "Türkçe" option |
| R20-ACA-7 §0.5 re-check | D, T, P | PASS | two-period request: 4; withdraw: 3 | the withdrawn row | See below |

## Case 5 detail

| Step | Result | Seen |
|---|---|---|
| Enrol (phone) | PASS | wrong code: "That code isn't right. Enter the current code from your app."; right code: 10 recovery codes |
| Sign in | PASS | wrong code refused; recovery code signs in; the same code a second time is refused |
| Remember this device | PASS | sign out, sign in: no second step |
| Passkey add / rename / remove in the UI | BLOCKED | Profile: "Passkeys need the panel's public https address." (no panel address on this stack) |
| Passkey sign-in (virtual authenticator) | PASS, API enrolment | The server accepted the localhost origin at register; "Use another method" → "Use a passkey" signed in; removal by API 204 |
| Turn 2FA off (phone) | PASS | asks a code first; card reads "Off" |

## §0.5 re-check

| Id | Verdict | Evidence |
|---|---|---|
| T-R1-13 | verified | A 109 P15–P16 is one row "Wed 10 Feb · P15–P16" on /my-bookings and /moderation/me, one "Withdraw all 2 periods", one mail. Approver drawer and conflict rows not checked (admin side) |
| PER-F02 | verified | /moderation/me lists room requests first, course requests under "My course planning requests" |
| PER-F09 | verified | /my-classes shows the week with day, time, room |
| CAL-12 | absent, as expected | no publish was made; not checked in a digest |

## Phone and tablet readings

touchState `coarse: true`, `--control-h-md: 44px`. M-01, M-02, M-03 clean (first screenful and open sheet) on /moderation/me, the history, the wish sheet, /my-classes, the calendar sheet, /my-bookings, /bookings, the booking sheet, /find-room, /rooms, /profile, /settings, /login/verify, /timetable (refusal page). M-04: verification code input is numeric, one-time-code, 56 px; sheets open from the bottom and close.
One assertion note, not filed: on /reserve at 390 the "Show all (53)" ghost button's transparent box starts at x = −3.25 (no scroll, nothing visibly clipped; `qr-showall.png`). Scrolled positions and M-05 were not run.

## Issues

### FL-R20-ACA-001 (minor) Calendar surfaces disagree when the panel address is not set
- Repro: /my-classes, "Add to calendar", "My classes": "A subscription link needs the panel address, which your administrator has not set yet." Then /my-bookings, "Sync to calendar", create or reset the private link.
- Expected: the same answer on both.
- Actual: /my-bookings hands out `http://localhost:3865/...` links with "Add to Google Calendar" and "Add to Outlook", which those services cannot reach.
- Hint: the legacy sync section does not look at the public address the new sheet checks.
- Evidence: `aca3-sync-desktop.png`; script output of `c10.js`.

### FL-R20-ACA-002 (minor, ux) The download's done screen points at options that do not exist
- Repro: same sheet, "Download as a file", "Approve and download".
- Actual: "To stay up to date, use the link or the account option." Step 2 had just offered neither.
- Evidence: script output of `c3.js`, `aca3-done-phone.png`.

### FL-R20-ACA-003 (minor) An enrolled passkey cannot be seen or removed while passkeys are unavailable
- Repro: with no panel address, enrol by API (localhost), open /profile.
- Expected: the enrolled passkey is listed with "Remove".
- Actual: only "Passkeys need the panel's public https address"; the passkey still signs in.
- Not verified: whether an admin clearing the address after users enrolled gives the same state.
- Evidence: `aca5-passkey-listed.png`

### FL-R20-ACA-004 (minor, ux) Focus is on the page body after two in-page navigations
- "My history" on /moderation/me, and "Go to your home page" on the /timetable refusal.

## Also seen
- The calendar consent links to a privacy notice that reads "Your institution has not published a privacy notice yet" (stack setting).

## Shared-stack side effects
- Academician: language back to TR; one calendar-sync consent and one private calendar link left; three room requests (B 201 and B 207 9 Feb, A 109 10 Feb 2027) sent and withdrawn; one wish sent and withdrawn twice.
- Disabled user "T. T." (`r20aca.tmp@smartsched.local`) left behind.
- No hand-over case in this block.

```jsonl
{"case":"R20-ACA-1","result":"PASS","severity":null,"viewport":"desktop,tablet,phone","title":"Taleplerim self-view","hint":""}
{"case":"R20-ACA-2","result":"PASS","severity":null,"viewport":"desktop,tablet,phone","title":"My classes week view","hint":"unplaced list not observable"}
{"case":"R20-ACA-3","result":"PASS","severity":"minor","viewport":"desktop,phone","title":"Room, department and own-classes feeds","hint":"FL-R20-ACA-001/002"}
{"case":"R20-ACA-4","result":"PASS","severity":"minor","viewport":"desktop,tablet,phone","title":"No planner controls, export","hint":"FL-R20-ACA-004"}
{"case":"R20-ACA-5","result":"BLOCKED","severity":"minor","viewport":"phone,desktop","title":"2FA passes, passkey UI unavailable without panel address","hint":"FL-R20-ACA-003"}
{"case":"R20-ACA-6","result":"PASS","severity":null,"viewport":"desktop,phone","title":"English sweep","hint":""}
{"case":"R20-ACA-7","result":"PASS","severity":null,"viewport":"desktop,tablet,phone","title":"Known-open re-check","hint":""}
```
