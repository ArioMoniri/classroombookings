# Round 18, administrator persona (Behçet Bey)

- Date: 2026-12-30 (stack clock). Stack: web 3861 / API 8861, snapshot `52770e23`. Load average 12–27 (`uptime`, shared host).
- Variant: Turkish interface, dark theme (one click on the theme button), normal motion, `approval_mode=all`.
- Viewports: desktop 1440×900 and phone 390×844 (touch, `controlHmd` 44px). Tablet not run.
- Evidence (not committed): `scratchpad/round-18/admin/shots/`, scripts in `scratchpad/round-18/admin/s/`.
- Not run: tablet; phone for ADM-1, ADM-3, ADM-6; the re-tests are desktop unless the row says otherwise.

## Re-test

| Issue | Verdict | Evidence (seen on this stack) |
|---|---|---|
| #329 exam board cells not matched | FIXED | Run 6: 608/711 placed, the 94 others are each named with a reason (`329-run6-dark`, `346-row`). |
| #344 exam moved without a word | FIXED | Day change: dialog says the university set the time, requires a written reason; `move` and `bulk-move` answer `exam_time`; forced move counted (`forced_overrides 1`). Drag, keyboard and assistant routes not tried (`344-confirm`). |
| #345 planner's room too small not named | FIXED | A 105 exam capacity 25, new exam run: "25 yer, 51 öğrenci; dersliği planlayıcı seçti" in class list, inspector and run report (report: inside "Planlanan derslik öğrenci sayısından küçük") (`345-list`, `345-inspector`, `345-run8-ahp`). |
| #346 unplaced list without reason or fix | FIXED | Each row has a reason; a click opens the next step and "Talebi aç" (`346-row`). |
| #347 "no room requested" on an exam | FIXED | PTL252: "İstenen derslik (A 106, A 107, A 206, C 403, C 404) verildi". |
| #348 exam capacity on room cards | FIXED | "60 kişilik · sınavda 25 kişi"; new room "20 kişilik · sınav kapasitesi yok"; phone shows both numbers. |
| #350 link to another term's run | FIXED | Term on Final, `/classes?run=7`: switcher moves to Güz and the list loads, no 422 (`350`). |
| #373 holiday not marked, class moved onto it | FIXED | 29 Oct named in day view (desktop, phone) and week view; one-week move refused "tatil gününe taşınamaz" with forced-reason path; whole-term move notes the date (`373-oneweek`). Drag-drop not tried. |
| #374 holiday over bookings warns nobody | FIXED | Question with count and list before saving; `/admin/conflicts` lists by closed day; Rezervasyonlarım marks it (desktop, phone); status stays BOOKED (`374-ask`, `374-conflicts`). Widening and holiday-week paths not tried. |
| #376 "Tatil" in English | FIXED | Unnamed holiday week reads "Holiday" on desktop and phone, no "Tatil" on the page. |
| #377 closed day still says click a period | FIXED | Closed-day sentence only (next open day linked for a one-day holiday); no hint, legend or warning (desktop, phone). |
| #359 two departments cannot be merged | FIXED (merge) | "Başka bir bölümle birleştir" on phone (preview) and desktop (merge 200) with two test departments. The list of pairs found by spelling is NOT TESTABLE: this install has none and new doubles are refused (409). |
| #364 any text as room code/name | FIXED | `<b>Z 998</b>`, `A'OR1=1`, 600 characters and an 80-character name refused under the field in Turkish. Import path not tried. |
| #366 rules with empty selector | FIXED | API: `room_forbid`, `room_preference`, `day_window` with `{}` / `match:""` all 422 with a sentence. |

## Cases

| Case | Result | Viewport | Notes |
|---|---|---|---|
| R18-ADM-1 studio reload | PASS | desktop | Policy switch added a rule (32 → 33 "mümkünse"), reload keeps it and `?step=rules`; no run posted. |
| R18-ADM-2 wizard reload | PASS | desktop, phone | Step 3 stays after reload; draft listed with "Devam et". Reached step 3 with no courses. M-05 see ADM-007. |
| R18-ADM-3 intake reload | FAIL | desktop | One job only, but the screen forgets it (ADM-005). |
| R18-ADM-4 reject dialog back | PASS | desktop, phone | Nothing decided. Back leaves the page rather than only closing the dialog. |
| R18-ADM-5 move sheet reload | PASS | desktop, phone | No move posted, chip in place; `sel=` keeps the selection. |
| R18-ADM-6 publish dialog back | PASS | desktop | Acknowledgement ticked, back: not published. |
| R18-ADM-7 settings dirty reload | PASS | desktop, phone | Native unsaved warning; after accepting, nothing saved. Phone "Kaydet" 44px at y=710. |
| R18-ADM-8 user dialog reload | PASS | desktop, phone | No user created (4 users). |

Phone M-01/M-02/M-03 (wizard, settings, exam inspector, move sheet, rooms, user sheet): `scrollWidth` 390, no target under 44px, no input under 16px; touch state `coarse/hoverNone true`.
Dark theme: no light surface or unreadable text in the screenshots reviewed (a sample, not every surface).

## Findings

### FL-R18-ADM-001 (major) Moving a two-room class from the board checks only one of its rooms
- Repro: `/timetable?run=7&view=day&day=3&week=6`, open ING 301 (placed in A 107 + A 108, 116 seats, 90 students) in the A 107 column, "Taşı…", pick another day.
- Expected: the check uses both rooms.
- Actual: the dialog header names A 107 only and reports a hard capacity break "90 öğrenci, A107 (58 koltuk)", asking for a forced move with a reason. The browser sends `room_ids` with the clicked room only. API `move-preview` on day 5: `[7]` returns `planner:capacity` hard, `[7,8]` does not (the PSY 313 clash is returned by both).
- Same on an exam (FZT264, A 106 + A 107). A forced exam move kept both rooms afterwards, so the data was not lost; the warning is what is wrong.
- Hint: the move dialog's `room_ids` for `together` moves, or the server-side check in `calendar` move-preview.
- Evidence: `373-oneweek.png`, `344-confirm.png`.

### FL-R18-ADM-002 (minor) English and internal keys in the Turkish interface
- Move dialog: "Kesin kural bozulur (kapasite): A106 · 1. hafta Sal P1: 58 students for 30 exam koltuk (FZT264)".
- Same dialog: cohort shown as `sınıf 'fizyoterapi ve rehabilitasyon:Y2'`.
- `/classes` run picker: "#6 · Grid import: final_derslikler_takvimi_2026_v2.xlsx".

### FL-R18-ADM-003 (minor) The capacity sentence appears twice, one with a wrong suffix
- Move dialog of ING 301 shows both "90 öğrenci 58 kişilik A 107'e sığmaz" and "… A 107'ye sığmaz". `'e` is wrong.

### FL-R18-ADM-004 (minor) Cancelling a pending booking says it is already cancelled
- Repro: `POST /bookings/{id}/cancel` on a PENDING booking (seen through the API, not through a button).
- Expected: a sentence saying it waits for approval. Actual: 409 `already_cancelled`, "Rezervasyon zaten iptal edilmiş.", while the status stays PENDING.
- Hint: `services/bookings.py`, `b.status != BOOKED`.

### FL-R18-ADM-005 (minor) Reload during an import preview loses the screen's job
- Repro: `/import?kind=planning-list`, choose a file, "Önizle", reload.
- Expected: progress or preview continues. Actual: empty upload form. The job is listed only under "Son içe aktarmalar" on the first step (`/import`), so the user is likely to upload again.
- Hint: `components/import/import-wizard.tsx` shows the history at `step === 0` only; the job id is not in the URL.

### FL-R18-ADM-006 (minor, ux) Exam runs speak of classes
- Publish dialog of an exam run: "5 dersin dersliği yok", "173 ders", "144 ders"; the report says "sınav". Imported exam run banner: "Dersler yayımlanan çizelgedeki dersliklerinde".

### FL-R18-ADM-007 (minor, ux) Wizard "İleri" sits mid-screen on the phone
- Step 3 with nothing to add: `wizard-next` at y=424 of 844 (M-05 asks for the bottom 40 %). 44px high, reachable.

## Friction
- Browser back with a dialog or sheet open leaves the page (approvals goes to the dashboard) instead of closing the dialog.
- "Sorunlar 0" tab on the imported exam run while 94 exams are listed as unplaced under it.

## Left on the shared database
- Exam run 8 (unpublished, `r18-345`) with one forced time change on FZT264.
- One import preview job (Güz planning list, not applied).
- One cancelled booking (A 101) and one rejected request (A 102), both created by this round.
- Restored: A 105 exam capacity 60, test room, departments, draft, holiday, term week. Admin profile language set to `tr`.

```jsonl
{"issue":329,"result":"PASS","note":"94 unplaced exams each with a reason"}
{"issue":344,"result":"PASS","note":"exam_time on move and bulk-move; forced with reason"}
{"issue":345,"result":"PASS","note":"sentence in list, inspector, report"}
{"issue":346,"result":"PASS","note":"reason and next step per row"}
{"issue":347,"result":"PASS","note":"requested rooms named"}
{"issue":348,"result":"PASS","note":"both capacities on cards"}
{"issue":350,"result":"PASS","note":"switches to the run's term"}
{"issue":373,"result":"PASS","note":"marked and one-week move refused"}
{"issue":374,"result":"PASS","note":"asked, listed, marked"}
{"issue":376,"result":"PASS","note":"reads Holiday"}
{"issue":377,"result":"PASS","note":"closed sentence only"}
{"issue":359,"result":"PASS","note":"merge works; spelling-pair list not testable"}
{"issue":364,"result":"PASS","note":"bad codes refused at the field"}
{"issue":366,"result":"PASS","note":"422 with sentence"}
{"case":"R18-ADM-1","result":"PASS","severity":null,"viewport":"desktop","title":"studio reload keeps rules","hint":""}
{"case":"R18-ADM-2","result":"PASS","severity":null,"viewport":"desktop,phone","title":"wizard step kept on reload","hint":""}
{"case":"R18-ADM-3","result":"FAIL","severity":"minor","viewport":"desktop","title":"preview job not shown after reload","hint":"components/import/import-wizard.tsx"}
{"case":"R18-ADM-4","result":"PASS","severity":null,"viewport":"desktop,phone","title":"back decides nothing","hint":""}
{"case":"R18-ADM-5","result":"PASS","severity":null,"viewport":"desktop,phone","title":"reload applies no move","hint":""}
{"case":"R18-ADM-6","result":"PASS","severity":null,"viewport":"desktop","title":"back does not publish","hint":""}
{"case":"R18-ADM-7","result":"PASS","severity":null,"viewport":"desktop,phone","title":"unsaved warning, nothing saved","hint":""}
{"case":"R18-ADM-8","result":"PASS","severity":null,"viewport":"desktop,phone","title":"no user created","hint":""}
```
