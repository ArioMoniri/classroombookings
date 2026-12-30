# Round 9 · ADM (admin) · KVKK screens, public pages, audit (TR)

Stack: web :3790, API :8790, snapshot `03580411`, 2026-12-30. `uptime` at start: load 9.47, 11.28, 10.76; at end: 3.58, 4.29, 6.37. Shared database with the naive and academician testers.
Evidence folder (E): `/tmp/claude-0/s/763982244560/scratchpad/round-9/admin/shots/`.
Re-test duty for `fixed-pending-retest` issues: skipped by instruction (round 8 does it).

Coverage limits: phone (390, touch) was run for the ADM-1, 2, 6 and 8 screens, the certificate check and the P1 export/erase request. ADM-3, 4, 5 (admin side), 7 were desktop only. Tap counts and the full MOBILE.md battery were not recorded. English UI was not tested.

## Results

| Case | Result | Note |
|---|---|---|
| R09-ADM-1 inventory + CSV | FAIL | CSV downloads; several per-person tables missing (003). Phone: no sideways scroll |
| R09-ADM-2 notice versions | FAIL | TR+EN v1 created (600-char TR), preview, published, dated; sign-in shows no link to it (002) |
| R09-ADM-3 AI default | PASS | Saved value `excluded` (`GET /settings` `kvkk.ai_personal_default`), card shows "Hayır sayılır … (varsayılan)" as saved. Not changed. `GET /ai/policy` does not carry this field |
| R09-ADM-4 retention | FAIL | Audit set to 400 days, run, run audited (`kvkk.retention`), rule switched off again; no count before deletion (004). No rows that old exist, so removal is unverified |
| R09-ADM-5 DSR for P1 | FAIL | Export only P1's own records, erase works, no undo, learned priors 18 → 0 and still 0 after a refresh, login refused. No typed confirm (005), raw keys (006) |
| R09-ADM-6 audit | FAIL | Actor + type filters, diff, CSV, daily chart (phone toggle), filter sheet work; English diff labels (007). Undo blockers NOT RUN (no move older than the window) |
| R09-ADM-7 public switch | PASS | On: `/public`, `/public/rooms/A105`, `/public/buildings/A` render, no names; `/public/rooms/XYZ` unavailable. Off: all unavailable. Both audited. Findings 008, 009 |
| R09-ADM-8 access checker | FAIL | Permission list with "rolden / yok"; no one-sentence verdict naming the rule; "can planner publish" cannot be asked (010). Phone: no sideways scroll |
| New 1: DSR export mails and codes | PASS | P1 had a password reset mail with a code: export shows "(one-time password reset code; not stored)"; the code and no URL/token appear in any file. `channel_link_codes` is empty (no channel is switched on), so codes were not exercised with data |
| New 2: Microsoft certificate | PASS | Step 3: made (valid to 29.12.2028), removed, `client_auth` stayed `secret`, provider never enabled. Finding 012 |

P1 was a test account `p1.test` ("E. E.") created for this case and linked to instructor 125. It is erased. Cleanup: temporary public URL cleared, draft Microsoft provider deleted, public pages off, audit retention off. Left in place: notice v1 (TR, EN). DSR request 5 is the academician's and was not touched.

## Findings

### FL-R9-ADM-001 (major) Profile calendar card breaks when the person has an old-style calendar link
- Repro: give a user a link through `POST /calendar/feeds/tokens` (the call the old "Takvim aktarımı" section makes; here sent by API), with calendar consent; open `/profile` as that user. Repeat in a new browser.
- Expected: the card lists the link and lets the person revoke it.
- Actual: "İşlem sunucuda tamamlandı ama yanıtı okunamadı. Sayfayı yenileyin." All calendar calls answer 200.
- Hint: `GET /calendar/subscriptions` returns `scope_kind: null` for a legacy link; `Subscription.scope_kind` is `z.string()` in `frontend/src/lib/api/calendar-export.ts`.
- Evidence: E `A5-02-calendar-error.png`.

### FL-R9-ADM-002 (major) The published KVKK notice is not reachable from the sign-in page
- Repro: publish a notice in `/admin/kvkk?tab=notice`; open `/login` signed out (done twice).
- Expected: a notice link with the current version and date (case USR-1 / ADM-2).
- Actual: no notice link at all.
- Hint: `signin-kvkk` renders only when `org.kvkk_notice_url` is set (`components/auth/signin-shell.tsx`); `GET /public/privacy-notice` has no screen.
- Evidence: E `A2-06-signin-notice.png`.

### FL-R9-ADM-003 (major) Data inventory leaves out per-person tables
- Repro: `/admin/kvkk?tab=inventory`, "CSV indir"; search the CSV and the screen.
- Expected: consents, data requests, AI usage, notice acknowledgements and wishes are listed (feature 45).
- Actual: `consents`, `dsr_requests`, `ai_usage`, `notice_acks` are in no row; no row names wishes.
- Hint: `DATA_CLASSES` in `backend/app/services/kvkk.py`.
- Evidence: E `A1-01-inventory.png`, `../inventory.csv`.

### FL-R9-ADM-004 (major) "Şimdi uygula" deletes without saying how much
- Repro: `/admin/kvkk?tab=retention`, switch a rule on, "Şimdi uygula".
- Expected: a dry count per data type before the irreversible run.
- Actual: dialog says only that records past their age are deleted; counts appear after.
- Evidence: E `A4-02-run-confirm.png`.

### FL-R9-ADM-005 (minor) Erasure needs no typed confirmation
- Repro: `/admin/kvkk`, open request, "Sil", "Şimdi sil".
- Expected: typed confirm (case ADM-5).
- Actual: an optional note and one button; focus starts in the note field.
- Evidence: E `A5-08-confirm.png`.

### FL-R9-ADM-006 (minor) Database names in the Turkish erasure result and retention status
- Repro: finish an erasure; "Tamamlanan" > "Silinenleri göster" (seen twice).
- Actual: `sign_in_security`, `known_devices`, `welcome_progress`, `notice_acks`, `password_reset_tokens`, `settings`; retention card shows "audit_events: 0".
- Hint: `COUNT_KEYS` in `components/kvkk/dsr-queue.tsx`. Evidence: E `A5-11-result-repeat.png`, `A4-03-after.png`.

### FL-R9-ADM-007 (minor) English labels in audit details
- Repro: `/admin/audit`, type "Onay talebi", open an event (seen twice).
- Actual: "Booking ids", "Room", "Rule", "Held until", "Expires at", `approval.request`; the action filter lists codes (`booking.*`). The erased account appears in the actor filter as `silinmis-446618b2`.
- Evidence: E `A6-03-diff.png`, `A6-06-diff-repeat.png`.

### FL-R9-ADM-008 (minor) Search result "Herkese açık günlük görünüm" opens with a "link not found" warning
- Repro: Ctrl+K, "herkese açık", choose the result; or open `/admin/integrations?area=calendar&setup=calendar.push` (seen twice).
- Expected: the public view card.
- Actual: "Bu bağlantı bulunamadı; liste yenilenmiş olabilir." above the calendar sync cards; the public card is far below.
- Hint: `components/settings/settings-index.ts`, `setup=calendar.push` matches no card key.
- Evidence: E `A7-08-deeplink.png`.

### FL-R9-ADM-009 (minor, ux) The public view switch is hidden inside the Google Calendar setup
- Actual: there is no card for it on `/admin/settings` or in the integrations list; it sits at the bottom of the "Google Takvim" > "Kur" sheet.
- Evidence: E `A7-04-card-off.png`.

### FL-R9-ADM-010 (minor) Access checker gives no answer sentence and shows English role names
- Repro: `/admin/access`, "P. T." or "P. L.", room A 207 (desktop and phone).
- Actual: "Rol: Teacher" / "Rol: Planner"; a long permission list; a search with no match says nothing; rooms are not in alphabetical order; the erased account is still offered.
- Evidence: E `A8-02-desktop-PT.png`.

### FL-R9-ADM-011 (minor, ux) Microsoft wizard step 2 is a dead end without a public address
- Repro: `/admin/integrations`, identity, Microsoft 365, "Kur", "İleri", with no public address set (seen twice).
- Actual: red "Önce panelin genel adresini ayarlayın…" with no link or field to set it, and no next button.
- Evidence: E `C-02b-desktop-console.png`.

### FL-R9-ADM-012 (minor) Focus is lost after making or removing the certificate
- Repro: step 3, "Gizli anahtar yerine sertifika", "Sertifika oluştur", then "Kaldır" (desktop and phone).
- Actual: focus moves to the sheet container, after removal to `body`; "Kaldır" asks no confirmation.
- Evidence: E `C-03-desktop-cert.png`, `C-03-phone-cert.png`.

## Rows

```jsonl
{"case":"R09-ADM-1","result":"FAIL","severity":"major","viewport":"desktop,phone","title":"inventory misses consents, DSR, AI usage, notice acks, wishes","hint":"services/kvkk.py DATA_CLASSES"}
{"case":"R09-ADM-2","result":"FAIL","severity":"major","viewport":"desktop,phone","title":"no notice link on sign-in","hint":"signin-shell.tsx kvkk_notice_url"}
{"case":"R09-ADM-3","result":"PASS","severity":null,"viewport":"desktop","title":"AI default excluded, unchanged","hint":""}
{"case":"R09-ADM-4","result":"FAIL","severity":"major","viewport":"desktop","title":"no dry count before retention run","hint":"retention-editor.tsx"}
{"case":"R09-ADM-5","result":"FAIL","severity":"minor","viewport":"desktop,phone","title":"erase works; no typed confirm, raw keys","hint":"dsr-queue.tsx"}
{"case":"R09-ADM-6","result":"FAIL","severity":"minor","viewport":"desktop,phone","title":"English diff labels; undo blockers not run","hint":""}
{"case":"R09-ADM-7","result":"PASS","severity":"minor","viewport":"desktop","title":"on/off works; hidden switch, broken deep link","hint":"settings-index.ts"}
{"case":"R09-ADM-8","result":"FAIL","severity":"minor","viewport":"desktop,phone","title":"no verdict sentence; English role names","hint":"access-checker.tsx"}
{"case":"NEW-DSR-EXPORT","result":"PASS","severity":null,"viewport":"phone","title":"no reset code or link in export; link codes empty","hint":""}
{"case":"NEW-MS-CERT","result":"PASS","severity":"minor","viewport":"desktop,phone","title":"certificate make/date/remove; focus lost","hint":"provider-wizard.tsx"}
{"case":"EXTRA-PROFILE-CALENDAR","result":"FAIL","severity":"major","viewport":"desktop","title":"legacy calendar link breaks the profile card","hint":"calendar-export.ts scope_kind"}
```
