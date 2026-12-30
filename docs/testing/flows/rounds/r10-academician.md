# Round 10 · academician (A. T.) · 2026-12-30
Snapshot: ecfab292 per brief (checkout HEAD f15fda9d) · web http://127.0.0.1:3800 · API :8800 · load 10.7 to 22.3 on 4 cores (timings not judged)
Interface EN. Viewports: phone 390x844 (touch), desktop 1440x900; tablet not run. No AI key. Re-test duty skipped as instructed.
Evidence folder: /tmp/claude-0/s/763982244560/scratchpad/round-10/academician/shots/

| Flow | Step | Viewport | Result | Taps | Evidence | Issue |
|---|---|---|---|---|---|---|
| R10 | ACA-1 welcome sheet, cards, tour, checklist | phone, desktop | FAIL | card: 1 tap from sheet (phone: up to 4) | a3-*-sheet.png, a3-*-card-*.png, a4-*-calendar-card-*.png | 001, 004, 006 |
| R10 | ACA-2 helper "where are my classes" | phone, desktop | PASS | phone 3 taps to helper | h-phone-afternav.png | – |
| R10 | ACA-3 helper "PSY 277" | phone, desktop | FAIL | – | h-phone-q-PSY_277.png, h-desktop-q-PSY_277.png | 002 |
| R10 | ACA-4 daily limit (ADM-3) | phone, desktop | PASS (guide mode); blocked composer SKIP | – | b-phone-limit-1.png, b-desktop-limit-1.png | – |
| R10 | ACA-5 delete all notes | phone, desktop | FAIL | phone: helper menu, memory, delete all, confirm | n-*-delconfirm.png, n-*-deleted.png | 003 |
| R10 | ACA-6 chat proposal | – | SKIP (NEEDS-AI) | – | – | – |
| R10 | ACA-7 "What's new" | phone, desktop | PASS | phone 2 taps, desktop 1 | a3-phone-whatsnew.png | 005 |

Passing details: sheet audience "Academician" from the instructor link; "My requests", "Quick reserve", "My bookings" open the right page with focus on its H1; checklist stayed 1/5 over new sessions; no sideways scroll; phone sheet and helper had no target under 44 px in effect (status chip is 24 px high but hit area covers +/-20 px). "where are my classes" lists My classes first, opens it, and the typed text is kept. Notes are gone after reload, the AI consent stays, focus moves to the note field. What's new is dated, in English, closes with Esc and returns focus to its trigger. No Turkish interface text found (Turkish room types, term name and titles are data).
ACA-4: the admin saved a limit of 1 token (0 means no limit). With no AI route the helper is in guide mode, so `helper-blocked` and the composer never render; no toasts, no error.
Test side effects: profile language left at en; AI consent given for ACA-5 and withdrawn afterwards; test notes deleted.

### FL-R10-ACA-001 (major) Welcome card 'Add to my calendar' lands at the top of Profile, not at the calendar
- Step: ACA-1, phone and desktop (2 runs each)
- Repro: Sign in as academician, Help > Restart the tour, open card 4 'Add to my calendar', wait 6 s.
- Expected: The calendar section (#calendar) is in view.
- Actual: URL is /profile#calendar but scrollY = 0; the section is 2084 px (phone) / 1778 px (desktop) down. A full page load of /profile#calendar does scroll there, so only in-app navigation fails. The helper row 'Add to my calendar' showed the same once in two runs (intermittent). Not the known old-link card issue.
- Evidence: a4-phone-calendar-card-1.png, a4-desktop-calendar-card-1.png
- File hints: components/welcome/welcome-provider.tsx (card push), components/admin/profile-view.tsx (hash scroll before sections load)

### FL-R10-ACA-002 (major) Helper finds nothing for the academician's own course code 'PSY 277'
- Step: ACA-3, phone and desktop
- Repro: Open Help > Ask the helper, type 'PSY 277'. Then open My requests.
- Expected: A data hit leading to the class in My requests or the timetable.
- Actual: 'No results for "PSY 277".' although My requests lists PSY 277 Theory and Lab. GET /helper/search returns no data for PSY 277, PSY or PSY 278: course hits require planning.view.
- Evidence: h-phone-q-PSY_277.png, h-desktop-q-PSY_277.png, h-desktop-moderation-me.png
- File hints: backend app/ai/helper/search.py (add the person's own classes)

### FL-R10-ACA-003 (minor) 'Delete all notes' writes no audit entry
- Step: ACA-5, phone and desktop (2 deletions)
- Repro: Grant AI consent, keep two notes, Profile > Helper > Delete all notes > confirm, then read GET /audit as admin.
- Expected: Notes deleted, consent stays, an audit entry exists (case R10-ACA-5).
- Actual: Notes deleted and consent stays; the audit log has consent_grant and remember_note but nothing for either deletion. 'Delete chat history' is audited in code (helper.threads_deleted), notes deletion is not.
- Evidence: n-desktop-deleted.png
- File hints: backend app/ai/helper/memory.py delete_all / delete_note

### FL-R10-ACA-004 (minor) Welcome promises 'See your classes' but no card or tour step leads to My classes
- Step: ACA-1, phone and desktop
- Repro: Open the welcome sheet; page through all 4 cards and the 5 tour steps.
- Expected: A 'My classes' card (the case names it first).
- Actual: Cards: Quick reserve, My requests, My bookings, Add to my calendar; the tour skips My classes too. This matches docs/design/v3/welcome-guide.md 5.1, so it is a design gap, not a build error.
- Evidence: a3-phone-sheet.png
- File hints: services/welcome.py, components/welcome/content.ts

### FL-R10-ACA-005 (minor) 'What's new' has nothing about the welcome guide or helper and reads as developer notes
- Step: ACA-7, phone and desktop
- Repro: Help > What's new (desktop: megaphone button).
- Expected: Recent user-facing changes in plain words.
- Actual: Newest entry 0.4.1 of 15/10/2026; no mention of welcome or helper; text such as CGNAT, loopback, webhooks, CRBS parity.
- Evidence: a3-phone-whatsnew.png
- File hints: smartsched/backend/CHANGELOG.md

### FL-R10-ACA-006 (minor) Phone tour step 'My bookings' highlights 'More' without saying the page is in there
- Step: ACA-1, phone (2 runs)
- Repro: Phone: Help > Restart the tour > Start tour > Next, Next.
- Expected: The text says to open More, or the drawer row is highlighted.
- Actual: Step 3 text 'Your bookings and those waiting for approval.' with the ring on the 'More' tab.
- Evidence: a3-phone-tour3.png, t-phone-tour3-repeat.png
- File hints: components/welcome/tour

```jsonl
{"case": "R10-ACA-1", "result": "FAIL", "severity": "major", "viewport": "phone+desktop", "title": "Welcome card 'Add to my calendar' lands at the top of Profile, not at the calendar", "hint": "components/welcome/welcome-provider.tsx (card push), components/admin/profile-view.tsx (hash scroll before sections load)", "sha": "ecfab292"}
{"case": "R10-ACA-2", "result": "PASS", "severity": null, "viewport": "phone+desktop", "title": "helper where-is My classes", "hint": "", "sha": "ecfab292"}
{"case": "R10-ACA-3", "result": "FAIL", "severity": "major", "viewport": "phone+desktop", "title": "Helper finds nothing for the academician's own course code 'PSY 277'", "hint": "backend app/ai/helper/search.py (add the person's own classes)", "sha": "ecfab292"}
{"case": "R10-ACA-4", "result": "PASS", "severity": null, "viewport": "phone+desktop", "title": "guide mode under limit; blocked composer not reachable (no AI)", "hint": "", "sha": "ecfab292"}
{"case": "R10-ACA-5", "result": "FAIL", "severity": "minor", "viewport": "phone+desktop", "title": "'Delete all notes' writes no audit entry", "hint": "backend app/ai/helper/memory.py delete_all / delete_note", "sha": "ecfab292"}
{"case": "R10-ACA-6", "result": "SKIP", "severity": null, "viewport": "-", "title": "NEEDS-AI", "hint": "", "sha": "ecfab292"}
{"case": "R10-ACA-7", "result": "PASS", "severity": "minor", "viewport": "phone+desktop", "title": "'What's new' has nothing about the welcome guide or helper and reads as developer notes", "hint": "smartsched/backend/CHANGELOG.md", "sha": "ecfab292"}
```
