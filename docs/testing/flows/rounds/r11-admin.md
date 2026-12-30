# Round 11 · ADM (admin) · setup, rooms, rules, e-mail, integrations, identity providers (TR)

Stack: web :3811, API :8811, snapshot `ecfab292`, stack date 2026-12-30. `uptime` at start load 14.9 / 14.0 / 9.9, at end 18.0 / 14.5 / 12.8. Shared database with the naive and academician testers. Current term Bahar 2027; D1 2027-02-04, D2 2027-02-08, D5 2027-03-04.
Evidence (E): `/tmp/claude-0/s/763982244560/scratchpad/round-11/admin/shots/`. Re-test duty skipped by instruction.

Coverage limits: desktop 1440 for every case; phone 390 touch for M-01/02/03 on the admin screens, the create sheets, setup sheet and features. Not run: photo lightbox, tap counts for every step, landscape, keyboard-only, `/admin/access`.

## Results

| Case | Result | Note |
|---|---|---|
| ADM-1 users, IA, role change | PASS | 7 sidebar hubs; Kurulum 6 sections / 23 pages (5+4+4+2+4+4); `/settings` 2 tabs. `deneme.test` created, edited, disabled, re-enabled; `personel.test` to Planlamacı and back |
| ADM-2 limited role, Z 999 | FAIL | No escalation (server refuses, 403). Z 999 has 40 seats, exam 20, photo. Findings 003, 006 |
| ADM-3 booking rules | FAIL | Quiet hours, blackout and limit saved; `policy-why` shows the blackout reason. Finding 002 |
| ADM-4 features, approval rule | FAIL | "Akıllı tahta" on A 105, in `/rooms/facets`; 8 starter features. Findings 002, 007 |
| ADM-5 slots, solver | PASS | 30 dk blocks and one weight saved, audit rows present |
| ADM-6 holiday, periods, profiles | PASS | Holiday saved; P11 ends 17:20 (1 booking time followed). Proposal refused honestly (needs 5 manual edits); hand-made profile stays a draft until "Onayla ve etkinleştir" |
| ADM-7 e-mail | PASS | Custom SMTP to the sink, DNS check honest (SPF/DMARC missing), test "Gönderildi", subject changed and mailed. Finding 004 |
| ADM-8 integrations, IdPs | PASS | Loopback webhook refused with the SSRF reason; secret shown once; Google and OIDC saved disabled; hidden on `/login`; local admin login works |
| M-01 (phone) | PASS | no sideways page scroll on the screens measured |
| M-02 (phone) | FAIL | breadcrumb links are 15 px high on every admin page (minor) |
| M-07 features | FAIL | finding 007 |

## Findings

### FL-R11-ADM-001 (major) Invitation mail has no link when the panel address is empty, and the admin is told it was sent
- Repro: `integrations.public_url` empty; `/admin/users` > Kullanıcı davet et (`davet.test`), Davet et; read the mail; then row menu > Daveti yenile.
- Expected: a link in the mail, or a refusal / warning naming the missing panel address.
- Actual: toast "Davet e-postası gönderildi"; both mails say "Açılan sayfada…" but hold no URL in text or HTML; the API returns `link: null`.
- Hint: `backend/app/services/identity/invites.py` `invite_link` returns None and `send_invite_email` still sends.
- Evidence: E `a1-invited.png`; mail-r11 `0007.eml`, `0008.eml` (no link), `0009.eml` (link, after the address was set).

### FL-R11-ADM-002 (major) Room type is a free-text box; a natural word is saved and matches no room
- Repro: `/admin/booking-rules` > Yeni kural > Derslik türü, type "Bilgisayar laboratuvarı", set a limit, Kaydet. `/admin/approval-rules` > Yeni kural > Derslik türü, type "Laboratuvar", Kaydet.
- Expected: a list of the existing types, or a refusal when no room has the type.
- Actual: both saved and shown as enabled ("Derslik türü · LABORATUVAR"); rooms carry only the codes `PC` and `TIP`, so neither rule ever applies. No warning.
- Hint: `booking_policies.py` / `approvals.py` compare the text with `room.tags`.
- Evidence: E `a3-tag-label-saved.png`, `a4-rule-label-saved.png`.

### FL-R11-ADM-003 (major) A user-admin role is offered roles that are all refused, with raw permission codes
- Repro: role "Kullanıcı yöneticisi" (Kullanıcılar + the two default booking permissions); sign in as `limited.admin`; Yeni kullanıcı; choose Öğretim elemanı, İzleyici or Planlamacı; Oluştur.
- Expected: these options disabled like "Yönetici (eksik: …)", under the line "Sizde olmayan yetkileri içeren roller seçilemez".
- Actual: all three selectable, all refused: "'Teacher' rolünü veremezsiniz; … book_recur.view_other_notes, book_single.view_other_notes" (Planner lists 18 codes). This role cannot create a teacher, and its own role is not in the list.
- Hint: role options mark only ADMIN; refusal text in `api/v1/users.py` `guard_privileged`.
- Evidence: E `a2-lim-grant-planner.png`, `a2-lim-grant-TEACHER.png`, `a2-lim-grant-VIEWER.png`.

### FL-R11-ADM-004 (major, KVKK) Mail template preview and test mail carry full personal names
- Repro: `/admin/email` > Şablonlar > "Talep onaylandı" or "Talep reddedildi"; read the preview; "Test gönder".
- Expected: initials or a neutral placeholder.
- Actual: the sample approver is a full first name and surname (initials G. A.), in the preview and in the sent mail; other samples use full names too.
- Hint: `backend/app/emails/samples.py` (lines 50–65). The test mail also links to a sample host, not the panel.
- Evidence: E `a7-tpl-preview-masked.png` (name masked by the tester); mail-r11 `0019.eml`.

### FL-R11-ADM-005 (minor) A pending local invite is shown as a Microsoft account
- Repro: invite with no provider configured; look at the row and its menu; Daveti yenile; look again.
- Expected: "Yerel · davet" (API: `provider: local`).
- Actual: "Microsoft · davet"; menu says "Bu hesap Microsoft ile giriş yapıyor. Parola … orada yönetilir". The dialog field is also called "Microsoft hesabı (e-posta)". After acceptance the row reads "Yerel".
- Evidence: E `a1-davet-menu.png`, `a1-davet-renew.png`.

### FL-R11-ADM-006 (minor) Z 999 is in "A Blok" for the admin and in "Z Blok" everywhere else
- Repro: Yeni derslik "Z 999", group A Blok, 40 seats; confirm "Z Blok … bu derslikle birlikte eklenecek". Compare `/admin/rooms` > Derslikler, `/rooms` and `/rooms/88`.
- Expected: one block, and no new block if the group decides it.
- Actual: admin list and edit sheet "A Blok"; `/rooms` and the room page "Z Blok"; the Z building is created and left empty.
- Hint: `room_admin.py` `update_room` moves the building to the group's; `frontend/src/lib/api/adapters.ts:56` derives the block from the code.
- Evidence: E `r-z999-admin.png`, `r-z999-list.png`, `r-z999-detail.png`.

### FL-R11-ADM-007 (minor) Features are a sideways-scrolling table at 390, not cards
- Repro: phone, `/admin/rooms` > Özellikler.
- Expected: M-07 cards.
- Actual: two tables, 533 and 1306 px wide in a 358 px box; type, tag and actions are off screen.
- Evidence: E `m-features.png`.

### FL-R11-ADM-008 (minor) English and internal names in the Turkish interface
- Repro: `/admin/roles` (any role): group headings "ai" and "calendar". Yeni özellik: icon choices are named "presentation", "projector", … (label and tooltip). `/admin/integrations`, Telegram card: "Eksik: … bot_token, webhook_secret, bot_username".
- Expected: Turkish words.
- Evidence: E `r-roles-english.png`, `r-icons.png`, `r-telegram-raw.png`.

### FL-R11-ADM-009 (minor, ux) Setup friction
- Disabling a user takes 5 clicks (menu > Düzenle > Gelişmiş > switch > Kaydet); no row action.
- A user can be created with no password and no invite or mail, without a warning.
- Exam capacity and photo are not on the create sheet (a second edit).
- "Başlangıç kataloğu" adds 8 features in one click, no preview or undo.
- "Anahtarı yenile" rotates a webhook secret with no confirmation (delete asks).
- Quiet hours are typed as clock times; "after P9" cannot be picked.
- With rules present and mode "every request first", the approval-rules page does not say the rules are ignored, and has no mode switch.
- Each mail template is marked "Gönderiliyor" (reads as "sending now"; "Açık" is meant).
- LDAP card button is read out as "… Yapay zekâ ekranında yönet".

## Shared-stack notes
- The tester's script approved the academician's B 406 request (#1) by mistake while approving the staff request; noted in the hand-over file.
- Left in place: approval mode `rules`, the three booking rules, approval rule, holiday, P11 end 17:20, 30 dk blocks, one solver weight, draft profile, department "Podoloji Deneme", Google + OIDC providers (disabled). Panel address set for the invite test, then cleared.

```jsonl
{"case":"R11-ADM-1","result":"PASS","severity":"minor","viewport":"desktop","title":"users and role change work","hint":"ux 009"}
{"case":"R11-ADM-2","result":"FAIL","severity":"major","viewport":"desktop,phone","title":"limited admin offered refused roles; Z 999 block mismatch","hint":"003,006"}
{"case":"R11-ADM-3","result":"FAIL","severity":"major","viewport":"desktop,phone","title":"free-text room type matches nothing","hint":"002"}
{"case":"R11-ADM-4","result":"FAIL","severity":"major","viewport":"desktop,phone","title":"approval rule type matches nothing; features table at 390","hint":"002,007"}
{"case":"R11-ADM-5","result":"PASS","severity":null,"viewport":"desktop,phone","title":"slots and solver saved","hint":""}
{"case":"R11-ADM-6","result":"PASS","severity":null,"viewport":"desktop,phone","title":"holiday, period, draft profile","hint":""}
{"case":"R11-ADM-7","result":"PASS","severity":"major","viewport":"desktop,phone","title":"works; sample names in preview","hint":"004"}
{"case":"R11-ADM-8","result":"PASS","severity":"minor","viewport":"desktop,phone","title":"SSRF refused, IdPs disabled","hint":"008"}
```
