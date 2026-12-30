# Round 7 · administrator persona

- Stack: web :3620, API :8620, snapshot `f7d0e4e3` (shared with two other testers). Date on the stack clock: 30 Dec 2026.
- Variant: reduced motion and reduced transparency on every context (media emulation and the Görünüm switches). TR, light.
- Viewports: desktop 1440×900 and phone 390×844 (touch) for the cases; tablet 768×1024 only for #98. Headless Chromium 1243.
- Load (`uptime`): 6.6 at the start, 10.1 during the second invigilation solve. Timing numbers are indicative.
- Evidence root: `/tmp/claude-0/s/763982244560/scratchpad/round-7/admin/` (`shots/`, `dl/`, `js/` scripts).
- Published runs: `G0` = run #7 already showed "yayında"; nothing was published by this lane.

## Result

Cases: 4 PASS, 3 FAIL, 1 INCONCLUSIVE. Re-tests: 17 PASS, 2 FAIL, 3 INCONCLUSIVE, 3 not run.
No transform or opacity animation was running at any sampled point under reduced motion (`document.getAnimations`).

## Step table

| Case | Result | Clicks (main path) | Focus after main action | Notes |
|---|---|---|---|---|
| R07-ADM-1 invigilation | FAIL | 3 (run select, Yeni plan, Çalıştır) | Yeni plan button | On a FINAL board run the plan is empty (006). Needed a new exam run (#8, "Yine de oluştur" past 5 blockers). Plan #2: 847 sessions, 1 093 duties filled, lock holds on re-run, both CSVs open. Balance fails (005). CLS 390 = 0.007 (F-MB-1 verified). Phone M-01/02/03 clean; `invig-new` at y 714/844, 44 px; sheet is a bottom sheet. |
| R07-ADM-2 heatmap | PASS | 3 | grid cell with 2 px ring | Keyboard scrub readout not empty (F-CH-2 verified). Legend and axis text 11 px, case asks ≥ 12 (F-CH-3 reopened). Phone M-01/02/03 clean, CLS 0.03. |
| R07-ADM-3 forecast | PASS | 2 (value, Senaryoyu hesapla) | desktop `wi-result` | +10 %: 36 → 41 classes do not fit, confidence notes shown. JS transfer on the page 631 KB, largest chunk 142 KB (F-CH-1). Phone CLS 0.116 after the what-if (M-15). |
| R07-ADM-4 compare | FAIL | 3 | `compare-swap` | Güz #3 vs #7 used: the stack has no Bahar week-3 run. Swap changes the two pickers; the result follows after Karşılaştır. Rows contradict their label (002). `compare-apply` 44 px at y 714 on phone. |
| R07-ADM-5 exports | PASS | 1–2 each | stays on the trigger | run xlsx (14 week sheets), planning list xlsx, audit CSV, room A 204 `.ics` (658 events), invigilation CSVs all open. Names: see 008. Phone run xlsx downloads. |
| R07-ADM-6 advisor | FAIL | 2 | body | Cards, confidence note and moves render; "Uygula" posts at once (001). |
| R07-ADM-7 dashboard | PASS | 0 | n/a | Numbers appear without counting; chart cells have aria labels. CLS 0.007 / 0.012 (F-MB-1 0.48 verified). |
| R07-ADM-8 conflicts | INCONCLUSIVE | 0 | n/a | Both screens show a clean empty state; no booking conflicts exist on this stack, so detect, dry run and apply were not exercised. |

English or leftover strings seen in TR: run labels "Grid import: …" and "Studio 2026-FINAL"; "Administrator" as actor name.

## Re-tests (fixed-pending-retest, admin screens)

| Issue | Result | Note |
|---|---|---|
| #144 reset undo focus | PASS | focus on `reset-row` with ring, toast "Sıfırlama geri alındı" |
| #143 week outside term | INCONCLUSIVE | no "Hafta 15" any more, but 15 and even 3 land on "Hafta 2" because the timetable only has 2 weeks (003) |
| #141 wizard "Başla" focus | PASS | `#wizard-step-title`, 2 px ring |
| #126 "(0 yeni)" and marker | PASS | "10 (0 yeni)"; 10 rows with `data-inherited` |
| #123 changes list collapsed | PASS | one row per subject with "n kayıt" |
| #117 snooze and weight sheets on phone | PASS | bottom sheet 390 wide, no `role=menu` |
| #116 "Diğer neden" chip | PASS | chip reveals the field with focus |
| #115 focus after decisions | FAIL | see 004; priority Save now keeps focus |
| #106 Farkı göster primary first | PASS | roles swap after the diff |
| #100 season hint year | PASS | file name has no year; names the nearest Bahar (2027) |
| #98 term inputs 44 px | PASS | 44 px on tablet and phone |
| #97 intake copy | INCONCLUSIVE | hidden-sheet note once; commit toast not exercised (nothing committed) |
| #96 one message per refused file | PASS | one inline alert, no toast |
| #95 rows panel before commit | PASS | filters, search, pager, reject |
| #94 bulk accept | PASS | "0 engelleyen", "1 karar kaydedildi", focus on Farkı göster (checked at 10 s; at 2.5 s under load it still read 1) |
| #93 job in the address | PASS | `/onboarding/1` |
| #76 pin dialog explains | PASS | explanation line and "Yine de göster" |
| #74 focus after enrolment edit | FAIL | `document.activeElement` is BODY, twice (007) |
| #73 rule counts | PASS | counter "1 kesin" immediately |
| #72 composer without AI | PASS | Enter on the example sentence opens the template |
| #70 one exception count | PASS | 290 = 130+108+15+13+24, groups on separate lines |
| #43 focus after undo | INCONCLUSIVE | audit half passes (toast, focus on the row); series "Bu tarih" half not run |
| #20 approvals empty state | PASS | mode sentence and 44 px link to booking rules |
| #25, #142 | not run | approvals inbox empty |
| #71 week-run publish confirm | not run | no week run on the stack |

## Issues

### FL-R7-ADM-001 (major) Exam advisor "Uygula" writes without a confirmation
- Repro: `/exams/advisor`, term Final 2026, "Uygula" on move #1.
- Actual: `POST /api/v1/analytics/forecast/exams/advice/apply` fires at once; no dialog. Here the server refused ("Kilitli bir sınav taşınamaz; önce kilidi açın."), then focus is on BODY. An unlocked exam would have been moved by one click.
- Expected: a confirm naming exam, old and new slot; locked exams not offered (exams never move).
- Hint: `components/exams/advisor-panel.tsx` (`advisor-apply`).

### FL-R7-ADM-002 (major) Compare says "Saat değişti" for rows with identical before and after
- Repro: `/runs/compare?a=3&b=7`, list of moved classes (402 of 443 carry this label).
- Actual: e.g. "Pzt 16:00–17:30 · C 304" in both A and B columns. Probably only the weeks differ; no column shows weeks.
- Expected: label "Haftalar değişti" and the week ranges in both columns.
- Evidence: `shots/adm4-desktop.png`.

### FL-R7-ADM-003 (major) Timetable reaches only 2 of the 14 Güz weeks
- Repro: `/timetable?run=7&week=3` shows "Hafta 2"; studio scope says "Tüm dönem · 2 hafta".
- Actual: `GET /terms/2` has `week_count: 14`, `GET /terms/2/weeks` returns 2 rows. Heatmap offers 14 weeks and the run xlsx has 14 sheets.
- Expected: one week list everywhere. The two rows may come from the grid import while seeding; if so the import should create all weeks or say it did not.

### FL-R7-ADM-004 (major) Snoozing a person's last suggestion removes its Undo
- Repro: `/moderation/people/70` (one suggestion), Enter on `suggestion-snooze`, Enter on the first option.
- Actual: the whole suggestions section disappears, no toast, no `suggestion-undo`, focus BODY. With more cards, Enter on `suggestion-undo` also ends on BODY; after a reject focus goes to the heading with no ring.
- Expected: #115 acceptance (focus on the receipt, card or heading with a ring; Undo reachable).
- Evidence: `shots/snooze-last-desktop.png`. All snoozes were restored.

### FL-R7-ADM-005 (major) Invigilation duties are far from balanced and nothing says so
- Repro: exam run #8, pool "Tüm eğitmenler", defaults.
- Actual: busiest person 23 periods, fair share 10; 27 people above 10, median 3. "Tanılar 0 hata, 1 uyarı" (the warning is about class hours). Solve took 131 s against a 20 s limit and the progress read "55 / 20 sn".
- Expected: duties near the fair share, or a diagnosis naming why (own-exam preference); progress that does not exceed its own limit.

### FL-R7-ADM-006 (minor) Empty invigilation plan contradicts itself
- Repro: `/exams/invigilation?run=6`, Yeni plan, Çalıştır.
- Actual: "her salon-oturum kurallara uygun biçimde atandı" and "Görev alan kişi 537" with 0 sessions and 0 duties; the "Atanacak görev yok" sentence appears three times. The page preselects the Güz exam run although the FINAL term is the usual task. After "Yeniden çalıştır" focus is BODY.
- Expected: no success line, 0 people, one sentence; refuse or warn before creating the plan.

### FL-R7-ADM-007 (minor, reopens #74) Enrolment edit drops focus
- Repro: `/generate` Dersler (Güz), Enter or click on a `students-cell`, type, Enter. Focus is BODY.
- Hint: the cell is now a button that is re-rendered; `focus-after.ts` should target `#students-cell-<id>`.

### FL-R7-ADM-008 (minor, ux) Export gaps and names
- Phone timetable has no `.ics` export (`export-ics` renders only in the desktop layout; not in the Filtreler sheet).
- `smartsched-room-13.ics` carries the database id, not "A-204" or the run; `audit.csv` has no date.
- `/classes` export menu on phone is a dropdown, not a bottom sheet (M-04), and the page measured CLS 0.108.

### FL-R7-ADM-009 (minor) Heatmap accepts a week the term does not have
- Repro: term Final 2026, `/analytics/heatmap?run=7&week=8`.
- Actual: "8. hafta · 1.194 yerleşim … sayıldı" beside "Bu kapsamda atama yok" and "%0" on a 3-week term; `run=7` (another term) is silently ignored.

### FL-R7-ADM-010 (minor, ux) Wording
- Studio, Güz exams: "Ayarlar → Dönemler'den belirleyin" (old IA), and "Planı oluştur" stays enabled for "0 sınav (0 talep)".
- Exam runs count "ders" ("604/609 ders"); advisor prints programme names in lower case; forecast writes "+10 %" in TR.
- The AI notice tells the administrator to "ask your administrator".

## Enhancements
- Invigilation: preselect the exam run that seats exams, and say so before "Yeni plan".
- Compare: apply the swap immediately.

## Data left on the shared stack
Draft exam run #8 and invigilation plans #1–#3 (FINAL), preview run #9 (Güz, unpublished), intake jobs #1–#2 (not committed). Learning reset was undone; suggestion snoozes restored; a person priority was set and reverted (both saves show in "Yayında olmayan değişiklikler"); one studio rule added and undone; one enrolment changed and restored. The #43 check pressed "Geri al" on the newest cancel row (booking #8, admin's own "Test temizliği"); it was cancelled again with the same reason.

## Rows

```jsonl
{"case":"R07-ADM-1","result":"FAIL","severity":"major","viewport":"desktop+phone","title":"Invigilation duties unbalanced (23 vs fair share 10); empty plan reports success","hint":"invigilation solver objective, plan-detail.tsx"}
{"case":"R07-ADM-2","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"Heatmap works; axis text 11 px (F-CH-3)","hint":"heat.css"}
{"case":"R07-ADM-3","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"Forecast what-if works; phone CLS 0.116","hint":"forecast-whatif.tsx"}
{"case":"R07-ADM-4","result":"FAIL","severity":"major","viewport":"desktop+phone","title":"Compare labels identical rows as time changed","hint":"compare change kind, weeks"}
{"case":"R07-ADM-5","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"Exports open; no .ics on phone timetable, id in file name","hint":"calendar-view.tsx exportIcs"}
{"case":"R07-ADM-6","result":"FAIL","severity":"major","viewport":"desktop","title":"Advisor Uygula writes without confirmation","hint":"advisor-panel.tsx"}
{"case":"R07-ADM-7","result":"PASS","severity":null,"viewport":"desktop+phone","title":"Dashboard without counting animation, CLS under 0.02","hint":""}
{"case":"R07-ADM-8","result":"INCONCLUSIVE","severity":null,"viewport":"desktop+phone","title":"No booking conflicts on the stack; resolver actions not exercised","hint":""}
{"issue":144,"result":"PASS","note":"focus on reset-row, toast"}
{"issue":143,"result":"INCONCLUSIVE","note":"only 2 weeks in the Güz week list"}
{"issue":141,"result":"PASS","note":"heading focused with ring"}
{"issue":126,"result":"PASS","note":"0 yeni and marker"}
{"issue":123,"result":"PASS","note":"collapsed rows"}
{"issue":117,"result":"PASS","note":"bottom sheets"}
{"issue":116,"result":"PASS","note":"chip and focused field"}
{"issue":115,"result":"FAIL","note":"snooze of last card and undo leave focus on BODY"}
{"issue":106,"result":"PASS","note":"primary swaps"}
{"issue":100,"result":"PASS","note":"nearest term when the file name has no year"}
{"issue":98,"result":"PASS","note":"44 px"}
{"issue":97,"result":"INCONCLUSIVE","note":"commit toast not exercised"}
{"issue":96,"result":"PASS","note":"one alert"}
{"issue":95,"result":"PASS","note":"rows panel present"}
{"issue":94,"result":"PASS","note":"count, announcement, focus"}
{"issue":93,"result":"PASS","note":"/onboarding/1"}
{"issue":76,"result":"PASS","note":"explanation and toggle"}
{"issue":74,"result":"FAIL","note":"focus BODY after save, twice"}
{"issue":73,"result":"PASS","note":"counter updates"}
{"issue":72,"result":"PASS","note":"template opens without AI"}
{"issue":70,"result":"PASS","note":"sum matches"}
{"issue":43,"result":"INCONCLUSIVE","note":"audit half passes, series half not run"}
{"issue":20,"result":"PASS","note":"sentence and link"}
{"issue":25,"result":"NOT RUN","note":"inbox empty"}
{"issue":142,"result":"NOT RUN","note":"inbox empty"}
{"issue":71,"result":"NOT RUN","note":"no week run"}
```
