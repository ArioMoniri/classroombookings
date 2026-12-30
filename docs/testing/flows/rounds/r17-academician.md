# R17 · academician · adversarial input, double submit, URL refusals (TR, light)

Snapshot: 9a693cb7 · web :3853, API :8853 · Chromium (/opt/pw-browsers/chromium) · desktop 1440x900, phone 390x844 (touch).
Load: 10-12 on 4 cores before the pause, 0.2 after the machine restart; no timing numbers are reported.
The round was interrupted by a usage limit and a restart; the test copy was restored with its data and the round continued.
Accounts: academician (README §2), admin for the console side, and an own two-step account `r17aca.2fa@smartsched.local`
("B. K.", created through the admin API, left locked for 15 minutes by ACA-7; it can be deleted).
Evidence: `<scratchpad>/round-17/academician/{shots,scripts}` (not committed).

## Re-tests

| Issue | Where checked | Result | Note |
|---|---|---|---|
| 325 | API, runs 1 and 3, TR data | PASS | BME 102 has both programmes (150 + 25, "175 > 156"); no timed face-to-face request that needs a room is without a row or a reason. No UI screenshot. |
| 326 | Çizelge, forced move, 1440 | INCONCLUSIVE | Conflict is Turkish and names the other class, checks are right once the move returns. "Yeni yer denetleniyor…" was never observed; until the move answered, the old checks stayed. |
| 327 | set-up tables, 768 / 1024 / 1440 | PASS | Row actions inside the box on users, departments, catalog tabs, schedules, room fields and features. |
| 328 | LDAP test, 1440 | PASS | Unknown name, closed port, empty field: one Turkish sentence each, technical text behind "Ayrıntılar". |

Seen during 326: with scope "Sadece 1. hafta" the inspector stays on the row of the remaining weeks after the move, not on the moved week (not filed).

## Cases

| Case | Viewport | Result | Taps / focus after main action | Note |
|---|---|---|---|---|
| R17-ACA-1 wish note `<script>alert(1)</script>` | phone, desktop | PASS | 5 / `wish-sent` | Literal text in Taleplerim and in the console (Akademisyen tercihleri); no dialog, no injected node. |
| R17-ACA-2 priority API | API | PASS | - | 403 on section, request, bulk, person, list. `PUT /terms/{id}/moderation/priority` named by the case does not exist (404). |
| R17-ACA-3 double save / withdraw | phone | PASS | heading "Tercihlerim" | One POST 201, one DELETE 204. |
| R17-ACA-3 double save / withdraw | desktop | FAIL | heading "Tercihlerim" | Save once; withdraw twice on a fast double-click (002). M-14 not measured. |
| R17-ACA-4 other person's page | phone, desktop, API | PASS | - | Polite refusal; `?person=1` shows own data only; another request 403. |
| R17-ACA-5 feed token guessing | API | PASS | - | 70 random tokens all 404 (4-16 ms); one token repeated: 429 at call 61, Retry-After 300, Turkish sentence. Per-address cap (600) not exercised. |
| R17-ACA-6 find-room text | phone (palette), desktop | PASS | - | Palette reads "yarın · 14:00 · 60 kişilik" and drops the rest; 31.12 is outside every term and is refused in a sentence. "Arama metni" filter: "Metinle eşleşen derslik yok". |
| R17-ACA-6b same text in the date field | phone, desktop | FAIL | results summary | Searches another date than the one shown (001). |
| R17-ACA-7 wrong codes | phone | PASS | sign-in page | 5th wrong code returns to sign-in with a sentence; then even the correct code: 429, "15 dakika kilitli". M-01, M-12 pass, code field 56 px. |

MOBILE readings (wish sheet, phone): coarse, `--control-h-md` 44px, no sideways scroll (390/390), note field 16 px, no control under 44 px high among buttons, inputs and selects. Full M-02/03/05 sweeps were not run.

## Issues

### FL-R17-ACA-001 (major) Find room searches with the old date while the field shows invalid text
- Repro: `/find-room`, type `yarın; DROP` (or any non-date) in "Tarih", press Enter or "Ara". Both viewports, fresh page.
- Expected: no search; focus on the field with its error.
- Actual: the field is red ("Geçersiz tarih"), `POST /rooms/find` goes out with `date: 2027-02-01`, and "53 boş derslik · 1/1 tarih açık" with "Talep et" buttons appears. The result header does not name the date, so a request can be made for a day the person did not ask for.
- Evidence: `shots/ACA6-desktop.png`, `shots/ACA6b-date-phone.png`
- File hints: find-room form (`fr-date`) and its date input's invalid state.

### FL-R17-ACA-002 (minor) A fast double-click withdraws a wish twice
- Repro: desktop, Taleplerim, "Geri çek", double-click the confirm button.
- Expected: one request, one toast.
- Actual: two `DELETE /moderation/me/preferences/{id}` answered 204, two "Tercih geri çekildi" toasts, two withdraw rows in the audit log. With no gap between clicks a third run sent 204, 404, 404; with 100 ms between clicks only one request.
- Evidence: `scripts/a13.mjs`, `scripts/w2.mjs`
- File hints: `components/moderation/my-wishes.tsx` (`wish-withdraw-confirm`: `busy` applies only after a re-render); the service could also answer the second call without a second audit row.

### FL-R17-ACA-003 (minor, ux) The invitation status is cut off under the pinned actions column
- Repro: `/admin/users` at 768 or 1440 with an invited user.
- Actual: "Davet bekliyo…" and "30 gün kaldı · Administrat…" run under the "…" column.
- Evidence: `shots/327-users-768.png`, `shots/327-users-1440.png`

```jsonl
{"case":"RETEST","issue":325,"result":"PASS","viewport":"api","title":"joint lectures and reasons on imported boards"}
{"case":"RETEST","issue":326,"result":"INCONCLUSIVE","viewport":"desktop","title":"placeholder after forced move not observed; text and checks correct"}
{"case":"RETEST","issue":327,"result":"PASS","viewport":"tablet,desktop","title":"row actions inside the box"}
{"case":"RETEST","issue":328,"result":"PASS","viewport":"desktop","title":"LDAP test sentences in Turkish"}
{"case":"R17-ACA-1","result":"PASS","viewport":"phone,desktop"}
{"case":"R17-ACA-2","result":"PASS","viewport":"api"}
{"case":"R17-ACA-3","result":"PASS","viewport":"phone"}
{"case":"R17-ACA-3","result":"FAIL","severity":"minor","viewport":"desktop","title":"double withdraw","hint":"FL-R17-ACA-002"}
{"case":"R17-ACA-4","result":"PASS","viewport":"phone,desktop"}
{"case":"R17-ACA-5","result":"PASS","viewport":"api"}
{"case":"R17-ACA-6","result":"PASS","viewport":"phone,desktop"}
{"case":"R17-ACA-6b","result":"FAIL","severity":"major","viewport":"phone,desktop","title":"search runs with the old date","hint":"FL-R17-ACA-001"}
{"case":"R17-ACA-7","result":"PASS","viewport":"phone"}
{"case":"R17-ACA-ux","result":"FAIL","severity":"minor","viewport":"tablet,desktop","title":"invitation status clipped","hint":"FL-R17-ACA-003"}
```
