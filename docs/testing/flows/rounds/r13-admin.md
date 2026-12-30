# R13 · admin · mix: cross-persona hand-overs, joint lectures (dark, TR)

Snapshot 742fdf90 (shared stack web :3813 / API :8813) · 2026-12-30 · load 10.6/4 cores at start · headless shell chromium-1243
Dates: D1 2027-02-04 · D2 2027-02-08 · D3 2027-02-18 · D4 2027-02-25 · approval_mode `all` at start, restored to `all` at the end.
Evidence (scratch, not committed): `/tmp/claude-0/s/763982244560/scratchpad/round-13/admin/shots/`. Re-test duty skipped by instruction.
Left on the stack: assignment #197 (BME 102, week 1) is back on Tue P7-P9 in A 204 (hard score 100) but now `MANUAL` and locked; admin theme stays dark.

| Case | Viewport | Result | Note |
|---|---|---|---|
| R13-ADM-1 | desktop | PASS | reject stored, mail sent; no "Salon kapalı" code, used "Derslik uygun değil". Phone not run |
| R13-ADM-2 | desktop, phone | FAIL | A 206 cannot be suggested in the UI (001); decided per request through the API |
| R13-ADM-3 | desktop | FAIL | one programme only on the board, no sibling warning (002); stale inspector (003). Phone move sheet not run |
| R13-ADM-4 | desktop, phone | FAIL | booking and mail PASS; no cancel notice to admin (006) |
| R13-ADM-5 | desktop | PASS | wish #85 rejected with reason; empty submit not clicked. Phone not run |
| R13-ADM-6 | desktop, phone | PASS | competitor blocked with a reason on approve; see 004, 007 |
| R13-ADM-7 | desktop, phone | PASS | pending request stayed decidable under `rules`; new booking was direct (USR-7) |
| R13-ADM-8 | desktop, phone | PASS | no text under 4.5:1; phone targets 44 px, no sideways scroll; group bar visible on desktop |

### FL-R13-ADM-001 (major) "Başka derslik" cannot suggest a free room beyond the first eight
- Steps: `/approvals` → C 606, 8 Feb P3-P4 → "Başka derslik" (repeated on phone).
- Expected: A 206 (free, 92 seats) can be found and suggested for the whole submission.
- Actual: only A 101 to A 205 (8 rooms), no search or "more"; `POST /rooms/find` returns A206 ninth. `POST /approvals/groups/1/decide` with `alternative` → 422.
- Evidence: `adm2-other.png`, `adm2-repeat-phone-other.png`. Hint: `approvals-view.tsx` `rooms.slice(0, 8)`.

### FL-R13-ADM-002 (major) Joint lecture BME 102: the second programme is not on the board
- Steps: `/timetable?run=1&lens=week&week=1&subject=room:13` → BME 102 §1 → move to Wed 11:50.
- Expected: both programmes (150 + 25) shown, moved together or a sibling warning; fit uses 175.
- Actual: only Bilgisayar Müh. (request 1005) has assignments. Biyomedikal Müh. (request 1171, locked to A 204, same time) has none in run 1. Fit reads 150/156; the true 175 exceeds 156. No sibling warning. Relates to the open "Move together" item (ROADMAP).
- Evidence: `adm3-a204.png`, `adm3-movedlg.png`; read-only DB check and `GET /runs/1/assignments`.

### FL-R13-ADM-003 (major) Inspector is wrong right after a forced move (seen twice)
- Steps: as above, Space, Right, Up, Up, Space → reason → "Yine de taşı"; keep the inspector open.
- Expected: Turkish conflict text and failed checks.
- Actual: "Çakışma: room overlap: A 204 with #98" (English, internal id) above green "Öğretim elemanı bu saatte boş", "Program ve sınıf bu saatte boş", "A 204 bu saatte boş". A page reload shows the correct Turkish failures.
- Evidence: `adm3-moved.png`.

### FL-R13-ADM-004 (major) An auto-rejected competing request is missing from "Karara bağlanan"
- Steps: approve request #2 (A 204, 8 Feb P5) while #6 competes → tab "Karara bağlanan" (reloaded twice).
- Expected: #6 listed as rejected.
- Actual: absent; `GET /approvals/inbox?status=decided` omits it (#6 is REJECTED, `decisions: []`).
- Evidence: `adm6-decided-list.png`. Hint: `services/approvals.py` `inbox` keeps only requests with an `ApprovalDecision` by the user.

### FL-R13-ADM-005 (minor) English in the Turkish audit log
- `/admin/audit`: #6 reason reads "Aynı saat başka bir talebe verildi / the slot was given to another request"; the diff of cancel #7 shows `BOOKED` → `CANCELLED`. Expected Turkish only. Evidence: `adm4-audit85.png`.

### FL-R13-ADM-006 (minor) Cancel of an admin-made booking is silent for the admin
- Steps: admin books A 202, 18 Feb P5 for P. T.; P. T. cancels it; admin opens the bell (desktop and phone).
- Expected (case): notice naming room and date. Actual: no bell item, no mail; audit rows show only "#7", no room or date.
- Evidence: `adm4-bell-desktop.png`, `adm4-bell-phone.png`.

### FL-R13-ADM-007 (minor, ux) The competitor is shown only as "#6"
- No name, note or time on the chip in the drawer. Evidence: `adm6-drawer.png`, `adm6-phone-drawer.png`.

### FL-R13-ADM-008 (minor, ux) Smaller friction
- Mail for a suggestion reads "A 206 2027-02-08 P3-P3" (ISO date, one-period range) beside "08.02.2027" (two mails checked).
- Reject codes have no "Salon kapalı".
- Phone drawer: the requested period in the day strip is clipped; "Onayla" wraps under "Reddet".
- Timetable subject search for "BME 102" shows an empty box with no "no result" line (it does not search courses).

```jsonl
{"case":"R13-ADM-1","result":"PASS","severity":null,"viewport":"desktop","title":"reject with reason","hint":""}
{"case":"R13-ADM-2","result":"FAIL","severity":"major","viewport":"desktop,phone","title":"cannot suggest A 206","hint":"approvals-view.tsx slice(0,8)"}
{"case":"R13-ADM-3","result":"FAIL","severity":"major","viewport":"desktop","title":"joint lecture half missing; stale inspector","hint":"import / inspector refetch"}
{"case":"R13-ADM-4","result":"FAIL","severity":"minor","viewport":"desktop,phone","title":"no cancel notice to admin","hint":"booking.cancelled notifies owners only"}
{"case":"R13-ADM-5","result":"PASS","severity":null,"viewport":"desktop","title":"wish rejected","hint":""}
{"case":"R13-ADM-6","result":"PASS","severity":"major","viewport":"desktop,phone","title":"competitor blocked, then missing from decided","hint":"services/approvals.py inbox"}
{"case":"R13-ADM-7","result":"PASS","severity":null,"viewport":"desktop,phone","title":"mode switch","hint":""}
{"case":"R13-ADM-8","result":"PASS","severity":null,"viewport":"desktop,phone","title":"dark approvals","hint":""}
```
