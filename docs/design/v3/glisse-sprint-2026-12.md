# Glisse design sprint (December 2026)

Owner request (2026-12-25): use [glisse](https://github.com/0kzh/glisse) to improve the design. Standing feedback: the admin and
academician UI is "too overwhelming". So this sprint takes glisse's **light and optics** and uses them to show **less**: one glass layer
that floats, one solid plane that carries the work. No new controls, panels or decoration.

Source: commit `91ea5e9`, MIT © 2026 Kelvin Zhang. We adapt, we do not install the package. Our primitives keep their props, test ids,
keyboard behaviour and TR/EN copy; no screen file changes. Lanes: designer (this file, material), motion, transitions, tester.

## 1. Three planes (the rule every surface follows)

| Plane | What | Material | Blur |
|---|---|---|---|
| 0 Scene | page background, **sidebar** | mesh; the sidebar is a translucent tint on it | never (blurring a smooth mesh gives the same mesh) |
| 1 Content | cards, tables, timetable, forms, chat log | **solid**, soft edge, the brightest thing on screen | never |
| 2 Floating | top-bar and tab-bar capsules, toolbars, menus, popovers, sheets, dialogs | glass: `chrome` or `thick`, lit rim | yes, at most 3 on screen |

References that decided it: [Attio](https://mobbin.com/screens/444ddd90-f4b0-444f-b606-91d6d0090133),
[Canva](https://mobbin.com/screens/f2923e33-3368-4395-9f67-7b98033f209a) and
[Base44](https://mobbin.com/screens/f654d092-e778-42ea-9a66-5c62f904efd8): in all three the sidebar is the quiet, tinted plane and the
content is the bright one. Glisse's `--lg-sidebar-glass` (a grey, not a white) says the same.

## 2. Adopt / adapt / reject

| Glisse | Decision | Reason |
|---|---|---|
| `Glass` rim (`rimMap`, refraction.ts) | **Adapt to CSS** | Its measured light (top and left lit, the reflection bottom and right, gone at the two corners between) is two offset inset shadows in `--glass-edge`. No canvas, no PNG per size, and every glass surface gets it at once, Safari and Firefox included |
| 0.5 px `--lg-edge` line | **Adopt** | `--line` is 0.5 px on ≥ 1.5 dppx screens, 1 px elsewhere and with more contrast. All hairlines get lighter without touching a screen |
| Frost 3 px / 16 px, `saturate(1.5)` | **Adapt** | Our 32–40 px / 180–200 % was heavy and slow; `thick` and `chrome` are now 20 px / 160 %. Our tint stays (.86): glisse's .6 fails AA over content |
| Grain and sheen (ours) | **Removed** | Glisse has neither; the rim carries the material. Two fewer background layers on every glass surface |
| Live refraction (`fitBackdropLens`) | **Adapt, one surface** | See §4. Rewritten small (one capsule shape, no dispersion), loaded on demand |
| Dispersion (colour fringes) | **Reject** | Decoration; coloured fringes read as status colours in this app |
| `drawn.ts`, `optics.ts` (WebGL glass over pictures) | **Reject** | 76 kB of source for photo backdrops; we have none behind chrome |
| `Toolbar` groups on their own glass | **Adapt** | We already float capsules. Adopted: the *title* has no glass of its own, so breadcrumbs lie bare on the page and their capsule fades in only when content scrolls under it |
| `Sidebar` panel | **Adapt the tint only** | Our nav tree, rail, badges and hydration rules are richer. Its 450 ms width animation breaks our 300 ms and no-layout-animation rules |
| `TabBar` | **Adapt the glass only** | Our bar has badges, permissions and two-line labels. The lens is the motion lane's decision |
| `Input` / `SearchField` glass | **Reject** | A form is content. Its 6 % outline fails WCAG 1.4.11 (3:1); `--edge-control` stays |
| Corner shape `round` by default | **Adapt** | Capsules and toolbars are now true half circles, so round buttons nest in them (they were squared off). Everything with a panel radius (`rounded-lg` to `3xl`, cards, fields) is a squircle; before, only `[data-glass]` was, and the rest had the 1.25 × radius without the shape. Boxes that scroll keep circular corners at the plain radius, which Chromium clips cheaply |
| `ScrollArea` progressive blur edges | **Reject** | A stack of masked blurs per scroller breaks the 3-surface budget |
| Pressed light, stretch, springs, lens | motion lane | `usePress`, `lens.ts`, `spring.ts` |
| Sheet, dialog, menu, combobox | transitions lane | they inherit the rim and frost from the tokens below |

## 3. Tokens

| Glisse | Ours | Light | Dark |
|---|---|---|---|
| `--lg-glass` | `--mat-chrome`, `--mat-thick` | unchanged (AA over content) | unchanged |
| `--lg-sidebar-glass` | `--mat-sidebar` = `--mat-ultra-thin` | white .36 on the scene | `#24252b` .38 |
| `--lg-blur` + `--lg-saturate` | `--mat-{chrome,thick}-filter` | `blur(20px) saturate(160%)` | same |
| `--lg-rim-shine` | `--specular`, `--specular-low` | .95 / .6 | .2 / .08 |
| `--lg-edge`, `--lg-surface-edge` | `--hairline` at `--line` | .12 | .12 |
| `--lg-field-inner` | `--bevel` (soft inner shade at the bottom edge) | `#141824` .05 | black .2 |
| `--lg-drop`, `--lg-shadow` | `--ambient-1/2/3` | one contact shadow + one wide soft one, about a third lighter | same |
| `--lg-corner-shape` | `corner-shape` on glass, cards and `rounded-lg…3xl` | squircle; capsules and scrollers round | same |
| `--lg-glass-bend` | `--glass-bend` (set by script, empty by default) | §4 | §4 |
| `--lg-within` (glass in glass) | `--fill-3` | a nested card is a quiet well: no second border | same |
| `--lg-selection`, `--lg-hover`, `--lg-separator` | `--accent-soft`, `--fill-3`, `--hairline` | unchanged | unchanged |
| `--lg-fill`, `--lg-on`, `--lg-destructive` | `--accent`, status tokens | unchanged (AA-checked presets) | unchanged |
| new | `--edge-card` | the soft edge of the content plane | same |
| new | `--border-control` | unchanged | .34 → .36 (3:1 inside a nested card too) |

`--mat-regular-solid` is now `#ffffff` in light, and `--surface` (`bg-card`) points at it: cards, tables and sticky headers share one white.

## 4. Refraction

- **Where:** the desktop top bar's action capsule, nothing else on the material side. The motion lane may use the same switch for small
  controls (switch, slider, segmented thumb). Never on scrolling lists, tables, the timetable grid, cards, sheets or the sidebar.
- **When:** Chromium only, `(hover: hover) and (pointer: fine)`, blur allowed on this route (`shell/blur-budget.ts`), and none of
  reduced transparency, more contrast, forced colours.
- **Switch:** `<html data-glisse-refraction="off">`. The in-app "reduce transparency" preference sets it too.
- **API for all lanes:** `components/ui/glisse/refraction-switch.ts` exports `refractionAllowed()` and `useRefractionAllowed()`.
- **Look:** 4 px frost, then the bend in a 12 px band. The tint thins to 60 % over the outer 4 px, where no text sits, so the
  page's colour shows in the rim; under the text the tint is thicker than without refraction, so contrast only rises.
- **Fallback:** the CSS default is the finished look. While the capsule changes size it shows that default for 200 ms.
- **Cost:** the map builder is its own chunk, fetched only where refraction is allowed. Sizes are in the PR.

## 5. How each screen gets calmer

| Screen | Before | After |
|---|---|---|
| Every desktop page | sidebar and breadcrumbs each a blurred, shadowed plate | the sidebar is a tint on the scene; breadcrumbs are text until content passes under them. 3 blurred surfaces become 1 at rest |
| Dashboard, admin home | cards with two looks (`plain` and frosted `glass`) | one look: solid, soft edge. Cards in cards lose their border and become wells |
| Settings, profile, KVKK, helper admin | stacks of frosted cards | solid cards; footer strip without a rule above it |
| Lists and tables | 1 px lines everywhere | 0.5 px lines on dense screens, one white from header to row |
| Timetable, all classes | tint-only shell | unchanged: content first, no glass added |
| Helper sheet, chat, run report | translucent `regular` over content, text showed through | solid |
| Phone | top bar, tab bar and search each blurred | the search capsule is tint-only: 2 blurred surfaces, one left for a sheet |

## 6. Fallbacks and accessibility

- Reduced transparency (OS or in-app), more contrast and missing `backdrop-filter`: solid tokens, no blur, no refraction. Bevel off.
- More contrast: `--line` is 1 px and the hairline rises to .42; forced colours: system border on `[data-glass]`, as before.
- Contrast gate: `docs/design/v2/verify-contrast.mjs` also checks labels and the active row on the sidebar tint.
- Focus rings, 44 px targets, 16 px inputs and the reading order do not change.
- Phone layout: capsules keep their size and place (MOBILE.md); only the material changes.

## 7. Motion on the material side

| Moment | Animation | Token | Reduced motion | Reduced transparency |
|---|---|---|---|---|
| Content scrolls under the breadcrumbs | capsule fades in over the first 48 px | scroll-linked opacity | on / off at 8 px | always on, solid |
| Content scrolls under the action capsule | tint thickens .35 → 1 (as before) | scroll-linked opacity | on / off at 8 px | always solid |

## 8. Last pass (2026-12-30)

References for dense admin tools: [Bonsai](https://mobbin.com/screens/63dcfe72-1526-4727-bbe3-62eccf69ff97) (one accent, one toolbar row,
a table on one plane), [Dropbox admin](https://mobbin.com/screens/92217a2d-19ab-4ca6-ade2-baa2968f1041) (one right edge for search, filters
and table) and [Zoom](https://mobbin.com/screens/063e34e3-554b-47b0-a3d2-da899d29157a) (four numbers, one row). Only what broke a rule
above was changed:

| Screen | Was | Is |
|---|---|---|
| Dialogs, side sheets | blurred on every frame of the opening | solid while they move, glass at rest (motion.md §3.24) |
| Özet | four numbers as three and one; `28%` beside `%24` | one row, or two and two; `%28` |
| Talepler (All classes) | not marked in the sidebar or the tab bar; on the phone the chosen view was off the right edge, and the document scrolled behind its own scrolling list | marked; in sight; one scroller |
| Talepler and Çizelge, dark | navy rows inside a grey header and footer | one grey, the card's (`--cal-canvas`) |
| Talepler | row lines stopped at the pinned column | they run through |
| Oluştur, phone | the step's name twice | once |
| Kurulum | search and checklist 960 px wide, the groups below wider | one right edge |
| Hızlı rezervasyon | "Tarih seç…" and "Tümünü göster" stood 12 px in from their column | on the column's edge |
| 200 % text, phone | "Rezer / vas…" in the tab bar, a title cut at the edge | "Rezer- / vasyon"; the title fits |
