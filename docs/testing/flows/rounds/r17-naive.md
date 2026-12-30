# R17 · naive user (staff account "P. T.") · adversarial input, double submit, refusals by URL · TR

- Stack: web 127.0.0.1:3853, API 8853, snapshot `9a693cb7` (shared by three testers). Light theme, `approval_mode=all`. Run on 2026-12-30 (stack clock), load average 10 to 22 (no timing rows).
- Viewports: desktop 1440x900 and phone 390x844 touch (`touch.mjs`, coarse=true, hover=none, `--control-h-md` 44px at the M readings). Tablet not part of R17.
- Booking term: Bahar 2027. Rooms used: A 106, A 107, A 108 (and one admin booking for USR-5). Mail read from the SMTP sink.
- Evidence directory (outside the repo): `/tmp/claude-0/s/763982244560/scratchpad/round-17/naive/shots/`.

## Re-test of fixed-pending-retest issues

| Issue | Result | What was checked |
|---|---|---|
| #289 | PASS | 390 px, admin, Derslikler > Özellikler: feature list is rows with 44x44 edit/delete, no table, page 390/390. Only the sub-tab strip scrolls sideways (523 in 390), not the lists. `i289-phone.png` |
| #292 | PASS | Same page: breadcrumb links 47x44 and 116x44, header not visibly taller. Only this admin page measured. |
| #293 | PASS | Invite page, `POST /auth/change-password`, administrator set and create, CSV import and invite API all refuse repeated, sequential, common or personal passwords. Invite page shows the Turkish sentence. Reset link, forced change and first set-up were not exercised. |
| #294 | PASS | Turkish invite page: "Rol: Öğretim elemanı", one password form. `i294.png` |
| #295 | PASS | Teacher, Profil > Bildirimler > Diğer: no administrator events. Administrator's preferences still list `ops.alert` and `integration.error`. `i295.png` |
| #301 | PASS | English, `/bookings` on 30.12.2026: "No term covers 30.12.2026." Language set back to Turkish. `i301.png` |
| #308 | PASS | Microsoft sign-in off: invite sheet names no Microsoft anywhere. `i308.png` |

## Cases

| Case | Result | Desktop | Phone | Taps and focus, notes |
|---|---|---|---|---|
| R17-USR-1 note injection | PASS | PASS | PASS | Find room: date, Ara, Talep et, note, submit (5). `DROP TABLE bookings;--` and `<b>x</b><img onerror>` show as text in the approvals drawer and (first one, after approval) in Rezervasyonlarım; no script dialog. Booking mails do not carry the note at all. Focus after submit: result summary. |
| R17-USR-2 long note | PASS | PASS | PASS | Field stops at 255 with "N karakter kaldı"; 600 pasted characters are cut, the emoji stays whole. Wraps on the phone card and approvals sheet. M-01 390/390. API with 600 characters: 422. M-05 submit at y=788 of 844, 44 px; textarea 16 px; no dialog control under 44 px. |
| R17-USR-3 double submit | PASS | PASS | PASS | Find room "Ara" double click (desktop): 1 POST. Request sheet submit: 1 create each. Quick reserve "Talep et": 1 POST each. Withdraw confirm double tap (phone): 1 POST. Profile save: button shows "Kaydediliyor…", aria-busy, a second click while busy is ignored (a fast double click after an instant answer saves twice with the same value, harmless). Quick reserve focus: receipt title. |
| R17-USR-4 refusals by URL | FAIL (minor) | FAIL | FAIL | Six of seven pages show "Bu sayfaya erişiminiz yok"; `/moderation/learning` shows another screen (FL-R17-NAI-001). No data shown. API: `/users`, `/runs*`, `/learning/*`, `/analytics/forecast/*` answer 403 with permission names only. |
| R17-USR-5 tampered booking id | PASS | PASS | n/a (API) | As staff on an administrator's booking: PUT 403 "Bu rezervasyonu düzenleyemezsiniz.", cancel 403, unknown id 404. Booking unchanged. `?booking=<id>` in the address shows only own data. `GET` returns the note but no owner (the role has `view_other_notes`). |
| R17-USR-6 `{{7*7}}` name | PASS | PASS | PASS | `{{7*7}} <b>P.</b> T.` is literal in the sidebar, approvals list, bell and HTML mail (`&lt;b&gt;`). Name restored to "P. T.". |
| R17-USR-7 30 MB drop | SKIP | - | - | No drop zone or file input is offered to this account (no AI key; checked Özet palette, Talepler, Derslerim, Profil, Rezervasyonlarım, Hızlı rezervasyon). Server only: 60 MB gets 413 "Yüklenen dosya çok büyük." at once; 30 MB is under the fence and the helper upload route answers 404 here. |

English words seen in TR mode: none, apart from the account name "Administrator".

## Findings

### FL-R17-NAI-001 (minor) The learning page refuses a teacher with a different screen
- Repro: sign in as staff, open `/moderation/learning`.
- Expected: the same polite "Bu sayfaya erişiminiz yok" screen as `/generate`, `/runs/1` and the others.
- Actual: "Öğrenme belleğini yalnızca planlama yöneticileri yönetebilir. Öğrenilenleri sıfırlamak ya da silmek için…", which talks about resetting and deleting to someone who only opened an address.
- Hint: the page's own permission branch instead of the shared route guard. Evidence: `refuse-phone-moderation-learning.png`, `refuse-desktop-moderation-learning.png`.

### FL-R17-NAI-002 (minor, ux) I cannot read my own note while the request is waiting
- Repro: request a room with a note; Rezervasyonlarım > Taleplerim; open the request (phone or desktop).
- Expected: the note I typed is shown.
- Actual: only the periods, the approver and the withdraw buttons. The note appears only after approval, under Yaklaşan.
- Evidence: `mysheet-phone.png`.

### FL-R17-NAI-003 (minor, ux) A cancelled booking still reads "Onaylandı" under Taleplerim
- Repro: have a request approved, then cancel the three bookings (done here through `POST /bookings/{id}/cancel`), reload Rezervasyonlarım.
- Expected: the request row says that the booking was cancelled.
- Actual: "A 108 · Onaylandı · Per 4 Şub" with no hint; I would think I still have the room.
- Evidence: `my-long-phone.png`.

### FL-R17-NAI-004 (minor, ux) A withdrawn request still asks the approver to decide
- Repro: administrator, phone, Onaylar > Karara bağlanan, open a withdrawn three-period request.
- Actual: "Her saati ayrı ya da açık olanların hepsini birden karara bağlayın." with nothing left to decide.
- Evidence: `appr-long-phone.png`.

### FL-R17-NAI-005 (minor, ux) The refusal screen has no way out
- Repro: any refused address, for example `/generate`.
- Actual: heading and sentence, no button to Özet or back. On desktop the sidebar helps; a naive user on a phone has to find the tab bar.
- Evidence: `refuse-phone-generate.png`.

## Clean-up
Own requests withdrawn or cancelled, the administrator test booking cancelled, the throwaway invited account deactivated, staff name and language restored. Organisation settings were not changed.

```jsonl
{"issue":289,"result":"PASS","note":"lists are rows, actions 44 px, no sideways scroll of the lists"}
{"issue":292,"result":"PASS","note":"breadcrumb links 44 px on /admin/rooms"}
{"issue":293,"result":"PASS","note":"profile API, invite, admin, CSV refuse; reset, forced change, first set-up not run"}
{"issue":294,"result":"PASS","note":"Turkish role name on invite page"}
{"issue":295,"result":"PASS","note":"no administrator events for a teacher"}
{"issue":301,"result":"PASS","note":"English sentence on English page"}
{"issue":308,"result":"PASS","note":"no Microsoft wording with Microsoft off"}
{"case":"R17-USR-1","result":"PASS","severity":null,"viewport":"desktop+phone","title":"note injection rendered as text","hint":""}
{"case":"R17-USR-2","result":"PASS","severity":null,"viewport":"desktop+phone","title":"255 limit with counter, wraps","hint":""}
{"case":"R17-USR-3","result":"PASS","severity":null,"viewport":"desktop+phone","title":"one effect per double submit","hint":""}
{"case":"R17-USR-4","result":"FAIL","severity":"minor","viewport":"desktop+phone","title":"FL-R17-NAI-001 learning page uses another refusal screen","hint":"moderation/learning guard"}
{"case":"R17-USR-5","result":"PASS","severity":null,"viewport":"desktop","title":"tampered id refused","hint":""}
{"case":"R17-USR-6","result":"PASS","severity":null,"viewport":"desktop+phone","title":"template and markup name literal","hint":""}
{"case":"R17-USR-7","result":"SKIP","severity":null,"viewport":"desktop","title":"no drop zone for this account without AI","hint":"server fence checked"}
{"case":"R17-USR-ux","result":"FAIL","severity":"minor","viewport":"desktop+phone","title":"FL-R17-NAI-002 pending note not visible to requester","hint":"Taleplerim row detail"}
{"case":"R17-USR-ux","result":"FAIL","severity":"minor","viewport":"phone","title":"FL-R17-NAI-003 cancelled booking still Onaylandı in Taleplerim","hint":"approval request status after cancel"}
{"case":"R17-USR-ux","result":"FAIL","severity":"minor","viewport":"phone","title":"FL-R17-NAI-004 closed request still says decide","hint":"approvals drawer group hint"}
{"case":"R17-USR-ux","result":"FAIL","severity":"minor","viewport":"desktop+phone","title":"FL-R17-NAI-005 refusal screen has no way out","hint":"shared forbidden state"}
```
