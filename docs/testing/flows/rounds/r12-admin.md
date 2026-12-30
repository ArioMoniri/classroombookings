# Round R12, admin persona (keyboard only, Turkish, tablet on cases 1-4)

Stack: web 127.0.0.1:3812, API 8812, snapshot 742fdf90 (pull requests 249, 275). Playwright, chromium headless shell 1243.
Load at the end: 15.8 / 14.1 / 14.2 (shared host). Evidence folder: `/tmp/claude-0/s/763982244560/scratchpad/round-12/admin/shots`.
Case steps ran by keyboard. Re-tests used mouse or tap. The TTL stack was not needed for the admin cases.

## Steps

| Step | Viewports | Result | Note |
|---|---|---|---|
| R12-ADM-3 (run first) | tablet | PASS | Forced change set on the academician (handed over, ACA-2 done). Disabled deneme.test: old token 401, open tab goes to login, right password gives the same sentence as a wrong one, focus on the alert. 26 and 47 Tab presses. No separate confirm on disable (switch + Kaydet). |
| R12-ADM-1 | tablet, desktop, phone | PASS | Empty or missing tenant, common, organizations, consumers, consumer GUID, admin default role: 422. Valid fake: 200, disabled. The page shows the same state. There is no redirect URI input (it is built from the public URL); an extra redirect_uri field is ignored with 200. |
| R12-ADM-2 | tablet | PASS | SSO on needs a public URL (422 without). Microsoft invite: 201, mail with link in the sink. Break-glass admin login works with SSO on. Revoke: the link says "Bu davet artık geçerli değil." SSO and public URL reverted. |
| R12-ADM-4 | tablet (+ form on desktop, phone) | PASS | "Dene" disabled until user and password are typed. Fake host and closed port fail honestly. Test password not in the database files. Raw English error text (ADM-003). |
| R12-ADM-5 | desktop, phone | PASS | Confirm dialog (focus on Vazgeç, Esc returns it), count in the toast, old tokens 401. Focus lost afterwards (ADM-004). |
| R12-ADM-6 | desktop, phone | PASS | EN on users, rooms, runs; html lang follows; only data names are Turkish (term, run, departments). Back to TR. |
| R12-ADM-7 | desktop | PASS | Dialog keeps Tab inside (40 presses), Esc closes, focus returns to users-new also after create; role filter works. |
| R12-ADM-8 | desktop | PASS | /setup: "Bu kurulum zaten tamamlanmış."; POST /org/setup 409. |
| M-07@/admin/users | tablet, desktop | FAIL | ADM-001 |

## Re-tests

| Issue | Result | Note |
|---|---|---|
| #237 | FAIL | No warning any more, but the search result for the public view does not show the public view (below). |
| #242 | PASS | 2FA mark gone after the reset without reload; the list filtered "Açık" drops the row. |
| #243 | PASS | Sentence visible and tied to the field in both forms, goes away with a right date, empty end opens at September 2027. |
| #244 | PASS | Switching off asks; Vazgeç changes nothing; focus back on the switch. |
| #245 | PASS | After save the focus is on "Giriş güvenliği", desktop and phone, two saves each. |
| #246 | PASS | New exam run, new plan: Turkish titles only, incl. the former pool_match. |
| #247 | PASS | 2FA mark under the name at 768 and 390, once. |
| #248 | PASS | Switch-on notice, "Gönderilen bilgiler" and the booking approval step all name the note. |

## Findings

### FL-R12-ADM-001 (major) The user list hides its row actions off screen at 1440 and at 768
Steps: sign in as admin, open `/admin/users` (desktop 1440x900, then tablet 768x1024), no scrolling.
Expected: every row shows its "..." actions (M-07: a table only if nothing is clipped).
Actual: desktop table is 1055 px in an 880 px box, "Son oturum açma" and "İşlemler" are not visible. Tablet 770 in 720 px: the actions column is outside the card; keyboard focus on "..." shows half a button (right edge 778 of 768). No pinned column or scroll hint. Seen twice per viewport.
Hint: components/admin/users-admin.tsx. Evidence: ADM7-users-desktop.png, T-rowmenu-focus-tablet.png.

### FL-R12-ADM-002 (major) With Microsoft sign-in off, the invite sheet still talks about a Microsoft account
Steps: Microsoft SSO off (stack default), `/admin/users`, "Kullanıcı davet et".
Expected: a local invite asks for an e-mail address and says nothing about Microsoft.
Actual: the lead says "Kişi bağlantıyı açıp kendi parolasını belirler.", while the field is "Microsoft hesabı (e-posta)", the name placeholder "İlk girişte Microsoft'tan alınır" and the note "Bu adresle ilk Microsoft girişinde hesap bağlanır." Seen on desktop, tablet, phone.
Hint: components/admin/users-admin-identity.tsx (invite form, label sso.users.invite.email). Evidence: ADM2-invite-ssooff-desktop.png.

### FL-R12-ADM-003 (minor) The LDAP test prints raw English library errors in the Turkish interface
Steps: `/admin/authentication`, server 127.0.0.1, port 1, type a test user and password, "Dene".
Expected: "Dizine ulaşılamıyor" with a Turkish explanation.
Actual: below it "no_socket_connection, socket connection error while opening: [Errno 111] Connection refused" (host ldap.invalid.test: "no_socket_connection, invalid server address").
Evidence: ADM4-ldap-repeat-tablet.png.

### FL-R12-ADM-004 (minor) Ending the other sessions drops the keyboard focus to <body>
Steps: `/profile` with other sessions open, Tab to "Diğer cihazlardan çıkış yap", Enter, Tab to confirm, Enter.
Expected: focus stays in the sessions section.
Actual: document.activeElement is BODY after the toast (desktop and phone).
Evidence: ADM5-after-desktop.png.

### FL-R12-ADM-005 (minor) On a tablet the invite sheet sits in the lower left corner
Steps: 768x1024, `/admin/users`, "Kullanıcı davet et".
Expected: a centred bottom sheet or a side sheet (M-04).
Actual: a 448 px sheet from x=8 to x=456, the page shows beside it. Seen twice.
Hint: SheetContent side="bottom" with sm:max-w-md and no centring. Evidence: ADM2-invite-ssooff-tablet.png.

### Re-test FAIL #237
Steps: Ctrl+K, type "herkese açık", Enter.
Expected: the public day view's own sheet or card.
Actual: URL ...setup=calendar.push opens the whole "Takvim" sheet at the calendar consent card; the "Herkese açık günlük görünüm" heading is at y=2259 of a 900 px window (tablet 2517 of 1024). The backend sends only calendar.google and calendar.microsoft, so calendar.push is still not a card key.
Evidence: R237-repeat-desktop.png, R237-repeat-tablet.png.

## Friction (ux, minor)
- Turning calendar sync off: the confirm button reads "Kapat", the same name as the sheet's close button.
- A disabled user shows "Kapalı" beside the role and "Devre dışı" in the status column.
- The menu entry is "Oturum açma (LDAP)" but the page also holds Microsoft, 2FA, invites and the security contact.
- The invite sheet preselects no role.

## Shared stack notes
Changed and restored: Microsoft SSO on for under a minute at a time with a public URL (both off / empty again; fake values stay saved); calendar sync off and on once (consent record now dated 16:20); passwordless passkey switch toggled twice. Test users davet.test and iki.test and exam run 8 deleted; deneme.test stays, disabled.

```jsonl
{"case":"R12-ADM-1","result":"PASS","severity":"","viewport":"tablet","title":"provider guards","hint":""}
{"case":"R12-ADM-2","result":"PASS","severity":"","viewport":"tablet","title":"invite and break-glass","hint":""}
{"case":"R12-ADM-3","result":"PASS","severity":"","viewport":"tablet","title":"forced change and disable","hint":""}
{"case":"R12-ADM-4","result":"PASS","severity":"minor","viewport":"tablet","title":"LDAP test; raw English error (ADM-003)","hint":"ldap test result"}
{"case":"R12-ADM-5","result":"PASS","severity":"minor","viewport":"desktop,phone","title":"end other sessions; focus lost (ADM-004)","hint":"profile sessions"}
{"case":"R12-ADM-6","result":"PASS","severity":"","viewport":"desktop,phone","title":"EN pages","hint":""}
{"case":"R12-ADM-7","result":"PASS","severity":"","viewport":"desktop","title":"create user by keyboard","hint":""}
{"case":"R12-ADM-8","result":"PASS","severity":"","viewport":"desktop","title":"setup refused","hint":""}
{"case":"M-07@/admin/users","result":"FAIL","severity":"major","viewport":"desktop,tablet","title":"row actions off screen (ADM-001)","hint":"users-admin.tsx"}
{"case":"FL-R12-ADM-002","result":"FAIL","severity":"major","viewport":"desktop,tablet,phone","title":"local invite sheet speaks of Microsoft","hint":"users-admin-identity.tsx"}
{"case":"FL-R12-ADM-005","result":"FAIL","severity":"minor","viewport":"tablet","title":"invite sheet docked left","hint":"users-admin-identity.tsx"}
{"issue":237,"result":"FAIL","note":"public view result does not show the public view"}
{"issue":242,"result":"PASS","note":"mark and filtered row update at once"}
{"issue":243,"result":"PASS","note":"both forms"}
{"issue":244,"result":"PASS","note":"confirm, cancel, focus"}
{"issue":245,"result":"PASS","note":"focus on heading"}
{"issue":246,"result":"PASS","note":"Turkish titles"}
{"issue":247,"result":"PASS","note":"once under the name"}
{"issue":248,"result":"PASS","note":"one statement"}
```
