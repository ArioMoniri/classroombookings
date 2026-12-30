# R19 admin persona: keyboard-only regression and re-test (TR, light)

Stack: http://127.0.0.1:3863 and API 8863, snapshot 52770e23, shared with two other testers. Stack date 2026-12-30/31.
Uptime at start: 21:14 UTC, up 2:52, load 14.4 / 12.3 / 10.1 (load stayed between 11 and 23).
Desktop 1440x900, keyboard only (Tab, Shift+Tab, arrows, Enter, Space, Esc, Ctrl+Z, documented keys). Phone 390x844, taps
(`coarse true, hoverNone true, controlHmd 44px`). Tablet 768x1024 only for #370.
Set-up through the API (requests of P. T. and A. T., one on-behalf booking, one invite, two test rooms).
Evidence: `/tmp/claude-0/s/763982244560/scratchpad/round-19/admin/` (`shots/`, scripts in `s/`).

## Re-test

| Issue | Result | Evidence seen |
|---|---|---|
| #365 | FIXED | Run #5: Enter pressed three times on "Yayınla" sent one `POST /runs/5/activate`; a second API activation gave 200 and no new audit row. Also a double Enter on the room delete confirm sent one `DELETE`. |
| #367 | FIXED | CRBS DSN is `type=password` with "Bağlantı dizesini göster/gizle"; audit start date 31.02.2026 says "Geçersiz tarih. Tarihi düzeltin ya da silin; filtre bu tarihle uygulanmaz." |
| #368 | FIXED | 390 px room list: "A 301" on one line, "Grupsuz" not clipped, no sideways scroll. |
| #370 | FIXED | "Davet bekliyor" and "30 gün kaldı · Administrator" read whole at 1440 and 768 px (`370-tablet.png`). |
| #311 | FIXED | "55 boş derslik" with "47 derslik daha göster" and a search field; A 206 found; one "Reddet, öner" rejected both periods with the suggestion. "Burada onayla" for a group is offered, not pressed. |
| #314 | FIXED | A. T.'s automatically rejected C 605 request is listed under "Karara bağlanan". |
| #315 | FIXED | Card shows "A. T.", note, "Çar 17 Mar P5 · ... istedi", "Aç"; P. T. gets 404 on A. T.'s request and the requester's own answer lists no competitor. |
| #316 | FIXED | Bell and mail: "Onaylayıcının önerisi: A 206, 15.03.2027 3.-4. ders 10:10-11:40." on its own line. |
| #317 | FIXED | Audit: "Aynı saat başka bir talebe verildi" only; cancel diff "Rezerve → İptal edildi". |
| #318 | FIXED | Admin booked for P. T., P. T. cancelled: bell entry with room, date, period and reason; no mail for it in the sink. Audit row names room and date. |
| #319 | FIXED | "Derslik kapalı" chosen with arrows, stored `room_closed`, reads "Derslik kapalı: Salon dolu." in bell and mail. |
| #349 | FIXED | Limit "5 days ahead" set on a draft; row and confirm say "Profil etkinken şu rezervasyonlar reddedilir: Bütün derslikler (5 günden ilerisi)." Not activated. |
| #351 | FIXED | Slow network: "Ekleniyor…" with `aria-busy`, intake "Yükleniyor…", job reads "Sırada"; no "starting". |
| #342 | FIXED | Scanned PDF, AI off: the file row has the sentence once and one reason line. The review list further down repeats the sentence (see ADM-004). |

## Cases

| Step | Result | Keys / taps | Viewport | Focus after main action; notes |
|---|---|---|---|---|
| R19-ADM-1 | PASS | 31 Tab to first row, arrows, Enter, `a` | desktop, phone | Heading of the next or same request. Documented keys are `D` reject and `R` other room (the case says `r` rejects). `A` on a list row opens the request; a second `a` in the drawer approves. |
| R19-ADM-2 | PASS | 39 Tab to "Yeni kullanıcı"; menu + Enter | desktop, phone screen | Create: "Yeni kullanıcı". Edit role and disable: the row's menu button. Tab stayed inside the edit dialog. |
| R19-ADM-3 | PASS | about 15 per object | desktop, phone screen | Z 997 (new block asked for by a second button) and a feature created; focus on the "Yeni ..." button. Deleting a room leaves focus on the body (ADM-001). |
| R19-ADM-4 | PASS | search, Enter, priority popover, arrows | desktop, phone screen | After save focus stays on the priority button. Opening the person page leaves focus on the body (ADM-001). Value set back. |
| R19-ADM-5 | PASS | grid arrows, Enter, "Taşı…", day select, Enter, Ctrl+Z | desktop, phone screen | Focus returns to "Taşı…"; undo restored ADS 253. The toast of a day-only move names no day (ADM-002). |
| R19-ADM-6 | PASS | rail buttons, scope, pre-check, generate | desktop, phone screen | Run #10 (Güz, week 1) generated; Esc on "Engel var" returns to "Planı oluştur". Changing the term drops focus to the body (ADM-001). |
| R19-ADM-7 | PASS | Tab, Enter, Space | desktop | Skip link first, order logical, `aria-expanded` toggles on the group buttons. |
| R19-ADM-8 | PASS | filters, Enter on a row, "Geri al" | desktop, phone screen | Undo confirm opens on "Vazgeç"; afterwards focus on the undone row. |

Phone readings (M-01/02/05) on rooms, users, approvals (with the other-room list), audit, moderation, timetable, generate,
weeks, onboarding, import: `scrollWidth 390`, no control under 44 px, no input under 16 px. Approve button y=788, 44 px (M-03).
No page errors, no response of 500 or above.

English in TR: none that is a defect. Twice the admin UI turned English mid-run and then Turkish again; the account is
shared (profile language read `tr` right after), so this is put down to the shared stack.

## Findings

### FL-R19-ADM-001 (minor) Keyboard focus falls to the body in four places
Repro, each seen twice unless said: (a) `/admin/rooms` > Derslikler > delete a room > "Sil" (deleting a feature keeps focus);
(b) `/moderation` > Enter on a person row > `/moderation/people/225`; (c) `/generate` > Kapsam > change "Dönem" with the arrows
or by typing; (d) `/import` > Enter on "Eski CRBS veritabanı" (read once).
Expected: focus on the next control, the new heading or the changed field (README 4.7). Actual: `document.activeElement` is `BODY`.
Hint: rooms delete confirm; person profile mount; studio scope card remount; import step change.

### FL-R19-ADM-002 (minor) The move toast names only the room, also when only the day changed
Repro: `/timetable` > ADS 253 (A 109, Mon 08:30) > "Taşı…" > Gün: Cumartesi > "Taşı".
Expected: the new day and time. Actual: "ADS 253 → A 109 taşındı" (undo: "Geri alındı: ADS 253 → A 109 taşındı").
Hint: move toast in `components/timetable`. Evidence: `shots/adm5-moved.png`.

### FL-R19-ADM-003 (minor, ux) "Engel var" opens with "Yine de oluştur" focused
Repro: `/generate`, Güz 2026-27, Oluştur > "Planı oluştur" (110 courses cannot be placed), Enter.
Expected: the safe choice "Önce düzelt" holds focus. Actual: `blocked-confirm-cancel` = "Yine de oluştur"; a second Enter
starts the run. Evidence: `shots/adm6-run.png`.

### FL-R19-ADM-004 (minor, ux) An unreadable scan still proposes a term
Repro: AI off, `/onboarding`, upload an image-only PDF.
Actual: besides the file row, a "Dönem kurulumu" proposal "Dönem TERM (normal dönem, 14 hafta)" at 30 % and a review item that
repeats the "okunabilir metin yok" sentence. Expected: nothing to approve from a file that was not read.
Evidence: `shots/342-scan.png`.

### FL-R19-ADM-005 (minor, ux) Small friction
An empty "Kişi sayısı" on "Yeni derslik" is saved as capacity 0 without a word. Audit rows of requests show only "#17"
(no room or date), and settings rows show keys (`smtp.port`, `bookings.approval_mode`). Long tab paths: 57 to the moderation
search, 77 to "Gelişmiş: hafta aralığı ekle".

## State left on the shared stack
Run #5 (Final 2026) is published (first published run of that term); the studio and term switcher then opened on Final 2026.
Run #10 (Güz, week 1, not published). Run #7: one move and its undo. Test users, the invite, the season-profile draft, the
week segment, the feature and rooms Z 997 / D 998 were removed; the empty building "Z Blok" stays (no delete endpoint found).
Intake jobs were left unwritten. A few test requests stay decided or cancelled (notes "R19 adm ..."); approval mode unchanged.

```jsonl
{"issue":365,"result":"PASS","note":"one activate request, second activation without audit row"}
{"issue":367,"result":"PASS","note":"DSN password field with show; date sentence"}
{"issue":368,"result":"PASS","note":"code one line, group whole at 390"}
{"issue":370,"result":"PASS","note":"invite status whole at 768 and 1440"}
{"issue":311,"result":"PASS","note":"all free rooms, search, one group decision with suggestion"}
{"issue":314,"result":"PASS","note":"auto-rejected request listed under decided"}
{"issue":315,"result":"PASS","note":"name, note, periods, time shown"}
{"issue":316,"result":"PASS","note":"formatted suggestion in bell and mail"}
{"issue":317,"result":"PASS","note":"reasons and states Turkish"}
{"issue":318,"result":"PASS","note":"bell entry for the booker, no mail"}
{"issue":319,"result":"PASS","note":"Derslik kapali stored and shown"}
{"issue":349,"result":"PASS","note":"limit set; row and confirm name refused bookings"}
{"issue":351,"result":"PASS","note":"gerund + aria-busy; no starting"}
{"issue":342,"result":"PASS","note":"sentence once on the row with a reason line"}
{"case":"R19-ADM-1","result":"PASS","severity":null,"viewport":"desktop+phone","title":"approvals by keyboard","hint":""}
{"case":"R19-ADM-2","result":"PASS","severity":null,"viewport":"desktop+phone","title":"users by keyboard","hint":""}
{"case":"R19-ADM-3","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"room delete drops focus","hint":"FL-R19-ADM-001"}
{"case":"R19-ADM-4","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"person page opens with focus on body","hint":"FL-R19-ADM-001"}
{"case":"R19-ADM-5","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"move toast omits the day","hint":"FL-R19-ADM-002"}
{"case":"R19-ADM-6","result":"PASS","severity":"minor","viewport":"desktop+phone","title":"term change drops focus; blocked dialog default","hint":"FL-R19-ADM-001/003"}
{"case":"R19-ADM-7","result":"PASS","severity":null,"viewport":"desktop","title":"sidebar by keyboard","hint":""}
{"case":"R19-ADM-8","result":"PASS","severity":null,"viewport":"desktop+phone","title":"audit by keyboard","hint":""}
```
