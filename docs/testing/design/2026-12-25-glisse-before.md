# Glisse sprint: BEFORE baseline (2026-12-25)

Tester lane of the glisse design sprint. Build under test: the round-7 stack (snapshot commit 63b475a4), web :3620, API :8620.
Chromium 158 headless shell, software rendering, TR locale, Europe/Istanbul. Host: 4 cores shared with other lanes, load 12 to 20.

**Status: static numbers are complete. Interaction timings are "to re-measure"** in a quiet window, before and after builds together.

## How to run it again

```bash
cd docs/testing/design/glisse-probe
nice -n 10 node shots.mjs --base http://127.0.0.1:3620 --out <dir>                      # 92 pictures; --retake 1 repeats unsettled ones
nice -n 10 node probe.mjs --base http://127.0.0.1:3620 --out <dir> --part static        # or: style, timing, static,style
nice -n 10 node probe.mjs --base http://127.0.0.1:3620 --out <dir> --part timing        # 3 repeats, alone; warns when load > 2
```

`--only 04,10-dialog` limits the screens (partial static and style runs merge into the last full result). Raw results: `glisse-probe/before/*.json`.
The signed-in states go to `--state` (default `.state/`): they hold session tokens, never commit them.

## Static numbers

Budget is 3 glass surfaces: **18 of 46 rows are over it** (bold). No glass is nested in glass. Reduced transparency (OS query and in-app switch)
removes every backdrop-filter on all 46 rows.

Columns: target = smallest effective tap size in px (count under 44); contrast = failing text runs on glass, light / dark, then the worst
ratio of both; ring = tab stops with a visible focus change (first 24); JS = compressed kB, scripts in the HTML / all loaded;
shape = distinct corner radii / outlined shapes / controls in the first viewport.

| Screen | Role | View | Glass | Target | Contrast fails | Worst | Ring | CLS | JS | Shape | Load |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 01-login | anon | desktop | 0 | - | 0 / 0 | 6.04 | 7/7 | 0.055 | 385 / 715 | - | 18.02 |
| 01-login | anon | phone | 0 | 38 (1) | 0 / 0 | 5.7 | - | 0.000 | 385 / 520 | - | 18.29 |
| 02-dashboard | admin | desktop | 3 | - | 0 / 1 | 4.47 | 24/24 | 0.018 | 542 / 905 | 7 / 14 / 70 | 13.78 |
| 02-dashboard | admin | phone | 3 | 44 (0) | 0 / 0 | 4.88 | - | 0.035 | 542 / 905 | 2 / 6 / 18 | 13.78 |
| 02-my-bookings | acade | desktop | 2 | - | 0 / 0 | 4.52 | 23/23 | 0.009 | 496 / 652 | 4 / 15 / 24 | 19.15 |
| 02-my-bookings | acade | phone | **4** | 44 (0) | 0 / 0 | 4.97 | - | 0.033 | 496 / 652 | 3 / 14 / 14 | 19.34 |
| 03-reserve | acade | desktop | 2 | - | 0 / 1 | 4.39 | 24/24 | 0.046 | 507 / 665 | - | 18.4 |
| 03-reserve | acade | phone | 3 | 44 (0) | 0 / 0 | 4.99 | - | 0.100 | 507 / 665 | - | 18.4 |
| 03-reserve | admin | desktop | 2 | - | 0 / 0 | 4.8 | 24/24 | 0.065 | 507 / 665 | - | 19.65 |
| 03-reserve | admin | phone | 3 | 44 (0) | 0 / 0 | 5.03 | - | 0.172 | 507 / 665 | - | 19.65 |
| 04-bookings | acade | desktop | 3 | - | 0 / 1 | 4.46 | 24/24 | 0.247 | 528 / 684 | 4 / 18 / 27 | 17.29 |
| 04-bookings | acade | phone | **5** | 44 (0) | 0 / 0 | 4.97 | - | 0.012 | 528 / 684 | 3 / 7 / 15 | 17.15 |
| 04-bookings | admin | desktop | 3 | - | 0 / 0 | 4.74 | 24/24 | 0.293 | 528 / 684 | 4 / 26 / 49 | 17.55 |
| 04-bookings | admin | phone | **5** | 44 (0) | 0 / 0 | 4.97 | - | 0.012 | 528 / 684 | 3 / 8 / 16 | 17.43 |
| 05-my-classes | acade | desktop | 2 | - | 0 / 0 | 4.81 | 23/23 | 0.001 | 478 / 634 | - | 16.84 |
| 05-my-classes | acade | phone | 3 | 44 (0) | 0 / 0 | 4.96 | - | 0.000 | 478 / 634 | - | 16.84 |
| 05-timetable | admin | desktop | 2 | - | 0 / 0 | 4.93 | 24/24 | 0.051 | 549 / 705 | 7 / 15 / 81 | 17.64 |
| 05-timetable | admin | phone | 1 | 44 (0) | 0 / 0 | 5.11 | - | 0.018 | 549 / 705 | 2 / 8 / 30 | 17.64 |
| 06-moderation-me | acade | desktop | 2 | - | 0 / 0 | 4.68 | 24/24 | 0.066 | 599 / 755 | - | 15 |
| 06-moderation-me | acade | phone | 3 | 44 (0) | 0 / 0 | 4.96 | - | 0.146 | 599 / 755 | - | 15 |
| 06-moderation-me | admin | desktop | 3 | - | 0 / 0 | 4.83 | 24/24 | 0.006 | 599 / 755 | - | 16.25 |
| 06-moderation-me | admin | phone | 3 | 44 (0) | 0 / 0 | 5.03 | - | 0.000 | 599 / 755 | - | 16.1 |
| 07-profile | acade | desktop | **4** | - | 0 / 0 | 5.11 | 24/24 | 0.004 | 582 / 738 | 6 / 13 / 26 | 13.78 |
| 07-profile | acade | phone | **4** | 36 (1) | 0 / 0 | 4.9 | - | 0.014 | 582 / 738 | 3 / 12 / 15 | 13.64 |
| 07-setup | admin | desktop | 2 | - | 0 / 0 | 4.89 | 24/24 | 0.006 | 463 / 620 | 6 / 9 / 43 | 15.07 |
| 07-setup | admin | phone | 3 | 44 (0) | 0 / 0 | 5.03 | - | 0.000 | 463 / 620 | 3 / 6 / 21 | 15.07 |
| 08-admin-ai | admin | desktop | 3 | - | 0 / 0 | 4.89 | 24/24 | 0.100 | 505 / 662 | 5 / 13 / 50 | 13.66 |
| 08-admin-ai | admin | phone | **4** | 44 (0) | 0 / 0 | 5.04 | - | 0.340 | 505 / 662 | 4 / 9 / 16 | 13.66 |
| 08-find-room | acade | desktop | 2 | - | 0 / 0 | 4.97 | 24/24 | 0.006 | 477 / 634 | - | 12.91 |
| 08-find-room | acade | phone | **4** | 44 (0) | 0 / 0 | 4.96 | - | 0.000 | 477 / 634 | - | 12.91 |
| 09-catalog-courses | admin | desktop | 3 | - | 0 / 0 | 4.89 | 24/24 | 0.006 | 458 / 615 | 5 / 9 / 39 | 12.95 |
| 09-catalog-courses | admin | phone | **4** | 9 (1) | 0 / 0 | 5.04 | - | 0.017 | 458 / 615 | 4 / 8 / 23 | 12.95 |
| 09-rooms | acade | desktop | 2 | - | 0 / 0 | 4.54 | 24/24 | 0.028 | 509 / 665 | 4 / 15 / 51 | 13.16 |
| 09-rooms | acade | phone | 3 | 31 (1) | 0 / 0 | 4.95 | - | 0.132 | 509 / 665 | 3 / 6 / 18 | 13.16 |
| 10-date-popover | acade | desktop | **4** | - | 0 / 1 | 4.46 | 23/23 | 0.247 | 528 / 684 | - | 12.43 |
| 10-date-popover | acade | phone | **6** | 36 (26) | 0 / 0 | 4.97 | - | 0.012 | 528 / 684 | - | 12.43 |
| 10-dialog | admin | desktop | **4** | - | 0 / 0 | 6.42 | 7/7 | 0.017 | 516 / 672 | 7 / 18 / 85 | 12 |
| 10-dialog | admin | phone | **4** | 36 (1) | 0 / 0 | opaque | - | 0.017 | 516 / 672 | 5 / 17 / 39 | 12 |
| 11-sheet | acade | desktop | 3 | - | 0 / 0 | 5.59 | 24/24 | 0.066 | 599 / 755 | 6 / 15 / 32 | 13.46 |
| 11-sheet | acade | phone | 3 | 26 (1) | 0 / 0 | opaque | - | 0.146 | 599 / 755 | 4 / 16 / 21 | 13.33 |
| 11-sheet | admin | desktop | **4** | - | 0 / 0 | 6.12 | 6/6 | 0.006 | 458 / 615 | 5 / 12 / 45 | 12.35 |
| 11-sheet | admin | phone | **5** | 44 (0) | 0 / 0 | opaque | - | 0.012 | 528 / 684 | 5 / 20 / 30 | 12.35 |
| 12-palette | acade | desktop | **4** | - | 0 / 0 | 5.59 | 0/1 | 0.247 | 528 / 684 | - | 14.7 |
| 12-palette | acade | phone | **5** | 38 (1) | 0 / 0 | opaque | - | 0.012 | 528 / 684 | - | 14.7 |
| 12-palette | admin | desktop | **4** | - | 0 / 0 | 4.55 | 1/2 | 0.289 | 528 / 684 | - | 13.31 |
| 12-palette | admin | phone | **5** | 38 (1) | 0 / 0 | opaque | - | 0.012 | 528 / 684 | - | 13.69 |

## Interactions

"Declared" is the duration the running CSS animation reports. It does not depend on load. All measured columns are **to re-measure**.

| Interaction | View | Declared ms | Reduced motion, declared | Settle ms | Frames > 20 ms | Long tasks |
|---|---|---|---|---|---|---|
| button press | desktop | **0, snaps** | 0 | to re-measure | to re-measure | to re-measure |
| switch | desktop | 280 | 0 | to re-measure | to re-measure | to re-measure |
| segmented control | phone | 280 | 0 | to re-measure | to re-measure | to re-measure |
| tabs | desktop | 280 | 0 | to re-measure | to re-measure | to re-measure |
| menu open | desktop | **0, snaps** | 0 | to re-measure | to re-measure | to re-measure |
| popover open | desktop | **0, snaps** | 0 | to re-measure | to re-measure | to re-measure |
| dialog open / close | desktop | 280 / 120 | 0 / 0 | to re-measure | to re-measure | to re-measure |
| command palette | desktop | 280 | 0 | to re-measure | to re-measure | to re-measure |
| bottom sheet open | phone | 270 | 0 | to re-measure | to re-measure | to re-measure |
| sheet drag: snap back / dismiss | phone | 270 / 120 | 0 / 0 | to re-measure | to re-measure | to re-measure |
| route change (page title) | desktop | **0, hard cut** | 0 | to re-measure | to re-measure | to re-measure |

## Ten most visible design weaknesses, ranked

Pictures: `glisse-before/<name>.webp`. The ranking is my judgement; the numbers and causes are measured.

1. **Clutter above the content on Rezervasyonlar.** Five stacked rows of controls (actions, toolbar of two lines, blocks, department, notice) before any
   booking: 49 controls and 26 outlined shapes in one viewport. `04-bookings-admin-desktop-light`
2. **Popovers and menus open with no transition.** The 280 ms opening is written but never starts: `.t-panel-slide[data-open]:not([data-open="false"])`
   outranks `.t-panel-slide[data-starting-style]` (`ui/transitions/transitions-dev.css`), so the start state is never applied. Closing does animate.
   Raising the start rule's specificity in the page made the opening run. Owner: transitions lane. `10-date-popover-academician-desktop-light`
3. **Button press snaps.** `active:scale-[0.97]` sets the CSS property `scale`, but `button.tsx` transitions only `transform`; adding `scale` to the list
   made it animate. Owner: motion lane.
4. **Two buttons overlap on the phone room list.** "Görünüm" is drawn over "Filtreler"; only 31 px of the filter button can be tapped. A functional defect as
   well. `09-rooms-academician-phone-light`
5. **Stacked floating bars on the phone.** An action capsule, the tab bar and the search orb cover the bottom of the page, and page text shows through behind
   their labels. Together with the top bar and toolbar this makes 4 to 5 glass surfaces. `08-admin-ai-admin-phone-light`, `09-catalog-courses-admin-phone-light`
6. **Phone dialog looks broken.** The header is a flat block in another shade than the glass around it, with a hard edge that cuts the first field's label
   ("Kod"). Worst in dark. `10-dialog-admin-phone-dark`
7. **Tab label breaks inside the word.** "Rezervasyon" wraps to "Rezervasy / on" on every admin phone screen and pushes its icon up.
   `04-bookings-admin-phone-light`
8. **Inconsistent radius.** Up to 7 different corner radii in one viewport (dashboard, timetable, dialog over a list), and the timetable canvas has square
   corners under a rounded toolbar. `05-timetable-admin-desktop-light`, `02-dashboard-admin-desktop-light`
9. **Competing borders.** Fields and selects carry a dark 1 px outline plus a grey fill, stronger than the cards that hold them, so empty inputs draw the eye
   before titles and the primary button. `07-profile-academician-desktop-light`
10. **Weak hierarchy in the sidebar.** Hub rows stand far apart while child rows are packed at 19 px, and the active child is a thin full-width bar. In dark
    the active label measures 4.39 to 4.54 on several screens, at or just under AA 4.5. `04-bookings-academician-desktop-dark`

Seen on the way, not design:
- `/reserve` never finishes its day picker near the end of a term: the skeleton stays (26 Dec, term ends 27 Dec; the grid request for 28 Dec answers 409).
  `03-reserve-academician-desktop-light`. All `/reserve` rows are measured in that state.
- `/find-room` first shows 01.01.2026 in the date field, then today's date (3 of 3 loads).

## Which numbers to trust

- **Reliable under load:** glass count, reduced transparency, targets, contrast, focus ring, JS size, shape, declared durations.
- **Not reliable, to re-measure:** every settle time, frame and long-task number. The timing part ran once per interaction at load 10 to 16, only to prove that
  it works; those values are not published here. Frames are also software-rendered: compare before with after, do not read them as device numbers.
- **CLS: indicative only.** One sample per row, and it moves with the order in which slow requests answer (dashboard desktop gave 0.066 and 0.018 in two runs).
  Take it again with the timings. The large values come from `booking-grid-wrap` (bookings) and `ai-settings` (AI page).
- **Targets:** the tap size is what is really hittable, so a control half under a floating bar counts as small (course edit button 9 px, profile language 36,
  wish search 26, dialog switch 36, last palette row 38). Real sizes under 44: calendar days 41 x 36, "Parolamı unuttum" 38, the room filter button (item 4).
- **Contrast within 0.1 of 4.5 is a tie**, not a pass or a fail. Phone sheets show "opaque": their text is not on glass.
- **Palette ring:** the search input has focus without a ring (0/1 and 1/2).
- **Coverage:** dashboard, timetable, Kurulum, AI and catalog are admin-only, so the academician has own screens in those places. A plain dialog exists only for the
  admin; the academician row is the date popover. Bookings shows a closed Saturday, so no booking grid is in the pictures.

## Data

No form was saved. Opening the app marked the admin's first-run welcome sheet as seen (it cannot be undone from the UI). After the host restart the stack was started
again on its existing database, with no import, snapshot restore or solver run. The dashboard row, the shape column and the declared durations were taken
after that restart: same frontend build, but the backend then ran the main checkout at c871cf41.
