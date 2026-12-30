# R17 admin persona: adversarial input, double submit, permission limits (TR)

Stack: http://127.0.0.1:3853 and API 8853, snapshot 9a693cb7, shared. Date of the stack: 2026-12-30. Light theme, Turkish.
Uptime at start: 13:54 h, load 10.6/12.2/11.9. The machine restarted mid-round; after it, load 0.2.
Desktop 1440x900; phone 390x844 touch (`coarse true, hoverNone true, controlHmd 44px`). Evidence:
`/tmp/claude-0/s/763982244560/scratchpad/round-17/admin/` (`shots/`, scripts and request probes in `s/`).

## Re-test of fixed-pending-retest issues

| Issue | Result | Note |
|---|---|---|
| #283 | PASS | No panel address: invite answers `NO_LINK`, no mail leaves, dialog says so and links to the setting. With an address: resent mail carries the link. Copy button after submit not exercised. |
| #284 | PASS | Form lists types with room counts; "Bilgisayar laboratuvarı" stored as `PC`; unknown type 422 with the list (booking rules). Approval-rule refusal of an unknown type and the warning on an old rule not exercised. |
| #285 | PASS | Roles out of reach are disabled with permissions named in Turkish; server refusal is a Turkish sentence. |
| #286 | FAIL | Sample people are neutral. Test mail button opens this panel only when the panel address is set; with it empty (this stack's state) it still points to `smartsched.example`. |
| #287 | PASS | "Yerel · davet", found by the "Yerel" filter, local-account menu. |
| #288 | PASS | Z 999 created in group A Blok shows "A Blok" on `/rooms` and the room page. A room without a group and with a non-letter first character shows block "<" (see ADM-001). |
| #290 | PASS | Role group headings, icon names and the Telegram missing fields are Turkish. |
| #291 | PASS | Disable is a row action; no-password warning; starter catalogue and secret renewal confirm; approval-rules hint; templates read "Açık"; exam seats on the create sheet; LDAP card read by its own name. |
| #296 | PASS | Three other spellings of existing evening departments refused 409 by name (API); no doubled or "Bahar" department among 130. |

## Cases

| Step | Result | Actions | Viewport | Note |
|---|---|---|---|---|
| R17-ADM-1 | FAIL | 4 fields + 1 | desktop, phone | `<b>Z 998</b>` accepted. Escaped as text. Name field stops at 64 silently; API takes 600. M-01 pass, primary button y=732..776, 44 px. |
| R17-ADM-2 | PASS | API | - | `limited` role (users only): PUT admin role 403, own role 403, self to Administrator 403; admin permissions unchanged. |
| R17-ADM-3 | FAIL | API | - | Soft `capacity` with `""`, `[]`, `" "` 422 for planner. `room_forbid`, `room_preference`, `day_window` with `{}` or `{"match":""}` saved 201 (disabled, then deleted). UI path not exercised. |
| R17-ADM-4 | FAIL | 3 (generate), 2 (publish) | desktop; phone looked at | Double press on generate: one POST, one run (#8). Double press on the publish confirm: two `POST /runs/{id}/activate` 200 and two `run.activate` audit rows, seen on runs 8 and 2. Phone: publish and confirm buttons 44 px at y=712 and 732 (single tap only). |
| R17-ADM-5 | PASS | 3 | desktop; phone form only | 169.254.169.254, localhost, 127.0.0.1, `[::1]`, 10.0.0.1, decimal IP and `file:` refused with a Turkish sentence. |
| R17-ADM-6 | PASS | 3 | desktop, phone | Refused (host not on the allow list), no dry run. Password not in the message or the audit log. The DSN field shows it in clear text while typed (ADM-004). Server logs not inspected. |
| R17-ADM-7 | PASS | 2 | desktop; phone screen only | Raw seed workbook refused on `/onboarding` (422) and `/import` with a Turkish KVKK sentence. |
| R17-ADM-8 | PASS | 2 | desktop, phone | "Kayıt no" with `' OR 1=1 --`: "Bu filtrelere uyan değişiklik yok.", no error. The same text in the date field is ignored (red border, full list, no sentence). |

Phone M-01 passed on every screen measured (create room, webhook form, import, onboarding, audit, generate, run).
M-02: only the skip link and visually hidden inputs under 44 px, plus one 20x20 checkbox on the webhook form (hit area not measured) and a 17 px high "last successful run" link on generate.
M-03: hidden file and checkbox inputs only counted under 16 px, not confirmed otherwise. Focus targets after the main action were not recorded.
English or internal names in TR: webhook event codes (`booking.created`), "Administrator" as the seeded user's name.

## Findings

### FL-R17-ADM-001 (major) Room code and name are not validated by the server
Repro: `/admin/rooms` > Yeni derslik, code `<b>Z 998</b>`, Oluştur. Or `POST /rooms` with a 600-character code or name.
Expected: the code follows a pattern ("Blok harfi ve numara") and both are length-limited.
Actual: 201. Stored as `<B>Z998</B>`; `/rooms` then shows a block chip "< Blok". `A<İ>1</İ>`, `A'OR1=1` and a 600-character code are accepted. Markup is rendered as text (no injection).
Hint: `api/v1/rooms.py` create schema. Evidence: `shots/ADM-1-code-desktop.png`, `s/p10.py`.

### FL-R17-ADM-002 (major) Double press on publish activates the run twice
Repro: `/runs/8` > Yayınla > double press the confirm button.
Expected: one publish, button busy.
Actual: two requests, both 200, two audit rows. Both pass the `if run.is_active` check before either commits.
Hint: publish dialog pending lock; row lock in `api/v1/runs.py` `activate_run`. Evidence: `s/u20.mjs`, `shots/ADM-4-publish.png`.

### FL-R17-ADM-003 (minor) Rules with an empty selector are saved
Repro: `POST /constraints` `{"kind":"room_forbid","params":{"match":""},"term_id":4}`.
Expected: 422 (case R17-ADM-3). Actual: 201. The waiver guard (M-47) itself holds.
Hint: `services/constraint_guard.py`. Evidence: `s/p16.py`.

### FL-R17-ADM-004 (minor, ux) Secrets and bad filter input
The CRBS DSN field shows the password in clear. An impossible date in the audit filter gives a red border and the unfiltered list, without a sentence.
Evidence: `shots/ADM-6-desktop.png`, `shots/ADM-8-desktop.png`.

### FL-R17-ADM-005 (minor, ux) Phone room list wraps room codes
`/admin/rooms` > Derslikler at 390 px: "A 301" breaks into two lines and "Grupsuz" is cut to "Grups...".
Evidence: `shots/ADM-1-list-phone.png`.

## State left on the shared stack
Run #8 (Bahar 2026, week 1) was generated; runs 8 and then 2 were published for Bahar 2026, which had no published run before. Run 2 is the published one now.
Test rooms, users, invites, rules and the webhook were removed; the panel address was set briefly and cleared.

```jsonl
{"issue":283,"result":"PASS","note":"no address: no mail, hint and link to setting; with address mail has link"}
{"issue":284,"result":"PASS","note":"types with counts, label stored as code, unknown type 422"}
{"issue":285,"result":"PASS","note":"unreachable roles disabled with reason; Turkish refusal"}
{"issue":286,"result":"FAIL","note":"test mail button points to smartsched.example while panel address is empty"}
{"issue":287,"result":"PASS","note":"Yerel davet label, filter and menu"}
{"issue":288,"result":"PASS","note":"A Blok on rooms list and room page"}
{"issue":290,"result":"PASS","note":"groups, icons, Telegram fields in Turkish"}
{"issue":291,"result":"PASS","note":"each listed point done"}
{"issue":296,"result":"PASS","note":"other spellings refused 409 (API)"}
{"case":"R17-ADM-1","result":"FAIL","severity":"major","viewport":"desktop,phone","title":"Room code and name not validated","hint":"api/v1/rooms.py"}
{"case":"R17-ADM-2","result":"PASS","severity":null,"viewport":"api","title":"Escalation refused","hint":""}
{"case":"R17-ADM-3","result":"FAIL","severity":"minor","viewport":"api","title":"Empty selector saved for room_forbid, room_preference, day_window","hint":"services/constraint_guard.py"}
{"case":"R17-ADM-4","result":"FAIL","severity":"major","viewport":"desktop","title":"Double press publishes twice","hint":"api/v1/runs.py activate_run"}
{"case":"R17-ADM-5","result":"PASS","severity":null,"viewport":"desktop","title":"Webhook SSRF refused","hint":""}
{"case":"R17-ADM-6","result":"PASS","severity":"minor","viewport":"desktop,phone","title":"DSN refused; password visible in input","hint":"import crbs form"}
{"case":"R17-ADM-7","result":"PASS","severity":null,"viewport":"desktop","title":"Raw seed workbook refused","hint":""}
{"case":"R17-ADM-8","result":"PASS","severity":"minor","viewport":"desktop,phone","title":"Audit filter injection gives empty list","hint":""}
```
