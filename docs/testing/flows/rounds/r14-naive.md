# R14 naive user (staff "P. T.") - slow network, reduced motion

Snapshot ff67dabe, web :3814, Turkish, light, reduced motion (emulated; "Hareketi azalt" switch also set once), 2.5 s API delay on primary actions. Desktop 1440x900 and phone 390x844 (touch, controlHmd 44px). Term BT = 2027-BAHAR. Load average at end: 12.4 (shared machine). Evidence under `/tmp/claude-0/s/763982244560/scratchpad/round-14/naive/shots/`.

## Cases

| Case | Result | Notes | Evidence |
|---|---|---|---|
| R14-USR-1 | PASS | "Aranıyor…" + aria-busy, one POST /rooms/find despite a second tap, focus on result summary | usr1-busy-*.png, usr1-results-*.png |
| R14-USR-2 | PASS | "Talep gönderiliyor…" + aria-busy, one POST /bookings | usr2-busy-*.png, usr2-after-*.png |
| R14-USR-3 | PASS | qr-hydrating, qr-days-loading, then slots; one POST; receipt once with focus | usr3-load*.png, usr3-after-*.png |
| R14-USR-4 | PASS | 5 and 6 April accepted (202), 7 April refused (409 policy_max_active) with the overlay sentence, desktop and phone | usr4-after-07.04.2027-*.png |
| R14-USR-5 | PASS | Loading state then cards; withdraw asks first and shows the new state at once (optimistic, so no busy label seen) | usr5-load-*.png, usr5-busy-phone.png |
| R14-USR-6 | PASS | "Yükleniyor…" inside the panel, button not frozen; see NAI-001 | usr6-early-*.png |
| R14-USR-7 | PASS | "Giriş yapılıyor…", one login POST despite extra clicks and Enter | usr7-*.png |

Phone readings on /reserve, /find-room, /my-bookings: scrollWidth 390, no control under 44 px or input under 16 px, no running transform animation. /profile has three inline text links 15-16 px high (not reported). No page errors; the only console error is the expected 409.

## Re-test

| Issue | Result | Note |
|---|---|---|
| #216 | PASS | focus on the new link field after consent and after create without the consent step (desktop, phone) |
| #220 | PARTIAL | nothing published: no link; external address set: shown on /login (also reached from /welcome signed out), then restored. Published-notice half NOT RUN: publishing would put the notice gate on the other testers' sessions |
| #222 | PASS | "Şimdi değil" and Escape: focus back on the opener, status line shown |
| #223 | PASS | SMS, photo, calendar, voice show both sentences in TR and EN |
| #224 | PASS | 01.01.2030 / 2020 name the allowed range; unreadable text says "Geçersiz tarih" (public schedule switched on for the test, then off) |
| #225 | PASS | phone: "Kaydet" leaves with the details form; none over the privacy section |

## Findings

### FL-R14-NAI-001 (minor, ux) Bell panel loading looks like an empty inbox, no spinner
- Steps: delay the API 2.5 s, open /my-bookings, tap the bell as soon as it appears (desktop and phone).
- Expected: a spinner inside the panel (case USR-6), as the page behind it shows.
- Actual: the static inbox icon of the empty state with "Yükleniyor…".
- Hint: components/notifications/notification-bell.tsx, the items.length === 0 branch.
- Evidence: /tmp/claude-0/s/763982244560/scratchpad/round-14/naive/shots/usr6-early-desktop.png, /tmp/claude-0/s/763982244560/scratchpad/round-14/naive/shots/usr6-early-phone.png

### FL-R14-NAI-002 (minor, ux) First summary tile changes its name after loading
- Steps: delay the API 2.5 s, open /my-bookings (desktop and phone).
- Expected: the tile keeps one label while the number loads.
- Actual: the skeleton tile says "Etkin" and becomes "Yaklaşan" when loaded ("Bu dönem" also gains the term name).
- Evidence: /tmp/claude-0/s/763982244560/scratchpad/round-14/naive/shots/usr5-load-desktop.png, /tmp/claude-0/s/763982244560/scratchpad/round-14/naive/shots/usr5-list-desktop.png

## Left on the shared stack
My booking requests (4 in February, 2 in April) are all withdrawn. Calendar consent is off again. Sign-off timestamp of the public schedule changed (setting itself restored to off).

```jsonl
{"case":"R14-USR-1","result":"PASS","viewport":"desktop,phone"}
{"case":"R14-USR-2","result":"PASS","viewport":"desktop,phone"}
{"case":"R14-USR-3","result":"PASS","viewport":"desktop,phone"}
{"case":"R14-USR-4","result":"PASS","viewport":"desktop,phone"}
{"case":"R14-USR-5","result":"PASS","viewport":"desktop,phone"}
{"case":"R14-USR-6","result":"PASS","viewport":"desktop,phone","severity":"minor","title":"bell loading has no spinner","hint":"notification-bell.tsx"}
{"case":"R14-USR-7","result":"PASS","viewport":"desktop,phone"}
{"issue":216,"result":"PASS"}
{"issue":220,"result":"INCONCLUSIVE","title":"published-notice half not run on the shared stack"}
{"issue":222,"result":"PASS"}
{"issue":223,"result":"PASS"}
{"issue":224,"result":"PASS"}
{"issue":225,"result":"PASS"}
```
