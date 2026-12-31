# IA simplification: shell, Kurulum, Ayarlar, academician home (2026-12-23)

Lane IA-SPEC. Spec only; the four PR lanes in §5 build it. Owner report: "admin and academician have too many
parts and options, the UI is overwhelming". Tester finding PER-F07 (docs/testing/round4/2026-10-18-personas.md):
20 sidebar entries, 21 Kurulum tabs, 13 Ayarlar tabs, duplicate names; FIX-H added the `more: true` fold.

Method: the unslop design method by Damir Sokolovsky (CC BY 4.0, https://heydamir.design/unslop), passes in its
order (spacing, colour, icons, copy, type, layout, details); motion per `docs/design/v2/motion.md` and the
`motion_designer` tokens; mobile per `docs/testing/flows/MOBILE.md`. Design system: `docs/design/v2/liquid-glass.md`
(§5 colour, §7 spacing, §15 mobile), `components/ui`. Counts below were read from the code at `83862830`.

References (Mobbin, read 2026-12-23, no downloads; pattern taken, not layout):
- Stripe, Settings overview: one "Search settings" field above grouped two-line links (title + one line of what is inside).
- incident.io, Settings › Overview: search field, then cards grouped "Your account / Platform / On-call", sidebar lists the same groups.
- Braintrust, Settings › Feature flags: "Search settings" at the top of a grouped left list, personal group last.
- Mintlify, Site settings: left list in five groups, the last one "Advanced" (Exports, Danger zone).
- Tines, Settings: "Personal" then "Admin" groups; one page per group, switches with one-line hints.
- Productboard, Settings: a settings sidebar separate from the app sidebar, "Security & Permissions" and "Data Management" groups.
- Quo, Settings: "Workspace" and "Your account" groups, 12 rows, the current row tinted.
- Dropbox, Admin console: the team rows in the sidebar, the long tail under a product tree, tabs inside the page.
- Fresha, Set up register preferences: "Advanced options" as a lower block on the same page, not a separate page.
- incident.io, Workflow › Advanced settings: rare options in a side sheet opened from one link.
- Google Calendar (iOS), Settings › General: grouped switches, one value per row, trailing value text.
- Apple Calendar (iOS), Edit calendar: section titles in sentence case, hints under the switch, one destructive action last.

## 1. Inventory today

Need: how often a persona opens it. A = admin (every permission), P = planner (planning.* only), K = academician or
staff (`book_single.create`, `room.view`), O = approver (K + `approvals.decide`). d = daily, w = weekly, o = once a
term or less, – = not shown. "Fold" = listed under "Daha fazla" (`nav-config.ts` `more: true`).

### 1.1 Sidebar (`components/shell/nav-config.ts`, `components/admin/nav-items.ts`): 27 rows for A, 19 open + 8 folded

| Group | Row (TR / EN) | Route | Permission | A | P | K | Fold | Duplicate of |
|---|---|---|---|---|---|---|---|---|
| Rezervasyonlar | Hızlı rezervasyon / Quick reserve | /reserve | book_single.create | w | w | d | | /bookings slot click |
| | Rezervasyonlar / Bookings | /bookings | any | w | w | d | | group label has the same name |
| | Rezervasyonlarım / My bookings | /my-bookings | any | o | o | w | | /bookings?mine |
| | Boş derslik bul / Find a room | /find-room | any | o | o | w | | /reserve step 2 |
| | Onaylar / Approvals | /approvals | approvals.decide | w | – | O: d | | |
| | Taleplerim / My requests | /moderation/me | book_*.create, hidden with planning.view | – | – | w | | /moderation (planner) |
| | Derslerim / My classes | /my-classes | book_*.create, hidden with planning.view | – | – | d | | /timetable (planner) |
| Planlama | Özet / Dashboard | /dashboard | planning.view | d | d | – | | |
| | Dosyalardan kur / Set up from files | /onboarding | planning.edit | o | o | – | | /import, /programs/new |
| | İçe aktar / Import | /import | planning.edit | o | o | – | | /onboarding |
| | Talepler / Requests | /requests | planning.view | d | d | – | | /moderation |
| | Oluştur / Generate | /generate | planning.edit | w | w | – | | |
| | Moderasyon / Moderation | /moderation | planning.view | w | w | – | | /requests |
| | Derslikler / Rooms | /rooms | planning.view, setup.rooms | o | o | – | | /admin/rooms "Salonlar" |
| | Yeni program / New programme | /programs/new | planning.edit | o | o | – | yes | /onboarding |
| Sonuçlar | Çizelge / Timetable | /timetable | planning.view | d | d | – | | |
| | Çalıştırmalar / Runs | /runs | planning.view | w | w | – | | |
| | Senaryo karşılaştırma | /runs/compare | planning.view | o | o | – | yes | |
| | Doluluk ısı haritası | /analytics/heatmap | planning.view | o | o | – | | |
| | Tahmin ve senaryo | /analytics/forecast | planning.view | o | o | – | yes | |
| | Gözetmen ataması | /exams/invigilation | planning.view | o | o | – | yes | |
| | Sınav yükü ve öneriler | /exams/advisor | planning.view | o | o | – | yes | |
| Yönetim | Ayarlar / Settings | /settings | planning.admin, setup.settings (+ every user for Görünüm) | w | – | o | | /admin (5 tabs) |
| | Kullanıcılar / Users | /admin/users | setup.users | w | – | – | | Kurulum › Kullanıcılar (deduped in the strip) |
| | Operasyon / Operations | /admin/ops | setup.settings, planning.admin | o | – | – | yes | Kurulum tab |
| | Yapay zekâ / AI | /admin/ai | setup.settings, planning.admin | o | – | – | yes | Kurulum tab, Ayarlar › Yapay zekâ |
| | Fakültemin yapay zekâ kullanımı | /ai/faculty | ai.usage_faculty, hidden with planning.admin | – | – | – | | /admin/ai › Limitler |
| | Entegrasyonlar / Integrations | /admin/integrations | setup.settings, planning.admin | o | – | – | | Ayarlar › Takvim ve entegrasyonlar |
| | Katalog / Catalogue | /admin/catalog | planning.view | o | o | – | yes | Kurulum tab |
| | Kurulum / Setup | /admin | any setup.* | w | – | – | | |

K today: 7 rows (Hızlı rezervasyon, Rezervasyonlar, Rezervasyonlarım, Boş derslik bul, Taleplerim, Derslerim) plus
Ayarlar (Görünüm) under Yönetim; Profil only in the user menu. Phone tab bar (`tab-bar.tsx:84-87`): the first four
bookings entries, so Derslerim (d) falls off the bar and sits in Diğer.

### 1.2 Kurulum strip (`admin-gate.tsx:33`, `lib/permissions.ts:177`, `wave1-sections.ts:18`): 20 tabs for A

| Tab | Route | Permission | Group | A | Duplicate of |
|---|---|---|---|---|---|
| Kurulum | /admin | setup.* | – | w | sidebar row |
| Roller | /admin/roles | setup.roles | Kişiler | o | |
| Bölümler | /admin/departments | setup.departments | Kişiler | o | |
| Salonlar | /admin/rooms | setup.rooms, setup.rooms_acl | Salonlar | o | sidebar Derslikler (/rooms) |
| Erişim denetimi | /admin/access | setup.rooms_acl, setup.users | Salonlar | o | |
| Onay kuralları | /admin/approval-rules | setup.rooms_acl | Salonlar | o | |
| Rezervasyon kuralları | /admin/booking-rules | setup.settings | Salonlar | o | |
| Dönemler | /admin/sessions | setup.sessions | Takvim | o | |
| Tatiller | /admin/holidays | setup.sessions | Takvim | o | |
| Ders saatleri | /admin/schedules | setup.schedules | Takvim | o | Ayarlar › Ders saatleri (slot display) |
| Ders haftaları | /admin/weeks | setup.timetable_weeks, planning.edit | Takvim | o | |
| Rezervasyon çakışmaları | /admin/conflicts | planning.view | Takvim | w (after publish) | |
| Kurum ayarları | /admin/settings | setup.settings | Kurum | o | Ayarlar › Genel |
| Oturum açma (LDAP) | /admin/authentication | setup.authentication | Kurum | o | Ayarlar › Microsoft ile giriş, Giriş güvenliği |
| E-posta | /admin/email | setup.settings | Kurum | o | Ayarlar › Bildirim kanalları, Genel › mail notices |
| Yapay zekâ yönetimi | /admin/ai | planning.admin, setup.settings | Kurum | o | sidebar fold, Ayarlar › Yapay zekâ |
| Operasyon | /admin/ops | planning.admin, setup.settings | Kurum | o | sidebar fold |
| Katalog | /admin/catalog | planning.view | Kurum | o | sidebar fold |
| Karşılama rehberi | /admin/welcome | setup.settings, planning.admin | Kurum | o | |
| Denetim kaydı | /admin/audit | audit.view | Kurum | o | |
| KVKK | /admin/kvkk | setup.users, setup.settings | Kurum | o | Ayarlar › Takvim ve entegrasyonlar (KVKK sign-off card) |

Not in the strip but under /admin: Kullanıcılar (sidebar), Entegrasyonlar (sidebar only, no Kurulum group).

### 1.3 Ayarlar tabs (`components/settings/settings-view.tsx:398-417`): 11 for A, 2 for K

| Tab | `?tab=` | Permission | Personal or org | A | Belongs with |
|---|---|---|---|---|---|
| Genel (language, link to Ders saatleri) | general | all | personal | o | Profil |
| Görünüm | appearance | all | personal | o | Profil |
| Yapay zekâ (API key, models, AI policy) | ai | planning.admin or setup.settings | org | o | /admin/ai |
| Çözücü | solver | same | org | o | planning |
| İçe aktarma (allowed MySQL hosts) | import | same | org | o | /import, once ever |
| Takvim ve entegrasyonlar (calendar sync, KVKK sign-off, export, webhooks) | integrations | setup.settings | org | o | /admin/integrations |
| Ders saatleri (slot display) | slots | planning.admin | org | o | /admin/schedules |
| Microsoft ile giriş | sso | planning.admin | org | o | /admin/authentication |
| Bildirim kanalları | channels | setup.settings | org | o | /admin/email |
| Giriş güvenliği (2FA, passkeys) | signin-security | setup.authentication | org | o | /admin/authentication |
| Öğrenme belleği | learning | planning.admin | org | w | planning |

Duplicates to resolve (name or place): Ders saatleri ×2, Yapay zekâ ×3, sign-in ×3 (LDAP, Microsoft, 2FA),
integrations ×2, e-mail and channels ×2, Salonlar/Derslikler, Rezervasyonlar (group and row), Talepler/Taleplerim/
Moderasyon, Ayarlar/Kurulum/Kurum ayarları, four entry points for data (Dosyalardan kur, İçe aktar, Yeni program,
Ayarlar › İçe aktarma).

## 2. Unslop audit

The shell is light slop: designed system, a few signs left. Polish mode: keep palette, type, Liquid Glass
materials and every route. Signs found (file:line → fix):

- Components, every element a pill: 20 wrapping pills in one strip, no grouping (`admin-gate.tsx:40-55`) → a grouped section list (§4.2).
- Spacing, groups closer to neighbours than to their own items: sidebar group gap 16 (`sidebar-glass.tsx:48` `gap-4`) with 27 rows reads as one block → ≤ 7 rows, children indented under the open hub.
- Spacing, big empty gaps: every /admin section at `gap-8` regardless of weight, 9 sections (`admin-overview.tsx:65,106-129`) → checklist and groups 32 apart, inside a group 0 (hairlines).
- Layout, rare content first: "Sunucu gereksinimleri" (installer checks, 12 rows, `admin-overview.tsx:99-105`) above the sections on a page opened weekly → under "Gelişmiş".
- Components, badges everywhere: `NewBadge` on nav rows (`sidebar.tsx:107`) → one quiet badge at most, dropped after first visit (already) and never on a hub row.
- Copy, long labels: "Fakültemin yapay zekâ kullanımı" (`nav-config.ts:76`) truncates at 264 px → "Yapay zekâ kullanımı".
- Copy, labels that do not name the thing: tab "Benim" for my bookings, "Takvim" for bookings (`messages/tr.json nav.tab.*`) → "Rezervasyonlarım" wraps to two lines (allowed by `tab-bar.tsx:44`), "Rezervasyonlar".
- Copy, trailing periods on subtitles: `crbs.admin.lead`, `settings.subtitle` → none (one-line subheads).
- Copy, group label equals row label: "Rezervasyonlar" group holds a "Rezervasyonlar" row (`nav-config.ts:98`, `crbs.nav.bookings`) → group "Rezervasyon", row "Takvim".
- Icons, two sizes in one shell: 16 px / 1.75 in the sidebar (`sidebar-glass.tsx:92`), 20 px / 1.75 in the tab bar (`tab-bar.tsx:46`) → keep (touch needs 20), but one stroke everywhere: 1.75 is the system value, keep it.
- Details, counts inside labels: "Daha fazla (4)" (`sidebar.tsx:129`, `nav.more`) → "Daha fazla" with the count as quiet mono text (`type-footnote text-label-3 tabular-nums`), as the badge counts already are.
- Type: none (sentence case, weights 400–600, section labels `type-caption` with 0.02em, allowed).
- Colour: none (one tint, `bg-tint-soft` pill, hairlines at 10 %).
- Motion: none to remove (`animate-pulse` only on loading placeholders; folds use `transition-colors`).

Direction (five lines):
- Product: a university's room and timetable office books rooms and publishes term timetables; academicians reserve rooms and read their week.
- Character: calm, exact, Turkish-first.
- World: a planning office with the term calendar on the wall: paper week grids, period bells, building codes (A-204).
- Moments: the timetable grid and the free-room list carry the colour; the shell, Kurulum and Ayarlar stay in the tinted neutrals with the single tint on the current row.
- Signature: the period chip (slot code + time, `slot-display.md`) is the one detail that appears wherever a time is shown; nowhere else does the chrome get a colour.

## 3. Target IA

Rules: at most 7 top-level rows per role; every route stays reachable (child rows, ⌘K, in-page links); hubs expand
to their children when a hub or a child is the current page (Stripe and Quo pattern), the icon rail shows hubs
only (children in the tooltip menu); rare options sit under "Gelişmiş" on the page, never in the nav.

### 3.1 Sidebar per role

Admin / planner (7 hubs, 20 children):

| # | Hub (TR / EN) | Route | Children (in order) | Badge | g-key |
|---|---|---|---|---|---|
| 1 | Özet / Overview | /dashboard | – | | d |
| 2 | Rezervasyon / Bookings | /bookings | Takvim /bookings · Hızlı rezervasyon /reserve · Rezervasyonlarım · Boş derslik bul · Onaylar (approvals.decide) | approvals | b |
| 3 | Talepler / Requests | /requests | Moderasyon /moderation | needsReview | r |
| 4 | Çizelge / Timetable | /timetable | Çalıştırmalar /runs · Çakışmalar /admin/conflicts · Analiz: Doluluk ısı haritası, Tahmin ve senaryo, Gözetmen ataması, Sınav yükü | running | t |
| 5 | Oluştur / Generate | /generate | Senaryo karşılaştırma /runs/compare | | g |
| 6 | Veri / Data | /import | Dosyalardan kur /onboarding · İçe aktar /import · Yeni program /programs/new · Katalog /admin/catalog · Derslikler /rooms | | i |
| 7 | Kurulum / Setup | /admin | Kullanıcılar · Entegrasyonlar · Yapay zekâ · Operasyon (the rest via the /admin index) | | s |

Planner without setup rights: rows 1–6, Kurulum only when any `setup.*`, `audit.view` or `planning.admin`.
Faculty AI manager (`ai.usage_faculty`, no planning.admin): an extra row "Yapay zekâ kullanımı" after Rezervasyon.
Academician / staff (5): Rezervasyon /reserve (children Takvim, Rezervasyonlarım, Boş derslik bul) · Taleplerim ·
Derslerim (hidden while GET /me/classes/week answers not-linked) · Boş derslik bul · Profil. Approver: + Onaylar (6).
Limited admin (setup.users only): Rezervasyon · Kurulum (Kullanıcılar) · Profil.
Home: planners /dashboard, everyone else /reserve (today `/bookings`, `app-shell.tsx:169`, `sidebar.tsx:164`).
"Ayarlar" leaves the sidebar: the user menu gets "Tercihler" (/settings: Genel + Görünüm) above "Profil".

### 3.2 Phone tab bar (5 items incl. Diğer; the detached search circle stays)

| Role | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Admin / planner | Özet | Rezervasyon | Talepler (badge) | Çizelge | Diğer |
| Academician / staff | Rezerve et | Taleplerim | Derslerim (or Takvim when not linked) | Oda bul | Diğer |
| Approver (no planning) | Rezerve et | Onaylar (badge) | Taleplerim | Oda bul | Diğer |

Diğer opens the drawer with the full §3.1 tree (hubs with children indented), then Profil, Tercihler, help rows.

### 3.3 Kurulum (/admin): 6 sections, one index, "Gelişmiş" folds

| Section (TR / EN) | Pages (route → content) | Permission |
|---|---|---|
| Kişiler ve erişim / People and access | Kullanıcılar · Roller · Bölümler · Erişim denetimi · Oturum açma /admin/authentication (LDAP + Microsoft + Giriş güvenliği as three cards) | setup.users, roles, departments, rooms_acl, authentication |
| Salonlar ve kurallar / Rooms and rules | Salonlar · Onay kuralları · Rezervasyon kuralları · Rezervasyon çakışmaları | setup.rooms*, setup.settings, planning.view |
| Takvim / Calendar | Dönemler · Tatiller · Ders saatleri /admin/schedules (period grid + "Gösterim" card = slot display) · Ders haftaları | setup.sessions, schedules, timetable_weeks |
| Planlama / Planning | Planlama ayarları /admin/planning (Çözücü · Öğrenme belleği · İçe aktarma kaynakları as cards) · Katalog | planning.admin, planning.view |
| Kurum / Organisation | Kurum ayarları · E-posta ve bildirimler /admin/email (SMTP + Bildirim kanalları + mail notices) · Karşılama rehberi · KVKK | setup.settings, setup.users |
| Sistem / System | Yapay zekâ /admin/ai (+ AI policy card) · Entegrasyonlar /admin/integrations (gallery + calendar sync + webhooks) · Operasyon · Denetim kaydı | planning.admin, setup.settings, audit.view |

- The /admin index: title, "Ayarlarda ara" field (filters the 23 rows by title, description and keywords; ⌘K keeps
  the global search), the readiness checklist, then the six sections as plain lists. "Gelişmiş" (closed `<details>`)
  at the end holds Sunucu gereksinimleri, Rezervasyon verileri (export) and the version line.
- Inside a page, rare options go under a "Gelişmiş" card at the bottom (Fresha pattern), never a sub-tab: LDAP
  attribute map, SMTP timeouts, solver weights table, webhook retries, import hosts.
- Redirects: `/settings?tab=ai|solver|import|integrations|slots|sso|channels|signin-security|learning` →
  the new page (`#card` anchor); old /admin routes keep working; ⌘K lists the pages and, from the settings
  index, the cards (`/admin/email#channels`).
- The strip of 20 tabs goes. Each /admin page gets a crumb (Kurulum › Takvim › Tatiller, `breadcrumbs.ts`) and a
  "section rail" on desktop: the section's pages as a vertical list left of the content at ≥ 1280 px (Productboard
  pattern), a select below 640 px (the existing `settings-section-select` pattern).

### 3.4 Ayarlar (/settings) becomes "Tercihler" (personal): Genel (dil, tarih biçimi link to Profil) and Görünüm
(theme, accent, density, motion, transparency). Two tabs, no permission branches.

## 4. Redlines (unslop pass order; values are the existing tokens of `globals.css` and `liquid-glass.md` §7)

### 4.1 Sidebar (`sidebar.tsx`, `sidebar-glass.tsx`, `mobile-drawer.tsx`)
- Spacing: rows `h-8` (32) desktop, `min-h-11` (44) touch, gap `gap-px` (1) inside a hub, `gap-4` (16) between hubs; children indent `pl-9` (36 = icon column 16 + gap 10 + 10) with no icon; hub label row stays one line.
- Colour: current row `bg-tint-soft` pill + `text-tint-text`; open hub label `text-label-1`; children `text-label-2`, current child `text-tint-text` without a second pill (one tint per screen).
- Icons: 16 px, stroke 1.75, `text-label-2`, in one 16 px column; children carry none.
- Copy: hub labels one word where possible (Özet, Rezervasyon, Talepler, Çizelge, Oluştur, Veri, Kurulum); "Daha fazla" without a number; no "Yeni" badge on hubs.
- Type: `type-callout` 500 for hubs, 400 for children, 600 only for the current row (as today).
- Layout: width 264 open, 72 rail; term switcher, then the tree, then footer (checklist pill, account, theme). The tree scrolls, never the page.
- Details: chevron `size-4 text-label-3` on hubs with children, rotates 90° (`transition-transform duration-(--dur-fast)`); keyboard: Right opens, Left closes, Enter follows the hub; `aria-expanded` on the hub link's button part; `aria-current="page"` once.
- Motion: child rows appear with a 120 ms opacity fade (`tween` fast), no height animation (list is rendered, `layout` only on the pill `layoutId="nav-pill"` with `springs.glassMorph`); reduced motion: end state. Purpose sentence: "when a hub opens, the fade tells the user where the rows came from".

### 4.2 Admin overview (`admin-overview.tsx`, `admin-gate.tsx`)
- Spacing: page `gap-8` (32) between title, search, checklist and the section list; sections `gap-6` (24) apart; rows `px-4 py-3` with hairlines; section title `pb-2`.
- Colour: neutral lists (`Card variant="plain"`), checklist done rows `text-status-feasible-fg` icon only; no tinted cards.
- Icons: one `SECTION_ICONS` glyph per row at 16 px `text-label-2` in a 16 px column (today none on the rows, 20 glyphs defined and unused there).
- Copy: title "Kurulum", subtitle "Rezervasyon ve çizelge için kurum ayarları" (no period); row = page name + one line of what it holds (existing `descriptionKey`); search placeholder "Ayarlarda ara".
- Type: section titles `type-headline` 500, rows `type-callout`, descriptions `type-footnote text-label-2`.
- Layout: single column `max-w-[960px]`; at ≥ 1280 px two columns of sections (`grid-cols-2 gap-6`) so six sections fit one screen at 900 px tall; checklist spans both.
- Details: search is a 36 px input (`h-9`, 16 px text on touch), results filter in place with no animation (palette rule); "Gelişmiş" is a native `<details>` with a 44 px summary row; the version line `type-footnote text-label-3 tabular-nums`.

### 4.3 Settings pages (Kurulum pages, `components/settings/**` hosts)
- Spacing: cards `gap-5` (20) apart, card padding 20, rows inside `min-h-11` with hairlines, label column 240 at ≥ 768 px, stacked below.
- Colour: one tint on the save capsule (`dirty-capsule.tsx`), switches `bg-tint` on only.
- Icons: none in rows; status dots (`size-2`) for connection state only.
- Copy: card titles name the thing ("SMTP", "Bildirim kanalları", "Microsoft ile giriş"), hints one line, no periods; the "Gelişmiş" card title is "Gelişmiş" with a hint "Nadiren değişir".
- Type: card title `type-headline`, row label `type-callout`, hint `type-footnote text-label-2`.
- Layout: one column `max-w-[960px]`; the section rail 200 px wide at ≥ 1280 px; the dirty capsule stays above the tab bar on phones (M-05).
- Details: every card has an `id` for `#card` deep links and `scroll-margin-top: 64px`; moved tabs keep their test ids (`save-key`, `save-model`, `save-solver`, `calendar-confirm`).

### 4.4 Academician home (/reserve, `quick-reserve-view.tsx`, `my-classes-view.tsx`)
- Spacing: a "Bugün" strip above step 1: one row per class today (`min-h-11`, period chip + room), `gap-3` (12) between rows, `gap-5` (20) to the first step; strip hidden when there is no class and no booking today.
- Colour: the free-room list is the moment (room rows, period chips); the strip is neutral with the chip's tint only.
- Icons: none in the strip; the chip is text.
- Copy: strip title "Bugün · Çar 23 Ara" (`type-headline`), rows "09:00–09:50 · PSY 278 · A-204"; the step titles stay "1 Ne zaman", "2 Nerede", "3 Onayla".
- Type: `type-callout` rows, `tabular-nums` on times.
- Layout: desktop three columns as today; phone one column, the confirm bar fixed above the tab bar (`qr-confirm`, M-05); the strip collapses to one line "Bugün 3 ders, ilki 09:00" with a link to Derslerim when more than three rows.
- Details: density: slot chips 36 px desktop, 44 touch; feature chips scroll in one row on phones; "Tümünü göster" keeps the first five rooms only.

## 5. Implementation plan (four independent frontend lanes, files do not overlap)

Common rules: TDD with vitest first, then tsc, eslint; no Playwright or `next build` in the lane (the tester lane
runs F-01…F-13 and MOBILE.md). TR and EN keys in `messages/{tr,en}.json` (each lane adds its own keys under its
own prefix). No feature removed; redirects for every moved URL.

### Lane A: shell nav tree + tab bar (`feat(shell): hub navigation, 7 rows per role, 5-item tab bar`)
Files: `components/shell/nav-config.ts`, `sidebar.tsx`, `tab-bar.tsx`, `mobile-drawer.tsx`, `app-shell.tsx`
(home redirect), `breadcrumbs.ts`, `user-menu.tsx` (Tercihler row), `components/admin/nav-items.ts` (bookings
flags only), tests `shell-r1.test.tsx`, `shell-r2.test.tsx`, `teacher-shell.test.tsx`, `mobile-a-shell.test.tsx`,
new `nav-tree.test.ts`. Keys: `nav.hub.{overview,bookings,requests,timetable,generate,data,setup}`,
`nav.child.{calendar,analysis,conflicts}`, `nav.prefs`, `nav.tab.{myClasses,requests,findRoom}` (rewrite
`nav.tab.bookings` → "Rezervasyonlar", `nav.tab.myBookings` → "Rezervasyonlarım").
Acceptance: `visibleNavGroups(can)` returns ≤ 7 hubs for admin, planner, academician, approver, limited admin
(unit); every route of §1.1 is a hub or a child for the role that had it (unit, table-driven); `data-testid`
`nav-hub-<slug>` and `nav-child-<slug>`; on /analytics/heatmap the Çizelge hub is open and the child current
(Playwright: exactly one `[aria-current=page]`); tab bar has 5 `li` at 390 (`tab-*` + `open-drawer`), labels ≤ 2
lines, no ellipsis (M-09), 44 px items (M-02), no sideways scroll (M-01), 48 px bar height unchanged; academician
home /reserve; `g t` opens Taleplerim for an academician and Çizelge for a planner (shortcut test);
reduced motion: no transition on the child rows (`motion-audit.spec.ts` lists none > 300 ms).

### Lane B: Kurulum index + sections (`feat(admin): six setup sections, search, Gelişmiş fold`)
Files: `lib/permissions.ts` (ADMIN_SECTIONS: `group` becomes the six ids, new `keywords` and `cardAnchors`),
`components/admin/wave1-sections.ts`, `admin-overview.tsx`, `admin-gate.tsx` (strip → crumb + section rail),
new `components/admin/setup-search.tsx`, `components/admin/section-rail.tsx`, `components/admin/requirements-list.tsx`
(moves under Gelişmiş), `app/(app)/admin/page.tsx`, tests `admin-gaps.test.tsx`, new `setup-search.test.tsx`.
Keys: `crbs.admin.group.{people,rooms,calendar,planning,organisation,system}`, `crbs.admin.search`,
`crbs.admin.searchEmpty`, `crbs.admin.advanced`, `crbs.admin.advancedHint`, `crbs.admin.lead` (rewritten).
Acceptance: /admin renders 6 `section[aria-labelledby]` for admin and only the permitted ones for limited admin
(unit); typing "tatil" leaves one row (unit + Playwright `setup-search`); the strip `nav[aria-label=Kurulum]` is
gone, `section-rail` present at 1440, `settings-section-select` pattern at 390; `details[data-testid=admin-advanced]`
closed by default and holds `setup-requirements-loading`; M-01/02/03 at 390 and 768; CLS ≤ 0.1 (keep the
`admin-overview-loading` placeholder); checklist links unchanged (`crbs.setup.check.*`).

### Lane C: settings move + settings index (`feat(settings): personal Tercihler, org settings under Kurulum, ⌘K index`)
Files: `components/settings/**` (settings-view.tsx becomes two tabs; new `settings-index.ts` exporting
`SETTINGS_INDEX: {href, anchor, labelKey, keywords, permission}[]`), `app/(app)/settings/page.tsx` (redirect
map for old `?tab=`), new `app/(app)/admin/planning/page.tsx` + `components/admin/planning-settings.tsx`
(solver, learning, import hosts), `app/(app)/admin/authentication/page.tsx` + `components/admin/ldap-settings.tsx`
(adds SSO and sign-in security cards), `app/(app)/admin/email/page.tsx` + `components/admin/email-settings.tsx`
(adds channels and mail notices), `app/(app)/admin/integrations/page.tsx` + `components/admin/integrations/**`
(adds calendar sync, export, webhooks), `app/(app)/admin/schedules/page.tsx` + `components/admin/schedules-admin.tsx`
(adds the slot display card), `components/admin/ai/ai-admin.tsx` (adds the AI policy card),
`components/shell/command-palette.tsx` (lists `SETTINGS_INDEX` cards under "Ayarlar"), tests in
`components/settings/*.test.tsx` (moved, not deleted), new `settings-index.test.ts`, `settings-redirects.test.ts`.
Keys: `settings.prefs.title`, `settings.prefs.subtitle`, `admin.planning.{title,lead}`, `admin.advanced`,
`palette.settingsGroup`, card titles reuse the existing tab keys.
Acceptance: `/settings?tab=solver` lands on `/admin/planning#solver` with the card in view (Playwright, `scroll-margin`);
every moved card keeps its test ids (`save-key`, `save-model`, `save-solver`, `calendar-confirm`, `ai-policy-confirm`,
`mail-notices-save`, `security-contact-save`); ⌘K "smtp" lists "E-posta ve bildirimler › SMTP" (unit on the index,
Playwright on the palette); /settings shows exactly two tabs for admin and for K; dirty capsule visible in the bottom
40 % at 390 after one change (M-05), inputs 16 px (M-03), one column (M-10); no permission widening (each card keeps
its own `can`).

### Lane D: academician home + quick reserve density (`feat(reserve): today strip, denser quick reserve, Derslerim link`)
Files: `components/quick-reserve/quick-reserve-view.tsx`, `quick-reserve-model.ts`, new `today-strip.tsx` +
`today-strip.test.tsx`, `components/my-classes/my-classes-view.tsx` (exports its `useMyClassesWeek` hook for the
strip), `components/moderation/moderation-console.tsx` (`MyRequests` empty state links to /reserve; the planner
console is untouched). No backend change: GET /me/classes/week and GET /bookings?mine for today.
Keys: `quickReserve.today.{title,empty,more,none}`, `myClasses.openReserve`, `moderation.mine.emptyReserve`.
Acceptance: strip renders n rows for today's classes and the next booking, none when both are empty (unit);
`qr-submit` within the bottom 40 % at 390 and 844×390 (M-05, M-13); slot chips 44 px on touch (M-02); feature chip
row scrolls inside its own scroller (M-01); no text under 11 px; the tap budget of `quick-reserve.md` §6 unchanged
(2 taps to a free room when the first slot fits); reduced motion: the strip has no entrance.

Order: A and B first (independent), then C (uses B's section ids if landed; else registers its pages under the
old groups and B's merge is a one-line change), D any time.

## 6. What stays (never removed)

- Every route in §1.1–1.3 keeps its URL or a redirect; every component keeps its test ids; CRBS parity pages
  (/bookings, /my-bookings, /approvals, /admin/{users,roles,departments,rooms,access,sessions,holidays,schedules,
  weeks,settings,authentication,email}) keep their content and permissions (`lib/permissions.ts` requirements unchanged).
- Approval-first bookings, locks before priority, exams never move, suggestions never auto-applied: untouched.
- The icon rail at 1024–1279 px, ⌘K and the g-key shortcuts, the welcome tour anchors (`data-tour`, lane A keeps
  `tourAnchorFor` on hubs and children), the readiness checklist, the maintenance banner.
- Liquid Glass materials and tokens: no new colours, radii or durations; motion ≤ 300 ms with reduced-motion end states.

Open questions for the owner (recommended choice applied unless overruled): (1) "Ayarlar" → "Tercihler" for the
personal page (recommended; keeps "Kurulum" the only admin word); (2) Derslerim hidden for unlinked staff
(recommended: hide, show "Takvim" in the tab bar instead).
