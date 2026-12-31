# R16 · ADM · regression of R01-R04 (TR, light, tablet, 200 % zoom)

Snapshot ff67dabe on the shared stack (web :3816, API :8816). Date 2026-12-30, load average 10-18. Dates: Güz week 8 (9-15 Nov 2026), Bahar 2027 from 4 Feb 2027, Bahar 2026 week 3.
Order run: 2, 1, 3, 4, 5, 7, 8, 6, then re-tests. Evidence root: `/tmp/claude-0/s/763982244560/scratchpad/round-16/admin/shots/`.

## Steps

| Case | Viewport | Result | Taps / focus | Note | Evidence |
|---|---|---|---|---|---|
| R16-ADM-1 | 390, 768 | PASS | - | CLS /admin 0.000 / 0.000, /dashboard 0.012 / 0.013; no sideways scroll, no target under 44 px | ADM1-admin-phone.png, ADM1-dashboard-tablet.png |
| R16-ADM-2 | 768 touch | PASS | 5 taps | PSY 277 moved via inspector, server check shown, `move-confirm` 64×44; handed over to ACA-6 (export shows the Friday move). Count in header wrong, FL-002 | ADM2-move-ready-tablet.png |
| R16-ADM-3 | 768 touch | PASS | - | 15 rows readable, "15 rezerve edilecek · 0 atlanacak · 0 tatil", submit 152×44; series not created (shared slot) | ADM3-preview-tablet.png |
| R16-ADM-4 | 768 touch | PASS | 2 taps to start | file chooser opens with accept list, 3 council rows, PDF "YZ kapalı, okunmadı"; not committed | ADM4-files-tablet.png, ADM4-job-tablet.png |
| R16-ADM-5 | 720×450 | PASS | focus: next request title | dialog scrolls inside, text field visible; text is required for every code | ADM5-reject-filled-200.png |
| R16-ADM-6 | 720×450 | PASS | - | both acks and "Yayınla" reachable, no sideways scroll; not published | R71-acked-zoom.png |
| R16-ADM-7 | 720×450 | PASS | - | Güz list onto Bahar 2026: mirror warning, "Uygula" disabled until confirmed; no apply | ADM7-mismatch-200.png |
| R16-ADM-8 | 720×450 | PASS | - | all tabs fit and switch, verdict readable but washed out, FL-001 | ADM8-report-200-settled.png |

## Re-test (fixed-pending-retest)

| Issue | Result | Note | Evidence |
|---|---|---|---|
| #25 | PASS | while "Yükleniyor…" approve and reject are `aria-disabled`, click made no POST; then two presses, one POST, "Onaylanıyor…" | R25-loading-desktop.png |
| #71 | PASS | week-3 run on a term with no published run: scope sentence and ack shown, "Yayınla" disabled until both acks; phone button at y=732 of 844, 44 px | R71-publish-phone.png |
| #97 | PASS | hidden-sheet note once per row; toast joined with " · " (commit response mocked, nothing written). The PDF row still says "no readable text" three times, outside the acceptance check | R97-row-desktop.png, R97-toast-desktop.png |
| #142 | PASS | 2 px ring on the next title after `a` and after the reject confirm; none after a pointer open | R142-after-a-desktop.png, R142-after-d-desktop.png |

## Issues

### FL-R16-ADM-001 (major) Every page is washed out when the window is 500 px high or less (200 % zoom, phone landscape)
- Repro: admin, 720×450 at scale 2 (or 844×390 touch); open `/approvals`, `/dashboard` or `/runs/8`.
- Expected: same text contrast as at full height.
- Actual: a translucent layer covers the whole viewport above the content. Darkest title pixel goes from 29 to 95; run page subtitle 3.4:1 and amber verdict 3.7:1. Hiding `header > span` restores it.
- Cause (likely): `components/shell/top-bar.tsx:212` sets `[@media(max-height:500px)]:static` on the header, so its `absolute inset-0` material spans size to the viewport (measured 0,0,720,450; one at opacity .35). `relative` instead of `static` should fix it.
- Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-16/admin/shots/WASH-approvals-720.png` against `WASH-approvals-720-nolayer.png`; same pair for dashboard-720 and dashboard-844.

### FL-R16-ADM-002 (minor) The timetable header counts one class too many after a one-week move
- Repro: admin, `/timetable?subject=instructor:157` (Güz), week 8 shows "4 ders"; move the Monday PSY 277 (A 105) "Sadece 8. hafta" to Friday; open week 1, 8 or 9.
- Expected: "4 ders" (four meetings in each week).
- Actual: "5 ders" in all three weeks with four events on screen: the split-off one-week row is counted in weeks it does not run.
- Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-16/admin/shots/ADM2-count-week9-tablet.png`.

## Friction (kind `ux`, minor)
- Move sheet: with "Sadece 8. hafta" chosen, a "Başlangıç haftası" picker is still shown (`ADM2-move-ready-tablet.png`).
- Empty approvals: "Her talep önce onaya modunda ..." reads broken; the mode name needs quotes (`messages/tr.json` `emptyModeAll`).

## Data left on the shared stack
PSY 277 week 8 is now Fri P7-P8 in A 103 (run 7). Unpublished run #8 (Bahar 2026 week 3). Uncommitted intake job 1. Five A. T. requests created by this lane for the approval checks were rejected or approved then cancelled (6-10).

## jsonl
```jsonl
{"case":"R16-ADM-1","result":"PASS","viewport":"phone,tablet","title":"CLS /admin and /dashboard under 0.02"}
{"case":"R16-ADM-2","result":"PASS","severity":"minor","viewport":"tablet","title":"move via inspector; header count wrong","hint":"calendar title count"}
{"case":"R16-ADM-3","result":"PASS","viewport":"tablet","title":"series preview readable"}
{"case":"R16-ADM-4","result":"PASS","viewport":"tablet","title":"onboarding Job A"}
{"case":"R16-ADM-5","result":"PASS","viewport":"zoom200","title":"reject dialog"}
{"case":"R16-ADM-6","result":"PASS","viewport":"zoom200","title":"publish dialog"}
{"case":"R16-ADM-7","result":"PASS","viewport":"zoom200","title":"mirror season mismatch warning"}
{"case":"R16-ADM-8","result":"PASS","severity":"major","viewport":"zoom200","title":"run report works; page washed out at height <=500","hint":"shell/top-bar.tsx:212"}
{"issue":25,"result":"PASS","note":"disabled while loading, one POST"}
{"issue":71,"result":"PASS","note":"scope sentence and ack on first publish of a week run"}
{"issue":97,"result":"PASS","note":"note once per xlsx row, toast joined; PDF row still triple"}
{"issue":142,"result":"PASS","note":"focus ring after keyboard decision"}
```
