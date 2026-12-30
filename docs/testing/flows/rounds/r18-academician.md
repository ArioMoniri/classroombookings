# R18 · academician · reload mid-flow and the back button (TR, dark)

Snapshot: 52770e23 · web :3861, API :8861 · Chromium (/opt/pw-browsers/chromium) · desktop 1440x900, phone 390x844 (touch), tablet 768x1024 only for #335.
Load: 10-19 on 4 cores; no timing numbers are reported. Stack date 31 Dec 2026.
Accounts: academician (README §2); admin to set up #372, #375, #339 and #340.
Evidence: `<scratchpad>/round-18/academician/{shots,scripts,logs}` (not committed). Names on screenshots are initials.
Dark theme was forced through the browser setting and storage; no surface stayed light on the screenshots looked at (not every screenshot was opened).

## Re-test

| Issue | Result | Evidence |
|---|---|---|
| #372 | FIXED | Holiday on Mon 16 Nov: Derslerim says "Tatil: Deneme tatili, Ders yok"; downloaded .ics and room feeds A 308 / A 105 (signed in and token) carry that day only as CANCELLED; the timetable hatches the day. |
| #378 | FIXED | Week of 28 Dec: "Dönem 27 Aralık 2026 tarihinde bitti", Next disabled; week of 14 Sep: "21 Eylül tarihinde başlıyor", Previous disabled. |
| #375 | FIXED | Weekly booking across a holiday week (5-11 Apr 2027): the date is a row "Tatil · ACA deneme haftası, Atlanır"; summary "1 tatil" (`shots/series-preview.png`). |
| #337 | FIXED | 2 s delay, three presses: header named each asked week with "Yükleniyor…", list `aria-busy` at 0.6 opacity, requests 16, 9, 2 Nov. |
| #335 | FIXED | 768x1024: title at y 60, buttons at y 130, no overlap. |
| #340 | FIXED | Move sheet: "Hafta" with "Sadece 8. hafta", "Başlangıç haftası" with "tarihinden itibaren". |
| #339 | FIXED | PSI 213 moved for week 8 only: header stays "4 ders" in weeks 1, 8, 9. |
| #338 | FIXED | File step: "Dosyada 48 etkinlik var; hepsi geçmiş tarihli." |
| #336 | FIXED | 720x450, 600-character note: focus on the note (`aria-invalid`), error at the note, above the footer. |
| #369 | FIXED | Double click (desktop) and double tap (phone): one DELETE each, one message; a further DELETE answers 204 and adds no audit row. |
| #265 | STILL OPEN (helper row only) | Card, checklist row and full load: section in view, heading focused. Helper row "Takvimime ekle · Göster": focus goes to the guide's "Anladım", not the heading; the scroll lands late (not in view after 4 s on desktop, in view after 12 s); on the phone the heading ends at y -8, under the top bar. |
| #264 | FIXED | Checklist "Profilinizi tamamlayın · Ad ve dil" is done for an account without a department. |
| #268 | FIXED | First welcome card is "Derslerim" (desktop and phone) and opens /my-classes. The design text was not checked. |
| #266 | FIXED | Helper finds PSY 277 and PSY 213 under "Derslerim ve taleplerim" and opens Taleplerim (Güz); MBG 034 and ING 302 give nothing. |

## Cases

| Case | Viewport | Result | Taps / focus after main action | Note |
|---|---|---|---|---|
| R18-ACA-1 wish sheet reload | desktop, phone | PASS | - | Sheet closed, nothing saved, note empty on reopening. |
| R18-ACA-2 week then reload | desktop, phone | PASS | - | `?date=2026-12-07` kept, same week. |
| R18-ACA-3 withdraw confirm then back | desktop, phone | FAIL | - | Nothing withdrawn, dialog gone, but the browser also leaves Taleplerim (001). |
| R18-ACA-4 2FA setup reload | desktop, phone | PASS | - | After reload no sheet, status "Kapalı", "Aç" offered again. A second run of the setup was not finished. |
| R18-ACA-5 passkey add reload | desktop, phone | BLOCKED | - | Passkeys need a public https address on this stack. |
| R18-ACA-6 term switch then back | desktop, phone | FAIL | - | The term is not in the history; back leaves the page (002). |
| R18-ACA-7 bell panel reload | desktop, phone | PASS | - | Count 1 before and after; no write request; panel closed. |

Phone readings (Derslerim, wish sheet, welcome sheet, bell panel, 2FA sheet, helper): coarse pointer, width 390/390, no text under 11 px,
no button or input under 44 px in the sampled set, except one 125x16 link on /profile. Full M-02/03/05 sweeps and M-12 were not run.
English words in TR mode: none besides product names.

## Issues

### FL-R18-ACA-001 (minor) Back with the withdraw confirmation open leaves the page
- Repro: Derslerim, then Taleplerim (Güz), "Geri çek" on a pending wish, browser back. Both viewports.
- Expected: the dialog closes, the page stays.
- Actual: the browser goes to the previous page. Nothing is withdrawn. The wish sheet behaves the same way (typed text is lost).
- Evidence: `scripts/w2.mjs`, `shots/withdraw-desktop.png`
- File hints: `components/moderation/my-wishes.tsx`, `components/ui/sheet.tsx`.

### FL-R18-ACA-002 (minor) The chosen term in Taleplerim is not kept by back
- Repro: Derslerim, then Taleplerim, choose Güz, choose Bahar 2026, browser back.
- Expected: Güz again.
- Actual: back to Derslerim; the address stays `/moderation/me` through both choices, although `?term=2` is read when a link carries it.
- Evidence: `scripts/c1.mjs`
- File hints: the term switch on `/moderation/me` (`mine-term-*`).

### FL-R18-ACA-003 (minor) The phone page is narrower while the helper's guide card is open
- Repro: phone, helper, "takvim", "Takvimime ekle · Göster".
- Actual: `main` and the top bar end at x 334 of 390 (cards at x 318), leaving an empty strip on the right.
- Evidence: `shots/helper-cal-phone-6s.png`

### FL-R18-ACA-004 (minor, ux) "No result" in the helper gives unrelated advice
- Repro: helper, `MBG 034` as the academician.
- Actual: "Yardımcı şu an kapalı. Yazımı kontrol edin ya da Yardım › Turu yeniden başlat'ı deneyin." Restarting the tour does not help a search.

### FL-R18-ACA-005 (minor, ux) A week of the next term says the last term has ended
- Repro: `/my-classes?date=2027-02-08` (inside Bahar 2027, nothing published).
- Actual: "Dönem 27 Aralık 2026 tarihinde bitti (Güz 2026-27)", Next disabled. Nothing says that Bahar 2027 exists and is not published yet.
- Evidence: `scripts/p3.mjs`

## Seen once, not filed

- Move sheet under load 19: "Sunucu kontrolü: uygun" and an enabled "Taşı" were on screen for a move to Thursday, the server then refused
  it with a conflict. A second run, with a longer wait, showed the conflict in the sheet before the press (related to #326).

## Left on the shared stack

- Run 7: PSI 213 week 8 was moved and moved back; its week-8 row is still a separate row (lock released).
- Holidays added for the checks are removed. The academician's calendar consent and test feed link are withdrawn; test wishes are withdrawn.
- The academician's welcome tour was restarted several times.

```jsonl
{"case":"RETEST","issue":372,"result":"PASS","viewport":"desktop","title":"holiday removes classes from my classes, ics and room feeds"}
{"case":"RETEST","issue":378,"result":"PASS","viewport":"desktop","title":"term ended / not started is said, button disabled"}
{"case":"RETEST","issue":375,"result":"PASS","viewport":"desktop","title":"holiday week listed as skipped in series preview"}
{"case":"RETEST","issue":337,"result":"PASS","viewport":"desktop","title":"busy week and three presses"}
{"case":"RETEST","issue":335,"result":"PASS","viewport":"tablet","title":"no overlap at 768"}
{"case":"RETEST","issue":340,"result":"PASS","viewport":"desktop","title":"week select label follows scope"}
{"case":"RETEST","issue":339,"result":"PASS","viewport":"desktop","title":"class count of the shown week"}
{"case":"RETEST","issue":338,"result":"PASS","viewport":"desktop","title":"file step counts past events"}
{"case":"RETEST","issue":336,"result":"PASS","viewport":"desktop","title":"note error focused and clear of footer"}
{"case":"RETEST","issue":369,"result":"PASS","viewport":"desktop,phone","title":"one withdraw per double press"}
{"case":"RETEST","issue":265,"result":"FAIL","viewport":"desktop,phone","severity":"minor","title":"helper row does not focus the calendar heading","hint":"card, checklist and full load pass"}
{"case":"RETEST","issue":264,"result":"PASS","viewport":"desktop","title":"profile row done without department"}
{"case":"RETEST","issue":268,"result":"PASS","viewport":"desktop,phone","title":"My classes card first"}
{"case":"RETEST","issue":266,"result":"PASS","viewport":"desktop,phone","title":"helper finds own course"}
{"case":"R18-ACA-1","result":"PASS","viewport":"desktop,phone","title":"wish sheet reload saves nothing"}
{"case":"R18-ACA-2","result":"PASS","viewport":"desktop,phone","title":"week survives reload"}
{"case":"R18-ACA-3","result":"FAIL","severity":"minor","viewport":"desktop,phone","title":"back with confirm open leaves the page","hint":"my-wishes.tsx"}
{"case":"R18-ACA-4","result":"PASS","viewport":"desktop,phone","title":"2FA setup reload leaves it off"}
{"case":"R18-ACA-5","result":"BLOCKED","viewport":"desktop,phone","title":"passkeys need https"}
{"case":"R18-ACA-6","result":"FAIL","severity":"minor","viewport":"desktop,phone","title":"term switch not in history","hint":"moderation/me term switch"}
{"case":"R18-ACA-7","result":"PASS","viewport":"desktop,phone","title":"bell panel reload marks nothing"}
```
