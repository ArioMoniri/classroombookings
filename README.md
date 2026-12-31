<h1 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/brand/readme-header-dark.svg"><img alt="SmartSched" src="docs/images/brand/readme-header-light.svg" width="640"></picture></h1>

<p align="center"><b>Timetabling, exam planning and room booking for a university.</b><br>
<sub>Ders programı, sınav planı ve derslik rezervasyonu: tek bir açık kaynak uygulamada.</sub></p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/HOW_IT_WORKS.md">How it works</a> ·
  <a href="#documentation">Docs</a> ·
  <a href="docs/ROADMAP.md">Roadmap</a> ·
  <a href="#türkçe">Türkçe</a> ·
  <a href=".github/CONTRIBUTING.md">Contributing</a>
</p>

<p align="center">
  <a href="LICENSE.txt"><img alt="License: AGPL-3.0" src="https://img.shields.io/badge/License-AGPL--3.0-3DA639?style=flat-square"></a>
  <img alt="Python 3.12" src="https://img.shields.io/badge/Python-3.12-3776AB?style=flat-square&logo=python&logoColor=white">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white">
  <img alt="OR-Tools CP-SAT" src="https://img.shields.io/badge/OR--Tools-CP--SAT-4285F4?style=flat-square&logo=google&logoColor=white">
  <img alt="PostgreSQL 16" src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white">
</p>

<a href="docs/launch/media/smartsched-launch.mp4">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/launch/media/smartsched-hero-poster.png">
    <img alt="SmartSched on the desktop: a full-term solver run is checked and published, a room is found and booked, a class is moved in the timetable" src="docs/launch/media/smartsched-hero.webp" width="100%">
  </picture>
</a>
<sub>▶ <a href="docs/launch/media/smartsched-launch.mp4">Launch video (1080p60, MP4)</a> ·
<a href="docs/launch/media/smartsched-launch-av1.webm">AV1</a> ·
<a href="docs/launch/media/smartsched-launch-vertical.mp4">vertical, for phones</a> ·
<a href="docs/launch/media/smartsched-loop.webp">booking on a phone (loop)</a></sub>

SmartSched reads the Excel workbooks a planning office already keeps, places every class it can with a
CP-SAT solver, explains the ones it cannot place, and runs the
[classroombookings](https://www.classroombookings.com/) booking grid on top of the result. It is a
superset of classroombookings: every behaviour of the original is kept and checked by a parity gate.

> [!NOTE]
> Built from October to December 2026 and tested on the real 2026 workbooks of one university, in 20 rounds with
> testers playing a newcomer, a lecturer and an administrator. What needs a decision, a key or a contract from the
> university is listed in [docs/ROADMAP.md](docs/ROADMAP.md).

## See it work

<!-- AUTO:recordings -->

Recorded on the real backend with the real 2026 workbooks, rendered offline at 60 fps (docs/launch/README.md). Instructor names are reduced to initials. Each clip opens its full take (MP4).

<table>
  <tr>
    <td width="33%" valign="top">
      <a href="docs/images/recordings/find-room.mp4"><picture><source srcset="docs/launch/media/clips/find-room.webp" type="image/webp"><img alt="Screen recording: Find a room. Head count and a feature. Rooms that fit come first, near fits after, each with its reason." src="docs/images/recordings/find-room.gif" width="100%"></picture></a>
      <br><sub><b>Find a room.</b> Head count and a feature. Rooms that fit come first, near fits after, each with its reason.</sub>
    </td>
    <td width="33%" valign="top">
      <a href="docs/images/recordings/reserve-panel.mp4"><picture><source srcset="docs/launch/media/clips/reserve-slot.webp" type="image/webp"><img alt="Screen recording: Reserve a free period. Point at a free period, click, confirm. The cell then shows You." src="docs/images/recordings/reserve-slot.gif" width="100%"></picture></a>
      <br><sub><b>Reserve a free period.</b> Point at a free period, click, confirm. The cell then shows You.</sub>
    </td>
    <td width="33%" valign="top">
      <a href="docs/images/recordings/calendar-move.mp4"><picture><source srcset="docs/launch/media/clips/calendar-move.webp" type="image/webp"><img alt="Screen recording: Move a class. Only free rooms that fit are offered. The server checks the move before it is saved." src="docs/images/recordings/calendar-move.gif" width="100%"></picture></a>
      <br><sub><b>Move a class.</b> Only free rooms that fit are offered. The server checks the move before it is saved.</sub>
    </td>
  </tr>
</table>

[More clips](docs/launch/README.md#more-clips) (7 more clips, 12 full takes) are in the launch notes.

<!-- /AUTO:recordings -->

## Why SmartSched

<table>
  <tr>
    <td valign="top">

**Starts from the files you have.** The planning list, the weekly room grid, the exam list and the room master
are read as they are. Each import ends with a report of what was read and what was skipped.

**Never relaxes a hard rule quietly.** A room must seat its class; one class per room, one place per instructor
and cohort; fixed times and labs. Where the planning list itself fixes a clash, it is kept, named and counted. A
class that cannot be placed is listed with the reason and the fixes that would place it.

**Booking stays as simple as classroombookings.** Look at the week, click a free period, book. The published
timetable holds its slots, so a booking never collides with a class.

**Runs on your own server.** One command on a Docker host. AI features are off until an administrator turns
them on; planning, booking and the helper work without a key.

  </td>
    <td width="280" valign="top"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/launch/media/smartsched-loop-poster.png"><img alt="Booking on a phone: Quick reserve picks tomorrow, a free period and a room, then Reserve" src="docs/launch/media/smartsched-loop.webp" width="260"></picture></td>
  </tr>
</table>

<!-- AUTO:parity -->

**CRBS superset gate: PASS**: PASS 133 · DIFF 57 · GAP 2 · FAIL 0 · MISSING 0 of 192 rows, measured on commit `91174802` (2026-12-31 09:31 UTC) by `scripts/parity_check.py`. Full table: [`crbs-parity-report.md`](docs/testing/crbs-parity-report.md).

<!-- /AUTO:parity -->

## Features

<table>
  <tr>
    <td width="33%" valign="top"><b>Import</b><br><sub>Planning lists, exam lists, weekly room grids, a room master CSV and a running classroombookings database. xlsx, xls, ods, csv, tsv, json, xml and ics are read without AI, with a dry-run diff first.</sub></td>
    <td width="33%" valign="top"><b>Plan</b><br><sub>OR-Tools CP-SAT for a week, a month, the whole term or the exam period. Generator Studio with a pre-check, partial runs, A/B scenario comparison, invigilator assignment and a minimal-change re-solve.</sub></td>
    <td width="33%" valign="top"><b>Book</b><br><sub>The booking grid by day or by room, recurring and multi bookings, limits and holidays. Quick reserve, find a room by head count and feature, approvals with a reason.</sub></td>
  </tr>
  <tr>
    <td valign="top"><b>Calendars</b><br><sub>Private ICS feeds (my bookings, a room, a department) with Google, Outlook and Apple buttons; push into Google Calendar and Microsoft 365 once an administrator adds the OAuth client.</sub></td>
    <td valign="top"><b>Trust</b><br><sub>An append-only audit log with undo, a publish guard that refuses failed runs, a planner-level validator against the raw workbook rows, and the classroombookings parity gate.</sub></td>
    <td valign="top"><b>Sign-in</b><br><sub>Microsoft Entra ID, Google Workspace, any OpenID Connect issuer, SAML 2.0 and LDAP, with invitations. Tokens are revoked on sign-out, password change and role change.</sub></td>
  </tr>
  <tr>
    <td valign="top"><b>Notifications</b><br><sub>In-app bell, themed e-mails in Turkish and English with guided SMTP setup, channels through Apprise (Telegram, Teams, Slack and more) and signed webhooks for n8n or Zapier.</sub></td>
    <td valign="top"><b>Helper, and AI on request</b><br><sub>The helper finds pages, rooms, courses and people without any key. AI is off by default: a sentence or an uploaded file becomes a rule that a person reviews. Admins pick the provider (Anthropic, OpenAI, Azure, Gemini, Bedrock, a local OpenAI-compatible server) and set budgets.</sub></td>
    <td valign="top"><b>Operations</b><br><sub>One-command Docker deploy, optional HTTPS through Caddy, nightly backups, Prometheus, Loki and Grafana with Turkish dashboards, an operations panel and grouped error tracking.</sub></td>
  </tr>
</table>

Every feature with the test behind it is in [docs/STATUS.md](docs/STATUS.md), generated from
[`docs/features.yml`](docs/features.yml).

### Compared with what it replaces

| | Spreadsheets + classroombookings | SmartSched |
|---|:---:|:---:|
| Booking grid by day or by room, recurring bookings, limits, holidays, roles, LDAP | ✅ | ✅ (parity gate) |
| Reads the planning office's Excel workbooks as they are | ❌ | ✅ |
| Solves the term or the exam period with hard rules, and explains what does not fit | ❌ | ✅ |
| A published timetable that bookings can never collide with | ❌ | ✅ |
| Reservation panel, calendar feeds and push, approvals | ❌ | ✅ |
| Audit log with undo, in-app notifications, an e-mail outbox | ❌ | ✅ |

Where SmartSched behaves differently on purpose (mostly for security), [docs/CRBS_PARITY.md](docs/CRBS_PARITY.md)
lists the difference and its setting.

## Quick start

On any host with Docker Engine 24 or newer and Compose v2, from a clone of this repository:

```bash
cd smartsched/deploy
./deploy.sh --admin-email you@uni.edu.tr
# prints the panel URL and, on a terminal, the admin password once (also ADMIN_PASSWORD in .env)
```

This starts PostgreSQL, the backend, the frontend and nginx, runs the migrations, creates the administrator and
loads the seed profile from `smartsched/deploy/profile.env`: `institution` loads the
room list and the administrator uploads the timetable workbooks under Veri > İçe aktar, `empty` starts with the
welcome guide and `/onboarding`. Every setting can be changed later in the admin panel, and a redeploy never
overwrites those changes.

> [!TIP]
> [docs/deploy/ONE-CLICK.md](docs/deploy/ONE-CLICK.md) is the full one-click guide: both seed profiles, every
> deploy-time flag, what the deploy prints and the first-login checklist.

<details>
<summary><b>Deploy-time options, AWS and local development</b></summary>

- `--domain smartsched.uni.edu.tr` sets up HTTPS through Caddy.
- `--org-name`, `--smtp-host` / `--smtp-user` / `--smtp-from`, `--security-contact` and `--ai-provider` are
  written into the database once. `AI_API_KEY` and `SMTP_PASSWORD` come from the environment, never a flag.
- `--observability` starts Grafana, `--backups` installs the nightly backup, `--update` rebuilds and migrates.

**AWS.** One EC2 instance runs the stack and the project's CI, with a monthly budget that stops the instance.
Locally: `python infra/aws/smartsched_aws.py up --pod gracious|universal` (same flags as `deploy.sh`). See
[docs/deploy/AWS.md](docs/deploy/AWS.md).

**Local development.** `scripts/dev.sh --run` creates the Python venv, installs the frontend, seeds an admin into
SQLite and starts the backend on :8000 and the frontend on :3000. The frontend always talks to a real backend.
See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) and [smartsched/deploy/README.md](smartsched/deploy/README.md).

</details>

## Architecture

```mermaid
flowchart LR
  user(["Browser<br/>desktop and phone"])
  files[/"Excel workbooks<br/>room master, exam list"/]
  subgraph host["One Docker host (docker compose)"]
    caddy["Caddy<br/>HTTPS edge, optional"]
    nginx["nginx<br/>security headers, CSRF fence"]
    web["Next.js 16 + React 19<br/>admin panel and booking grid"]
    api["FastAPI backend<br/>importers, bookings, jobs"]
    solver["OR-Tools CP-SAT<br/>solver runs"]
    db[("PostgreSQL 16<br/>row-level security")]
    obs["Prometheus, Loki, Grafana<br/>optional"]
  end
  ext["SMTP, Google and Microsoft calendars,<br/>webhooks, AI providers (opt-in)"]
  user --> caddy --> nginx
  nginx --> web --> api
  nginx -- "calendar feeds" --> api
  files --> api
  api --> solver
  api --> db
  api -.-> ext
  obs -.-> api
```

Solver runs, imports, calendar push, webhooks and the approvals sweep run as jobs inside the backend. The design,
the domain model and the solver contract are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); the pipeline from
import to publish is in [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md).
Detailed diagrams (C4 context and containers, backend components, key flows, data model, deployment, states) are in
[docs/architecture/](docs/architecture/README.md).

## Screenshots

<details>
<summary><b>36 screens by role.</b> Real 2026 data with instructors as initials; light or dark follows your GitHub theme.</summary>

**Staff who book rooms**

<table>
<tr><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/login-dark.webp"><img alt="Sign-in page: the account's e-mail and password, and the other ways to sign in that the administrator switched on" src="docs/images/screens/login-light.webp" width="320"></picture><br><sub>Sign in</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/bookings-day-dark.webp"><img alt="Booking grid for A Blok on the next teaching day: rooms as rows, periods as columns, timetable classes holding their slots and free cells marked Free" src="docs/images/screens/bookings-day-light.webp" width="320"></picture><br><sub>Booking grid by day</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/bookings-room-dark.webp"><img alt="Booking grid for room A 101 across the week, with its timetable classes and free periods" src="docs/images/screens/bookings-room-light.webp" width="320"></picture><br><sub>Booking grid by room</sub></td></tr>
<tr><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/reserve-sheet-dark.webp"><img alt="The booking sheet open on a free period: room, date, period, an optional note and the Reserve button" src="docs/images/screens/reserve-sheet-light.webp" width="320"></picture><br><sub>Reservation panel</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/free-slots-dark.webp"><img alt="Free slots view: the free periods of the day grouped by room, each a button that books it" src="docs/images/screens/free-slots-light.webp" width="320"></picture><br><sub>Free slots list</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/room-details-dark.webp"><img alt="Room details for A 101: seats, building and features, its day, the next free slot and other rooms free at the same time" src="docs/images/screens/room-details-light.webp" width="320"></picture><br><sub>Room details</sub></td></tr>
<tr><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/find-room-dark.webp"><img alt="Find a room: date, time, head count and the computer lab feature, with free rooms ranked, each with its reason" src="docs/images/screens/find-room-light.webp" width="320"></picture><br><sub>Find a room</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/calendar-sync-dark.webp"><img alt="Sync to calendar, switched on by the administrator: private feed links for my bookings, a room and a department with copy, Google, Outlook and Apple buttons; the link addresses are blurred because they carry a private token" src="docs/images/screens/calendar-sync-light.webp" width="320"></picture><br><sub>Calendar sync</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/my-bookings-dark.webp"><img alt="My bookings: upcoming bookings with totals, CSV export and the calendar feed" src="docs/images/screens/my-bookings-light.webp" width="320"></picture><br><sub>My bookings</sub></td></tr>
<tr><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/notifications-dark.webp"><img alt="The notification list open over the booking grid: a room request was received, then approved" src="docs/images/screens/notifications-light.webp" width="320"></picture><br><sub>Notifications</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/my-requests-dark.webp"><img alt="My requests: each request with its state and the note of the person who decided" src="docs/images/screens/my-requests-light.webp" width="320"></picture><br><sub>My requests</sub></td></tr>
</table>

**Academic staff**

<table>
<tr><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/calendar-week-dark.webp"><img alt="Calendar Week view of one room in week 3 of the published Güz timetable" src="docs/images/screens/calendar-week-light.webp" width="320"></picture><br><sub>A room's week</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/calendar-inspector-dark.webp"><img alt="The class inspector next to the week: when and where, seats, instructor as initials, and why the class is in this room" src="docs/images/screens/calendar-inspector-light.webp" width="320"></picture><br><sub>Class inspector</sub></td></tr>
</table>

**Coordinators and administrators**

<table>
<tr><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/dashboard-dark.webp"><img alt="Dashboard for Güz 2026-27: room use this week, classes that still need a room, requests waiting for review, use through the day and by building" src="docs/images/screens/dashboard-light.webp" width="320"></picture><br><sub>Dashboard</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/onboarding-review-dark.webp"><img alt="Onboarding review of the Final 2026 exam planning list: the proposed term and the items that need a decision" src="docs/images/screens/onboarding-review-light.webp" width="320"></picture><br><sub>Onboarding review</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/import-dark.webp"><img alt="Import page: the kinds of workbook it reads, a drop zone and the import history" src="docs/images/screens/import-light.webp" width="320"></picture><br><sub>Imports</sub></td></tr>
<tr><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/studio-scope-dark.webp"><img alt="Generator Studio scope step: term, classes or exams, a week, a month or the whole term" src="docs/images/screens/studio-scope-light.webp" width="320"></picture><br><sub>Studio: scope</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/studio-rules-dark.webp"><img alt="Generator Studio rules step: rules as sentences grouped into Must and Try to" src="docs/images/screens/studio-rules-light.webp" width="320"></picture><br><sub>Studio: rules</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/studio-precheck-dark.webp"><img alt="Generator Studio pre-check: problems in the data grouped by kind, each with fixes" src="docs/images/screens/studio-precheck-light.webp" width="320"></picture><br><sub>Studio: pre-check</sub></td></tr>
<tr><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/run-report-dark.webp"><img alt="Run report for Güz week 3: classes placed, hard rules held with each exception named, the soft score and what could not be placed" src="docs/images/screens/run-report-light.webp" width="320"></picture><br><sub>Run report</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/run-diagnoses-dark.webp"><img alt="Classes without a room, each with the reason, the rooms that would fit and what holds them, and fixes" src="docs/images/screens/run-diagnoses-light.webp" width="320"></picture><br><sub>Unplaced classes</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/run-data-issues-dark.webp"><img alt="Problems found in the workbooks themselves, grouped, with an Excel export" src="docs/images/screens/run-data-issues-light.webp" width="320"></picture><br><sub>Problems in the data</sub></td></tr>
<tr><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/calendar-board-dark.webp"><img alt="Calendar Board view for week 3: rooms as columns, periods as rows, classes as blocks" src="docs/images/screens/calendar-board-light.webp" width="320"></picture><br><sub>Calendar: board</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/calendar-term-dark.webp"><img alt="Calendar Term view of the Bahar 2026 board: room use for each day of the term" src="docs/images/screens/calendar-term-light.webp" width="320"></picture><br><sub>Calendar: term</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/classes-dark.webp"><img alt="All classes of the term grouped by faculty with status, programme, instructor initials, size and room" src="docs/images/screens/classes-light.webp" width="320"></picture><br><sub>All classes</sub></td></tr>
<tr><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/classes-inspector-dark.webp"><img alt="All classes with one class open in the inspector" src="docs/images/screens/classes-inspector-light.webp" width="320"></picture><br><sub>All classes: inspector</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/rooms-dark.webp"><img alt="Rooms as cards with seats, exam seats, features and use per weekday" src="docs/images/screens/rooms-light.webp" width="320"></picture><br><sub>Rooms</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/audit-dark.webp"><img alt="Audit log filtered to bookings with one change expanded to its before and after values" src="docs/images/screens/audit-light.webp" width="320"></picture><br><sub>Audit log</sub></td></tr>
<tr><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/room-features-dark.webp"><img alt="Setup, Rooms, Features: typed features adopted from the room master's tags, with the values per room" src="docs/images/screens/room-features-light.webp" width="320"></picture><br><sub>Room features</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/admin-users-dark.webp"><img alt="Setup, Users: accounts with role and last sign-in" src="docs/images/screens/admin-users-light.webp" width="320"></picture><br><sub>Users</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/admin-roles-dark.webp"><img alt="Setup, Roles: roles with booking limits and permissions" src="docs/images/screens/admin-roles-light.webp" width="320"></picture><br><sub>Roles</sub></td></tr>
<tr><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/settings-ai-dark.webp"><img alt="AI administration: what is on, the provider and the limits; everything is off until an administrator turns it on" src="docs/images/screens/settings-ai-light.webp" width="320"></picture><br><sub>AI administration</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/approvals-dark.webp"><img alt="An open request for a room: who asks, the room's day around it, the timeline, and Approve, Reject or Another room" src="docs/images/screens/approvals-light.webp" width="320"></picture><br><sub>Approvals</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/approval-rules-dark.webp"><img alt="Approval rules: which rooms need an approver, who that is and when a request expires" src="docs/images/screens/approval-rules-light.webp" width="320"></picture><br><sub>Approval rules</sub></td></tr>
</table>

**On a phone**

<table>
<tr><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/mobile-bookings-dark.webp"><img alt="Bookings on a phone: the free slots list" src="docs/images/screens/mobile-bookings-light.webp" width="260"></picture><br><sub>Bookings</sub></td><td valign="top"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/screens/mobile-timetable-dark.webp"><img alt="Calendar Day view on a phone" src="docs/images/screens/mobile-timetable-light.webp" width="260"></picture><br><sub>Timetable</sub></td></tr>
</table>

</details>

## Privacy, KVKK and security

- **Personal data stays on your server.** Per-person tables (notifications, consents, data requests, feed tokens,
  AI usage, teacher wishes, bookings, approvals) are protected by PostgreSQL row-level security.
- **KVKK tools for the data controller:** a processing inventory, privacy notices, data-subject export and erasure,
  and retention windows for audit rows. Calendar sync stays off until an administrator records a dated KVKK
  sign-off.
- **AI is opt-in.** Every AI switch is off by default and shows the KVKK notice; each provider carries its
  transfer basis. Prompts are metered by hash and length, never stored as text.
- **Hardening:** argon2id passwords, two-step sign-in and passkeys, rate limits, CSP with a nonce, HSTS, a CSRF
  fence, SSRF guards on outgoing URLs, write-only encrypted secrets and CSV formula escaping.

The threat model, every control with its file and test, and the open risks are in [docs/SECURITY.md](docs/SECURITY.md).
To report a vulnerability, follow [.github/SECURITY.md](.github/SECURITY.md); please do not open a public issue.

## Documentation

| | |
|---|---|
| [One-click deploy](docs/deploy/ONE-CLICK.md) | both seed profiles, every deploy-time setting, the first-login checklist |
| [How it works](docs/HOW_IT_WORKS.md) | import, rules, pre-check, solve, validate, publish; hard rules and partial runs |
| [Status](docs/STATUS.md) | every feature, the parity gate, the CI gates and the decisions (generated) |
| [Measured on the real data](docs/RESULTS.md) | placement rates and planner-level checks on the 2026 workbooks |
| [Relation to classroombookings](docs/CLASSROOMBOOKINGS.md) | what stays the same, what is added, the parity gate |
| [Development](docs/DEVELOPMENT.md) | repository layout, checks, CI on the pod, configuration |
| [Architecture](docs/ARCHITECTURE.md) · [Data analysis](docs/DATA_ANALYSIS.md) · [CRBS parity](docs/CRBS_PARITY.md) | design, the workbook shapes, behaviour differences |
| [Security model](docs/SECURITY.md) | threat model, controls, row-level security, residual risks |
| [Recordings](docs/recording/RECORDLY.md) · [Launch notes](docs/launch/README.md) | how the clips and screenshots on this page are made and refreshed |

## Roadmap

The plan, the open tickets and the owner's decisions are in [docs/ROADMAP.md](docs/ROADMAP.md);
[docs/STATUS.md](docs/STATUS.md) is the generated view of what is done, backend only, in progress or planned.

## Contributing

Bug reports, feature requests and pull requests are welcome. Start with [CONTRIBUTING.md](.github/CONTRIBUTING.md)
(set-up, checks, the generated docs) and the [Code of Conduct](.github/CODE_OF_CONDUCT.md). Questions go
through [SUPPORT.md](.github/SUPPORT.md). Much of SmartSched is built by Claude Code agents working in parallel;
[docs/AGENTS.md](docs/AGENTS.md) describes their protocol, and every change goes through the same checks.

## Türkçe

SmartSched, planlama ofisinin hâlihazırda kullandığı Excel dosyalarını olduğu gibi okur. Dersleri ve sınavları
CP-SAT çözücüsüyle dersliklere yerleştirir, yerleştiremediklerini nedeni ve çözüm önerileriyle listeler.
Yayımlanan programın üzerinde classroombookings rezervasyon tablosunu çalıştırır.
Arayüz Türkçe ve İngilizcedir.

- **Kurulum:** Docker yüklü bir sunucuda `cd smartsched/deploy && ./deploy.sh --admin-email siz@uni.edu.tr`.
  Ayrıntılar: [docs/deploy/ONE-CLICK.md](docs/deploy/ONE-CLICK.md).
- **KVKK:** kişisel veriler kendi sunucunuzda kalır; yapay zekâ özellikleri varsayılan olarak kapalıdır.
  Ayrıntılar: [docs/SECURITY.md](docs/SECURITY.md).
- **Güvenlik açığı bildirimi:** herkese açık bir issue açmayın; [.github/SECURITY.md](.github/SECURITY.md)
  adımlarını izleyin.

## Licence

A fork of [classroombookings](https://www.classroombookings.com/) by Craig A Rodway, licensed under the
[GNU Affero General Public License v3.0 or later](https://www.gnu.org/licenses/agpl-3.0.html) ([LICENSE.txt](LICENSE.txt)).
To cite SmartSched, use [CITATION.cff](CITATION.cff) or GitHub's "Cite this repository" button.

<!-- AUTO:last-updated -->

Generated blocks last synced on top of commit `3526cec` (committed 2026-12-31 09:56 UTC) by `python3 -I scripts/docs/sync_docs.py`.

<!-- /AUTO:last-updated -->
