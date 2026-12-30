# R19 · academician · 2026-12-30/31

Snapshot: 52770e23 · web :3863 API :8863 (shared stack) · `uptime` start 21:14 (load 12), during the run load up to 28 on 4 cores, end:  22:05:53 up  3:43,  0 user,  load average: 14.28, 14.89, 16.64
Account: A. T. (`akademisyen.test`), TR, light · desktop 1440×900 keyboard only (Tab, Shift+Tab, arrows, Enter, Space, Esc, Ctrl+K) · phone 390×844 touch for a short M-01/M-02 pass
Admin account used for re-test set-up and for the admin screens of #323, #326, #352, #355. Temporary user "T. T." (created, then disabled) for #274 and ACA-3.
Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-19/academician/` (not committed)

Harness: Chromium headless shell 1243 (the 1194 build of README §3 is not on this host). Keys were counted by script.

## Re-test

| Issue | Verdict | Evidence (one line) |
|---|---|---|
| #312 | FIXED | One button asked for the suggested room for one period and for a P13–P14 submission; a taken room said "artık boş değil" and offered three free rooms (`312-*.png`) |
| #313 | FIXED | Approved while the dialog was open: toast "onaylanmış; geri çekilemez", dialog closed, row "Onaylandı", focus on the row |
| #316 | FIXED | Bell and mail: "Gerekçe: Salon dolu. Onaylayıcının önerisi: C 606, 18.02.2027 13. ders 18:00-18:40" (the in-app timeline still writes "P13") |
| #323 | FIXED | "ZZZ 999" and "BME 102" say nothing was found and what can be searched |
| #326 | FIXED | All-weeks forced move in draft run #8: old checks gone, "Yeni yer denetleniyor…" shown with the class request held 6 s, conflict in Turkish naming MBG 129 (see 002 for one week) |
| #332 | FIXED | Cancelled booking: row "İptal edildi" with a history line; a two-period request shows P13 Onaylandı / P14 İptal edildi. Recurring series not testable (role may not book recurring) |
| #333 | FIXED | 720×450, /reserve and /find-room (with recent searches): no focused control hidden in 80+ Tab stops |
| #354 | FIXED | "EN" on /settings, then GET /auth/profile returned `en` |
| #357 | FIXED | Slow API: bell panel shows a spinner with "Yükleniyor…"; tiles keep their names (`357-early.png`) |
| #352 | FIXED | Exam run #9 "604/609 sınav yerleşti"; PTL252 note Turkish only (see 005) |
| #355 | FIXED | Habit opened and saved unchanged: no request sent, toast "Değişiklik yapılmadı." |
| #356 | FIXED | Exam search, 60 people: "Listede olmayanlar: 49 dersliğin sınav kapasitesi yetmiyor." (no bookable room lacks an exam capacity here, so the second number could not appear) |
| #274 | FIXED | EN checklist row "Profile › Calendar" (screen); booking card text "Thursday, 4 Feb 2027" (read from the card API: the card did not open in the browser with AI off) |
| #273 | FIXED | EN /reserve chips "Computer lab", "Medical faculty room"; room details "Block A" |

## Cases

| Case | Viewport | Result | Keys | Focus after the main action | Note |
|---|---|---|---|---|---|
| R19-ACA-1 | desktop | PASS | 32 Tab to the withdraw button | "Tercihlerim" heading | Wish PSY 277 → A 101 sent and withdrawn; "Geçmişim" opens the history |
| R19-ACA-2 | desktop | PASS | 3 weeks back with Enter | stays on "Önceki hafta" | Class rows are plain text: there is no class detail to open |
| R19-ACA-3 | desktop | PASS | 1 Tab, Space, Shift+Tab, 6 digits | main | Remember box works; second sign-in skipped the code |
| R19-ACA-4 | desktop | **FAIL** | – | leaves the dialog | Withdraw dialog and booking sheet trap; a dialog opened from a sheet does not (001) |
| R19-ACA-5 | desktop | PASS | Ctrl+K, typing, Enter | `<body>` | Opens /my-classes (004) |
| R19-ACA-6 | desktop | PASS | 19 Tab to the bell | Esc → bell; Enter → the request row | Arrows do nothing in the panel (003) |
| R19-ACA-7 | desktop | PASS | 25 Tab to the select | "Kaydet" / "Save" | TR → EN → TR, saved each time |
| M-01 / M-02 | phone | PASS | – | – | /my-bookings, /moderation/me, /my-classes, first screen only; touchState coarse, hoverNone, 44px. M-03, M-05 and scrolled parts NOT RUN |

## Issues

### FL-R19-ACA-001 (major) Tab leaves a confirmation that was opened from a sheet
- Repro: /my-bookings, Tab to an upcoming booking, Enter, "Rezervasyonu iptal et", Enter. The focus is in "Gerekçe". Press Tab.
- Expected: Vazgeç, then İptal et; the focus stays in the dialog.
- Actual: focus jumps to the sheet behind (Tabloda göster, Rezervasyonu iptal et, Düzenle, Kapat) and cycles there; "İptal et" cannot be reached. Shift+Tab reaches the dialog's close button, then also leaves. Repeated on fresh pages. After Esc the focus is on "Tabloda göster", not on the opener.
- Way round: tick the booking in the list and use the bulk cancel.
- Hint: `components/ui/focus-trap.ts` `trapTabKey`. The sheet's `onKeyDown` also receives keys from the portalled dialog (React bubbles through portals), finds the active element "outside" and moves it to its own first control. Ignore events whose target is not inside `root`. Other dialogs opened from sheets are likely affected.
- Evidence: `confirm-cancel.png`

### FL-R19-ACA-002 (minor) After a one-week forced move the panel shows the other weeks under the moved week's conflict
- Repro: draft run board, week 2, pick up BCT 133, move to A 102, choose "Sadece 2. hafta", reason, "Yine de taşı".
- Expected: the panel shows the moved week (A 102).
- Actual: header "Çakışma: A 102 … MBG 129", body "Yerleşim: A 101", "Haftalar 3–14", green "A 101 bu saatte boş". Still so 12 s later.
- Evidence: `326-final.png`

### FL-R19-ACA-003 (minor, ux) Arrow keys do nothing in the notification panel
- Repro: open the bell with Enter, press ArrowDown. The focus stays on "Tümünü okundu say"; only Tab moves.

### FL-R19-ACA-004 (minor) Focus is on the page body after the palette opens a page
- Repro: /my-bookings, Ctrl+K, "Derslerim", Enter.

### FL-R19-ACA-005 (minor) An exam run still says "ders" in one issue text
- /runs/9, "Periyotları kısmen kapsayan sınavlar": "…; ders, en az yarısını kapsadığı periyotlara yerleştirildi."

### FL-R19-ACA-006 (minor) English date order and tag in two places
- EN command palette: "Book a room: A 207 · Thursday, February 4" (elsewhere "Thu 4 Feb"). EN room details list the tag "TIP".

## Friction (not bugs)
- Reaching a request row on /my-bookings takes 26 Tab presses, the first upcoming booking 37.

## Shared-stack side effects (please read)
- While setting up #332 I approved, then cancelled, request #16 (C 605, 17 Mar, note "R19 adm yarisan A.T."), which was not mine: it belongs to the admin lane. Admin results that depend on it may be wrong.
- Left behind: draft run #8 (week-1 forced move of BCT 133 to A 102; the published run #7 is unchanged), exam run #9 "R19 aca 352", one learning refresh, requests and bookings in A 207 / C 606 (Feb–Mar 2027), disabled user #7.
- Academician language is back to TR. No setting was changed.

```jsonl
{"case":"R19-ACA-1","result":"PASS","severity":null,"viewport":"desktop","title":"Taleplerim by keyboard","hint":""}
{"case":"R19-ACA-2","result":"PASS","severity":null,"viewport":"desktop","title":"My classes by keyboard","hint":""}
{"case":"R19-ACA-3","result":"PASS","severity":null,"viewport":"desktop","title":"2FA sign-in by keyboard","hint":""}
{"case":"R19-ACA-4","result":"FAIL","severity":"major","viewport":"desktop","title":"Tab leaves a confirmation opened from a sheet","hint":"components/ui/focus-trap.ts"}
{"case":"R19-ACA-5","result":"PASS","severity":"minor","viewport":"desktop","title":"Palette opens My classes; focus on body","hint":""}
{"case":"R19-ACA-6","result":"PASS","severity":"minor","viewport":"desktop","title":"Bell by keyboard; arrows do nothing","hint":""}
{"case":"R19-ACA-7","result":"PASS","severity":null,"viewport":"desktop","title":"Language switch by keyboard","hint":""}
{"case":"RETEST","issue":312,"result":"PASS"}
{"case":"RETEST","issue":313,"result":"PASS"}
{"case":"RETEST","issue":316,"result":"PASS"}
{"case":"RETEST","issue":323,"result":"PASS"}
{"case":"RETEST","issue":326,"result":"PASS"}
{"case":"RETEST","issue":332,"result":"PASS"}
{"case":"RETEST","issue":333,"result":"PASS"}
{"case":"RETEST","issue":354,"result":"PASS"}
{"case":"RETEST","issue":357,"result":"PASS"}
{"case":"RETEST","issue":352,"result":"PASS"}
{"case":"RETEST","issue":355,"result":"PASS"}
{"case":"RETEST","issue":356,"result":"PASS"}
{"case":"RETEST","issue":274,"result":"PASS"}
{"case":"RETEST","issue":273,"result":"PASS"}
```
