# Round R13, academician (A. T.): cross-persona hand-overs, joint lectures

- Commit under test: 742fdf90 · stack http://127.0.0.1:3813 · dark theme, Turkish · `approval_mode=all`
- Dates (BT = Bahar 2027): D1 2027-02-04, D2 2027-02-08, D3 2027-02-18. Load average 10.6 at start, up to 29 during the run (shared host).
- Viewports: desktop 1440x900, phone 390x844 (touch: coarse, hover none, --control-h-md 44px). Re-test duty skipped (orchestrator instruction).
- Hand-overs written: A 204 D2 P5 (USR-5, ADM-6), PSY 277 lab wish (ADM-5), C 606 D2 P3-P4 (ADM-2), A 206 D2 P3-P4 (ACA-3 race). No room given to me was faculty-locked.
- Evidence folder: /tmp/claude-0/s/763982244560/scratchpad/round-13/academician/shots

## Steps

| Case | Result | Viewport | Taps/clicks | Focus after main action | Notes |
|---|---|---|---|---|---|
| R13-ACA-1 | FAIL | desktop request, desktop+phone reading | cell, add hours, P4, submit (4) | the C 606 P3 cell | 202, one row for P3-P4 and the reason: OK. Suggested room has no action (ACA-001) |
| R13-ACA-2 | FAIL | phone | chip, add hours, P4, submit (4) | free-slots summary line | 202 and later approved. No suggestion link exists, so nothing was pre-filled; done by hand (ACA-001) |
| R13-ACA-3 | FAIL | phone race, desktop repeat | expand, withdraw, confirm (3) | dialog stays open | Server refuses correctly (409, Turkish); screen stays "Bekliyor" (ACA-002). /approvals side not visible to this role |
| R13-ACA-4 | BLOCKED | desktop+phone | - | - | /timetable answers "Bu sayfaya erişiminiz yok" for the TEACHER role |
| R13-ACA-5 | BLOCKED | desktop+phone | - | - | /public/rooms/A204 is 404: public board is off (default), and 2026-03-10 is outside its 7-day past window (case bank date needs changing) |
| R13-ACA-6 | PASS | desktop+phone | wish: 6 | wish-sent status | "Kabul edilmedi" (bank says "Reddedildi") + "Gerekçe: Laboratuvar dolu" in Tercihlerim, row chip and bell |
| R13-ACA-7 | PASS | desktop+phone | - | - | No text under 4.5:1 found on /moderation/me, /my-bookings or the bell |
| M-01/02/03/05 | PASS | phone | - | - | /moderation/me and /my-bookings: no sideways scroll; /moderation/me no target under 44 px; request sheet note 16 px, submit at y 788-832 of 844 |

USR-5 side observed: ACA's A 204 request was approved and shows "Onaylandı".

## Issues

### FL-R13-ACA-001 (major) A rejected two-period request shows no suggested room and no next action
Repro (done on desktop and on phone):
1. A. T. requests C 606, 2027-02-08, P3 and P4 in one submission.
2. The approver rejects both with the suggestion A 206 (here per request, through the API; the drawer could not offer A 206).
3. A. T. opens /my-bookings and expands the C 606 card.

Expected: "suggested room" block (`request-suggestions`) with a way to act, ideally a pre-filled A 206 request.
Actual: A 206 appears only inside the timeline sentence "... Öneri: A 206, 08.02.2027 P3–P3". No button or link.
Hint: `frontend/src/components/approvals/my-requests.tsx`: the grouped card never renders the suggestions block that `RequestRow` has. By code reading, the single-row block links only to /find-room with date and headcount, not to the suggested room.
Evidence: aca1-expanded-desktop.png, aca1-expanded-phone.png

### FL-R13-ACA-002 (major) After a refused withdraw the dialog stays and the card still says "Bekliyor"
Repro:
1. Open /my-bookings, expand a pending request, tap "Talebi geri çek" so the confirm dialog is open.
2. Let the request be decided elsewhere (run 1: admin approved it; repeat: withdrawn from a second client).
3. Confirm in the dialog, then press "Vazgeç".

Expected: the refusal message, dialog closed, card refreshed to the real state.
Actual: the toast is right ("Bu gönderimde açık talep kalmadı..." / "Bu talep geri çekilmiş..."), but the dialog stays open with the toast over its red button. 3 s after closing it the card still shows "Bekliyor", "Onaycı bekleniyor" and "Talebi geri çek". A reload shows the truth.
Hint: `WithdrawButton` catch branch in my-requests.tsx does not invalidate `APPROVAL_KEYS` or close the dialog. The group message also does not say the request was approved.
Evidence: aca3-after-confirm.png, aca3-repeat-stale-desktop.png, aca3-repeat-closed-desktop.png

### FL-R13-ACA-003 (minor) Suggestion sentence in bell and mail reads "2027-02-08 P3-P3"
Repro: as above, steps 1-2, then open the bell or the rejection mail (seen for both periods, in bell and mail).
Expected: "A 206, 08.02.2027 P3", with a full stop after the reason.
Actual: "Gerekçe: Derslik uygun değil: Salon dolu; A 206 önerilir Onaylayıcının önerisi: A 206 2027-02-08 P3-P3." (ISO date, one-period range, no separator). The timeline also prints "P3–P3".
Evidence: aca6-bell-desktop.png, aca6-bell-phone.png, /tmp/claude-0/s/763982244560/scratchpad/mail-r13/0016.eml

## JSONL

```jsonl
{"case":"R13-ACA-1","result":"FAIL","severity":"major","viewport":"desktop,phone","title":"No suggested-room block on a rejected two-period request","hint":"my-requests.tsx grouped card"}
{"case":"R13-ACA-2","result":"FAIL","severity":"major","viewport":"phone","title":"No suggestion link to follow; request made by hand (202)","hint":"FL-R13-ACA-001"}
{"case":"R13-ACA-3","result":"FAIL","severity":"major","viewport":"phone,desktop","title":"Stale Bekliyor card and open dialog after refused withdraw","hint":"WithdrawButton catch: invalidate and close"}
{"case":"R13-ACA-4","result":"BLOCKED","severity":null,"viewport":"desktop,phone","title":"TEACHER role cannot open /timetable","hint":"case bank precondition"}
{"case":"R13-ACA-5","result":"BLOCKED","severity":null,"viewport":"desktop,phone","title":"Public board off; 2026-03-10 outside its window","hint":"case bank precondition"}
{"case":"R13-ACA-6","result":"PASS","severity":null,"viewport":"desktop,phone","title":"Rejected wish shows reason and bell item","hint":""}
{"case":"R13-ACA-7","result":"PASS","severity":null,"viewport":"desktop,phone","title":"Dark contrast OK","hint":""}
{"case":"R13-ACA-bell","result":"FAIL","severity":"minor","viewport":"desktop,phone","title":"Suggestion text: ISO date and P3-P3 in bell and mail","hint":"rejection notification template"}
```
