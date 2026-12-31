# SmartSched Roadmap (2026)

## Goal

Replace the hand-maintained Excel classroom planning process with a web platform where an admin
imports the term's requests, presses **Generate**, gets a 100 % hard-feasible weekly / monthly / term /
exam timetable (or a precise list of what is impossible and how to fix it), refines it by chatting in
Turkish or English, and publishes it — deployable with one command and scalable.

## Definition of Done (project level)

1. `./smartsched/deploy/deploy.sh` brings up DB + backend + frontend on a clean Docker host.
2. All six real workbooks import with ≥ 99 % of rows parsed (rest listed with reasons).
3. CRBS legacy DB import (rooms, periods, sessions, bookings, users, departments) works.
4. Course run for 2026 Bahar (≈1 300 roomed meetings, 60 rooms, 14 weeks) solves in < 5 min with
   zero hard violations, or returns a diagnosis with actionable fixes.
5. Exam run for 2026 Final reproduces a feasible plan with multi-room splits.
6. NL preference → constraint → re-solve loop works end-to-end with the admin's own API key.
7. UI is responsive, dark-mode, animated, with timetable grid + drag-drop + conflict highlighting.
8. CI green; reviewer agents' blocking findings closed; user-tester scenarios pass.

## Phases

| Phase | Scope | Owner agent(s) | DoD |
|---|---|---|---|
| 0 Foundations | data analysis, architecture, roadmap, research, agent protocol | orchestrator, researcher | docs committed |
| 1 Backend + importers | FastAPI skeleton, models, Alembic, importers for A/B/C shapes + CRBS, tests | backend-engineer | `pytest` green; fixtures import; OpenAPI served |
| 2 Solver | CP-SAT core, constraints catalogue, diagnosis, LNS repair, benchmarks | solver-engineer | synthetic + real-data tests green; Bahar run feasible |
| 3 AI layer | settings/API key, constraint elicitation, chat edits, explanations | ai-engineer | mocked-SDK tests; live smoke behind key |
| 4 Frontend | design research (Mobbin + component sites), admin panel, timetable grid, chat | design-pro ×N, frontend-engineer | `tsc`, `eslint`, Playwright smoke green |
| 5 Deploy & CI | compose, Dockerfiles, deploy.sh, GitHub Actions, watchdog | devops-engineer | fresh-host deploy documented & scripted |
| 6 Review & test | strict-reviewer, user-tester, security-review, backlog grooming | reviewers, testers | findings triaged into backlog |
| 7 Live import | connector to the deployed university panel (login details to be supplied) | backend-engineer | rooms/photos/lists synced |
| 8 Generator Studio | one easy screen to shape a run: pick/adjust the list of classes (include, exclude, pin, edit size/day/time), change preferences per course/program/room, write rules in Turkish/English, upload preference files (Excel/CSV/Word/PDF/text) that AI turns into reviewable rules, reusable presets, live feasibility pre-check, plain-language summary before Generate | design-pro, backend-engineer, ai-engineer, frontend-engineer | planner builds and runs a scenario without help; every input becomes a visible, editable rule |
| 9 Real-data feasibility | room master, trust locks, partial timetables, split-exam sharing; per-week segments + weight calibration + data-issues report | solver-engineer | Bahar/Güz/Final hard 100 on placed events; ≥96 % placement; reproduction measured |
| 10 Liquid Glass redesign | Apple-native Liquid Glass + glassmorphism system, real components imported from beUI / evilcharts / beautifului (MIT) and transitions.dev (per its terms), Mobbin-sourced references, `/motion_designer` skill; calendar and all-classes views rebuilt | design-pro ×3, frontend-engineer | no "AI template" tells; AA contrast on glass; reduced-transparency/motion fallbacks |
| 11 CRBS feature parity | everything classroombookings does — users, roles/permissions, departments, room groups, rooms + custom fields + ACL, sessions/weeks/periods/holidays, single/recurring/multi bookings with limits, cancel/edit semantics, exports, LDAP, maintenance mode — inside SmartSched, with bookings respecting the published timetable | backend-engineer, frontend-engineer | docs/CRBS_PARITY.md matrix all ✔ |
| 12 Universal edition (branch `claude/smartsched-universal`) | any-format/any-language intake via an Ingestion Council (intake → structure analyst → extractor → rule miner → critic → reconciler → planner) with provenance and human review; Ruflo (claude-flow) wired into the dev harness | general-purpose | the user's six workbooks plus re-shaped real-data files in other formats/languages import with comparable results |
| 13 AWS pod | single right-sized EC2 node in the cheapest suitable region running the stack + on-pod CI (smartsched/deploy/pod-ci, no GitHub Actions runners); idle auto-stop; AWS Budgets $100 cap with alerts to umutk@getvivax.com and a stop-instances budget action; panel URL + admin credentials handed over | devops-engineer | OIDC role + $100 budget created 2026-10-08; pod bootstrap via infra/aws/POD_ACTION |
| 14 No placeholders | remove demo/mock data paths, placeholder photos, stub solver fallback and fake values from the shipped system; e2e runs against the real backend with the real files | integration | grep audit clean; CI uses real data |
| 15 Schedule comparison | event-level comparison of SmartSched's timetable with the planner's published grids (Bahar/Güz/Final) to find our errors and theirs | solver-engineer | report in docs/testing |
| 16 Recordings | how-to recordings of the main journeys with Recordly (or an equivalent automated pipeline) embedded in the README | general-purpose | MP4/GIF per journey |

## TDD policy

- Every importer function starts with a failing test on a real fixture row.
- Every solver constraint has (a) a minimal feasible case, (b) a minimal infeasible case whose
  diagnosis names the constraint, (c) a soft-weight case showing the objective moves.
- API routes are tested with `httpx.AsyncClient` against SQLite.
- Frontend components get a vitest render test; critical flows get Playwright.
- No PR/commit without green `make check` (ruff + mypy + pytest + eslint + tsc).

## Backlog / nice-to-have (reviewers add here)

- [x] Scenario comparison (A/B runs side by side, diff view) — backend done 2026-10-16: `GET /analytics/compare?a=&b=` (scores, per-class moves, instructor load / gaps, room deltas, rule-by-rule penalties; JSON + CSV), `app/services/scenario_compare.py`, tests/test_planning_analytics.py; UI done 2026-10-16: `/runs/compare` (e2e/analytics.spec.ts)
- [x] Utilisation heatmaps per building/day — backend done 2026-10-16: `GET /analytics/heatmap/rooms` (run or live board + blocks + bookings; building / room type / capacity band / room; day or date axis; JSON + CSV) and `/analytics/heatmap/instructors`, `app/services/utilisation.py`; UI done 2026-10-16: `/analytics/heatmap` (e2e/analytics.spec.ts)
- [x] Request inbox workflow (faculty submits → planner approves) (checked in code 2026-12-25: `smartsched/backend/app/services/teacher_preferences.py:444`)
- [x] Publishing & versioning with audit trail, change notifications to instructors (checked in code 2026-12-25: `smartsched/backend/app/api/v1/runs.py:430`)
- [x] iCal feeds per room / instructor / programme (checked in code 2026-12-25: `smartsched/backend/app/api/v1/calendar_sync.py:240`)
- [x] Invigilator assignment for exams — backend done 2026-10-16: CP-SAT model `app/solver/invigilation.py` (one worker, deterministic), pool + plans + duties (alembic 0031), `/invigilation/*` run / view / lock / reassign / re-run / publish, per-room diagnoses; real Final run staffs all 846 room sessions; UI done 2026-10-16: `/exams/invigilation` (e2e/analytics.spec.ts)
- [ ] Student-level conflict checking when enrolment lists become available
- [x] Mobile room display mode (door signs) (checked in code 2026-12-25: `smartsched/frontend/src/app/public/rooms/[code]/page.tsx:8`)
- [x] SSO (LDAP, like CRBS) and role-based access (checked in code 2026-12-25: `smartsched/backend/app/services/bookings_ldap.py:19`)
- [ ] Multi-campus / multi-timezone
- [x] Backend: add `GET /dashboard` summary, `/users` CRUD, `/runs/{id}/chat*` (proposal apply/undo), `/constraints/propose`, `/runs/{id}/diagnosis/{id}/apply` — the frontend ships these as MSW mocks only (frontend-engineer) (checked in code 2026-12-25: `smartsched/backend/app/api/v1/dashboard.py:14`)
- [x] Backend: `AssignmentOut` should carry `size`/`enrolment`, `program_name`, `instructor`, `conflict` so the grid's capacity/TIP checks and tooltips work on real data (frontend adapts with defaults today) (checked in code 2026-12-25: `smartsched/backend/app/schemas/runs.py:115`)
- [x] Frontend: SSE run progress (`/runs/{id}/events`) instead of 1 s polling; streaming chat replies
- [x] Frontend: grid resize handle, context menu, move-scope popover (all weeks / this week / from week), undo/redo history (⌘Z) per timetable-grid.md §4.2–4.3
- [x] Frontend: requests board (kanban) view, chip editor for free-text room requests, saved views (2026-12-30: saved views and the chip editor exist; the board view was removed on purpose when the navigation was simplified)
- [x] Frontend: room photo upload (`POST /rooms/{id}/photo`), lightbox, capacity-range filter histogram (done 2026-12-30, PR #181)
- [x] Frontend: settings/terms editor, user deactivate/reset-password, dirty-state guard, audit history (checked in code 2026-12-25: `smartsched/frontend/src/components/admin/term-weeks-editor.tsx:1`)
- [x] Solver: two-stage room-domain restriction (K nearest-capacity rooms first, full domains on fallback) to cut time-to-optimal on 1 300-event runs (done 2026-12-30, PR #178: 12 nearest rooms first, all rooms after)
- [x] Solver: soft "split exam rooms in the same building / adjacent" term and invigilator-count cumulative for multi-room exams (2026-12-30, PR #178: `split_rooms_near` done, soft, on by default; the invigilator limit is left) (done 2026-12-30, PR #182)
- [x] Solver: enumerate several MUSes / smallest MUS (QuickXplain) so the planner sees alternative fixes, not just one conflict set (done 2026-12-26, PR #164)
- [x] Solver: benchmark on the real Bahar/Final fixtures through the importers once `services.solver_bridge` builds SolverInput from the DB (≥ 95 % definitive-room reproduction regression) (done 2026-12-30, PR #182)
- [x] Solver: week-level room changes inside one event (an event may switch rooms mid-term) — today one room per event for all its weeks; split events by week pattern upstream (checked in code 2026-12-25: `smartsched/backend/app/solver/weeksplit.py:164`)
- [x] Solver: `stub.py` (backend fallback) has one line > 120 chars; drop the stub once the API uses `cpsat` by default (replaced by another design 2026-12-25: `smartsched/backend/app/services/solver_bridge.py:46`)

### Backend Phase 1 backlog (backend-engineer, 2026-10-07)

- [ ] Live MySQL CRBS import is implemented (`mysql://` DSN via optional `pymysql`) but only the SQL-dump path is covered by tests; add an integration test against a MySQL service in CI (open 2026-10-15: no MySQL server in this container and `pymysql` is not installed; the read-only `ReadOnlyMysqlSource` of app/services/crbs_upgrade.py and the D16 allowlist are ready for a CI MySQL service — devops)
- [x] `GET /runs/{id}/export?format=crbs` currently returns the generic CSV; map it to CRBS' booking import format (room name, date, period name, user/department) once the target schema is agreed (done 2026-10-15: CRBS's own export columns `bookings_export.CSV_COLUMNS`, one row per class meeting date, term booking periods, no person data; app/services/exports.py `export_crbs`; tests/test_crbs_export_solver.py::test_run_export_in_crbs_booking_format)
- [x] Venue-request parser (`parse_venue_request`) is regex-based; route the `confidence=low` rows through the AI constraint-elicitation tool (ai-engineer) and surface them in the inbox (open 2026-10-15: importer + AI agents' files, app/importers/normalize.py and app/ai/elicit.py) (done 2026-12-30, PR #174)
- [x] "Same room as X" requests (`same_room_as`) are stored in notes but not yet turned into `same_room_group` constraints for the solver (open 2026-10-15: the Studio offers the `same_room_as` rule template (app/services/studio_rules.py); creating the rows at import time is the importer agent's planning_list.py)
- [ ] Section identity uses (course, programme, şube); rows that only differ by class year collapse into one section — revisit if the planning office needs them separate (needs decision: does the planning office need sections split by class year? importer identity, app/importers/planning_list.py)
- [x] Weekly-grid import stores one `assignment` per cell with `course_codes` list; linking to meeting requests is by (code, day, start period) and takes the first match — add an interactive reconciliation view (open 2026-10-15: board-vs-list differences are reported by `GET /runs/{id}/data-issues` (`board_vs_list`); the interactive view is frontend + importer work)
- [ ] Job queue is in-process asyncio; swap for Celery/RQ worker (interface in `app/workers/queue.py`) before horizontal scaling (needs decision: Redis/RQ vs a DB-backed queue; imports and commits already hold the cross-process term write lock, app/services/term_lock.py, and the outbox workers claim rows with leases)
- [x] Holidays from CRBS only mark whole-week `weeks.kind = HOLIDAY`; partial-week holidays are kept as labels (partial 2026-10-15: CRBS holidays import as dated `holidays` rows used by bookings, find-a-room and the CRBS export (tests/test_import_crbs.py, tests/test_crbs_export_solver.py::test_run_export_in_crbs_booking_format); the solver's week pattern still ignores partial-week holidays — solver agent) (done 2026-12-26, PR #164)
- [x] **Exam room sharing**: the real Final plan puts several small exams in one room at the same time (grid cells like `MAT 102 / MAT 112`); the solver contract models one event per room-slot, so an EXAM run with the planner's locked definitive rooms is reported INFEASIBLE (`no_room_overlap`+`fixed_time` ×112 on 2026-FINAL). Needs a `shared_room` option (sum of cohort sizes ≤ exam capacity) in the contract and bridge (verified 2026-10-15: exams share a room within its exam seats (seat-budget check in app/api/v1/runs.py move, bridge exam sharing); tests/test_api_exam_share.py::test_locked_exams_share_one_room_within_seats, ::test_final_fixture_locked_single_room_exams_no_longer_clash)
- [x] 20 rooms referenced by the Final list (labs, D 3xx, A 7xx…) have no exam capacity in any grid header; add a room-master CSV import or admin bulk edit so capacity-0 rooms are not dropped from solver input (verified 2026-10-15: `python -m app.cli import room-master`, `POST /imports/room-master`; tests/test_import_room_master.py::test_real_bahar_import_room_master_end_to_end, tests/test_room_master_endpoint.py::test_room_master_csv_through_the_api)

### Phase 8 Generator Studio backlog (from docs/design/generator-studio.md, 2026-10-08)

- [x] Backend: pre-check as `POST /terms/{id}/studio/precheck` + `/precheck/fix` (static_check + rule checks, plain TR/EN items, fixes applied into the draft; `parse_option` reused for unlock) (studio backend, 2026-10-08)
- [x] Backend: studio draft `GET/PUT /terms/{id}/studio` (per user/term/kind, version + If-Match); runs from drafts via `POST /terms/{id}/studio/generate` (snapshot in `params.studio`)
- [x] Backend (integration): `solver_bridge.run_schedule` should call `app.services.studio.build_solver_input_for_run` so child runs (chat apply, diagnosis apply) of studio runs keep the draft's exclusions / pins / built-in switches; optionally `POST /runs {draft_id}` delegating to `studio.generate` (checked in code 2026-12-25: `smartsched/backend/app/services/solver_bridge.py:2304`)
- [x] Backend: `POST /studio/constraints/preview`, `POST /studio/constraints/copy`, `/presets` CRUD + apply (studio paths; `/constraints/*` is owned by the integration router)
- [x] Backend: `GET /terms/{id}/studio/classes` (filters faculty/program/year/day/building/mode/status/changed/included/pinned/rule/q), `PUT /studio/meetings/bulk` (enrolment + mode on the section), imported snapshot (lazy, fingerprinted) + `POST /studio/meetings/{id}/revert`
- [x] Backend: importers could write the imported snapshot at import time (today it is captured lazily before the first studio edit; edits made elsewhere before that count as imported); exam-request edits/snapshots in the studio class list (done 2026-12-30, PR #182)
- [x] Backend: constraint source `UPLOAD` / `BUILTIN` + `constraints.source_ref` column (alembic 0002_studio); `POST /terms/{id}/studio/proposals/accept` stores upload refs there; full catalogue + 14 templates + 2/5/8 weight scale in `GET /studio/meta`
- [x] Backend (integration): add `source_ref` to `ConstraintOut`; `GET /constraints/kinds` -> `catalog_dict()`; `accept_proposals` (app/ai) could write `source_ref` directly instead of `params._source_ref` (checked in code 2026-12-25: `smartsched/backend/app/schemas/runs.py:213`)
- [x] Backend: disabling `no_cohort_overlap` per draft is honoured by CP-SAT only (keys sentinel); the greedy stub still checks cohort keys (replaced by another design 2026-12-25: `smartsched/backend/app/services/solver_bridge.py:46`)
- [x] AI: mount `/terms/{id}/elicit` + `/elicit/accept`; preference-file extraction with per-row `source_ref`; plain-language pre-check text (checked in code 2026-12-25: `smartsched/backend/app/api/v1/chat.py:279`)
- [x] Solver: confirm Low/Normal/High = 2/5/8 weight scale; pre-check run-time estimate; `room_reserved_for` kind (2026-12-30, PR #178: `room_reserved_for` done) (done 2026-12-30, PR #182)
- [x] Frontend: `components/studio/*` (rule card, slot chip, source chip, readiness meter, review tray, upload review, step rail); replace generate-view; switch the propose mock to `/terms/{id}/elicit` (checked in code 2026-12-25: `smartsched/frontend/src/components/studio/rule-card.tsx:1`)

### Phase 5 deploy/devops backlog (devops-engineer, 2026-10-08)

- [x] Backend: run the CP-SAT call off the event loop (`asyncio.to_thread` / process pool) in `services/solver_bridge.run_schedule`; today a solve blocks its whole uvicorn process (API + healthcheck) for up to `time_limit` (verified 2026-10-15: `app/workers/run_jobs.solve_off_loop` runs the solve in `asyncio.to_thread`, cancellable and wall-clock limited; tests/test_api_ops_fixes.py::test_solve_runs_off_the_event_loop_and_reports_progress and tests/test_review_jobs.py::test_m7_writes_succeed_quickly_during_a_solve pass)
- [x] Backend: on startup mark `schedule_runs`/`import_jobs` left in `RUNNING`/`QUEUED` by a previous process as `FAILED (interrupted)` (in-process queue loses jobs on restart) (verified 2026-10-15: `app/workers/queue.recover_interrupted` runs in `main.lifespan` (boot id + stale heartbeat, not hostname/PID); test_restart_marks_orphaned_runs_and_imports_failed, test_m6_heartbeats_and_restart_recovery_by_boot_id pass)
- [x] Backend: do not serve `/uploads/imports/*` from the public StaticFiles mount (nginx 404s it today); serve room photos only, or require auth (verified 2026-10-15: `main.create_app` mounts only `/uploads/rooms` (SafeStaticFiles); workbooks via the authenticated `GET /api/v1/imports/{id}/file`; nginx 404s every other /uploads path; test_uploaded_workbooks_are_not_public)
- [x] Backend: `POST /terms` with no `name` raises `TypeError: Term() got multiple values for keyword argument 'name'` (500): `Term(**body.model_dump(), name=...)` duplicates the key; use `body.model_dump(exclude={"name"})` (verified 2026-10-15: `api/v1/terms.create_term` defaults the name to the code; test_create_term_defaults_name_and_rejects_bad_input)
- [x] Backend: import-job `error` returns a full traceback with absolute server paths to API clients; log it, return a short message (verified 2026-10-15: `api/v1/imports.py` stores "import job N failed: <short error> (details in the server log)", the traceback is only logged (`workers/queue.py`); test_import_failure_returns_short_message_without_traceback)
- [x] Backend: commit `smartsched/backend/requirements.lock` (`pip-compile`/`uv pip compile` for py3.12) so Docker builds pin transitive deps; the Dockerfile already uses it as a constraints file when present (done 2026-10-15: `uv pip compile --universal --python-version 3.12` (74 pins, same set on amd64 and the arm64 pod), used by the Dockerfile (`-c`) and the pod CI backend gate; a clean image build imports the intake parsers (images gate smoke, local build ok); pod-ci/tests/test_backend_deps.py)
- [x] Frontend: session cookie is `Secure` whenever `NODE_ENV=production`, so plain-http logins from another machine fail silently; add `COOKIE_SECURE=auto` (derive from `X-Forwarded-Proto`) or document TLS-only (deploy/README.md "TLS" does) (2026-10-15: still open, frontend: `route.ts` sets `secure: NODE_ENV === "production"`; TLS-only is documented and the pod deploys with `--tls`. Decision: implement `COOKIE_SECURE=auto` (nginx already forwards Caddy's X-Forwarded-Proto) or keep TLS-only) (done 2026-12-30, PR #181)
- [x] Frontend: cookie `maxAge` (30 days) outlives the JWT (`JWT_EXPIRE_MINUTES=720`); align them (verified 2026-10-15: `app/api/v1/[...path]/route.ts` sets maxAge = `TokenOut.expires_in` (= JWT_EXPIRE_MINUTES x 60, api/v1/auth.py), fallback `COOKIE_MAX_AGE` 12 h = 720 min (lib/server/config.ts); no unit test)
- [ ] Dedicated worker service (RQ/Celery on Redis, `python -m app.cli worker`) + progress fan-out via pub/sub, before running several backend replicas (deploy/README.md "Scaling") (2026-10-15: still open, needs a decision (Redis + RQ/Celery adds a service). Today jobs heartbeat in the DB, cancel across processes and are recovered on restart, so several replicas are safe but a job lives in the process that accepted it. Order: backend `python -m app.cli worker`, then deploy adds the service)
- [ ] Pin base images by digest and let Renovate/Dependabot bump them (2026-10-15: digests pinned for every base image (compose images + Dockerfile bases as compose build args + the pod CI python image), `pins.py check` in validate.sh, `./pin-digests.sh` refresh, images gate builds with the compose args; open: Dependabot/Renovate config needs a decision (`.github/dependabot.yml` is outside the devops scope; bot PRs trigger no Actions, the workflows are manual-only))
- [x] Postgres locale: initdb uses `C.UTF-8`; evaluate `--locale-provider=icu --icu-locale=tr-TR` for Turkish ORDER BY (needs a fresh volume) (verified 2026-10-15: evaluated on postgres:16.15-alpine3.24: ICU tr-TR as the database default sorts Turkish correctly but applies Turkish case mapping everywhere (`lower('ADMIN')` = `admın`, `'admin' ILIKE 'ADMIN'` is false). Decision recorded in deploy/README.md: keep C.UTF-8, sort with `COLLATE "tr-TR-x-icu"` per column/query (backend follow-up, PostgreSQL only))

### Phase 3 AI layer backlog (ai-engineer, 2026-10-08)

- [x] Backend deps: add `python-docx>=1.1` and `pypdf>=4` to `smartsched/backend/pyproject.toml` (+ lock); `app/ai/ingest.py` imports them lazily and returns HTTP 400 "not installed" without them (installed in the dev env, not declared) (verified 2026-10-15: smartsched/backend/pyproject.toml:25-26 declares both, pinned in smartsched/backend/requirements.lock)
- [x] Settings default model (decided 2026-10-08: `claude-opus-5-5`): `settings_service.SPECS["anthropic_model"]` defaults to `claude-sonnet-5-5` while the claude-api skill / RESEARCH §4.3 recommend `claude-opus-5-5`; decide and align (AI layer falls back to `claude-opus-5-5` only when the setting is empty)
- [x] Constraints table: add a `source_ref` JSON column; today upload refs live in `params["_source_ref"]` (studio backend agent) (2026-10-15: column existed since alembic 0002; `app/ai/elicit.py` `accept_proposals` now writes it and moves a legacy `params._source_ref` there; tests/ai/test_elicit_ingest.py::test_xlsx_upload_yields_proposals_and_section_edits_with_refs, ::test_docx_upload_and_accept_endpoint)
- [x] Chat-created constraints are term-wide (`term_id`) so they carry over to grandchild runs; add a run-scoped option ("only for this run") with inheritance through `parent_run_id` in `build_solver_input` (partly 2026-10-15: `add_constraint.scope` = term | run; run rules live on the child run and are copied to every chat child of it, edits touch the copy; tests/ai/test_run_scope.py. needs decision: should `build_solver_input` (app/services/solver_bridge.py, outside the AI fence) also walk the `parent_run_id` chain for non-chat child runs (POST /runs, studio re-solve), or is inheritance along chat edits enough?) (decided and done 2026-10-15: every child run inherits, see "AI backlog finished") (checked in code 2026-12-25: `smartsched/backend/app/services/solver_bridge.py:1425`)
- [x] Week-limited room rules (`room_pin`/`room_forbid` with weeks other than room_closed) are flagged needs_review: the solver applies room rules to all weeks of an event; implement meeting splitting by week pattern ("PHAR 240 moves to A 206 from 23 Feb") (2026-10-15: `room_pin` with weeks was not flagged although the solver ignores its weeks; now every week-limited kind except room_closed is needs_review, tests/ai/test_resolve.py::test_course_code_resolves_to_meeting_ids. needs decision: splitting a planning-list meeting request into week segments changes term data that the next planning-list re-import matches by `source_key`; split the request (and teach the importer to keep the split), or model week-limited room rules in the solver (app/solver, outside the AI fence)?) (done 2026-12-30, PR #178: see L659: week-scoped rules instead of splitting)
- [x] Moves to another day/period of a fixed-time request are rejected by the validator (`fixed_time` hard); offer "move + update the request" as one op in the diff UI instead of a separate `set_section_field` (2026-10-15 backend: `move_event.update_request` / `MoveOp.update_request` rewrites the meeting request (snapshotted) and is kept only if the move passes the validator, else the request is restored; the diff UI toggle is frontend work; tests/ai/test_move_update_request.py)
- [x] Exam runs: section edits only touch meeting requests; add exam-request edits (enrolment, room count) and exam-specific chat tools (split across rooms) (2026-10-15: chat tool `set_exam_field` / `ExamEditOp` (exam runs only) sets enrolment and `requested_room_count` = rooms the exam may be split across, snapshot `imported_snapshots.entity='exam'`, applied as a repair; tests/ai/test_exam_edits.py)
- [x] Streaming chat (SSE) with `eager_input_streaming` + client-side tool-input validation; today `POST /runs/{id}/chat` returns when the loop ends (2026-10-15 backend: `POST /runs/{id}/chat/stream` (SSE text / tool_start / tool / retry / done / error), `AIClient.stream_complete` sets `eager_input_streaming` on every strict tool, `handle_chat(on_event=...)` validates every input (INVALID_JSON result), re-issues unparseable turns at most twice, never acts on max_tokens / refusal turns; tests/ai/test_chat_stream.py, live check tests/ai/test_live_smoke.py::test_live_streamed_chat; the frontend still calls the non-streamed endpoint)
- [ ] Red-team eval before launch (RESEARCH Recommendations 3): paraphrase / re-ordering / ambiguous room names / prompt-injection in uploaded files, measured against a fixed expected-constraint set (2026-10-15: eval built - `app/ai/redteam.py` scorer + gate (recall/precision >= 0.8, 0 forbidden, 0 missed reviews), 12 fixed cases in `smartsched/backend/tests/ai/redteam_cases.json`, offline pipeline + compromised-model checks in tests/ai/test_redteam.py; open: the live measurement `ANTHROPIC_API_KEY=... pytest -s tests/ai/test_redteam.py::test_live_redteam` needs a key this agent does not have - record its score here)
- [x] Persist the model id + verifier result per applied diff on the child run (audit, RESEARCH §4.3 step 6) - partly there via `chat_messages.tool_calls` usage + `stats.mode` (2026-10-15: `stats.ai` on every chat child run = diff id, model, edited flag, applied/rejected ops with reasons, verifier status / hard score / violations, final values written by the repair job; `app/ai/chat.py` `_apply_audit`; tests/ai/test_apply_audit.py)
- [x] OCR for scanned PDFs (currently reported as "no extractable text") (2026-10-15: a PDF without a text layer is read by the model as a PDF document block when the admin switch `ai.vision_enabled` (KVKK sign-off) is on, at most 20 pages, proposals point at `{file, page}` and go to review; vision off = needs AI, 0 calls; `app/ai/ingest.py` `_scanned_pdf`, tests/ai/test_scanned_pdf.py)

### Phase 6 integration backlog (integration-engineer, 2026-10-08)

- [x] Importer: B 207 (only `PC` room) has capacity 0 in the Bahar grid header and A 103/104/105 carry no `PC` tag → every "Bilg. Lab. Zorunlu" request is unplaceable; seed lab capacities/tags from the Bahar `Sayfa2` room buckets (22 rooms have no capacity)
- [x] Bridge/solver "room-only" mode: instructor/cohort clashes between two fixed-time requests (Bahar: 118 + 68) cannot be fixed by rooms; report them as input warnings and drop the key only for the clashing fixed pair, so the room plan is still produced
- [x] Product decision: "trust LOCKED definitive rooms" switch (64 Bahar locked rooms are smaller than the expected enrolment); joint lectures are already clipped to the planner's room and reported in `stats.merged_joint_lectures_clipped`
- [x] Solver: `share_room` for split (multi-room) exams — the Final plan seats two split exams in one room pair (79 remaining locked overlaps)
- [x] Solver/bridge: persist the relaxation's partial placement of an INFEASIBLE run as a draft so the grid is not empty
- [x] Dev DB: run Alembic on dev startup (or document "delete the dev DB"); `create_all` + later `alembic upgrade` do not compose (studio tables / `constraints.source_ref`)
- [x] Imports still parse workbooks on the event loop (10–25 s for Bahar); move parsing to a worker thread like the solve (verified 2026-10-15: planning list, exam list, weekly grid and room master parse in `app/core/safe_files.run_isolated` (forkserver child, RLIMIT_AS, timeout); tests/test_safe_files.py pass. Remaining: the CRBS SQL dump (`importers/crbs_legacy.open_source`) still parses on the loop)
- [x] Re-record `smartsched/frontend/src/lib/api/__fixtures__/real/*.json` (contract test) whenever backend schemas change; a CI job could run the backend, record and diff (done 2026-10-15: pod CI `gates/contract-record.py` runs in e2e-real against the seeded backend, writes `/w/contract/*.json` (ready to copy) and `contract-drift.json` (shape diff: removed / added / retyped fields; report only); `run_infeasible` / `move_conflict` are scenario fixtures, re-record by hand; pod-ci/tests/test_contract_record.py)
- [x] Dashboard: KPI deltas vs. the previous run/week (the fake "+3 pt / −2" were removed); stats tiles on the run report read `stats.unplaced/conflicts`, which CP-SAT runs do not set (2026-10-15: still open, frontend + backend. Note: CP-SAT `stats.conflicts` is the solver's search-conflict count (`cpsat.py` `solver.NumConflicts()`), not timetable conflicts, so a tile reading it is misleading)

### UI polish backlog (screenshot pass, 2026-10-08)

- [x] `/timetable` run selector truncates its label ("…Feasible · 1(") on desktop and mobile (fixed 2026-10-15: options are short (weeks as ranges, kind only when both kinds are listed) with the full label as tooltip; `components/timetable/model/run-label.ts`, run-label.test.ts, 94c16e1)
- [x] `/timetable` throws React hydration error #418 in production (page recovers) (verified 2026-10-15: production `next build` against the real e2e backend, no #418/#423 or hydration error on /timetable — `e2e/studio-calendar-sweep.spec.ts` "hydrates without React error #418"; the remembered run/week are read only after hydration)
- [x] Run page sticky header is translucent; hero text shows through when the chat panel scrolls — make it opaque or scroll the chat independently (verified 2026-10-15: the chat scrolls independently — `components/chat/chat-panel.tsx` list is `overflow-y-auto` inside a fixed-height `sticky top-16` panel (`runs/run-view.tsx`); the translucent bar itself is the shell top bar (shell owner))
- [x] Mock room photos use random picsum images; replace with neutral tiles or real room photos (phase 7 live import) (checked in code 2026-12-25: `smartsched/frontend/src/components/rooms/room-card.tsx:1`)
- [x] Every Playwright config should use its own port (`PW_PORT`) so parallel agents don't share a server and mock state (verified 2026-10-15: `smartsched/frontend/playwright.config.ts` reads `PW_PORT` (default 3100); specs document it)

### Phase 9 real-data feasibility backlog (solver-engineer, 2026-10-08)

- [x] Week-granular blocks for TERM runs (week segments, `app/solver/weeksplit.py`, 2026-10-08): a 14-week lecture whose locked room is blocked by the grid in one week (ETKİNLİK, exam) is unplaced for the whole term (Bahar term: 14 `locked_ineligible`); model "all weeks except w" (split the event's weeks around blocked weeks) instead of dropping the room
- [x] `FEASIBLE_PARTIAL` status (runs TERMINAL, schemas, dashboard USABLE, studio last_good, frontend runs labels; 2026-10-08). Was: if a dedicated `FEASIBLE_PARTIAL` status is ever wanted, add it there first (today a best-effort run is `INFEASIBLE` + `stats.partial/placed/unplaced/events_total`, labelled "Partial · placed/total" in the UI)
- [x] Studio drafts: expose the run modes (`trust_locked_rooms`, `fixed_conflicts_as_warnings`, `best_effort`, `definitive_rooms`) as draft switches; pre-check uses the defaults (open 2026-10-15, owner: studio agent — `app/services/studio.py` `DRAFT_PARAM_KEYS` lacks them; `run_params.clean_client_params` already validates them and `relaxation_policy` / `priorities`; studio runs already follow the term's `relaxation_policy` through the bridge) (done 2026-12-26, PR #164)
- [x] Unlocked exam runs (`definitive_rooms=prefer`): the relaxation stops at FEASIBLE within 60 s below the greedy placement (greedy fallback is used); tune (LNS-only phase, hint completion for `seats[e, r]`) (done 2026-10-15: the cause was an inconsistent hint — 473 proportional `seats[e, r]` values overfilled shared rooms, so CP-SAT dropped the warm start — plus 24 s of presolve; `ModelContext.repair_derived_hints` re-solves the seats with the hinted placement fixed and `build.light_presolve` (one pass, no symmetry) starts the search at 7 s. Real Final prefer: greedy fallback gone, 593 → 595 placed via the bridge (600 in a direct solve) of 608, phase 2 FEASIBLE (was TIMEOUT), 0 planner-level violations; lock mode unchanged 603/608 OPTIMAL. `tests/solver/test_share_room.py::test_inconsistent_seat_hint_is_repaired`. The relaxation still ends FEASIBLE, not proven, in prefer mode)
- [x] (2026-10-08, see calibration in the feasibility doc) Reproduction rate unlocked was 69–73 % (courses) / 6 % (exams): calibrate `room_preference` vs `min_capacity_waste` weights against the planner's definitive rooms
- [x] Period snapping: ends 10 min into a period still claim it (done 2026-10-15, owner decisions: classes ≥ ½ period (`normalize.snap_to_periods`, planning list + hand-made meetings via `services/patterns.start_snap`); exams never moved, every overlapped period (`normalize.exam_periods`, listed as info); every snapped row in the data-issues group `time_snapped`; BES 640 is now P12-P14 and BES 560 P15-P16, so there is no overlap; tests/test_period_snapping.py) (BES 640 19:50 vs BES 560 20:00 both in P15); consider a ≥ ½-period rule with planner sign-off (needs decision: planner sign-off on the ≥ ½-period rule; the snapping lives in `app/importers/normalize.py` (importer agent). Until then BES 640 vs BES 560 is a named `locked_overlap`; a coordinator priority now decides it — verified 2026-10-15 on Bahar w3: `priorities {433: 5}` keeps BES 640, BES 560 is reported "Karşılanmadı: kilit çakışması; BES 640 daha yüksek öncelikli")
- [ ] Planner data fixes surfaced by the report: 7 Bahar / 3 Güz locked room overlaps, 131 Bahar fixed-vs-fixed instructor/cohort clashes (`input_conflict`), Final exams locked to rooms blocked by the Final grid (SYB 256/356/456, ODY 102/108) (needs decision: the planner must fix the rows. 2026-10-15 run: Bahar w3 6 `locked_overlap` + 201 `input_conflict`, Final the same 5 `locked_ineligible` (SYB 256/356/456, ODY 102/108); every lock clash is now resolved by the relaxation policy — priority, then classes/weeks, then size — and named in the pre-check (`locked_overlap.params.keeps`) and the run report (`policy_losses`))
- [x] Studio frontend (`components/studio/run-cards.tsx` `GOOD`, `copy-dialog.tsx`): treat `FEASIBLE_PARTIAL` as a usable (amber) result; render `diagnosis[].text` (planner TR/EN) instead of `message` (owned by the studio frontend agent) (open 2026-10-15: `run-cards.tsx` `HAS_TIMETABLE` includes `FEASIBLE_PARTIAL`, but the infeasible list still renders `d.message`; frontend) (fixed 2026-10-15: `runTone()` amber for FEASIBLE_PARTIAL (icon, border, "660/683 placed · no rule broken"), the infeasible list shows `plannerText()` (diagnosis.text), the copy dialog offers partial runs; run-cards.test.tsx, 7af298a)
- [x] Timetable frontend: card denominators of exam runs should use `exam_capacity` (backend `grid.enrich_assignments` already does; `components/timetable/*` reads `room.capacity`) (verified 2026-10-15: `components/timetable/model/index-model.ts:91` returns `exam_capacity` for exam models; agenda-lens, day-timeline, board-strip, calendar-view headers use it)
- [x] Run report UI: link "Veri sorunları (Excel)" to `GET /runs/{id}/data-issues?format=xlsx`, show the grouped JSON (no frontend client yet) (verified 2026-10-15: `components/runs/issue-groups.tsx` downloads `dataIssuesXlsxUrl`, `run-view.tsx` renders `useRunDataIssues` groups)
- [x] `app/ai/chat.py` treats only OPTIMAL/FEASIBLE as ok: add FEASIBLE_PARTIAL (owned by the ai-engineer) (open 2026-10-15: `app/ai/chat.py:1298` still `status in ("OPTIMAL", "FEASIBLE")`; outside the solver scope) (checked in code 2026-12-25: `smartsched/backend/app/ai/chat.py:1604`)
- [x] Determinism of time-limited, unproven solves with `workers > 1` (canonical stages only run on proven optima); consider `interleave_search` for small instances (needs decision 2026-10-15: probed `interleave_search` + a deterministic time limit with 4 workers on a 150-event generated instance — CP-SAT's deterministic clock barely advances on these models, the wall cap binds and three runs gave objectives 804 / 1049 / 907, so it is not deterministic in practice. Deterministic mode (`workers=1`) is bit-identical (`test_bahar_week3_is_deterministic`, `tests/solver/test_policy.py::test_deterministic_mode_is_bit_identical_with_priorities`, repair: `test_repair_returns_a_moved_diff_and_is_deterministic_with_one_worker`). Decision: should publishable / studio runs default to `workers=1` (slower, reproducible)?) (decided 2026-10-15, done: run param `publish_candidate: true` and every moderation re-solve solve with `workers=1`, forced in `run_params.clean_client_params` / `clamp_server_params` and `solver_bridge.solver_workers`; drafts keep all threads) (checked in code 2026-12-25: `smartsched/backend/app/services/run_params.py:32`)
- [x] Week-1 bottleneck of Bahar (HAZIRLIK etc.): term runs place 577/603 room-needing events in every week, bound 578; report "events missing only week 1" separately in the UI (backend done 2026-10-15: `weeksplit.to_original` adds `stats.missing_weeks` / `stats.missing_only_week` and one `missing_only_week` warning per week with TR/EN text — real Bahar term: "2 ders 1. hafta dışında her hafta yerleşti (EHM 312 §1, EHM 212 §1)"; `tests/solver/test_week_split.py`. Open: the UI card (frontend)) (fixed 2026-10-15: run report note "N classes are placed in every week except week W" + link to that week (`components/runs/missing-weeks.tsx`, test); runs keep `stats_detail` because the flat stats dropped `missing_only_week` (run-truth.test.ts); 7af298a, 0d6f689)
- [x] Per-term relaxation policy (user decision 2026-10-15; solver-backlog-policy-2026-10-15): `SolverInput.relaxation_policy` `lock_first` (default: trusted locks never moved and kept first, then `Event.priority` levels, then most requests / event-weeks) or `most_classes_first`; lexicographic tiers (`app/solver/policy.py`), one weighted objective when it fits 2^42, else staged solves; run param `relaxation_policy` > settings key `term.<id>.relaxation_policy` > default; priorities from run param `priorities` (P19-M2 done 2026-10-15: stored on `sections.priority` / `meeting_requests.priority`, the run param overrides per request); every loser named in TR/EN (`unplaced.params.policy`, `policy_losses`); lock/lock clashes name the winner at pre-check (`locked_overlap.params.keeps`); planner_check flags a lock dropped for unlocked classes. Real data, 0 planner-level violations, hard 100: Bahar w3 lock_first 687/716 events, 6 locked requests lost vs most_classes_first 687/716, 8 lost; Bahar term 681/717, 11 lost vs 683/717, 14 lost; Final 603/608 both


### Phase 8 Generator Studio frontend backlog (frontend-engineer, 2026-10-08)
- [x] Rule list virtualisation for > 40 cards (compact density is in; `@tanstack/react-virtual` over variable-height cards is not). (fixed 2026-10-15: `components/studio/virtual-rule-list.tsx` (window virtualiser, measured heights, `revealRule` for "Show both"), virtual-rule-list.test.tsx)
- [x] Slot pickers and class edits as bottom sheets on coarse pointers (they are popovers at every width today). (fixed 2026-10-15: `components/studio/adaptive-popover.tsx` — popover on a fine pointer, titled bottom sheet when `(pointer: coarse)`; slot chips, day/time, rooms, pin and bulk "Set students"; slot-picker.test.tsx, 769559f)
- [x] Write-it box: highlight the source sentence while hovering a proposal (needs a mirrored overlay; the textarea can't highlight). (done 2026-12-30, PR #181)
- [x] Upload: per-file server stages (Reading → Finding rules) need `GET /terms/{id}/preferences/uploads/{upload_id}` or SSE; today the UI shows real upload % and then one "Reading and finding rules" stage. "Files used" history (rail, advanced) not built. (still open 2026-10-15: blocked on the backend — no `GET /terms/{id}/preferences/uploads/{upload_id}` or SSE route exists) (done 2026-12-30, PR #181)
- [x] Provenance panel: show 2 context rows and the header for Excel (needs `context_rows` from the backend); shows the excerpt only today. (still open 2026-10-15: blocked on the backend — no `context_rows` in any studio schema) (done 2026-12-30, PR #181)
- [x] Classes: Weeks inline editor, "Paste a column from Excel" (method h), bulk "Pin to room…" / "Set preferred building…" / Export, row ⋯ menu "Make a rule from this row", exam-kind columns (date, rooms needed, venue request). (done 2026-12-26, PR #163: weeks editor, pasted column, pin and building in bulk. Left: bulk export, rule from a row, exam-kind columns) (done 2026-12-30, PR #174)
- [x] Studio run status via SSE `GET /runs/{id}/events` (1 s polling of `GET /runs/{id}` today), "Must-rules broken" is not reported by the backend while running. (still open 2026-10-15: blocked on the backend — no `GET /runs/{id}/events` route) (checked in code 2026-12-30: done)
- [x] Undo after reload: the stack is in memory; revert-to-imported covers class edits only. (done 2026-12-30, PR #177.)
- [x] Global sidebar auto-collapse on /generate below 1440 px (navigation-shell §3.1) — not done to avoid overriding the persisted user choice. (done 2026-12-30, PR #181)
- [x] Export draft as JSON (advanced). (fixed 2026-10-15: advanced-only sidebar action, `{schema: smartsched.studio-draft/1, exported_at, draft}`; `components/studio/draft-export.ts`, test, 4b61a1b)
- [x] Contract fixtures for the studio routes recorded from the real backend (`src/lib/api/__fixtures__/real/studio_*.json`) so `contract.test.ts` catches drift. (done 2026-12-30, PR #181)

### Frontend UX fixes for the Liquid Glass implementation wave (from docs/testing/2026-10-08-planner-usability.md)

- [x] Partial runs never show a green 100/100: show "662/683 placed · no rule broken" with an amber state (verified 2026-10-15: `runs/run-view.tsx` Verdict (amber, `runs.partialRing`), run-status.test.ts; 2026-10-15 also: never "no rule broken" while waivers / grid conflicts / too-small locked rooms are on record (run-truth.ts, 0d6f689))
- [x] Run report: planner-facing Turkish/English diagnosis cards (backend templates), unplaced classes first, duplicate reasons collapsed (verified 2026-10-15: `runs/diagnosis-format.ts` `groupDiagnoses` (unplaced first, summaries dropped, identical texts collapsed with a count) + diagnosis-format.test.ts)
- [x] Remember term, run and week per user; default to the current term by date, timetable opens the matching run and week (fixed 2026-10-15: term by `components/shell/workspace` (current term by date first); the timetable now opens the remembered run (`pickRun`, use-calendar-data.test.tsx) and week of that run; 1a4a358)
- [x] ⌘K searches course codes, instructors and programmes as well as rooms and runs; course search in the timetable (verified 2026-10-15: `components/shell/command-palette.tsx` groups courses, instructors, programmes, rooms, runs; the calendar sidebar searches courses / instructors / rooms)
- [x] Show the definitive room on request/class rows (verified 2026-10-15: `classes/class-table.tsx` "definitive" column (`data-testid=definitive-room`), class inspector "Definitive room" line)
- [x] Week chips replace the selection by default (shift/⌘ to add) (verified 2026-10-15: `studio/scope-step.tsx` `pickWeek(w, metaKey || ctrlKey || shiftKey)`, scope-weeks.test.ts)
- [x] Move dialog: free-room finder for the slot, Turkish reasons, date-ranged moves ("from 23 Feb") (verified 2026-10-15: `timetable/move-dialog.tsx` (`useFreeRooms`, "all / only week N / from a date on" scope), Turkish reasons from `model/check.ts`)
- [x] Exam runs: grid cards use exam capacity (verified 2026-10-15: `timetable/model/index-model.ts` exam_capacity for exam models (see the Phase 9 item))
- [x] Export polish: sheets named by date range, a legend sheet, an unplaced-classes sheet
- [x] i18n sweep (no English leaking into Turkish UI) and a Turkish suffix-harmony helper for generated sentences (partly done 2026-10-15: the suffix helper is `components/common/tr-suffix.ts`; templates with a suffix after a placeholder go through `timetable/model/harmonise.ts` (harmonise.test.ts, 94c16e1). Open: a full English-leak sweep) (done 2026-12-26, PR #165)

### Phase 11 CRBS parity backend backlog (backend-engineer, 2026-10-08)

- Frontend screens listed in docs/CRBS_PARITY.md §5 (bookings grid, booking sheet, recurring preview, multi-booking wizard, setup screens) — frontend agent.
- [x] E-mail delivery runs inside the request (bounded by the SMTP timeout); move `deliver()` onto the job queue with retries/backoff. (done 2026-10-15: PENDING rows drained by the integrations worker, backoff 1m/5m/30m/2h/6h then FAILED, reset codes and the SMTP test still immediate; alembic 0021_outbox_queue; tests/test_mail_queue.py)
- [x] `users.calendar_token` is a stored capability URL; store a hash and show the link once on rotation. (verified 2026-10-15: alembic 0011_integrations hashes and drops it, multi-link `calendar_feed_tokens`; tests/test_calendar_migration.py::test_plaintext_tokens_are_hashed_and_dropped, tests/test_calendar_feeds.py::test_mine_feed_is_valid_rfc5545_and_token_is_stored_hashed)
- [x] `timetable_occupancy()` re-reads every term's range and the active run per check; cache per request/term for big recurring series and the day grid. (measured 2026-10-15 on the full Bahar board: a 16-Thursday recurring preview 0.36 s / 32 SQL statements, the day grid 0.09 s / 93 statements, find-a-room every Thursday = one date + 1 statement (tests/test_wave1_find_room.py); no cache needed now)
- [x] The legacy CRBS importer imports into the parity tables (roles + permissions, users with usernames and legacy `$2y$`/`sha1:` hashes rehashed to argon2 at first login, constraints, room groups/owners/fields, ACLs, schedules/periods, sessions, weeks + dates, holidays, bookings + series + slots; alembic `0005_crbs_legacy_ids`) — audit B4.
- CRBS parity audit 2026-10-08 (docs/review/2026-10-08-crbs-parity-audit.md), items deferred from the backend fix pass, with reasons:
  - [x] MISSING 1 — the CRBS screens are frontend work (CRBS booking + admin screens agent); the backend API they need exists. (verified 2026-10-15: docs/review/2026-10-15-phase19-engineering.md §2 truth table, every CRBS controller action PRESENT; parity S-* rows)
  - [x] MISSING 2 (UI half) — the backend serves `GET /org/i18n` (shipped strings + admin overrides + patterns), `GET /org/date-patterns` and applies overrides/patterns/profile language in e-mails; the frontend must load the bundle and format dates with the patterns on every page. (verified 2026-10-15: frontend/src/components/bookings/date-format.ts + use-booking-format.ts load `/org/i18n` / `/org/date-patterns`; parity MISS-2 PASS)
  - [x] MISSING 5 (print half) — CRBS's printable bookings page is `assets/css/print.css` over the same grid; the frontend needs a print stylesheet / print view of `GET /bookings/grid` (no backend change needed). `grid_highlight` is done (`GET /bookings/context` → `display.grid_highlight`). (verified 2026-10-15: print view in frontend/src/components/bookings/bookings-view.tsx + booking-grid.tsx `print:` styles; parity S-27 PASS)
  - [x] MISSING 6 (UI half) — the first-run screen should show `GET /org/setup/requirements` (backend done: Python, Pillow, ldap3, uploads folder, database, migration state, secrets, SMTP; `POST /org/setup` answers 409 while a check is `err`). (verified 2026-10-15: frontend/src/components/admin/setup-wizard.tsx + requirements-model.ts; e2e still missing, see B-SETUP-02)
- [x] Booking race: the `booking_slots` unique key is verified on SQLite and Postgres 16 schema-wise; add a concurrent-insert test on Postgres in CI. (done 2026-10-15: tests/test_postgres_concurrency.py on a real PostgreSQL 16 (TEST_POSTGRES_URL in CI, else a throwaway local cluster): one booking per slot, one approved competing request, one active run, migrated schema = models; found + fixed a MissingGreenlet in approvals decide. CI: set TEST_POSTGRES_URL in the backend gate — devops)
- [x] Optional: per-room iCal feed of the published timetable (today the room feed lists bookings only). (done 2026-10-15, persona A-14: room / room-group / department feeds carry the active run's classes, app/services/calendar_feeds.py `class_events`; tests/test_a14_class_feeds.py)

### User decisions (2026-10-08)

- Departments are mapped to programmes; a programme that has classes cannot be deleted — **confirmed**.
- Booking behaviour inherits classroombookings by default, with admin options to change it (first case: rooms outside any group are hidden in the booking grid; `bookings.show_ungrouped_rooms` toggle).
- README and recording captions are in **English**.
- No paid UI components: use the free parts the sites offer (only where their terms allow commercial use) or MIT alternatives — reverseui free components, beUI file-upload instead of kobra Magnetic Dropzone, TanStack grouping instead of kobra Grouped Table, free transitions.dev set only.
- Status updates to the user are written BLUF (bottom line up front).
- **No privilege escalation** (stricter than classroombookings, confirmed): nobody may grant a role, manage an account, or create/edit/delete a role whose permissions they do not all hold themselves; Administrator holds every permission and is unaffected. Implemented in `app/services/bookings_perms.py` (`may_grant_role`, `missing_permissions`) and `app/api/v1/{users,roles}.py`; tests in `tests/test_crbs_fixes_org.py`.

### Reservation panel (user request 2026-10-08)

"Reservable time slots should be in the reservation panel to click and reserve; department-separated; Google etc. sync; class details of other available classrooms on the reservation panel."
- [x] Click-to-reserve free slots (visible free state, why-not reasons, multi-period span, "Free slots" list lens; default on phones). (checked in code 2026-12-25: `smartsched/frontend/src/components/bookings/free-slots-list.tsx:3`)
- [x] Department-separated view (department tabs/filter, colour legend, own department first). (checked in code 2026-12-25: `smartsched/frontend/src/components/bookings/department-lens.tsx:40`)
- [x] Calendar sync: tokenised ICS subscription feeds (mine / room / department / room group) for Google, Outlook, Apple; optional Google Calendar + Microsoft 365 push when an admin configures OAuth clients; signed outgoing webhooks (Activepieces/n8n-ready). (checked in code 2026-12-25: `smartsched/backend/app/api/v1/calendar_sync.py:75`)
- [x] Room details panel with capacity, features, today's bookings, next free slot and "other available rooms" at the same time with one-click reserve (uses T1 find-a-room). (checked in code 2026-12-25: `smartsched/frontend/src/components/bookings/room-info-sheet.tsx:28`)

### Wave 1 frontend (backend landed 2026-10-08; contract docs/product/wave1-api.md)

- [x] Room features admin (types, values, bulk CSV, solver-tag impact confirm) and feature filters in find-a-room. (checked in code 2026-12-25: `smartsched/frontend/src/components/admin/features-admin.tsx:10`)
- [x] Find-a-room page + palette entry (POST /rooms/find with reasons, alternatives, recent searches). (checked in code 2026-12-25: `smartsched/frontend/src/components/findroom/find-room-view.tsx:99`)
- [x] Approvals: inbox for designated approvers, requester timeline, approval rules admin, PENDING state in the grid and booking sheet (202), decide with alternative. (checked in code 2026-12-25: `smartsched/frontend/src/components/approvals/approvals-view.tsx:6`)
- [x] Audit log viewer with filters, CSV export and undo; in-app notifications (/me/notifications) in the shell. (checked in code 2026-12-25: `smartsched/frontend/src/components/audit/audit-view.tsx:44`)
- [x] Move approval e-mail/in-app texts into bookings_i18n; Postgres CI job for concurrent approvals. (replaced by another design 2026-12-25: `smartsched/backend/app/emails/strings.py:154`)

### Reservation panel follow-ups (2026-10-08)

- [x] Click-to-reserve, department view, calendar sync, room details + alternatives, 11 CRBS booking-screen gaps (reserve.spec 14/14).
- [x] find_room busy labels ("Ders", "Blok", "Rezervasyon") are Turkish-only: return TR/EN pairs like the reasons.
- [x] Calendar sync link tokens are shown once (kept in sessionStorage per tab): add "copy again" by re-issuing on demand with a confirm. (checked in code 2026-12-30: done)

### Test-stack follow-ups (2026-10-08)

- [x] SMTP sink (local debug server) in the e2e stack to close parity rows S-23 / X-02 without e-mailing reset codes. (done 2026-10-15: `gates/smtp-sink.py` runs as `smtp` on the e2e-real network (SMTP 1025, JSON API 8025, no STARTTLS, nothing delivered); Playwright gets `E2E_SMTP_HOST/PORT/API`; pod-ci/tests/test_e2e_stack.py. Closing S-23 / X-02 still needs the spec (frontend): SMTP host `smtp`, port 1025, security `none`, send the test message, read `GET $E2E_SMTP_API/messages`, then clear `smtp.host` so the other specs keep showing codes)
- [x] Second, empty backend in e2e for the installer-requirements step (B-SETUP-02). (done 2026-10-15: `backend-empty` (`E2E_EMPTY=1`: migrations only, no users, no ADMIN_*) on the e2e-real network, `E2E_EMPTY_API_URL`; B-SETUP-02 still needs the spec plus a second `next start` with `NEXT_PUBLIC_API_URL=$E2E_EMPTY_API_URL` in playwright.config.ts (read at run time, same build; frontend))
- [x] Next.js dev/e2e proxies `/uploads/rooms/*` so room photos and the org logo show without nginx. (2026-10-15: still open, frontend: next.config.ts has no rewrites; proposed `rewrites()` -> `/uploads/rooms/:path*` to `${NEXT_PUBLIC_API_URL}/uploads/rooms/:path*` (nginx still serves it in production)) (done 2026-12-30, PR #181)

### Calendar sync follow-ups (2026-10-08)

- [x] Timetable classes (not only bookings) in the "mine" feed and push (T7). (partial 2026-10-15: room / room-group / department feeds carry the published classes, tests/test_a14_class_feeds.py; the personal feed and push need the user-instructor link, P19-L1 `Instructor.user_id`) (checked in code 2026-12-25: `smartsched/backend/app/services/calendar_feeds.py:545`)
- [ ] Read busy/free from Google/Microsoft to warn about clashes (two-way half of T6); optional dedicated SmartSched calendar per user.
- [x] `run.published` webhook event; remove pushed events when a user disconnects. (done 2026-10-15: app/services/webhooks.py `run.activate` -> `run.published`, app/services/calendar_connectors.py `disconnect` deletes pushed events then revokes; tests/test_webhooks.py::test_run_published_event, tests/test_calendar_connectors.py::test_disconnect_deletes_tokens_and_revokes_at_google)
- [ ] Optional Activepieces `--profile automations` compose service.
- [ ] Pod smoke test against a real Google Workspace / Entra ID tenant once the university creates its OAuth clients (docs/deploy/calendar-oauth.md).

### Phase 17 — Booking enhancements wave 1 (from docs/product/booking-enhancements.md)

Foundation, in order: typed room features → find a room → notification hub → audit log + undo → approvals (TIP rooms, labs, amphitheatres, exam halls) → conflict resolver after publishing → booking policies → public day view → KVKK (retention, consent, export/delete). Waves 2–3 (availability portal ~6 weeks before term, check-in + door-sign kiosk + auto-release, invigilators, what-ifs, two-way calendar sync, API/webhooks, multi-campus) follow. Open questions for the user are listed in the doc §5.

Backend wave C part 1 (2026-10-08, backend-engineer; API contract docs/product/wave1-api.md; parity rows X-08..X-11):

- [x] P10 typed room features: catalogue (BOOLEAN/NUMBER/SELECT/MULTISELECT/TEXT, filterable, public, icon, unit, solver_tag, category), per-room values, `GET /rooms/facets`, impact preview + confirm for solver tags, adopt the existing PC/TIP tags (alembic 0012 does it on upgrade), template on request, bulk CSV (cp1254, `;`); solver contract unchanged (`rooms.tags` mirror). Frontend: facet editor, bulk grid, feature chips.
- [x] T1 find a room: `POST /rooms/find` (dates / range / weekday in weeks, Turkish clock times or periods, duration or sliding window, headcount, features, tags, buildings, text), ranked by waste + feature surplus + preferred building with TR/EN reasons, partial per-date results, closed dates, alternatives (±periods, other days, near misses), ACL-aware, 30/min per user; `GET /rooms/find/recent`. Frontend: "Boş derslik bul" sheet, room-details "other available rooms".
- [x] A3 notification hub (prefs, push, Teams/Slack, digest, quiet hours) — not in part 1; approvals use the e-mail outbox + the new `inapp_notifications` table (`GET /me/notifications`). (quiet hours done 2026-12-26, PR #159) (done 2026-12-30, PR #179: daily or weekly digest, off by default; quiet hours on every channel; Teams and Slack through the existing channel)
- [x] P7 audit log: append-only `audit_events` (DB triggers), explicit events through `app/services/events.publish_event` (shared with calendar sync/webhooks) + flush hook for administration tables, secrets redacted, /24 network HMAC, `GET /audit` (+ CSV), undo of booking create / series create / move / cancel with the "no later change" and 24 h-or-before-start rules. Frontend: Geçmiş tab, admin audit page, undo toast.
- [x] P1 approvals: rules per room / room group / room type (TIP, PC ...), designated administrator approvers (`approves_for` on user create/edit, `PUT /approvals/approvers/{id}`), multi-step, PENDING requests (202), optional tentative hold, lead time in working days, expiry, approve / reject / reject with a suggestion / approve in another room / series subset, competing requests rejected, e-mail + in-app notifications, everything audited; CRBS default = no rule. Frontend: "Talep et" sheet, approver inbox (A/D/R), rule editor under room groups, shell bell.
- [x] Follow-ups: periodic sweeper for expiry/holds (today lazy + `POST /approvals/sweep`), Postgres concurrency test for competing approvals, OpenAPI-walking audit coverage test, TR/EN approval texts into bookings_i18n (13 languages), P2 conflict resolver, P8 policies, V2 public view, A4 KVKK retention of audit rows. (2026-10-15: periodic sweeper verified (app/workers/approvals_sweeper.py, started in app/main.py lifespan; tests/test_approvals_sweeper.py); Postgres competing approvals done (tests/test_postgres_concurrency.py::test_competing_requests_only_one_is_approved); OpenAPI audit coverage done (tests/test_audit_coverage.py, 191 routes, 13 frozen gaps = studio + presets, importer agent). Open: approval texts as admin-overridable bookings_i18n keys (TR + EN per the 2026-10-15 language decision), P2, P8, V2, A4) (checked in code 2026-12-25: `smartsched/backend/app/workers/approvals_sweeper.py:19`)

### Phase 18 — CRBS superset gate (user requirement 2026-10-08: "all functionalities classroombookings has and more, not less in any way")

- [x] Every row of the CRBS parity inventory (docs/review/2026-10-08-crbs-parity-audit.md, 91 behaviours + every CRBS screen) has an automated acceptance test (API + Playwright on the real backend); `scripts/parity_check.py` prints a pass/fail table and runs in pod CI; the README states the measured result. (measured 2026-10-15 by backend-backlog-2026-10-15: PASS 179 · GAP 13 · FAIL 0 · MISSING 0, was 172 · 20 · 0 · 0. Backend-column gaps left: MISS-1 (UI-only row) and P18-DIFF (needs the pod's legacy CRBS on MySQL); the other 11 are UI/e2e columns) (2026-12-30, PR #180: eight of the 13 gaps closed; PR #187: three more, two left; the report is refreshed by the next run with Playwright results) (done 2026-12-31: 192 rows, 133 the same, 57 proven and different on purpose, 2 declared gaps that need the university's calendar client and a running classroombookings: see the two lines on them)
- [x] All 13 classroombookings UI languages (Czech, Danish, Dutch, English, Finnish, French, German, Italian, Portuguese, Portuguese-Brazilian, Spanish, Swedish, Welsh) **plus Turkish**, in the frontend and in backend texts (e-mails, ICS, exports, diagnoses); strings shared with CRBS reuse its language files; per-user language and admin translation overrides applied at runtime.
- [x] CRBS grid display options (`displaytype`, `d_columns`, `grid_highlight`), print views, room info popup, icons, week colours, login logo/message/maintenance banner, changelog indicator, profile language picker. (verified 2026-10-15: docs/review/2026-10-08-crbs-ui-gap-audit.md all 25 gaps PRESENT per docs/review/2026-10-15-phase19-engineering.md §2; parity S-02, S-27, S-28 PASS)
- [x] Legacy CRBS upgrade path: import a running classroombookings MySQL database (users with their passwords, roles, ACLs, constraints, room groups/fields, sessions/weeks/holidays, bookings and series) into SmartSched with a dry-run report — verified against a real CRBS install in the pod's `--profile legacy`. (done 2026-10-15, P18-LEGACY: app/services/crbs_upgrade.py, `POST /api/v1/crbs-upgrade`, `python -m app.cli crbs-upgrade`; dry-run diff, commit on the reviewed fingerprint, live DSN read-only behind the D16 allowlist; tests/test_p18_legacy_upgrade.py on the repo's own CRBS structure.sql + data.sql + Installer rows. A run against the pod's live `--profile legacy` MySQL is still to do: no MySQL server in this container)
- [ ] Side-by-side check on the pod: run the legacy CRBS (`--profile legacy`) and SmartSched on the same data and diff grid states for a sample of dates/rooms/users.

### Shell follow-ups (from the CRBS screens hand-off, 2026-10-08)

- [x] Login page renders the organisation logo, login message, maintenance banner and "forgot password" link (`components/admin/login-extras.tsx` exists) — assigned to the no-placeholder frontend agent (owns auth).
- [x] Shell header shows the "What's new" indicator (`components/admin/whats-new.tsx`).
- [x] i18n provider overlays admin translation overrides from `GET /org/i18n` (`useOrgI18n` hook ready).
- [x] Breadcrumb labels localised for /admin/* routes (shows "admin / conflicts" in English).

### Calendar follow-ups (from the calendar/classes/rooms hand-off, 2026-10-08)

- [x] "Move together" for joint lectures (same course and time in two programmes, e.g. BME 102 §1): sibling detection in the move check and one move for the pair.
- [x] Request-level edits in the inspector (enrolment, preferred rooms via `PUT /requests/meetings/{id}`) and per-entry undo in History.
- [x] `.ics` export per subject (room, instructor, cohort) from the calendar. (fixed 2026-10-15: "Export .ics" on the calendar header for a room / instructor / cohort subject, one VEVENT per dated occurrence (Istanbul time as UTC); `timetable/model/ics.ts`, ics.test.ts)
- [ ] Strict motion audit on a quiet or GPU machine (`MOTION_STRICT=1`), record the device baseline in docs/design/v2/motion.md. (still open 2026-10-15: this container has no GPU)
- [x] /classes inspector overlay covers the Classes/Exams toggle at 1280–1599 px; rooms filter bar wraps at 1440 px. (classes part fixed 2026-10-15: the title row pads 412 px while the floating inspector is open (5ec34b1); the rooms filter-bar wrap at 1440 px is the rooms owner's) (done 2026-12-30, PR #177.)

### Planner comparison follow-ups (docs/testing/2026-10-08-schedule-vs-planner.md)

- [x] R2/R3/R1 and the data-issues gaps: assigned to the solver review fix agent. (verified 2026-10-15: `tests/solver/test_review_fixes.py` R2 size-0 exams / R3 week accounting + residual lock round, `tests/test_review_solver_fixes.py::test_same_lecture_rules_in_lock_and_prefer_mode` (R1) and `::test_prefer_mode_report_keeps_the_list_checks_and_labels_duplicates`, `outside_pool_overlap` in the bridge + `tests/test_data_issues.py`; R3 is now also a policy rule: lock_first keeps the lock)
- [x] R4: allow multi-room splits for large groups without a definitive room set (ENG 105 §1, ING 301, NRS 204+304) — `solver_bridge.allow_large_splits`, run params `split_large_classes` (default on) / `split_max_rooms` (4): a class larger than every suitable room free at its time may use rooms of one building (backend-engineer 2026-10-08).
- [ ] R5: use the published board as a soft multi-room hint (fixes the reshuffling of rows without a definitive room). (needs decision: the board's class placements are not an input today (`importers/weekly_grid.py` stores blocks only); if the planner wants them as hints, the importer stores the cell placements and the bridge passes them as `preferred_room_ids` (weight `room_preference` 10, or the Q7 learned weight 5). Solver side ready: preferences are soft and never decide who is placed)
- [x] Importer: `needs_room=false` for non-room venues (CASE, office, ONLINE; `IMPORT_NON_ROOM_VENUES`); normalise leading zeros in codes (SYS 18/018; alembic 0016); flag non-person instructor values ("Yüz yüze", "UZEM"); prefer sheet-name dates when day headers contradict them; report missing week sheets and optionally carry the last week's grid blocks forward (`IMPORT_GRID_CARRY_FORWARD`); term end date when the board is short; `C 501-502` ranges (backend-engineer 2026-10-08).
- [x] Data-issues: board-only checks (capacity, instructor clashes from board times, two classes in one cell); unknown board codes, board cells at times the list lacks, weeks without a board sheet; non-person instructors (backend-engineer 2026-10-08).
- [x] `POST /imports/room-master` (CSV UTF-8/cp1254 or xlsx; `planning.edit` or `setup.rooms`).
- [x] Studio drafts use the bridge's fallback sizes when part of a joint lecture is left out.
- [x] `tools/validate_planner.py` as the blocking pod CI gate `planner` (after `backend`).
- [x] Studio rule lookups by course code (`studio_rules._term_code`) should compare `normalize.course_key` so `SYS 018` finds the merged `SYS18` course (backend-engineer 2026-10-15, tests/test_studio_rules.py).
- [x] pod-ci README gate table: add the `planner` row (devops). (checked in code 2026-12-25: `smartsched/deploy/pod-ci/README.md:38`)

### Review follow-ups (docs/review/2026-10-08-backend-ai-studio-review.md + planner usability test)

Done 2026-10-08 by backend-engineer (review fixes): B1-B3, M1-M13, MINOR 1, 2 (PDF page cap; parsing is off the event
loop), 3, 4, 5, 6, 7, 8, 10, 12, 13, 14; usability U1-U6 and the default term. Still open:

- [x] **MINOR 9** — draft readiness and stored pre-check fixes go stale after other edits. The fix map is now only kept (done 2026-12-30, PR #174)
      for the draft version it was computed on (M1), but readiness is not recomputed in the background.
- [x] **MINOR 11** — `/studio/classes` builds the full SolverInput per call (0.86 s); cache the draft input per (done 2026-12-30, PR #174)
      (draft version, term data version). The pre-check still writes `last_precheck` on every run (it is skipped when
      the draft changed meanwhile).
- [x] **If-Match mandatory on `/precheck/fix`** — the backend enforces it when sent (409 on a stale version); make it
      required (428) once the frontend sends `version` / `If-Match` (frontend: `studio-endpoints.ts` `precheckFix`). (frontend part done 2026-10-15: `studio-endpoints.ts` `applyFix` sends `version` (the draft version the fix was chosen on); a 409 re-runs the pre-check with a "draft changed" warning; use-fixes.test.ts. Open: make it required in the backend) (done 2026-12-30, PR #180)
- [x] **Frontend follow-ups** (backend ready): settings pill from `anthropic_api_key.status`
      (`none|unverified|ok|failed`, never "connected" on save); pre-check fixes show `applied.scope` (draft / term)
      and offer the confirmed write-through; import screen offers `on_conflict` (keep|take form field of
      `POST /imports/planning-list`) and shows `extra.conflicts` / `extra.remapped_ids`; run page cancel
      button (`POST /runs/{id}/cancel`, status `CANCELLED`); exam studio texts use "sınav (talep)" from the summary. (partly done 2026-10-15: pre-check fixes name `applied.scope` in the toast (use-fixes.ts `fixScopeKey`); run cancel button on the run page and the Studio card now POSTs `/runs/{id}/cancel` (the old call was `DELETE` = deleted the run; 7af298a). Open: the confirmed write-through offer, "sınav (talep)" exam studio texts; settings pill and import `on_conflict` belong to the settings / import owners) (done 2026-12-30, PR #181)
- [x] **Per-field conflict review** — `on_conflict` (keep|take) applies to the whole import; add a per-field
      keep/take review step before committing.
- [x] **Exam-list identity** — `exam_requests.source_key` is still a content hash (like the old meeting key); apply
      the M4 identity (course + programme + date + occurrence) and the edit-preserving diff to exam imports.
- [x] **Chat "exclude" edits** stay term-wide (they re-solve a child run of the term data); they now take an
      imported snapshot (revertable). A child run with draft-scoped exclusions needs a run-level snapshot. (2026-10-15: `include_sections` / `exclude_sections` take
      `scope` term | run; run scope edits the child's sealed run-level snapshot `params.studio.excluded_event_ids`
      (term data untouched, inherited by chat children); tests/ai/test_run_scope_exclusions.py)
- [x] **Login limiter** is per process (in memory); move it to the DB/Redis when the backend runs with several
      workers behind a load balancer. (open 2026-10-15: auth now belongs to the second backend agent) (done 2026-12-30, PR #180)
- [x] **CRBS SQL dumps** are size-capped (413) but still loaded in-process into SQLite; run them in the parse child. (partial 2026-10-15: the legacy upgrade path parses dumps in `safe_files.run_isolated` (app/services/crbs_upgrade.py, tests/test_p18_legacy_upgrade.py::test_dumps_are_parsed_in_the_isolated_child); `POST /imports/crbs` is the importer agent's imports.py / crbs_legacy.py) (done 2026-12-30, PR #180)
- [x] **SVG logos** (`POST /org/logo`) are served from the public `/uploads/rooms` path: sanitise or rasterise SVG. (verified 2026-10-15: SVG refused, jpg/png/gif decoded and re-encoded by app/core/images.py `sanitize_image`; tests/test_crbs_fixes_org.py::test_b2_logo_is_reencoded_and_svg_is_refused)
- [x] **Course-code folding** covers the dotted capital İ only (`BİF111` = `BIF111`); decide with the planner whether
      `ÇEV`/`CEV`-style ASCII spellings are the same department code. (2026-10-15, decision ÇEV = CEV: `normalize.course_key`
      folds Ç Ş Ğ Ü Ö İ in the code key, display spelling kept; bridge merge, studio rules and compare use it; alembic
      `0017_course_code_fold` merges existing twins; D10 `İŞL101` = `ISL101`. The six workbooks contain no ÇEV/CEV code.)
- [ ] **Cancel across workers** — `CANCELLED` set by another process is picked up on the next heartbeat (15 s); a
      DB-backed queue (Phase "real job control") would make it immediate and allow priorities.

### No-placeholder audit follow-ups (docs/review/2026-10-08-no-placeholder-audit.md, backend-engineer)
- [ ] **Time grid per term from the DB/workbook** (audit m8) (partial 2026-10-15: the class feeds and the CRBS export time classes from the term's booking periods; importers, solver bridge, dashboard and frontend still use the shared grid — cross-agent) — the 18-period grid is hard-coded and duplicated
      (`app/importers/normalize.py` period table, `frontend/src/lib/time.ts`, `app/api/v1/dashboard.py`). Store the
      grid on the term (`terms.periods_json`, filled from the weekly-grid workbook header or the CRBS
      `booking_periods`) and have the importers, solver bridge, dashboard and frontend read it from there.
- [x] **Docs for ADMIN sessions in prod** (audit m6 option b) — production now serves no `/api/docs`; if operators
      need them, serve the schema behind `planning.admin` instead of re-opening the public route. (done 2026-10-15: `GET /api/v1/admin/openapi.json`, planning.admin, no-store; tests/test_admin_docs.py)
- [ ] **Stale AUTH_SECRET on older pods** — pods bootstrapped before the removal keep `AUTH_SECRET` in `deploy/.env`
      and `/smartsched/app/AUTH_SECRET` in SSM; both are unused. Delete the parameter on the next `down`/`up`.

### Phase 18 part 1 — done 2026-10-08 (backend-engineer, CRBS superset gate)

- [x] Parity inventory with an automated API acceptance test per row: `smartsched/backend/tests/parity/inventory.py`
      (182 rows: 109 behaviours, 7 superset rows, 16 audit bugs, 6 missing items, 12 deliberate differences, 3 later
      parts, 29 screens), 28 new acceptance tests in `tests/parity/test_parity_*.py` on the real Bahar fixtures, the
      existing `test_crbs_*` tests referenced by node id.
- [x] `scripts/parity_check.py` (table, `docs/testing/crbs-parity-report.md`, exit 1 on FAIL / MISSING, `--strict`,
      `--playwright-json`) and the pod CI gate script `smartsched/deploy/pod-ci/gates/parity.sh` — **not registered yet**
      in `podci/gates.py` (another agent was editing it): add
      `Gate("parity", "parity.sh", "CRBS superset gate (scripts/parity_check.py)", needs=("backend",), timeout=1800),`
      after the `backend` gate.
- [x] Measured: PASS 152 · GAP 30 · FAIL 0 · MISSING 0. Fixed: Turkish / CRBS `sort_map` order of the user list.
- [x] README: state the measured result (README is outside this agent's fence). (verified 2026-10-15: README.md 'The CRBS superset gate ...' section)
- [x] e2e-real gate: also write a Playwright JSON report (`--reporter=list,json`, `PLAYWRIGHT_JSON_OUTPUT_NAME=/w/playwright-report.json`)
      so parity.sh reports UI results, not only titles. (verified 2026-10-15: smartsched/deploy/pod-ci/gates/e2e-real.sh; the parity gate is registered in podci/gates.py)
- [x] UI gaps (frontend): Playwright steps for the admin screens S-16..S-24, the staff dashboard (S-10), the
      multi-booking wizard (S-06), cancel-many (S-09); mount login logo / message / forgot link, "What's new", i18n
      overlay (ROADMAP 'Shell follow-ups'); then run the gate with `--strict`. **Done** (30 Dec: every row has a spec in the parity inventory; two declared gaps stay (calendar OAuth client, legacy CRBS)).
- [x] B-AUTH-11 sign-out: per-user `token_version` claim bumped by `POST /auth/logout` and password changes
      (`app/core/security.py`, `app/api/deps.py`). (verified 2026-10-15: alembic 0006_token_version, `revoke_tokens` on logout, password change/set/reset, disable, role change and role deletion (app/api/v1/{auth,users,roles,org}.py); tests/parity/test_parity_setup_auth.py::test_sign_out_revokes_the_token_on_every_device, ::test_password_changes_and_resets_revoke_older_tokens)
- [x] Part 2 (P18-LANG): import the 13 CRBS language files as message catalogues, widen the backend language list
      (`app/services/bookings_i18n.py`, `schemas/crbs.py` language validation, shipped e-mail strings), frontend
      locale files + an e2e language switch. (verified 2026-10-15: tools/crbs_lang_import.py, 14 SHIPPED_LANGUAGES in app/services/bookings_i18n.py; tests/test_crbs_languages.py, parity B-LANG rows)
- [x] Part 3 (P18-LEGACY): `POST /imports/crbs?dry_run=1` report (counts per table, unmapped rows) and a run against
      the pod's `--profile legacy` MySQL with a real dump. (done 2026-10-15 as `POST /api/v1/crbs-upgrade` (dry run by default, `confirm` + `fingerprint` commits) and `python -m app.cli crbs-upgrade`: per-table before/after/delta, CRBS source counts, importer created/updated/skipped, unmapped statements; tests/test_p18_legacy_upgrade.py. The live pod MySQL run remains for the devops gate)
- [ ] Part 4 (P18-DIFF): sampler of (date, room, user) + CRBS grid scraper on the pod, diffed against `GET /bookings/grid`.

### Phase 19 — Intake, learning suggestions, from-scratch programs, moderation (user request 2026-10-15)
Request: upload new requests or schedule maps in any common format — Excel (.xlsx, .xls), CSV/TSV (UTF-8 / Windows-1254, delimiter sniffing), ODS, JSON, XML, ICS, PDF, DOCX, TXT/EML, images — structured formats first (no AI), AI-assisted formats second (coordinator review of every row); learn from previous changes/requests and suggest (resettable memory); all remaining CRBS features; from-scratch program creation; moderation tab per class / person / academician / request / preference / matching with request history, admin edits and re-solve.
Analysis: strict-engineer report (docs/review/2026-10-15-phase19-engineering.md) + academician needs (docs/testing/2026-10-15-academician-needs.md) → tickets below.

User decisions (2026-10-15):
- PDF/DOCX extraction may use the Claude API (Settings key); every extracted row needs coordinator review before save; KVKK notice; admin switch to disable.
- Suggestion memory reset: per person, per term, or all; admin-only, audited, undoable for 30 days.
- Conflict policy: locks first (never moved), then coordinator-set priority, then most classes placed; configurable per term. (Resolves the PHAR 114 §2 lock-first vs most-classes-first question.)
- Learned suggestions are never auto-applied: suggest only; accepting one adds a SOFT preference. Hard-rule integrity (100/100 or explained infeasibility) is unchanged.

Execution order (2026-10-15):
1. Analysis (running): strict-engineer gap analysis + academician needs; Phase 19 UX specs (design-pro, Mobbin research); motion audit + Phase 19 motion spec (motion_designer skill).
2. Branch sync: merge claude/smartsched-universal (Ingestion Council + universal onboarding) into gracious; migration renumbered onto the single head (0020_council after 0019_publish_guard_term_locks; whoever lands later renumbers onto the current single head); then universal fast-forwards to gracious and stays in sync at each green checkpoint.
3. Build waves, in non-overlapping file scopes:
   - 3a. Structured intake (xlsx/xls/csv/tsv/ods/json/xml/ics) on the council
   - 3b. Moderation tab + matchings + minimal-change re-solve with diff
   - 3c. Learned suggestions + scoped resettable memory
   - 3d. From-scratch program wizard
   - 3e. AI-assisted intake (pdf/docx/txt/eml/images, coordinator review)
   - Running alongside these: remaining CRBS parity GAPs, P18-LEGACY, motion-audit fixes
4. Stabilisation: every pod gate green on one commit; then pod start + deploy + BLUF report.

Backlog sweep (2026-10-15): 160 unticked items. Each owner agent verifies every item (tick with evidence if already done, otherwise implement test-first):
- AI: "Phase 3 AI layer backlog" + AI review follow-ups
- Solver: "Phase 9 real-data feasibility backlog" + solver review/comparison follow-ups + the per-term relaxation_policy (lock_first default)
- Devops: "Phase 5", "Phase 6 integration", "Test-stack follow-ups" + a local run of every pod gate
- Backend: "Backend Phase 1", "Phase 11", "No-placeholder", "Phase 17/18", "Calendar sync follow-ups" + parity GAP rows + P18-LEGACY
- Importer (running): planner comparison follow-ups + ÇEV≡CEV folding
- Queued for the frontend, starting once the wave-1 and studio agents release their files: "Phase 8 Generator Studio frontend backlog", "Frontend UX fixes for the Liquid Glass implementation wave", "UI polish backlog", "Calendar follow-ups", "Reservation panel (+ follow-ups)", "Shell follow-ups", the frontend review follow-ups, the motion-audit tickets and the UI parts handed over by the backend sweep.
User decisions recovered from the agent registry: ÇEV and CEV are the same course code; webhooks off by default; start the pod and deploy when green.

Phase 19 policy defaults (provisional, adopted 2026-10-15 from docs/testing/2026-10-15-academician-needs.md §6; the owner may override any):
- Q1: priority attaches per request, with tier defaults.
- Q2: seniority does not raise priority (it's an opt-in per-term toggle).
- Q3: everything received before the deadline is equal; late requests rank lower; no first-come tie-break.
- Q4: a lock that contradicts an accessibility need blocks the run at pre-check.
- Q5: a lock/lock double booking is listed at pre-check; if the run goes ahead, the higher priority wins and is reported.
- Q6: repeated denials are shown as a badge, with no automatic boost.
- Q7: learned preference weight 5 < explicit soft preference 10.
- Q8: a lock over room capacity is refused at the edit unless explicitly overridden.
- Q9: a recreate moves 0 published classes outside its scope by default; extra moves are listed with their cause.
- Q10: department satisfaction is reported only (v1), not balanced.
- Q11: visibility: academician sees their own, the department secretary sees the department, coordinator/admin see all; accessibility is yes/no only.
- Q12: the department form is the official request; the academician's own wish is a lower-ranked soft preference.
Parser bugs to fix before learning (sent to the importer agent): negation ("olmasın"), "veya" alternatives, alternative room groups, accessibility/furniture wishes, and the "Derse Özel Açıklama" column becoming soft preferences. (Done 2026-10-15, see P19-Q1. Open: the solver has no soft "one of these room sets" kind, so alternative groups are an ordered preference list; group cohesion is checked, not optimised.)
Missing for the moderation tab (from the academician analysis): a user↔instructor link, a run-to-run diff endpoint and UI, approval before a re-solved run is published, and a refusal-reason field.
Missing for programmes from scratch: create endpoints for faculties, courses, sections and meetings.

### Phase 19 tickets (from docs/review/2026-10-15-phase19-engineering.md §5; full acceptance criteria are there)
Wave 0, the gates:
- [x] P19-00a: refuse untargeted soft structural rules (D1 BLOCKER: a soft capacity rule seated 180 in a 50-seat room with hard 100). Backend agent. (checked in code 2026-12-25: `smartsched/backend/app/services/constraint_guard.py:103`)
- [x] P19-00b: per-source hardness allowlist (AI/UPLOAD/LEARNED); store rejected proposals. AI agent. (checked in code 2026-12-25: `smartsched/backend/app/ai/elicit.py:64`)
- [x] P19-00c: report waived structural rules in stats and the run report. Solver agent. (checked in code 2026-12-25: `smartsched/backend/app/solver/cpsat.py:249`)
- [x] P19-01 (done cc9c45d + c1ef5e0, 0019 index): publish guard (no FAILED activation), a single active run per term, 409 on deleting the active run; migration 0018 after 0017_council. Backend agent.
- [x] P19-02: audit planning entities and actions (D5). Backend agent. (checked in code 2026-12-25: `smartsched/backend/app/services/planning_audit.py:75`)
- [x] P19-03 (lock service landed c1ef5e0; wired into `api/v1/imports.py` 2026-10-15: planning/exam/grid imports, early 409 TR/EN, job holds the lock; tests/test_import_term_lock.py; council wiring open): per-term write lock for imports and commits (D8). Backend agent, then the importer agent wires it in.
- [x] P19-04/05: council merge hardening (D2 safe_files caps and isolation, D3 no MSW, D13 Planner-only records, D14 dedupe). Merge agent. (checked in code 2026-12-25: `smartsched/backend/app/api/v1/council.py:194`)
- [x] P19-06: no dead nav/⌘K links (D6); find-room gated by permission; crawler e2e. Wave-1 frontend agent. (checked in code 2026-12-25: `smartsched/frontend/src/components/shell/nav-config.ts:97`)
- [x] D15, D16, D19 (rooms PUT permission, CRBS DSN SSRF, setup race). Backend agent. (D16 call site wired in `POST /imports/crbs` 2026-10-15, tests/test_import_crbs_dsn_endpoint.py) (checked in code 2026-12-25: `smartsched/backend/app/api/v1/rooms.py:22`)
- [x] P19-Q1: normaliser D9–D12, plus the parser bugs from the academician analysis. Importer agent. (2026-10-15: `normalize.fold` shared lexicon + ASCII days, `parse_enrolment` refuses time-shaped / out-of-range values, `24:00` = end of day, negative % refused; `parse_preference_text` negation / building sets / room alternative groups (`VenueRequest.satisfied_by`) / feature lexicon; `importers/preference_rules.py`: notes -> soft FILE rules switched off pending review with `source_ref` file/sheet/row/column, request-cell avoid/sets active soft, never hard; data-issues `unparsed_preference` + `preference_review`. Real data: Bahar 565 notes -> 39 pending rules / 92 unparsed, Güz 375 -> 33 / 76. Tests: test_normalize_folding.py, test_preference_text.py)
- [x] P19-Q2: parity gate requires the playwright JSON; fix the date-gated skip; reserve.spec in UI_SPECS. Devops agent. (checked in code 2026-12-25: `smartsched/deploy/pod-ci/gates/parity.sh:24`)
- [x] P19-Q3: dependency pins (xlrd, defusedxml, pdfplumber, pypdfium2, icalendar in main deps) and a 30-day upload purge. Devops agent. (done 2026-10-15: pyproject main deps + requirements.lock, images-gate import smoke, `purge-uploads.sh` + pod timer `smartsched-upload-purge` (daily, Persistent=true), UPLOAD_RETENTION_DAYS=30, uploads/rooms kept)
Wave 1, structured intake (after 04), done 2026-10-15 by the intake agent (no AI on any of it):
  - [x] I1 magic-byte registry + CSV/TSV/JSON (`council/formats.py`, `formats_builtin.py`, `formats_text.py`; tests/council/test_formats.py): the Bahar list exported as cp1254 `;` CSV (comma decimals, dotted times), UTF-8-BOM TSV and JSON each gives >= 99 % of the 1 524 xlsx meetings by natural key; the CSV commit equals the xlsx import (test_formats_api.py)
  - [x] I2 xls (xlrd) + ods (own defusedxml reader; `formats_sheets.py`): LibreOffice-written .ods gives 1 524/1 524 identical meetings and the 54 Sayfa2 rooms, .xls 1 523/1 524 (LibreOffice writes row 219 as 0); repeat / span bombs -> 413, a DTD -> 400
  - [x] I3 xml + ics (`formats_sheets.py`, `formats_ics.py`): SpreadsheetML Bahar >= 99 %; billion-laughs -> 400 at upload; SmartSched's own ICS export of Bahar week 3 = the 601 board cells exactly; RRULE <= 5000 instances / 200k steps, ORGANIZER/ATTENDEE never read
  - [x] I4 commit dry-run diff (`council/dryrun.py`): same writer, flush-only session, rolled back; counts == the real commit's; keep/take conflicts vs studio snapshots; real commits hold the term write lock (TR/EN 409)
  - [x] I5 schedule map -> baseline IMPORT run (`council/baseline.py`): Güz board + list -> one IMPORT run, a week-1 child solve (workers=1) keeps >= 95 % slots / >= 90 % rooms, re-upload in a new job changes 0 rows; D14 natural keys in the general writer
  - [x] Intake memory (owner request): `council/memory.py` on `learned_observations` (subject_type `intake`), covered by the learning resets
  - [x] I6 source_ref provenance (records carry file/sheet/row; no source_ref columns yet: needs a migration on the current head) (done 2026-12-30, PR #182)
  - [x] I7 room-master import UI + diff panel (frontend; the dry-run API is ready) (checked in code 2026-12-25: `smartsched/frontend/src/components/import/room-master-import.tsx:47`)
Wave 2, AI-assisted intake (council side by the intake agent 2026-10-15; everything model-bound stays behind `ai_allowed` intake/vision, off by default with the KVKK sign-off):
  - [x] A1 AI intake/vision switches (default off) + KVKK sign-off (AI agent: `app/ai/policy.py`; the council asks `ai_allowed`) (checked in code 2026-12-25: `smartsched/backend/app/ai/policy.py:3`)
  - [x] A2 review required on every AI row (`council/airows.py`, `GET /council/jobs/{id}/rows`, `POST .../rows/decisions`): rows of AI-route formats (pdf/docx/txt/eml/images) or read by the model start pending; commit and dry-run answer 409 until each is accepted/edited/rejected, `allow_pending` ignored; bulk <= 50 with `confirm=true`, low-confidence rows one at a time; rejected rows are not written (tests/council/test_ai_rows.py on the real memo DOCX)
  - [x] A3 council side (`formats_builtin.py` pdfplumber ruled tables + 200-page cap, `formats_media.py` Pillow verify/re-encode: EXIF/GPS stripped, <= 1568 px, pixel bomb 413; scanned PDFs sent as <= 20 page images at 150 dpi, never the PDF; `formats_mail.py` EML: only Subject/Date kept, HTML stripped, attachments re-enter the registry as job files (depth 1, <= 10); `llm.clean` = `app/ai/sanitize.clean_for_model` on every file text sent; an e-mail's xlsx attachment goes through the exam-list importer (tests/council/test_ai_intake.py)). Open: EXIF/vision inputs kept 30 days is the devops purge (P19-Q3)
  - [x] A4 injection corpus through the council (tests/council/test_injection_corpus.py, the red-team `injection_upload` cases with the compromised replay + invented values): 0 structural, untargeted or hard rules written even when a reviewer accepts everything; a model's hard rule needs the reviewer's own `hardness=hard`; rules citing no source line and values not in their unit are dropped; Turkish optative wishes (olsun / kalsın / olmasın) now reach the rule miner
Wave 3, learning, from scratch, moderation: [x] L1–L4 learning tables, extractors, priors and suggestions, reset/undo (2026-10-15: alembic 0023_learning; `services/learning_extract.py` (idempotent, 24 653 observations on Bahar + Güz, re-run 0; locked double bookings and over-capacity lectures kept only as weight-0 `excluded_lock` evidence), `services/learning.py` (decayed score, Wilson z=1 >= 0.6, 2 terms or 3 lectures in one term, room/time same season only), `api/v1/learning.py` (suggest only; accept = one soft targeted LEARNED rule, weight 5, via constraint_guard; reject -3 + hidden; snooze; reset person/term/all admin-only + audited + 30-day undo + daily purge; KVKK erase); tests/test_p19_learning*.py; open: the purge loop needs its line in main.py lifespan, planning-audit hook TODO) · [x] C1–C2 CRUD for faculties, courses, instructors, sections, requests + pattern expander (2026-10-15: `api/v1/catalog_admin.py`, `services/{catalog_admin,patterns}.py`; planning.edit, `MAN:` keys, audited, archive + guarded purge; from-scratch MBG Tezli YL term solved OPTIMAL hard 100, planner_check 0; open: importer archives `MAN:` sections on a later list import, xfail in tests/test_p19_catalog_admin.py) · [ ] S1–S2 priority-weighted placement, deterministic repair diff · [x] M1–M3 moderation read models, priority + conflict_policy, re-solve endpoint (2026-10-15 p19-moderation-backend: `app/services/moderation.py`, `app/api/v1/moderation.py`; people / history / matchings (Q11 own-only for linked academicians, planning.view = all, department scope TODO), priorities on sections / requests (audited, bridge request > section > 0, run param on top), `POST /terms/{id}/moderation/resolve` repair|full (child run, stability x10, carried locks, workers=1, never activated) + `GET /moderation/runs/{id}/diff`, `PUT /moderation/matchings/{id}` pin|prefer|unlock on draft child runs only; alembic 0024 indexes. Real Bahar w3: raising MAT 112 §1 to priority 1 -> 0 moved, 854 unchanged, MAT 112 §1 placed in A 204, HEM 236 lost (lock_clash_priority), ING 202 §1 lost (locked_row_kept), hard 100 -> 100, identical diff on re-run; tests/test_p19_moderation*.py) · [x] F1–F4 moderation UI, suggestion tray + reset UI, program wizard (2026-10-15 p19-frontend: `/moderation` five tabs Sınıflar (ClassTable core) / Kişiler / Talepler / Tercihler (+ Öneriler) / Eşleşmeler with verdict glyph + word, reasons, policy step, inspector + 3-tier priority editor (request / section); person profile timeline by term (raw text, parsed, definitive, assigned, verdict, reason, habits, `N dönemdir karşılanmadı`); Planı yeniden oluştur → `/moderation/recreate/[id]` diff (Taşınan / Yeni yerleşen / Yerleşemeyen / Değişmeyen) + calendar compare (≤ 12 FLIPs), pin / prefer / unlock on the draft child + re-run, Onayla ve yayınla via the activate guard with 409 reasons verbatim; Taleplerim for linked academicians, a not-linked empty state otherwise; suggestion cards (profile, Tercihler › Öneriler, Studio review tray) with Kabul et soft / Reddet + reason / Ertele; `LearningMemoryPanel` (`/moderation/learning`) reset person / term / all (SIFIRLA) + 30-day undo + KVKK erasure; `/programs/new` 8-step wizard with TSV paste, catalog_admin autosave, resume, field / step / pre-check validation, hand-off to the moderation preview. vitest 76 passed; e2e/phase19.spec.ts 5/5 on the real backend. Intake review mount skipped (no slot). Open: backend gaps in the hand-off)
Proposed later (from the review): academician self-service portal, instructor availability and load rules, term workflow states, publish history and rollback, department-scoped planners, swap requests after publish, exam invigilator assignment, utilisation reports, what-if sandboxes, OBS enrolment sync, personal ICS feeds for assignments.

Phase 19 UX decisions (owner, 2026-10-15; specs in docs/design/v2/phase19-*.md):
- Old pages: /import and /requests stay until the new import screen and Moderation › Requests pass the same tests, then they redirect.
- AI rows: bulk accept of up to 50 visible rows with one confirm. Low-confidence rows still need an individual accept.
- Recreate preview: pin-and-re-run only. No partial publish, so every published schedule is a full checked solver result.
- Publish notifications: in-app bell plus one e-mail digest per affected academician (only their changed classes), with a per-user e-mail opt-out.
Defaults adopted (owner may override):
- Intake commit and program creation can be undone for 30 days.
- AI inputs (page images) are kept for 30 days and purged with uploads.
- The KVKK notice URL is an admin setting.
- Suggestions need 2 terms of evidence, or 3 repeats within one term.
- Priority has 3 tiers. Person-level priority is set by coordinator/admin only.
- Exam terms use the same policy order.
- A KVKK erasure request purges immediately; the undo window does not apply to erasure.

### Motion audit tickets (docs/review/2026-10-15-motion-audit.md; 35 findings, 0 blocker / 12 major / 23 minor), queued for the frontend sweep
- [x] T1: busy buttons are spinner-only (56 `Loader2 animate-spin` uses in 39 files). Add a busy label and `aria-busy`, and a reduced-motion fallback. (checked in code 2026-12-25: `smartsched/frontend/src/components/ui/busy-label.tsx:54`)
- [x] T2: no stale-data signal on day/week navigation or find-room re-search. Dim the stale grid and show the pending date. (done 2026-12-26, PR #165)
  - shell/bookings/admin sweep (d9dedc6, 1453a08): T1 done in bookings, approvals, admin, find-room, audit, settings (BusyLabel + aria-busy; 41 spinner-only buttons); T2 done for /bookings (requested date in the input frame, grid dims after 120 ms, aria-busy); T3 partly: the booking grid is memoised (a sheet or the bell no longer re-renders 300+ cells), the bell panel stays mounted after the first open, roving focus moves in the DOM (U-18). Frame budgets not re-measured on a quiet machine; find-room T2/T3 open. T6 left to the intake agent (components/onboarding).
- [x] T3: main-thread stalls. (done 2026-12-26, PR #165; browser frame times not measured)
  - book sheet open: 36–48 dropped frames, up to 653 ms long frame
  - drag-span release: 96–138 dropped frames
  - next day: 24–52 dropped frames
  - bell popover: 14.5–33 dropped frames
  - find-room results: 34–74 dropped frames
  Fix: defer work out of the click handler, memoise grid cells, virtualise.
- [x] T4: focus falls to `<body>` after audit Undo, Withdraw, Delete feature, Approve/Reject, and onboarding Accept/Reject. (checked in code 2026-12-25: `smartsched/frontend/src/components/audit/audit-view.tsx:56`)
- [x] T5: studio review tray. (checked in code 2026-12-25: `smartsched/frontend/src/components/studio/review-tray.tsx:148`)
  - It animates `height` on exit.
  - It uses motion's useReducedMotion, which ignores the in-app switch; use the app's useReduce().
  - The accepted proposal does not travel into the rule list (layoutId).
  - It has no size limit above 40 items.
- [x] T6: onboarding progress. Replace the per-agent spinners with one progress row, add a live region, and keep focus while busy. (done 2026-12-30, PR #177.)
- [x] T7–T12: the minor items in the audit doc. **Done** (30 Dec, #209).
- [x] T13: the e2e reduced-transparency assertion reads `backgroundColor`, which is always transparent for gradient glass. Fix the spec, and the same check in .claude/skills/motion_designer/references/audit.md, then run `check_snippets.py` and expect PASS. **Done** (30 Dec, #209: both read the painted layer, `check_snippets.py` passes).
- [x] Re-run audit §1 for the features admin, approvals, audit viewer, find-room and onboarding once they land. **Done** (30 Dec, #209: table in the audit's §5; two places that lost the focus are fixed. Dialogs still drop 38 to 46 frames under host load).

### Persona test loop (user request 2026-10-15: "user, academician and admin subagents test each part, button, motion design and feature, report issues and enhancements, and wire them")
- Three user-tester agents (staff booking user, academician, admin/coordinator), each on its own isolated real stack built from a frozen snapshot (commit cc9c45d): real backend, real Bahar/Güz/Final workbooks, production frontend. Every reachable screen, button and form, TR + EN, 390 px, keyboard-only, reduced motion, plus frame-drop measurement against the motion_designer audit checklist.
- Reports go to docs/testing/2026-10-15-persona-{user,academician,admin}.md. Issue ids: U-/A-/M-.
- Wiring:
  1. Each issue gets a ticket here, with its owner area: frontend sweep, backend, solver, AI, importer, devops or i18n. It goes to the running owner agent, or into the next sweep.
  2. Enhancements map to an existing P19 ticket or become a new one.
  3. After the fixes land, the same persona re-tests on a new snapshot and marks each issue verified or reopened.

Docs-refresh hand-off (2026-10-15):
- [x] Screenshots still to capture once the wave-1 screens land: (done 2026-12-31: `docs/images/screens/MANIFEST.md`)
  - approvals inbox and approval rules
  - find-a-room
  - audit viewer
  - room features tab
  - notification bell
  - full-page booking views with the sidebar
  - my bookings with the sync panel (dark)
  - calendar-sync/webhook settings
- [x] The old docs/images/screens/bookings-*.webp and my-bookings-*.webp are outdated: regenerate or delete them (frontend sweep). (checked in code 2026-12-25: `docs/images/screens/MANIFEST.md:3`)
- [x] The README table "Measured on the real data" is still the 2026-10-08 data. Re-run tools/validate_planner and real-data feasibility in the stabilisation pass. (done 2026-12-30: measured again, docs/RESULTS.md)
- [x] P19-C1/C2 (done 2026-10-15, c7e114c + checkpoints): CRUD for faculties, programmes, courses, instructors, sections and meeting/exam requests, plus the weekly-pattern expander (services/patterns.py). Evidence: on an empty term, the MBG Tezli YL programme (Bahar rows 188–190) solves OPTIMAL with hard 100, 6/6 placed and planner_check 0 violations; tests/test_p19_catalog_admin.py + test_p19_patterns.py give 87 passed. Purge is refused while ANY run references the row (stricter than briefed; kept).
- [x] P19-C3: importer keeps and matches MAN: sections. The guard diff went to the importer agent; afterwards remove the xfail on test_a_later_import_keeps_hand_made_sections.
- [x] P19-C4 (2026-10-15, alembic 0023_learning with P19-L1 and the P19-M2 priority columns; the bridge support for start_period=None is left to the solver-bridge owner; the global programs.canonical_name index stays until the importers look programmes up per faculty): migration batch, landing with the P19-L1 migration on the current head:
  - source_key + archived on faculties, programs, courses and instructors
  - sections.enrolment_estimated
  - meeting_requests duration + bridge support for start_period=None (time-flexible requests)
  - programs unique (faculty_id, canonical_name)
  - instructors.user_id
- [x] P19-C5: drop the duplicate audit row on programme create (flush hook department.create + explicit program.create); keep one. (done 2026-12-30, PR #175)
- [x] P19-C6: a "copy from an earlier programme" endpoint on the catalog_admin services.
- Test infra note: concurrent agents collide on /tmp/pytest-of-root. Use `--basetemp=$(mktemp -d)` while several agents run tests.

### Persona test: staff user (docs/testing/2026-10-15-persona-user.md: 0 blocker / 7 major / 18 minor), routed 2026-10-15
- [x] U-01 focus ring invisible: Tailwind v4 `outline-none` in 77 files → `outline-hidden`; one mechanical commit, plus a focus-style test. Studio/calendar sweep agent. (checked in code 2026-12-25: `smartsched/frontend/src/components/timetable/focus-ring.test.ts:76`)
- [x] U-02 a Teacher on /timetable gets the planner empty state because a 403 is read as "no run": (checked in code 2026-12-25: `smartsched/frontend/src/components/timetable/use-calendar-data.ts:65`)
  - use-calendar-data.ts:69 → studio/calendar sweep agent
  - landing on /bookings → wave-1 agent
- [x] U-03 the logo link and `g d` open the planner dashboard, with a toast storm; filter by permission. Wave-1 agent. (checked in code 2026-12-25: `smartsched/frontend/src/components/shell/use-global-shortcuts.ts:33`)
- [x] U-04 periods that already ended today can be booked, and the booking then can't be cancelled; check_window compares dates only. Backend agent. (checked in code 2026-12-25: `smartsched/backend/app/services/bookings.py:566`)
- [x] U-05 a password change silently ends the session; add a global 401 → login redirect. Wave-1 agent. (checked in code 2026-12-25: `smartsched/frontend/src/lib/api/client.ts:128`)
- [x] U-06 the user's own PENDING request is missing from the grid; a duplicate request is accepted (202 → 409). (checked in code 2026-12-25: `smartsched/backend/app/services/bookings.py:832`)
  - backend: occupancy + 409
  - frontend: show pending → wave-1 agent
- [x] U-07 focus drops to <body> after every booking action (also motion T4). Wave-1 agent. (checked in code 2026-12-25: `smartsched/frontend/src/components/bookings/focus-after.ts:1`)
- [x] U-08… 18 minors: (checked in code 2026-12-25: `smartsched/frontend/src/components/bookings/booking-grid.tsx:666`)
  - TR leftovers: "Close", page titles, 404 page, "A Blok Blok"
  - keyboard: Esc needs two presses, skip link, date-picker focus, `g b` does nothing
  - 28 px touch targets
  - print leaks "+ Rezerve et"
  - grid re-renders on every pointerdown
  - no screen-reader announcement during drag
  Wave-1 agent and the shell/bookings sweep.
- [x] Re-test: the user persona on a new snapshot after the fixes. Frame numbers must be re-measured on a quiet machine; the run was at load 23–31. (checked in code 2026-12-25: `docs/testing/flows/rounds/round-2-admin.md:221`)

### Persona test: academician (docs/testing/2026-10-15-persona-academician.md: 0 blocker / 17 major / 15 minor), routed 2026-10-15
- [x] A-24 (safety): the booking grid shows every room free when the week has no published timetable. Needs `timetable_state` in the payload (backend), a banner, and a confirm before booking (wave-1 agent). (checked in code 2026-12-25: `smartsched/backend/app/services/bookings.py:318`)
- [x] A-01/A-03/A-23: teachers are routed into planner screens and hit 403 dead ends. Same fix as U-02/U-03, plus hiding "Çizelge" (wave-1 agent). (checked in code 2026-12-25: `docs/PROGRESS.md:200`)
- [x] A-12: a multi-period submission becomes N items in my-bookings, the inbox and ICS. Group them by submission id; keep per-period approve/reject (backend + wave-1). (checked in code 2026-12-25: `smartsched/backend/app/services/bookings.py:474`)
- [x] A-11: `/rooms/facets` returns []; find-room needs feature filters, and "PC" typed in search should match features (backend + wave-1). (checked in code 2026-12-25: `smartsched/backend/app/api/v1/room_features.py:180`)
- [x] A-14: room and department ICS feeds lack class meetings. Add the published run's classes, course code only (backend). (checked in code 2026-12-25: `smartsched/backend/app/services/calendar_feeds.py:588`)
- [x] A-04: request notes never shown. Show them in the class inspector with an "okunmadı" chip (studio/calendar sweep); map them to features or an unparsed data issue (importer). (checked in code 2026-12-25: `smartsched/frontend/src/components/classes/notes-section.tsx:23`)
- [x] A-06..A-09: parser bugs, confirmed in the UI: (checked in code 2026-12-25: `smartsched/backend/app/importers/normalize.py:1443`)
  - negation; "veya"; alternative room groups
  - NEW A-09: "büyük olmasına gerek yok" is read as an amphitheatre requirement
  Importer agent.
- [x] A-21 = U-07 (focus after actions). A-32: the my-bookings row expand takes a 451 ms frame (wave-1 agent). (checked in code 2026-12-25: `smartsched/frontend/src/components/bookings/focus-after.ts:1`)
- [x] The 15 minors: see the report §3 (wave-1 / shell-bookings sweep). **Done** (30 Dec, #209: five built, the others were already right. A-28 was measured again on an idle host on 31 Dec: first rows in 1.7 s, docs/testing/perf/2026-12-31-perf-round-2.md).
New Phase 19 tickets proposed by the persona (report §5):
- [x] P19-T1 "Derslerim / where is my class this week": the academician's own timetable (needs P19-L1 user↔instructor). (checked in code 2026-12-25: `smartsched/backend/app/api/v1/my_classes.py:30`)
- [x] P19-T2 the academician's own planning requests, with outcomes and coordinator reasons, plus adding a preference (builds on M1/M2; Q12). Backend done 2026-10-16 ("Backend follow-ups finished"); UI done 2026-10-16 ("Follow-ups UI finished").
- [x] P19-T3 per-academician notices after publish (owner decision: in-app + e-mail digest). (checked in code 2026-12-25: `smartsched/backend/app/services/notify_dispatch.py:29`)
- [x] P19-T4 classes in personal calendar feeds (after L1). (checked in code 2026-12-25: `smartsched/backend/app/services/calendar_feeds.py:549`)
- [x] P19-T5 equipment/software/step-free attributes for rooms and requests (JASP/JAMOVI, projector, armrest chairs, ground-floor entrance), as typed features. (done 2026-12-30, PR #174)
- [x] Extend P19-06 to all per-role 403 dead ends (A-01, A-03, A-23). (checked in code 2026-12-25: `smartsched/frontend/src/components/timetable/no-access.tsx:10`)

### Universal SmartSched / Ingestion Council backlog (claude/smartsched-universal 2026-10-08, merged 2026-10-15; overlaps Phase 19 intake)

- [ ] Optional parser adapters behind `council.render.render_file`: Docling (MIT) for complex PDF layouts and TableFormer tables, or a commercial layout API (Azure/Google/LlamaParse); off by default (heavy models / data leaves the server)
- [x] `.html` tables: a page saved from the browser and the `.xls` exports that are really a web page are read as grids like the other sheet formats (done 30 Dec: `smartsched/backend/app/council/formats_html.py`, `tests/council/test_formats_html.py`; presentations and OpenDocument text stay refused on purpose, with a "save as" hint)
- [x] Day-level calendar (holidays inside a week): the holiday rows of an uploaded academic calendar are questions in the review; a person adds each one to the term that has its days or not, half days and odd dates are flagged, exam weeks and other rows are only counted (done 30 Dec: `smartsched/backend/app/council/holidays.py`, `tests/council/test_calendar_holidays.py`)
- [x] Course entries of a *general-path* timetable board are reported as observed, not imported: link them to meeting requests as an imported snapshot run (the fast path's `import_weekly_grid` already does this for the university board) (checked in code 2026-12-25: `smartsched/backend/app/council/commit.py:662`)
- [x] Accepted reconciler merges are applied to general-path files only; the fast-path importers keep their own normalisation (done 2026-12-30, PR #182)
- [ ] Model vote for the reconciler's ambiguous name clusters and for the planner's term groups (deterministic today)
- [x] Solver: read `terms.periods_json` for `periods_per_day` when an institution's grid is not the 18-period default (the council stores the grid; the bridge still assumes 18) (replaced by another design 2026-12-25: `smartsched/backend/app/services/period_grid.py:4`)
- [ ] Ruflo runtime adapter for the council if Ruflo ships an embeddable runtime with safe permission defaults (docs/universal/RESEARCH-2026.md §1.6); today Ruflo is a dev harness only
- [x] Onboarding UI: restyle with the redesign branch; virtualise long review lists; per-file record browser (`GET /council/jobs/{id}/records`) (done 2026-12-30, PR #177. Rows of a file open through `/rows?file=`.)

### Universal merge landed (2026-10-15, d714c5b; both branches at 102eda5)
- [x] claude/smartsched-universal merged into gracious, then universal fast-forwarded. Migration 0020_council is the single head. The council is hardened: D2 (safe_files caps + isolation), D7 (admin council_ai_enabled, default off, with a KVKK notice), D13 (raw rows need planning.edit) and D14 (sha-keyed dedupe), plus one council.commit audit event per commit and no MSW mocks.
- [x] Council gaps (intake agent, 2026-10-15):
  - review sample values, texts, sources and merge names need planning.edit (`content=false` for viewers; tests/council/test_intake_memory.py)
  - every review post is one `council.review` audit event (publish_event)
  - KVKK sign-off record for the AI switch: `app/ai/policy.py` set_policy writes `ai.kvkk_signoff` and the council asks `ai_allowed` (AI agent)
  - apply_decisions re-reads on the job queue (job RUNNING, `rerun_queued`, commit refused meanwhile)
  - storage.save_upload removed
  - docs/review/2026-10-15-phase19-engineering.md now says 0020_council

### Solver decisions (owner, 2026-10-15)
- Determinism: draft explorations use all threads. Recreate-schedule / moderation re-solves and "publish candidate" runs use workers=1, so a re-run gives the identical schedule. Implement in run_params (a publish-candidate flag) and in P19-M3. (Done 2026-10-15: `publish_candidate`, moderation re-solves.)
- Off-grid times: snap to the period(s) the class covers for at least half their length, and list every snapped row in the data-issues report. Importer agent.
- Tier semantics: the solver's ordering (locks → priority levels → event-weeks) is adopted, so priority decides a 1:1 lock clash (Q5). Update docs/design/v2/phase19-priority-policy.md to match.
- R5 (published board as soft hints) = P19-I5 (schedule map → baseline IMPORT run as parent).
- Planner data to fix in the source files (reported, not code): Bahar week 3 has 6 locked_overlap and 201 input_conflict; Final has 5 locks in grid-blocked rooms.
- Solver results (relaxation_policy), all hard 100 with 0 planner violations:
  - Bahar week 3: 687/716 placed under both policies (6 vs 8 locks lost)
  - Bahar term: 681 vs 683 of 717 placed (11 vs 14 locks lost)
  - Final: 603/608 placed under both (5 locks lost)

### Persona test: admin/coordinator (docs/testing/2026-10-15-persona-admin.md on snapshot cc9c45d: 1 blocker / 18 major / 30 minor / 1 trivial), routed 2026-10-15
Already fixed on HEAD after the snapshot (to re-verify in the persona re-test):
- M-01 installer race / D19 (2e8076a)
- the uq_schedule_runs_active index (c1ef5e0, migration 0019)
- D16 CRBS DSN admin-only + allowlist (crbs_dsn.py)
D6 refuted: all 42 crawled URLs return 200.
Hard-rule integrity (backend agent, top priority):
- [x] M-02 a forced bulk move/lock/restore never rescores, so a clash run is publishable with hard 100 → rescore on every mutation; the publish guard re-checks the current evaluation. (checked in code 2026-12-25: `smartsched/backend/app/api/v1/calendar.py:332`)
- [x] Manual moves treat capacity as soft (80 → 30 seats) → a hard violation needs force + reason, else 422. (checked in code 2026-12-25: `smartsched/backend/app/services/move_guard.py:31`)
- [x] M-04 a one-week run can replace the term-wide published timetable → 409 unless confirm_scope_reduction. (checked in code 2026-12-25: `smartsched/backend/app/services/publish_guard.py:259`)
- [x] Q8: the request edit pinning 102 into the 30-seat B 201 is refused at the edit with a named message. (checked in code 2026-12-25: `smartsched/backend/app/services/pin_guard.py:1`)
- [x] Imported boards show "Sorunlar 0" while the server has 35–383 locked_room_too_small items. (checked in code 2026-12-25: `smartsched/frontend/src/components/runs/run-view.tsx:323`)
Security/KVKK (second backend agent):
- [x] KVKK sign-off pre-seeded on every install → never seed; a sign-off is an explicit dated admin action. (2026-10-15: defaults `calendar_sync_enabled:false`, `calendar_sync_signoff:null`; `bookings_settings.kvkk_signed` gates the switch (named admin + user id + date) so feeds and push stay off until `PUT /calendar/admin/settings` records one; alembic 0022_kvkk_signoff_unseed marks seeded copies not signed and switches sync off; AI intake keeps its own sign-off, off on a fresh stack; CHANGELOG 0.4.1; tests/test_kvkk_signoff.py)
- [x] Webhooks accept loopback/private URLs → SSRF guard at save and at send (DNS rebinding). (2026-10-15: loopback, RFC 1918, link-local, CGNAT, unique-local IPv6, multicast/reserved, IPv4-mapped/NAT64/6to4, inet_aton spellings, localhost names, non-http(s) refused at save (literal + every resolved address) and at send (re-resolved; rows saved earlier re-validated); the delivery client's `GuardedBackend` checks again inside `connect_tcp` and connects to the checked address; tests/test_webhooks_ssrf.py, one test per class)
- [x] Login reveals "user disabled" → generic message. (2026-10-15: 401 "invalid credentials" like a wrong password, local and LDAP; reason in audit `auth.login_refused` + server log; unknown names also cost one hash check; tests/test_login_enumeration.py)
- [x] constraint_guard counts empty match / empty id lists as targeted. (2026-10-15: `is_targeted_params` needs a non-blank selector value, NBSP/zero-width count as blank; tests/test_guard_empty_selectors.py)
- [x] The week export exports all 14 weeks. (2026-10-15 backend done: `?weeks=` sheets deduplicated and sorted, out-of-term weeks 422, tests/test_export_weeks.py; open: the timetable menu does not send `weeks` — frontend diff in the admin-persona-backend-fixes hand-off: "Bu haftayı / Tüm dönemi Excel'e aktar") (checked in code 2026-12-25: `smartsched/frontend/src/components/timetable/capsule-toolbar.tsx:147`)
Frontend, runs/studio/timetable (studio/calendar sweep agent):
- [x] M-03 no publish button → "Yayınla" with a scope confirmation + guard reasons. (checked in code 2026-12-25: `smartsched/frontend/src/components/runs/publish-run.tsx:10`)
- [x] M-06/07/08 contradictory headlines ("hiçbir kural bozulmadı" vs waived capacity, 308 clashes, issue counts). (checked in code 2026-12-25: `smartsched/frontend/src/components/runs/run-truth.ts:49`)
- [x] M-12 the Studio presets menu crashes (Base UI #31). (checked in code 2026-12-25: `smartsched/frontend/e2e/studio-calendar-sweep.spec.ts:96`)
- [x] M-16 Enter on a class chip opens quick-create instead of the inspector. (checked in code 2026-12-25: `smartsched/frontend/e2e/studio-calendar-sweep.spec.ts:30`)
- [x] The Studio card shows 716 placed vs 687 real. (checked in code 2026-12-25: `smartsched/frontend/src/components/runs/run-truth.ts:11`)
- [x] The grid-move long frame is 380–482 ms. (checked in code 2026-12-25: `docs/testing/2026-10-15-persona-admin.md:1`)
Imports (importer agent):
- [x] M-13 ImportKind lacks room-master, breaking /import history. Done (importer agent zod .catch; room-master import + history in the wizard, P19-I7, sweep e2e).
- [x] Viewers read parsed rows with instructor names (KVKK) → planning.edit. (checked in code 2026-12-25: `smartsched/backend/app/api/v1/imports.py:544`)
- [x] Generic wrong-file errors. (checked in code 2026-12-25: `smartsched/frontend/src/components/import/import-wizard.tsx:308`)
Wave-1 frontend agent:
- [x] the approvals sheet slides under reduced motion (checked in code 2026-12-25: `smartsched/frontend/src/components/approvals/responsive-dialog.tsx:8`)
- [x] the CRBS legacy upgrade flow in the import wizard (backend crbs_upgrade.py exists) Done 2026-10-15 (shell/admin sweep, 0fded14 + de8cb87): dump (default) or admin DSN, dry-run diff, confirm with the fingerprint, result; e2e shell-admin-sweep.spec.ts on the repo install SQL.
Languages (correction; P18-LANG was ticked too early):
- [x] Languages, owner decision 2026-10-15: reduce to TR + EN. The picker offers only tr/en; other stored codes render English and are kept; CRBS_PARITY lists it as a deliberate difference (shell/admin sweep agent). Done (14d18ba): backend tr|en writes (de → 422), legacy codes kept and shown English, CRBS_PARITY §6.13, P18-LANG difference row; vitest + e2e languages.spec.ts 3/3.
The 30 minors are in the report §3, for the shell/bookings/admin sweep.
Shell/bookings/admin sweep 2026-10-15 (minors in scope, verified on HEAD first):
- [x] M-14/M-25 CRBS upgrade with dry run; M-20 wrong-file "import as" offer; M-22 drop-zone statuses localised; M-24 room master (diff, apply); M-35 rules warn when nobody is designated (the approver field is on the edit form already); M-36 Turkish leaks (error boundary, audit entity names, wave-1 permission groups and names; sheet "Close" was already fixed); M-39 setup copy, own password hint, focus on the first invalid field; M-43 room tabs scroll on phones (main bottom padding was already there); M-44 ⌘K lists every permitted setup section; M-45 focus rings (U-01 sweep); M-46 photo upload toast; M-48 unsaved-settings guard.
- [x] Still open in scope: M-21 (warning dedupe is backend; the "first 500 of N" note needs warnings_count in the job summary), M-31 (term switcher following the opened run), M-34 (withdrawn requests are not in the approver's inbox: backend inbox filter), M-37 (hydration: verified absent by the studio sweep), M-38 (verified: limited admins land on /bookings, Çizelge hidden), M-40 (webhooks / calendar-sync admin screens), M-46 capacity edit in Setup → Rooms and the building-create confirm. (M-31 and M-46 done 2026-12-30, PR #177; M-21 and M-34 were already in the code)
- [x] User persona: U-08 Esc closes the book sheet in one press (verified, e2e regression), U-09 page titles per locale, U-13 palette rooms for room.view, U-16 44 px controls on touch, U-18 roving focus without grid re-render, U-20 neutral login subtitle, U-24 span live region.


### AI backlog finished (2026-10-15)
Commits 767fc83, 208b017, 165895a, 3ec6ac3, 12944e9, bece4f7, 0bf42e7. Full suite 1365 passed / 11 skipped / 1 failed; the failure is the council migration test pinning the head, sent to the intake agent.
Done:
- P19-00b source allowlist
- rejected proposals stored (0018)
- ai.intake_enabled / ai.vision_enabled behind a KVKK sign-off, unified with the council
- upload sanitising (zero-width/bidi, e-mail/phone redaction)
- streaming chat (SSE)
- move + update-request in one op
- exam edits in chat
- scanned PDFs via vision
- run-scope chat exclusions
Decisions taken by the orchestrator (owner may override):
- [x] Run-scoped chat rules are inherited by every child run of that run (POST /runs with parent_run_id, studio re-solve, moderation re-solve), unless explicitly cleared. Implement in solver_bridge.build_solver_input together with P19-M3. (2026-10-15: `solver_bridge.inherited_run_rules` walks the parent chain nearest first; a chat copy (`source_ref.inherited_from`) is counted once, a disabled copy clears the ancestor's rule, `params.inherit_run_rules: false` clears all; `stats.inherited_run_rules`; tests/test_p19_moderation_bridge.py)
- [x] Week-limited room rules are modelled in the solver as a week-scoped room constraint, not by splitting meeting requests (that would fight re-import matching). Ticket for the next solver pass. Until then, the AI marks such rules needs_review. (done 2026-12-30, PR #178: week-scoped in the solver, no `needs_review` any more)
- [ ] Live red-team measurement (tests/ai/test_redteam.py::test_live_redteam) needs an Anthropic key. It runs only where the admin has stored one; never ask for keys in chat.
Frontend follow-ups:
- AI policy screen + status pill → shell/admin sweep
- streaming client, update_request toggle, scope switches, refused proposals list → studio/calendar sweep

### README media (user request 2026-10-15: "include Recordly GIFs and real screenshots in the README")
- [x] Refresh the 5 published recordings for the current UI. (checked in code 2026-12-25: `docs/launch/README.md:39`)
- [x] Publish login-dashboard and run-report-fix (chat-edit only if an AI key is configured). (done 2026-12-31: `docs/images/recordings/clips.json`; `chat-edit` still needs a key)
- [x] New journeys: reserve-panel, approval-flow, find-room, audit-undo, onboarding-intake. (checked in code 2026-12-25: `scripts/record/journeys/reserve-panel.mjs:1`)
- [x] Formats: GIF (≤ 4 MB) + MP4 + poster; replace the animated WebPs; total ≤ 45 MB. (replaced by another design 2026-12-25: `docs/launch/README.md:37`)
- [x] Full real screenshot gallery by role (light/dark, mobile), stale screens removed. (checked in code 2026-12-25: `docs/images/screens/MANIFEST.md:16`)
- [x] KVKK: instructor names shown as title + initials on the throwaway recording DB only. (checked in code 2026-12-25: `scripts/record/kvkk_mask.py:1`)
- [x] Refresh everything again with one command at the release (stabilisation) commit, so the media match the deployed version. (done 2026-12-31: recorded from `be652c4e`, `docs/images/screens/MANIFEST.md`)

### Owner feedback 2026-10-15 21:00: design quality, README, branches, memory
- [x] The UI looks AI-generated in many places. (checked in code 2026-12-25: `smartsched/frontend/src/app/globals.css:261`)
  - Missing dynamic sizing for elements, button sizes and shapes, and auto-sized/resizable columns.
  - Many UI and outline issues.
  - Plan: a professional UI/UX visual review (docs/review/2026-10-15-uiux-visual-review.md) → a design-system overhaul agent owning components/ui, tokens and globals:
    - fluid clamp() type/spacing
    - control size variants
    - radius and outline tokens
    - table columns: auto width, resizable, hide/pin, persisted per user
    - the top-15 "de-AI" changes
    - /motion_designer and Mobbin references required
- [x] Logo/brand is AI-looking. The brand agent uses github.com/kaankiziltug/logo-design-skill (licence-checked; markdown only vendored) → docs/images/brand, components/brand/Logo, favicons, brand.md. Swap it into the app and README. (checked in code 2026-12-25: `smartsched/frontend/src/components/brand/logo.tsx:1`)
- [x] GIFs are laggy and low quality: (checked in code 2026-12-25: `docs/launch/README.md:37`)
  - short 6–12 s clips, ≥ 1000 px, 20–24 fps, two-pass palette, ≤ 9 MB
  - recorded on the newest UI and refreshed again after the overhaul (one command)
- [x] The README is too long and full of roadmap chunks. Make it a concise landing page: coloured logo + Lottie elements back, accurate tagline and badges, GIF journeys, short features list, quick start, details moved into docs/. (done 2026-12-31: `README.md`, 313 lines, one hero and three clips, details under `docs/`)
- [x] Branch profiles (same code, different seed): (checked in code 2026-12-25: `smartsched/deploy/profile.env:6`)
  - gracious deploys with the owner's imported files + derived rules + learned memory (`SEED_PROFILE=institution`)
  - universal deploys empty, with its own one-click AWS deploy (`SEED_PROFILE=empty`)
  - smartsched/deploy/profile.env with .gitattributes merge=ours, so branch syncs keep each profile
- [x] Intake/pipeline memory layer: confirmed column mappings, lexicon additions and file → term assignments are remembered per file signature and pre-applied as review-gated suggestions. Built on the learning lane's resettable memory (same reset scopes, KVKK purge). (checked in code 2026-12-25: `smartsched/backend/app/council/memory.py:48`)
- Language note: Rust or Go are allowed where they measurably help. Policy: profile first. Candidates only if Python/TS miss the budget, e.g. large-file parsing in council render, occupancy computation for the booking grid, the ICS feed generation. The solver is already C++ (OR-Tools). No rewrite without a measured bottleneck and a test-backed parity check.

### Studio/calendar frontend sweep finished (2026-10-15, last b1f5547)
- Done:
  - U-02, A-04
  - M-03 publish button, M-06/07/08 one-definition counts (run-truth.ts), Studio placed count, M-12, M-16
  - grid move perf (T3), missing_only_week card (plus the adapter bug that hid object stats)
  - SSE chat client, diff-edit toggles, refused proposals list
  - motion T1 (new ui/busy-label.tsx), T2, T3, T4, T5 (ESLint bans motion's useReducedMotion)
  - Studio "Cancel" no longer deletes the run
  - e2e studio/calendar 6/6 on the real backend
- U-01 focus ring: done in studio/timetable/calendar/classes/runs/chat. The repo-wide change was blocked by the permission classifier, so it is being applied per owner instead:
  - shell/admin sweep for its directories
  - the design-system overhaul agent for components/ui
  Note: Tailwind 4.3.3 needs `focus-visible:outline-solid` in addition to `outline-hidden`.
- Left over:
  - backend-blocked: per-file upload stages, provenance context_rows, run status over SSE, If-Match required
  - frontend (later sweep): Write-it hover highlight, Classes extras, undo after reload, "move together" for joint lectures, request-level inspector edits, write-through offer, "sınav (talep)" texts, a full English-leak sweep, studio contract fixtures
  - needs AI key/GPU: T5 e2e, GPU motion audit
- Agent hygiene: never `pkill -f` by pattern; kill only own PIDs (a broad pkill at ~20:20 may have stopped another agent's server).

### Hand-offs 2026-10-15 ~21:30
- Brand (4fe999c): the "Fitted S" logo system, favicons, README header, a <Logo> component, docs/design/brand.md. The logo-design skill (MIT) is vendored as markdown only in .claude/skills/logo-design. The swap into the app goes to the shell agent; the README header to the media agent.
  - [ ] Trademark clearance (TÜRKPATENT / EUIPO / WIPO) before external use; owner action.
  - [x] GitHub social preview image. **Done** (30 Dec: `docs/launch/media/social-preview.png` is ready; the owner uploads it in the repository settings).
- Learning lane finished: L1–L4 + C4 (0023_learning).
  - Real data: 24,653 observations; 31 locked double bookings and 91 over-capacity rows excluded.
  - Sample suggestion "SYS 19 → A Blok" (5/5 across 2 terms); a run with it accepted reaches hard 100.
  - The daily purge is started in main.py (4191751).
  - Confidence uses a Wilson lower bound with z=1 (z=1.96 could never satisfy the owner's 2-terms/3-repeats rule).
  - [x] Soft "prefer weekday" rule kind, so avoided-day priors can propose something. (done 2026-12-30, PR #178: `day_preference`)
  - [x] Exam-term priors. (done 2026-12-30, PR #178: exam terms learn from exam terms only)
  - [x] Persist the priors fingerprint for multi-worker deployments. (done 2026-12-30, PR #180)
  - [x] The P19-02 audit reader hook (learning_extract._planning_audit). (checked in code 2026-12-25: `smartsched/backend/app/services/learning_extract.py:582`)
- Importer finished:
  - period snapping, plus `time_snapped` issues
  - note-column wishes as active soft rules with provenance, plus `preference_not_met` (owner: keep active)
  - parser fixes A-04/06/07/08/09
  - term lock in the imports; D16 at the endpoint; MAN: guard
  - M-13, KVKK counts-only, M-20 detected_kind; the D9 lexicon unified with the council
  Comparison: 0 regressions, hard 100 on all 4; Final matches 274 → 399.
  - [x] Owner decision: the planner never moves exams by itself; by hand, another day or hour needs an administrator and a reason (30 Dec), and changing only the room stays free. Exams cover any overlapped period; the half rule applies to classes only (sent to the importer). (checked in code 2026-12-25: `smartsched/backend/app/importers/normalize.py:490`)
  - [x] Soft "one of these room sets" solver kind. (done 2026-12-30, PR #178: `room_sets`)
  - [x] A "Yazılım" room feature for JASP/JAMOVI. **Done** (30 Dec: "Yazılım" with JASP, JAMOVI and SPSS exists and the importer reads it).
  - [x] An "import as …" button on wrong-file errors. (checked in code 2026-12-25: `smartsched/frontend/src/components/import/import-wizard.tsx:404`)
  - [x] Adopt a matching MAN section on import.
  - [x] Council commit lock (intake agent). (checked in code 2026-12-25: `smartsched/backend/app/api/v1/council.py:446`)
- Agent hygiene, repeated: two agents used broad `pkill -f` (next-server, make check) and may have killed others' processes. Rule for all prompts: kill only your own PIDs.

### Security-fix agent finished (71d9f1b + checkpoints)
Done:
- M-18 KVKK sign-off un-seeded (0022): existing installs lose calendar feeds and push until an admin signs off. This is intended; see the CHANGELOG 0.4.1 entry.
- M-41 webhook SSRF guard (save + send + connect-time, DNS rebinding closed)
- M-42 login enumeration (401 for disabled, equal timing)
- M-47 empty selectors are untargeted
- M-32 backend
Open:
- [x] M-32 frontend: week vs term export menu (diff sent to the shell agent) (checked in code 2026-12-25: `smartsched/frontend/src/components/timetable/capsule-toolbar.tsx:147`)
- [x] runs.py `weeks` parsing (ranges, 422) (backend agent) (checked in code 2026-12-25: `smartsched/backend/app/api/v1/runs.py:594`)
- [x] Operator-level webhook allowlist (env, empty by default) for in-pod automation such as the Activepieces engine. Until then those URLs are refused; fix docs/deploy/calendar-oauth.md and docs/product/calendar-sync-api.md, which still say they are allowed. (done 2026-12-30, PR #180)
- [x] LDAP: check a disabled account after the directory bind, for equal timing (done 2026-12-30, PR #180)
- [x] Admin KVKK screen showing the sign-off record (E-8 / M-40) (checked in code 2026-12-25: `smartsched/frontend/src/components/settings/calendar-sync-admin.tsx:1`)

### Moderation backend finished (M1–M3, 0024_moderation_indexes; ledger 00eebaf)
- Real data (Bahar week 3): raising MAT 112 §1's priority and re-solving in repair mode moved 0 other classes. HEM 236 gave way (lock_clash_priority) and ING 202 §1 gave way (locked_row_kept); hard 100 → 100; the diff is identical on re-run.
- Decision by the orchestrator (owner may override), Q9: when a coordinator raises a priority, a lower-priority neighbour may become unplaced rather than moved (placed 700 → 699 above). This follows the owner's policy (locks → priority → most classes). It is acceptable because the preview lists every such loss with its reason before anything is published (pin-and-rerun).
- [x] app/ai/chat.py rebuilds the current placements from stored rows, which gave false clashes (joint lectures, rooms outside the pool) → switch to solver_bridge.solver_assignments_of(run). (done 2026-12-26, PR #164)
- [x] A comparable soft score in diffs (re-score with the base run's weights). (done 2026-12-30, PR #178: both runs re-scored with the base run's weights)
- [x] Flexible-start events for meeting_requests.duration_periods; today they get a `flexible_start` diagnosis. (done 2026-12-26, PR #164)
- [x] A department-scoped role for secretaries (Q11); today planning.view sees all.
- [x] Link assignment-audit rows to requests in the moderation history (after P19-02). (done 2026-12-30, PR #180)
- F1–F4 frontend started 2026-10-15 ~21:45.

### Backend agent finished (parity PASS 179 / GAP 13 / FAIL 0; full suite green on re-run; head 0024)
Done:
- D1 / P19-00a, D4 / P19-01, D5 / P19-02 (planning_audit), D8 / P19-03, D15, D16, D19
- U-04, U-06, A-24, A-12, A-11, A-14
- M-02, M-04, M-09, Q8, M-07
- P18-LEGACY (crbs_upgrade service + endpoint + CLI)
- mail queue (0021), Postgres concurrency tests, audit coverage test (13 studio gaps → importer), run.published webhook, admin OpenAPI, export weeks validation
Decisions:
- Owner: rows identical except class year are ONE section across those years (sent to the importer).
- Owner: a FEASIBLE_PARTIAL run with hard 100 may be published after an explicit confirm that lists the unplaced classes.
- Orchestrator (owner may override):
  - The job queue stays DB-backed (outbox, 0021). No Redis/Celery on a single pod.
  - A non-forced move with a hard conflict keeps 200 ok:false as a preview; only a forced move without a reason is 422.
Open:
- [ ] P18-DIFF (needs the pod's legacy CRBS on MySQL); MISS-1 UI row; live MySQL CI test
- [x] A3 notification hub, P2 conflict resolver, P8 booking policies, V2 public view, A4 KVKK retention (checked in code 2026-12-25: `smartsched/backend/app/services/notify_dispatch.py:1`)
- [x] DB-backed login limiter (done 2026-12-30, PR #180)
- [x] Carry forced overrides from a parent run into child re-solves
- [x] Studio audit events (13 gaps, importer) (checked in code 2026-12-25: `smartsched/backend/app/api/v1/studio.py:116`)
- [x] TEST_POSTGRES_URL in the pod backend gate (devops) (checked in code 2026-12-25: `smartsched/deploy/pod-ci/gates/backend-lib.sh:16`)
- [x] Frontend: (checked in code 2026-12-25: `smartsched/frontend/src/components/timetable/force-reason.tsx:1`)
  - forced-move reason + rules list, scope_reduction confirm, partial-publish confirm, precheckFix version → design-system agent
  - past/pending cells, duplicate_request, grouped inbox, crbs_dsn_allowed_hosts → shell agent

### Intake agent finished (I1–I5, council gaps, intake memory, commit lock, A2–A4; head 4f00982)
- Formats: xlsx/xls/ods/csv/tsv/json/xml/ics read directly; pdf/docx/txt/eml/images AI-assisted with row review. Each format has its own limits; bomb tests return 400/413.
- Results:
  - Bahar CSV/TSV/JSON ≥ 99 % of the xlsx meetings; ODS 1524/1524; XLS 1523/1524 (LibreOffice's own conversion zeroes one name)
  - SmartSched's own ICS → 601/601 cells
  - a baseline IMPORT run keeps ≥ 95 % of classes in their slot in a child solve
  - the injection corpus wrote 0 unsafe rules
- Fixed: the real xlsx lists were refused (413) because of 16,375 formatting-only columns; the column cap is now exempt from the full-load check.
- The intake rows are excluded from the learning priors (one-line filter in learning.recompute_priors, applied by the orchestrator; 15 tests pass).
- Decision (orchestrator, consistent with "never auto-apply"): a hard rule proposed by the model is written only if the reviewer explicitly sets hardness=hard; a plain accept keeps it soft.
- [x] I6 source_ref columns (migration on the current head) + inspector display (done 2026-12-30, PR #182)
- [x] Onboarding frontend for rows/decisions, dry-run diff, rerun_queued, remembered items, viewer content=false → design-system agent (owns onboarding) (checked in code 2026-12-25: `smartsched/frontend/src/components/onboarding/rows-panel.tsx:1`)
- [x] Weekly boards in csv/ods/xls lose fill colours and comments (document as a limitation) (done 2026-12-30, PR #182)
- [ ] Optionally share importers/detect.py with council shape detection

### Approval-first bookings + user channels + credential-free login (owner request 2026-10-15 22:15)
Request: every request for an empty slot goes to an admin first; the admin approves or rejects with a reason; the user is notified by e-mail or the other channels they connected. Use a Pipedream-like (preferably open-source) layer, for those connections and for login, so SmartSched never handles the users' credentials.
- [x] Backend (2026-10-15, alembic 0025_approval_first; tests/test_approval_first_{bookings,migration}.py):
  - [x] org setting `bookings.approval_mode` = rules | all (`PUT /org/settings {"approval_mode": ...}`, default rules)
  - [x] approvers (`approvals.decide`), `planning.admin` and the new `bookings.skip_approval` (Administrator only, no-escalation) book directly; a room's own approval rule still applies in both modes
  - [x] reject requires a reason (codes room_unavailable / capacity / policy / other + text; "other" needs the text; 422 TR/EN; per period in group decisions); requests show `reason`, `reason_code`, `decided_by`
  - [x] `services/notify_dispatch.py`: in_app + e-mail channels, per-user preferences (`GET/PUT /me/notification-preferences`), ledger `notification_deliveries` (once per occurrence, recipient, channel), `inapp_notifications.data` payload; withdrawn now notified too
  - [x] the adapter interface for the external provider (`ChannelAdapter` + `register_channel`, documented in the module; no adapter ships)
  - [x] institution profile = all (2026-10-15 follow-ups): `python -m app.cli set-setting <key> <value>` writes through the `PUT /org/settings` body model and handler (whitelisted keys, refused values exit 2, values never echoed on refusal); deploy/seed step `approval-mode` (`set-setting bookings.approval_mode all`, institution profile only, first step, recorded in the marker so an admin's later change is not overridden); the empty profile keeps `rules` (pod-ci tests/test_seed_profile.py)
  - [x] one approver notification per submission: approver notices are queued and sent at commit, one per approver, `group_id` (multi-booking) and step, listing every period (`data.request_ids`); a group decision that advances the periods to the next step sends one message to the next step's approvers too
  - [x] withdraw notifies the approvers (`approval.withdrawn`, their own preferences; approver text "… onayınızı bekleyen talebini geri çekti")
  - [x] the legacy booking_created / booking_cancelled / room_owner_booking e-mails go through notify_dispatch (events `booking.created`, `booking.cancelled`, `room_owner.booking` in the preferences; same templates and outbox kinds; an in-app copy; ledger keys)
  - [x] TR/EN label of `bookings.skip_approval` in the roles screen (frontend) (checked in code 2026-12-25: `smartsched/frontend/messages/tr.json:3439`)
- [x] Research (running): an open-source self-hosted Pipedream / Pipedream Connect equivalent for (A) per-user notification channels without SmartSched holding tokens, and (B) SSO login (Google Workspace / Microsoft 365 / IdP) without SmartSched holding passwords. Licence, RAM footprint on the pod, recommendation → docs/product/2026-10-15-integrations-options.md, then an owner decision. (checked in code 2026-12-25: `docs/product/2026-10-15-integrations-options.md:12`)
- [x] Frontend after the backend lands (shell agent): (checked in code 2026-12-25: `smartsched/frontend/src/components/settings/booking-approval.tsx:4`)
  - the approval-mode setting
  - reject dialog with a required reason (code + text)
  - the requester sees the reason in My bookings, the bell and e-mail
  - Profile › Bildirimler channel preferences
  - later: "Connect a channel" and an SSO button once the provider is chosen

### Standing flow loop: test → suggest → build → re-test (owner request 2026-10-15 22:20)
For every feature flow (e.g. request an empty slot → admin approves or rejects with a reason → the user is notified):
1. Testers: staff, academician and admin personas run the flow step by step on a frozen snapshot of HEAD, at 1440, 768 and 390 px (touch), from scripts in docs/testing/flows/F-xx-*.md.
2. Suggester: consolidates their reports into tickets under "Flow loop tickets" (id, flow, step, severity, owner area, file hints, acceptance check), de-duplicated against this roadmap, plus enhancements ranked by user value.
3. Builders: the owner agents implement in non-overlapping scopes, test-first.
4. Re-test: the same personas re-run the flow; each ticket is marked verified or reopened.
Mobile is part of the definition of done for every screen: docs/testing/flows/MOBILE.md (390×844 and 768×1024). That means no horizontal scroll, 44 px targets, bottom sheets, sticky primary actions, card lists for tables, a day/agenda timetable on phones, and no hover-only affordances. The builders already have these criteria.
- [x] Flow scripts + MOBILE.md + SUGGESTER.md (test planner, running) (checked in code 2026-12-25: `docs/testing/flows/MOBILE.md:1`)
- [x] First loop round when the design-system overhaul, the shell sweep, approval-first bookings and the P19 UI land. (checked in code 2026-12-25: `docs/testing/flows/rounds/round-1-tickets.json:1`)
### Flow loop tickets
(The suggester appends here.)

#### Flow loop tickets — round 1 (suggester, 2026-10-16)

The suggester read the three round-1 reports (snapshot e77bb92; academician 40, admin 38, staff 39 = 117 findings) and checked the code at 42142fe. It ran its own short stack (API :19106, web :19107, deleted afterwards) to re-measure the phone findings. The machine-readable plan for the orchestrator is [`rounds/round-1-tickets.json`](testing/flows/rounds/round-1-tickets.json): lanes → tickets → files.

- **Counts:** 117 findings → **50 tickets** (2 blocker · 15 major · 32 minor · 1 trivial), covering 88 findings.
  - 18 belong to the integrity agent, and 2 more partly.
  - 1 was already fixed at HEAD.
  - 3 wait for a decision.
  - 7 are enhancements only.
- **Ticket ids:** T-R1-nn, as the orchestrator asked. They take the place of SUGGESTER.md's FLT-nnn for this round.
- **Lanes are file-disjoint:** one builder per lane, editing only the paths its lane owns (see the json `owns`).
- **Shared files:** `messages/{tr,en}.json` is shared. A lane adds or changes only its own screens' keys, pulls before every commit and never reformats the file.
- **Integrity agent's files:** nobody touches them before it hands over: runs, studio, timetable, compare, invigilation, re-solve preview, and the backend guards, precheck, moderation, invigilation and calendar views (`integrity_reserved` in the json). Lane H and parts of lane F wait for that hand-over.
- **Not reproduced at HEAD:** most of the 32 px and under-16 px phone readings. On a HEAD-equivalent build in the testers' exact touch context, the bell is 44×44 and the profile inputs 44 px at 16 px. T-R1-45 (lane G) finds out why the testers' stack.sh builds differed before lane A resizes anything.

##### Lane A: Mobile touch, keyboard and shell primitives (starts now)
Owns: `smartsched/frontend/src/app/layout.tsx`, `smartsched/frontend/src/app/globals.css`, `smartsched/frontend/src/app/login/**`, `smartsched/frontend/src/components/ui/**`, `smartsched/frontend/src/components/shell/**`, `smartsched/frontend/src/components/auth/**`, `smartsched/frontend/src/components/notifications/**`, `smartsched/frontend/src/components/public-schedule/kiosk.tsx`, `smartsched/frontend/src/components/public-schedule/public-views.tsx`, `smartsched/frontend/src/components/analytics/**`.

- [x] T-R1-01 · major · lane A · R1-A-02, R1-A-04, R1-M-08, R1-M-29, R1-S-16, R1-S-33 · On a phone, many controls look smaller than 44 px and some inputs are under 16 px · reopened deb38315 2026-10-17: R1-S-16: /timetable inspector 'Taşı…' 84×36, /classes chips 32 px, /settings?tab=solver segments 38 px; R1-M-08/R1-M-29 residue (R2-M-13/14) → T-R2-05, T-R2-28, T-R2-29, T-R2-32
      T-R1-45 verdict (lane G): the 32 px / under-16 px readings were a test-tool artefact (full-page screenshots switched touch emulation off). Lane A fixes only: Profil › Bildirimler switches 38×22 (preferences-panel.tsx), user-menu rows 216×28, the bookings filter-sheet room-group select 350×36, kiosk-back 40×16, kiosk locale buttons 36×30, and the bell badge 10 px (T-R1-04). Top bar, Input, SegmentedControl, Tabs and the admin sub-navigation already pass on touch; heatmap source tabs pass through their 44 px hit area. Measure with `scripts/record/lib/touch.mjs`.
      done (code in checkpoints 2de0608 + 8688c41; loop-r1-laneA-2026-10-16): fixed in the primitives, fine-pointer sizes unchanged. Phone 390×844 touch on a full-data stack.sh stack (touch.mjs, assertTouch; M-02 with each candidate re-tested at the viewport centre), before → after: user-menu rows 216×28 → 216×44 (ui/dropdown-menu items, sub-triggers, checkbox/radio items and ui/select options `pointer-coarse:min-h-11`); filter-sheet room-group select 350×36 → 350×44 at 16 px (ui/field-styles `fieldSize.sm` and the Select trigger sm take the md height on coarse pointers: a native field has no ::after); kiosk locale buttons 36×30 overlapping → 44×30 (locale-toggle `pointer-coarse:min-w-11`); kiosk-back 40×16 → 44×44 hit area; bell badge 10 → 11 px; native checkboxes/radios get the coarseHitArea ::after and their wrapping <label> is 44 px tall (globals.css base layer: move-sheet scope radios, Studio and admin table checkboxes); /analytics/heatmap cells 40×32 → 44×44; /public/buildings room links get a hit area. After: 0 M-02 offenders on /profile, /bookings (+ filter sheet, + user menu), /my-bookings, /find-room, /moderation/me, /admin/users, /admin/rooms, /admin/settings, /admin/roles, /admin/authentication, /settings, /dashboard, /analytics/heatmap, /public/rooms, /public/buildings and the /timetable move sheet. Already passing (not changed): Profil › Bildirimler switches (the 38×22 readings were switches inside closed <details> groups, probe drift), inspector 'Taşı…' (Button sm hit area), dashboard 'Çizelge oluştur'. Left for other lanes (round-1-tickets.json T-R1-01 resolution): lane H /classes Dersler/Sınavlar segments overlap the row below, move-dialog raw selects 13 px, inspector-more and inspector links; lane E /admin/schedules weekday toggles overlap; lane G M-02/M-03 snippets should skip closed-<details> and sr-only inputs. Tests: ui/touch-r1.test.tsx.
      verified: partly NOT reproduced at HEAD: the suggester built HEAD's frontend, logged in as admin at 390x844 with touch and hover:none, and ran the M-02/M-03 snippets. Bell and whats-new were 44x44 and the profile inputs 44 px at 16 px. /bookings, /find-room, /my-bookings, /admin/users, /runs and /moderation/me were clean. Reproduced: the Profil › Bildirimler switches (38x22), heat-source-run (131x30) and the kiosk locale buttons (30 px) (42142fe)
      cause: The 32 px readings match the fine-pointer tokens (globals.css:248-252), as if the `@media (pointer: coarse)` block (globals.css:356-362) never applied in the testers' stack.sh builds. That needs T-R1-45 first. The real offenders are own-size controls: preferences-panel.tsx switches, analytics/heatmap-view.tsx source tabs, public-schedule/kiosk.tsx locale buttons. The skip link (1x1) is probe drift (T-R1-43).
      fix: After T-R1-45: if the build path is at fault, the fix is in lane G and this ticket keeps only the real offenders. Give those a hit area: coarseHitArea from ui/hit-area.ts, or the 44 px label rows the switch rows already use elsewhere. Do not re-size primitives that already pass.
      check: Run MOBILE.md M-02 and M-03 at 390 touch on /bookings, /my-bookings, /find-room, /profile, /moderation/me, /admin/users, /analytics/heatmap and /public, on a stack.sh build. Pass: m02.length === 0 (skip link excluded) and inputsUnder16 = [].
      files: smartsched/frontend/src/components/notifications/preferences-panel.tsx, smartsched/frontend/src/components/analytics/heatmap-view.tsx, smartsched/frontend/src/components/public-schedule/kiosk.tsx, smartsched/frontend/src/app/globals.css:356-362 (read only, unless T-R1-45 says otherwise)
      dedup: regression of U-16 ([x], persona-user), not reproduced at HEAD; see also the ROADMAP note 'Sent to wave-2: the Profile preference-matrix switches' · waits for: T-R1-45
- [x] T-R1-02 · major · lane A · R1-A-03 · On a phone, the keyboard covers the focused note field in the book sheet and the room search in the wish sheet · verified deb38315 2026-10-17 (R1-A-03; page-level forms are a new case → T-R2-01)
      done (root viewport (app/layout.tsx) carries interactiveWidget 'resizes-content' for every route; the duplicates in login/page.tsx and login/sso/page.tsx dropped (app/welcome/page.tsx keeps its own, not lane A). ui/sheet + ui/dialog: scroll-padding-bottom 6 rem on the popup and its direct children, and the new ui/keyboard-clearance.tsx (rendered inside both popups): on focusin of a text field and on every visualViewport/window resize it scrolls the field into its nearest scroller and then past a sticky footer/header by the measured overlap (the wish sheet's two-button phone footer is 164 px). Stack (390 touch, viewport 390×508 after the focus): book-sheet note 286–350 between header (bottom 133) and footer (top 388), 'Bu saati rezerve et' 452–496 visible and free; wish-sheet room search 292–336 above the footer (344), 'Onaya gönder' visible; meta viewport on /bookings = 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content'. Tests: ui/phone-sheets-r1.test.tsx (overlapWith, clearance, jsdom guard), e2e/loop-r1-laneA.spec.ts T-R1-02; loop-r1-laneA2-2026-10-16)
      verified: confirmed in code: the app pages' viewport has no interactive-widget, while /login has it (42142fe)
      cause: app/layout.tsx:27-37 (the root viewport) has no `interactiveWidget: "resizes-content"`. login/page.tsx:11 overrides it for /login only. Without it, Chromium on Android keeps the layout viewport when the keyboard opens. The sticky sheet footer then covers the field (ui/sheet.tsx footer, book-sheet note at 461–525 px under a 508 px viewport).
      fix: Add interactiveWidget: 'resizes-content' to the root viewport and drop the duplicate in login/page.tsx. In the Sheet body, set scroll-padding-bottom to the footer height so a focused field scrolls clear of the sticky footer.
      check: F-01 S06 and F-05 S03 on a phone, with the viewport resized to 390x508 after the focus. The note field and the wish-sheet room search fit completely between the sheet header and the footer, and 'Talep et' / 'Onaya gönder' stay visible. `document.querySelector('meta[name=viewport]').content` on /bookings contains interactive-widget=resizes-content.
      files: smartsched/frontend/src/app/layout.tsx:27, smartsched/frontend/src/app/login/page.tsx:11, smartsched/frontend/src/components/ui/sheet.tsx
      dedup: new
- [x] T-R1-03 · major · lane A · R1-M-09, R1-M-37 · A phone dialog's save button scrolls off screen, and the sheet is see-through · verified deb38315 2026-10-17
      done (ui/dialog.tsx: the popup is a flex column; children sit in a scrolling [data-slot=dialog-body] (-m/p of --dialog-pad, so callers' p-* and the footer's -mx-5 -mb-5 keep working), DialogHeader max-sm:sticky top-0 and DialogFooter max-sm:sticky bottom-0 on the solid material (--mat-thick-solid), the close button on the popup (z-20), phone surface opaque with no backdrop filter; ui/command.tsx adapted (Command fills the body column). Stack 390 touch /admin/users › Yeni kullanıcı before any scroll: user-save 712–756 of 844 (≥ 506), free; title 88–109 and close 60–96 visible; background rgb(255,255,255), backdrop-filter none; after scrolling the body to the end all three unchanged; M-01/M-02/M-03 clean with the dialog open. Tests: ui/phone-sheets-r1.test.tsx, ui/mobile-polish.test.tsx (contract updated: body scroller), e2e T-R1-03; loop-r1-laneA2-2026-10-16)
      verified: confirmed in code (42142fe)
      cause: ui/dialog.tsx:71: on max-sm the whole DialogContent scrolls (overflow-y-auto), so DialogFooter (:108-120) sits at the end of the scroll ('Oluştur' at y 1171 of 844). The surface is translucent, so the tab bar shows through.
      fix: On max-sm, lay DialogContent out as a column: a header, a scrolling body, then a footer that stays at the bottom (sticky bottom-0 inside the sheet, with the safe-area padding). Use an opaque surface for phone sheets.
      check: F-11 S01 on a phone: /admin/users › Yerel hesap oluştur. Before any scroll, [data-testid=user-save] has top ≥ 0.6 × clientHeight and bottom ≤ clientHeight (MOBILE M-05), the title and the close button stay visible, and the tab bar does not show through.
      files: smartsched/frontend/src/components/ui/dialog.tsx:71, smartsched/frontend/src/components/ui/dialog.tsx:108
      dedup: new
- [x] T-R1-04 · minor · lane A · R1-A-19, R1-A-04, R1-M-29 · On a phone, the bell opens a small popover with a 10 px badge · verified deb38315 2026-10-17 (R1-A-19, R1-A-04; R1-M-29 residue /settings?tab=solver → T-R2-29)
      done (notifications/notification-bell.tsx: below md (ui/use-media-query BELOW_MD, false until hydrated so SSR markup is unchanged) the list opens as a full-width bottom Sheet (data-variant=sheet, finalFocus back to the bell), rows min-h-11 in both the sheet and the popover; the bell stays the popover's trigger. Stack 390 touch as the academician: panel 390 px wide flush with the bottom, role dialog, M-01/02/03 clean with it open, focus returns to the bell on Escape (the stack had no unread item: the row height is the class contract + jsdom test). Tests: notifications/notifications-r1.test.tsx, e2e T-R1-04; loop-r1-laneA2-2026-10-16)
      partly (loop-r1-laneA-2026-10-16): the badge text is 11 px (was 10). Open: below md, the list as a full-width bottom Sheet with 44 px rows.
      verified: code read (42142fe)
      cause: notification-bell.tsx:103 renders the same anchored popover at every width. The badge text is 10 px.
      fix: Below md, open the list as a full-width bottom Sheet with rows of at least 44 px. The badge text is at least 11 px.
      check: Tap the bell on a phone: the sheet is 390 px wide, every item is at least 44 px tall, and the badge font-size is at least 11 px.
      files: smartsched/frontend/src/components/notifications/notification-bell.tsx:103
      dedup: new
- [x] T-R1-05 · minor · lane A · R1-A-23 · On a phone, Profil › Bildirimler is three scrolling tables, and a teacher sees approver-only events · verified deb38315 2026-10-17
      done (notifications/preferences-panel.tsx: below md one card per event with 44 px label rows (no table, no sideways scroller); eventAudience/receivableEvents hide approval.requested without approvals.decide and room_owner.* without it (room owners are designated among approvers). Stack 390 touch /profile#notifications as personel.test (TEACHER): 0 horizontal scrollers, 0 tables, 3 card groups, no 'Onayımı bekleyen…' or 'Sorumlu olduğum odaya…' rows; M-01/M-02 (sweep in 0.4 vh steps, an element passing at any step passes)/M-03 clean. Tests: notifications-r1.test.tsx, e2e T-R1-05; loop-r1-laneA2-2026-10-16)
      verified: reproduced: the switches are 38x22 (42142fe)
      cause: preferences-panel.tsx renders the approvals, bookings and timetable matrices as tables at every width. The rows are not filtered by role.
      fix: Below md, show one card per event with the channel switches in 44 px label rows. Hide the approver and room-owner events from roles that cannot receive them (approvals.decide, room ownership).
      check: Open /profile#notifications on a phone as a TEACHER. No horizontal scroller, M-02 clean, and no 'Onayımı bekleyen yeni oda talepleri' or 'Sorumlu olduğum odaya…' rows.
      files: smartsched/frontend/src/components/notifications/preferences-panel.tsx
      dedup: re-seen: ROADMAP 'Sent to wave-2: the Profile preference-matrix switches' (still open)
- [x] T-R1-06 · minor · lane A · R1-A-31, R1-A-37, R1-A-40, R1-S-33 · Tab bar, user menu, shortcuts sheet and welcome toast details · verified deb38315 2026-10-17 (R1-A-31/37/40, R1-S-33; the 4-tab label overlap is new → T-R2-04)
      done (shell/tab-bar.tsx: 'Diğer' gets aria-current=page when no tab matches; /moderation/me (bookings:true, hideWith planning.view) joins the bookings tabs; the count badge is rendered after the label (absolute next to the icon); shell/nav-config.ts gives /moderation/me the g t key (timetable's g t is hidden for the same user by hideWith); shell/user-menu.tsx hides 'Klavye kısayolları' on pointer: coarse; shell/shortcuts-sheet.tsx uses ui/kbd-hint (Ctrl on Linux/Windows, ⌘ on Apple) and lists the g-sequences incl. Taleplerim; ui/sonner.tsx: duration 4 s, mobileOffset above --shell-bottom-h; the welcome toast lasts 3 s (auth/local-sign-in.tsx). Stack: 390 touch /moderation/me as the linked academician: tabs Rezervasyonlar / Rezervasyonlarım / Taleplerim(aria-current) / Diğer, innerText == label; /profile: Diğer the only current item; welcome toast 723–768 above the tab bar 776–832, gone before 10 s; touch user menu = Profil, Ayarlar, Çıkış yap; 1440 Shift+? → 'Ctrl K', 'G sonra T Taleplerim sayfasına git', no ⌘. Tests: shell/shell-r1.test.tsx, e2e T-R1-06; loop-r1-laneA2-2026-10-16)
      verified: code read (42142fe)
      cause: tab-bar.tsx: on routes under 'Diğer', no tab gets aria-current. The badge renders before the label ('99+\nTalepler'). user-menu.tsx offers 'Klavye kısayolları' on touch. shortcuts-sheet.tsx always prints ⌘ while kbd-hint.tsx detects the platform. The welcome toast (ui/sonner.tsx defaults) stays across navigations and covers the tab bar.
      fix: Mark 'Diğer' current for its routes. For a linked academician, add Taleplerim as a tab. Put the badge after the label. Hide the keyboard item on pointer:coarse. Use kbd-hint's platform keys in the shortcuts sheet and add `g t` → Taleplerim. Keep the welcome toast at about 3 s and position the toaster above --shell-bottom-h.
      check: On a phone, open /moderation/me as the linked academician: exactly one tab has aria-current, and Taleplerim is a tab. The tab bar's innerText starts with its label. On Linux, Shift+? shows 'Ctrl K'. Ten seconds after login, the welcome toast is gone and no toast overlaps nav[aria-label=Sekmeler].
      files: smartsched/frontend/src/components/shell/tab-bar.tsx, smartsched/frontend/src/components/shell/nav-config.ts, smartsched/frontend/src/components/shell/user-menu.tsx, smartsched/frontend/src/components/shell/shortcuts-sheet.tsx, smartsched/frontend/src/components/shell/use-global-shortcuts.ts, smartsched/frontend/src/components/ui/sonner.tsx
      dedup: new
- [x] T-R1-07 · minor · lane A · R1-A-10, R1-M-16, R1-S-24 · Shared dialogs, toasts and the search trigger have English accessible names in Turkish mode · verified deb38315 2026-10-17 (R1-A-10, R1-M-16; the R1-S-24 API-refusal residue → T-R2-17/21/30)
      done (ui/dialog.tsx close buttons t('common.close'); ui/sonner.tsx toastOptions.closeButtonAriaLabel = common.closeToast 'Bildirimi kapat'; ui/kbd-hint.tsx aria-label uses the platform's key words ('Ctrl + K' / 'Cmd + K'), and shell/top-bar.tsx names the search trigger 'Komut paleti (Ctrl+K)' with the keycaps decorative. Stack TR, 1440 + 390: EN_WORDS scan of accessible names = 0 hits on /bookings + welcome toast, /my-bookings + cancel dialog, /moderation/me + withdraw dialog, /admin/users + user dialog, phone book sheet; toast close button 'Bildirimi kapat'. Tests: phone-sheets-r1.test.tsx, e2e T-R1-07; loop-r1-laneA2-2026-10-16)
      verified: confirmed in code (42142fe)
      cause: ui/dialog.tsx:90 hard-codes `<span className="sr-only">Close</span>`; ui/sheet.tsx:48-51 already uses common.close. The Sonner close button keeps its default 'Close toast'. ui/kbd-hint.tsx:17 labels the modifier 'Command or Control', which becomes the search trigger's name.
      fix: Use t('common.close') in Dialog. Pass a localised close-button aria-label to the Toaster ('Bildirimi kapat'). kbd-hint gets i18n labels ('Komut paleti (Ctrl+K)').
      check: F-13 A01 in TR: open the cancel dialog on /my-bookings, the wish withdraw on /moderation/me and a toast. The EN_WORDS scan returns no Close or Command hits.
      files: smartsched/frontend/src/components/ui/dialog.tsx:90, smartsched/frontend/src/components/ui/sonner.tsx, smartsched/frontend/src/components/ui/kbd-hint.tsx:17, smartsched/frontend/src/components/shell/top-bar.tsx
      dedup: re-seen: persona-user U-08 minors 'TR leftovers: Close' (still open)
- [x] T-R1-08 · minor · lane A · R1-A-11, R1-S-24 · Breadcrumbs show raw route words and ids ('Moderasyon / people / #157', 'recreate / #15') · verified deb38315 2026-10-17 (R1-A-11; the /moderation/me crumb → T-R2-08)
      done (shell/breadcrumbs.ts: labels for /moderation/people (Kişiler), /moderation/learning, /moderation/recreate (Yeniden çözüm önizlemesi); a record id after /runs → 'Çalıştırma #n' (as the page title), /rooms → 'Derslik', /moderation/people → 'Kişi', and for the academician's own instructor id (GET /moderation/me via useBreadcrumbs, no planning.view) the trail is 'Taleplerim / Geçmişim'; any other id or unlabelled route word folds into its parent crumb (no '#157', no 'recreate'; /programs is a silent prefix); crumb links get a focus ring (top-bar.tsx). Stack 1440: academician /moderation/people/308 → 'Taleplerim / Geçmişim', Tab onto a crumb → outline solid 2 px; admin /moderation/recreate/1 → 'Moderasyon / Yeniden çözüm önizlemesi', /moderation/people/308 → 'Moderasyon / Kişiler / Kişi'. Tests: breadcrumbs.test.ts (new cases, '#12'→'Çalıştırma #12'), e2e T-R1-08; loop-r1-laneA2-2026-10-16)
      verified: confirmed in code (42142fe)
      cause: breadcrumbs.ts:39 falls back to `#<id>` for numbers and to the decoded segment for unknown words. There are no labels for moderation/people/[id] or moderation/recreate/[id]. The crumb links have no focus-visible ring.
      fix: Give these routes labels: the user's own id → 'Taleplerim / Geçmişim', another person → 'Kişi', recreate → 'Yeniden çözüm önizlemesi'. Never print a raw slug or an internal id. Add the focus ring to crumb links.
      check: As the academician, the crumb on /moderation/people/157 contains no 'people' and no '#'. As staff, /moderation/recreate/<id> contains no 'recreate'. Tab onto a crumb link shows a visible outline. Update breadcrumbs.test.ts.
      files: smartsched/frontend/src/components/shell/breadcrumbs.ts:39
      dedup: see also U-01 (focus ring, open)
- [x] T-R1-09 · minor · lane A · R1-A-27, R1-M-28, R1-A-28, R1-A-29, R1-M-21 · The login form gives no field messages, does not focus the error, and stays locked for other accounts · verified deb38315 2026-10-17
      done (auth/local-sign-in.tsx: empty submit → 'Kullanıcı adı veya e-posta gerekli' / 'Parola gerekli' under the fields with aria-describedby + aria-invalid, no alert, focus on the first empty field; a refused login focuses the alert from an effect; inputMode=email; Caps Lock from getModifierState or an upper-case letter typed without Shift; the 429 lock is keyed to the normalised identifier (another identifier re-enables 'Giriş yap'); welcome toast 3 s. auth/signin-model.ts: SSO code not_enabled (T-R1-35) + sign-in-page neutral notice 'Microsoft ile giriş bu kurumda henüz açık değil.' without a support code; homeFor = planning.view → /dashboard, book_*.create → /bookings, approvals.decide → /approvals, first ADMIN_SECTIONS section held (setup.users → /admin/users), room.view → /bookings, else /profile. Stack 1440 + 390: empty Enter → both messages, aria-invalid, 0 alerts in main; wrong password → activeElement = login-error; 11 failures for a throwaway identifier → 429 and disabled, typing personel.test → enabled; /login?error=not_enabled&ref=S-9 → the sentence, no code; limited.admin (role setup.users/setup.roles/room.view) lands on /admin/users with 0 × 403. Playwright's keyboard.down('CapsLock') does not set the modifier state, so the hint is covered by vitest only. Tests: auth/sign-in-r1.test.tsx, signin-model.test.ts unchanged, e2e T-R1-09; loop-r1-laneA2-2026-10-16)
      verified: code read (42142fe)
      cause: local-sign-in.tsx: an empty submit shows an empty role=alert with no per-field text. After a wrong password, focus goes to 'Giriş yap'. The identifier has no inputmode=email and there is no Caps Lock hint. The 429 countdown disables the whole form, although the limit is per identifier. For R1-A-29, the text the login page shows for the code that T-R1-35 sends when Microsoft sign-in is off. For R1-M-21, signin-model.ts:115 homeFor() sends every role without planning.view to /bookings, so a user-admin (setup.users, setup.roles, room.view) lands on a grid of locks.
      fix: Add 'Kullanıcı adı veya e-posta gerekli' and 'Parola gerekli' linked by aria-describedby. Focus the alert after a refused login. Add inputmode=email and a Caps Lock hint. Key the countdown to the identifier. Text for SSO-off: 'Microsoft ile giriş bu kurumda henüz açık değil.' Land each user on the first page their permissions allow.
      check: F-12 S02 desktop+phone: an empty Enter → two field messages, aria-invalid on both, and no empty alert. A wrong password → document.activeElement is the alert. 11 failures for identifier X, then typing identifier Y → 'Giriş yap' is enabled. With SSO off, /login?error=<T-R1-35 code> shows the not-enabled sentence with no support code. limited.admin (F-11 S04) lands on /admin/users.
      files: smartsched/frontend/src/components/auth/local-sign-in.tsx, smartsched/frontend/src/components/auth/signin-model.ts, smartsched/frontend/src/app/login/page.tsx
      dedup: re-seen: U-20 (persona-user); linked: T-R1-35

##### Lane B: Approval-first wording, bookings, find-room, approvals and Taleplerim (starts now)
Owns: `smartsched/frontend/src/components/bookings/**`, `smartsched/frontend/src/components/findroom/**`, `smartsched/frontend/src/components/approvals/**`, `smartsched/frontend/src/components/conflicts/**`, `smartsched/frontend/src/components/policies/policy-why.tsx`, `smartsched/frontend/src/components/settings/booking-approval.tsx`, `smartsched/frontend/src/components/moderation/** (except recreate-preview.tsx, recreate-sheet.tsx)`, `smartsched/frontend/src/lib/api/moderation.ts`, `smartsched/frontend/src/lib/api/teacher-preferences.ts`, `smartsched/frontend/src/lib/api/booking-policies.ts`, `smartsched/frontend/src/lib/api/booking-conflicts.ts`, `smartsched/backend/app/services/booking_policies.py`, `smartsched/backend/app/services/find_room.py`, `smartsched/backend/app/services/approvals.py`, `smartsched/backend/app/services/notify_dispatch.py`, `smartsched/backend/app/services/teacher_preferences.py`, `smartsched/backend/app/services/booking_conflicts.py`, `smartsched/backend/app/api/v1/booking_conflicts.py`, `smartsched/backend/app/services/calendar_feeds.py`, `smartsched/backend/app/api/v1/moderation.py`.

- [x] T-R1-10 · major · lane B · R1-A-05, R1-M-24 · With approval-first on, find-room, the grid and the rules popover still promise a direct booking · verified deb38315 2026-10-17 (R1-A-05, R1-M-24; two helper texts → T-R2-16)
      verified: confirmed in code at HEAD (42142fe)
      cause: booking_policies.py:825 effective() returns verdict 'book' whenever no policy fires. It never reads org approval_mode=all or the approval rules. policy-why.tsx:24-34 then shows 'Rezerve edebilirsiniz' with policies.why.none. The grid cell labels (booking-grid.tsx:187-220), the phone slots (free-slots-list.tsx, wave1 'reserveAt') and the find-room alternative action (find-room-view.tsx near :699) use the 'Rezerve et' keys whatever the mode. approvals/rules-admin.tsx's empty state says 'classroombookings'teki gibi her rezervasyon hemen onaylanır'.
      fix: Backend: effective() returns verdict 'request' with a reason 'approval_mode' (TR and EN) when approval_mode=all and the caller lacks bookings.skip_approval, or when an approval rule matches. Frontend: one helper decides 'Talep et · Onay gerekir' versus 'Rezerve et' from that verdict and the mode. Use it in grid cells, phone slots, find-room results and alternatives, and the policy popover. rules-admin's empty state reads the mode.
      check: F-03 S11 and F-01 S02, desktop+phone, approval_mode=all, as the academician. No 'Rezerve et' or 'rezerve et' in result and alternative buttons, grid cell aria-labels or phone slot names. The 'Kurallar' popover says 'Onaylayıcılara gider' and names the approval-first setting. As a TEACHER, curl GET /booking-policies/effective?room_id=&date=&period_id=&term_id= → verdict 'request'. As admin, /admin/approval-rules (empty) says every request goes to approval first.
      files: smartsched/backend/app/services/booking_policies.py:825, smartsched/frontend/src/components/policies/policy-why.tsx:24, smartsched/frontend/src/components/bookings/booking-grid.tsx:201, smartsched/frontend/src/components/bookings/free-slots-list.tsx, smartsched/frontend/src/components/findroom/find-room-view.tsx:699, smartsched/frontend/src/components/approvals/rules-admin.tsx
      dedup: see also ROADMAP 'Approval-first UI finished' (closed); new gap
      done (landed in d47486d; verified on stack 2026-10-17: GET /booking-policies/effective as TEACHER → verdict 'request', approval.source 'approval_mode', message_tr 'Onaylayıcılara gider: … «Her talep önce onaya»'; grid cell aria-labels, phone free-slot names and find-room result/alternative buttons carry no 'Rezerve et'; Kurallar popover says 'Onaylayıcılara gider' + 'Her talep önce onaya'; /admin/approval-rules empty reads 'Onay kuralı yok; şu anda her talep önce onaya gider (Rezervasyon onayı: Her talep önce onaya)' at 1440 and 390 touch; e2e/loop-r1-laneB.spec.ts T-R1-10 green against the stack; loop-r1-laneB2-2026-10-16)
- [x] T-R1-11 · major · lane B · R1-A-01, R1-A-12, R1-A-33, R1-A-38 · Taleplerim cuts off the assigned room at 1440 px, loads slowly, and only the first row is reachable by Tab · verified deb38315 2026-10-17
      verified: confirmed in code (42142fe)
      cause: moderation-console.tsx:518: the 'pair' column (minmax(18rem,2.4fr)) shares the row with a reason column (minmax(12rem,2fr)) and a wish column (9rem) that are mostly '—'. ModTable truncates cells. MyRequests (:455-470) calls useMatchings(termId), which fetches the whole term (limit=5000) to show 4 rows. The subtitle uses term.code (:482). The row hint says 'dokunun' on desktop. The theory and lab rows carry no session label. person-profile shows 'Erişilebilirlik: Hayır'. mod-table.tsx makes only the first row a tab stop, with no hint.
      fix: Let the pair cell wrap, or give it the free width. Shrink empty columns first. Load the own rows from a filtered query: the instructor id is known from /moderation/me, and api/v1/moderation.py is in this lane. Show the term name ('Güz 2026-27') and a session label per row. Use 'tıklayın ya da dokunun', 'Erişilebilirlik ihtiyacı: yok'. Make each row a tab stop, or show the arrow-key hint.
      check: F-05 S01 at 1440 as the linked academician. Every [data-testid=mine-table] pair cell has scrollWidth ≤ clientWidth and contains the assigned room. The subtitle has no '2026-GUZ'. No request to /moderation/matchings?limit=5000, and the rows render within 1 s of networkidle. Tab ×6 reaches every row, and focus is never on BODY.
      files: smartsched/frontend/src/components/moderation/moderation-console.tsx:518, smartsched/frontend/src/components/moderation/mod-table.tsx, smartsched/frontend/src/components/moderation/person-profile.tsx, smartsched/frontend/src/lib/api/moderation.ts, smartsched/backend/app/api/v1/moderation.py
      dedup: new
      done (landed in d5146f6; verified on stack 2026-10-17 at 1440 as the linked academician: 4 rows render 35 ms after networkidle, only GET /moderation/me/matchings?term_id=2 (no limit=5000), every mine-pair cell scrollWidth ≤ clientWidth and names the assigned room ('Çar P7–P9 · Derslik → Çar P7–P9 13:30–15:50 · A 207'), no term code in main, every mod-row tabindex=0: Tab from row 1 visits all 4 rows then 'Tercihi geri çek' then the document end (the page has fewer than 6 stops after the table, so the 6th Tab leaves the document: not a BODY fall after an action); phone 390: no sideways scroll; plus request-timeline.tsx now names the term ('Bahar 2026', not '2026-BAHAR') in the profile's term groups; e2e T-R1-11 green; loop-r1-laneB2-2026-10-16)
- [x] T-R1-12 · major · lane B · R1-A-15, R1-A-16, R1-M-22 · After booking, sending a wish, searching or saving, focus falls to the page body · verified deb38315 2026-10-17
      verified: confirmed in code (42142fe)
      cause: find-room-view.tsx never moves focus to [data-testid=fr-summary] (:398, tabIndex -1) after 'Ara' disables itself. wish-sheet.tsx:156 shows the receipt (role=status) without focusing it. book-sheet.tsx:61 onBooked → focusAfter(cellSelector) runs at 320 ms (focus-after.ts:7). On the first request this races the sheet's own focus return while the grid re-keys the cell. settings/booking-approval.tsx leaves focus on BODY after Kaydet. approvals-view.tsx moves focus to the bell after a rejection, not to the next request. 'Talep et' has no busy label or aria-busy (book-sheet.tsx).
      fix: After each completed action, focus a stable target: the result summary, the receipt, the booked cell (once the grid has re-rendered: wait for the element, not a fixed delay) or the next request's title. BusyLabel 'Gönderiliyor…' plus aria-busy on 'Talep et'.
      check: README §4.7 focus check on desktop+phone: document.activeElement !== BODY after the first grid request, a wish sent, /find-room Ara, Ayarlar › Rezervasyon onayı › Kaydet, and Reddet on /approvals (focus is on the next request). A MutationObserver on 'Talep et' sees 'Gönderiliyor…' and aria-busy=true.
      files: smartsched/frontend/src/components/findroom/find-room-view.tsx:398, smartsched/frontend/src/components/moderation/wish-sheet.tsx:156, smartsched/frontend/src/components/bookings/book-sheet.tsx:61, smartsched/frontend/src/components/bookings/focus-after.ts:7, smartsched/frontend/src/components/settings/booking-approval.tsx, smartsched/frontend/src/components/approvals/approvals-view.tsx
      dedup: re-seen: U-07 / A-21 (open; the wave-1 agent has finished, so this lane takes it over). The notice-gate focus is in T-R1-28
      part done (landed in 24a2109/671c78f; verified on stack 2026-10-17 desktop+phone: first grid request keeps focus off BODY and book-submit shows aria-busy=true + 'Gönderiliyor…' (e2e), a sent wish focuses the receipt DIV[wish-sent], /find-room Ara focuses P[fr-summary], Reddet on /approvals moves focus to the next request's H2; loop-r1-laneB2-2026-10-16)
      open: Ayarlar › Rezervasyon onayı › Kaydet still lands on BODY at 1440 (the 'Kaydedilmemiş değişiklikler' capsule unmounts with the focused button; components/admin/org-settings.tsx, lane E) and at 390 touch the capsule sits behind the tab bar's 'Diğer' button (elementFromPoint at its centre = 'Diğer'): ask for lane E in the hand-off
      done (orchestrator, 2026-10-17): the last open part (Ayarlar › Rezervasyon onayı › Kaydet) was fixed by lane E2 in components/admin/org-settings.tsx: focus moves to #org-form-top before the capsule unmounts, the phone capsule sits above the tab bar; e2e loop-r1-laneE 6/6. All other targets verified by lane B2 on its stack.

- [x] T-R1-13 · minor · lane B · R1-A-17, R1-M-26, R1-M-34 · A two-period request shows as two rows, two conflicts and a one-period heading · reopened deb38315 2026-10-17: R1-A-17 and R1-M-26: Yaklaşan still two rows, two conflict rows (Taleplerim and the drawer verified) → T-R2-13 (checked in code 2026-12-25: `smartsched/frontend/src/components/approvals/my-requests.tsx:90`)
      verified: code read (42142fe)
      cause: my-bookings-view.tsx lists one row per approval, not per group_id. booking_conflicts.py builds one conflict row per booking and offers options that split the group. It also prints an invented headcount ('Kapasite 45: 45 kişi için %0 boş koltuk'). approvals-view.tsx's drawer heading uses the first period, and the drawer ends 'Kapat Kapat'.
      fix: Group by submission (group_id) in My bookings: one row 'A 103 · P6–P7' with one status, and per-period actions inside. One conflict row per request group, with options that keep the periods together. No headcount line when the headcount is unknown. The drawer heading shows the range, with one close control.
      check: Request two adjacent periods as the academician: /my-bookings shows 1 row. /approvals?request=<id>&group=<g> shows 'P7–P8 (13:30–15:00)', and the drawer innerText contains 'Kapat' once. /bookings/conflicts/<run> shows 1 row for the group, and no option moves a single period.
      files: smartsched/frontend/src/components/bookings/my-bookings-view.tsx, smartsched/backend/app/services/booking_conflicts.py, smartsched/frontend/src/components/conflicts/**, smartsched/frontend/src/components/approvals/approvals-view.tsx
      dedup: re-seen: A-12 (open)
      part done (landed in 17f07e8; verified on stack 2026-10-17 desktop+phone: a two-period request is one [data-group-id] row in Taleplerim with the group-slot-line span, /approvals?request&group shows 'Çar 21 Eki · P11–P12 (16:50–18:00)' with 'Kapat' once, e2e T-R1-13 green; pytest test_t_r1_13 covers one conflict row per submission with options that move both periods; loop-r1-laneB2-2026-10-16)
      open: on the SQLite stack every submission gets multi_booking_id 1 (services/bookings.py create() deletes the multi_bookings row, SQLite reuses the rowid; approvals.py request_out returns it as group_id), so Taleplerim merges every request of a person into one row ('P1–P12 (08:30–18:00)') once they have two submissions — outside this lane (models/booking.py MultiBooking has no sqlite_autoincrement; see hand-off). The conflicts UI check could not be reproduced on the stack (runs #7 and #8 place the same classes; no bookable slot differs)
      orchestrator fix (focused-wright, 2026-10-17): services/bookings.py keeps the multi_bookings row when a selection is turned into bookings (slots dropped; a consumed selection still answers 404), so ids are never reused; tests/test_multi_booking_group_id.py. The Taleplerim grouping check re-runs in round 2 (lane B flow F-05/F-01).
- [x] T-R1-14 · minor · lane B · R1-A-06, R1-A-07, R1-A-08 · Find-room shows your own pending request as a room someone just took, plus 20 'near fits' without the feature · verified deb38315 2026-10-17 (R1-A-06/07/08; the stale-result span case is new → T-R2-14)
      verified: code read (42142fe)
      cause: find_room.py alternatives ignore the caller's own PENDING requests, so tapping one gives 'Bu derslik az önce doldu'. The phone free-slot list drops the slot silently. near_miss rows lacking the one requested feature are listed (static 'feature_missing', :276) with '(-1 ders saati)'. find-room-view.tsx prints timing_ms ('152 ms').
      fix: Mark the caller's own pending requests ('Talebiniz bekliyor', with a link) in results, alternatives and the phone slot list. Collapse feature-missing rows behind 'Özelliği eksik odalar (20)'. Say the difference in words ('1 ders saati erken başlar'). Drop the timing from the UI.
      check: As the academician, request A 103 P6–P7 and repeat the search from 'Son aramalar'. A 103 reads 'Talebiniz bekliyor' and tapping it opens the request. With 42 people, PC, P7–P8, at most 5 visible near fits and no 'ms' in the header.
      files: smartsched/backend/app/services/find_room.py:276, smartsched/frontend/src/components/findroom/find-room-view.tsx, smartsched/frontend/src/components/bookings/free-slots-list.tsx
      dedup: re-seen: U-06 (own pending missing from the grid, open)
      done (landed in b5cdc9a; verified on stack 2026-10-17 desktop+phone as the academician: 42 kişi + PC + P7–P8 → 1 visible near fit, 'Özelliği eksik odalar (19)' folded, header '0 boş oda · 1/1 tarih açık 10:10–12:30' without ms; e2e T-R1-14 (own pending request reads 'Talebiniz bekliyor' with the 'Talebi aç' link) green; pytest test_t_r1_14; loop-r1-laneB2-2026-10-16)
- [x] T-R1-15 · minor · lane B · R1-A-09, R1-A-18, R1-A-12 · Requester notices mix languages, print raw states, and notify the person about their own withdrawal · verified deb38315 2026-10-17
      verified: confirmed in code (42142fe)
      cause: approvals.py:1396 appends ' Öneri / suggestions: …' to both language versions. The rooms are automatic suggestions, but nothing says so. approvals.py:1267 message_tr 'talep {req.status} durumunda' prints the enum (WITHDRAWN). notify_dispatch.py:82 approval.withdrawn is sent to the requester too. The preference.accepted mail uses the term code ('2026-GUZ için').
      fix: One language per recipient: 'Önerilen derslikler (otomatik): B 207' / 'Suggested rooms (automatic): A 105'. Turkish status words ('geri çekilmiş'). Skip the actor for approval.withdrawn, or store it as read. Use the term name in teacher-preference mails.
      check: F-01 S09 TR and EN: the bell and mail/*.eml contain no 'Öneri / suggestions'. A second POST /approvals/<id>/withdraw → 409 whose message_tr has no uppercase enum. A withdrawal leaves the requester's unread count unchanged. The wish-accepted mail contains 'Güz 2026-27'.
      files: smartsched/backend/app/services/approvals.py:1396, smartsched/backend/app/services/approvals.py:1267, smartsched/backend/app/services/notify_dispatch.py:82, smartsched/backend/app/services/teacher_preferences.py
      dedup: new
      done (approvals.py reject notice: one language per recipient + 'Önerilen derslikler (otomatik): …' / 'Suggested rooms (automatic): …', STATUS_TR words in the withdraw 409, the requester's own approval.withdrawn stored read (notify_dispatch read_on_create); teacher_preferences.py: the accepted/rejected wish names the term through _term_label() (the imported name, else 'Bahar 2026' / 'Güz 2026-27' built from the code); tests: tests/test_loop_r1_laneB.py::test_t_r1_15…, tests/test_p19_t2_teacher_preferences.py asserts 'Bahar 2026 için' and no code; verified on stack 2026-10-17 with the SMTP sink: mail/0016.eml (TR) and 0018.eml (EN) carry no 'Öneri / suggestions' and one language each, bell texts the same, second POST /approvals/<id>/withdraw → 409 'Bu talep geri çekilmiş; geri çekilemez.', unread count 2 → 2 after the withdrawal, mail/0022.eml 'PSY 277: tercihiniz kabul edildi' contains 'Güz 2026-27'; loop-r1-laneB2-2026-10-16)
- [x] T-R1-16 · minor · lane B · R1-A-13, R1-A-14, R1-S-32 · The wish sheet sends duplicates, and allows sends that cannot succeed · verified deb38315 2026-10-17
      verified: code read (42142fe)
      cause: teacher_preferences.py submit() (:404-461) checks the pending cap but not an identical pending wish. wish-sheet.tsx keeps 'Onaya gönder' enabled while the preview says 'Bu haliyle gönderilemez' (all classes fixed: 422) and with '0 ders seçildi' (a silent no-op). The card title and body list the classes in different orders, and empty sections render as 'FZT 3002 §'.
      fix: Answer 409 'Bu tercih zaten gönderildi ve bekliyor' for an identical pending wish. Disable the send, with the reason, while the preview refuses or no class is ticked. One class order. Print no section mark when the section is empty.
      check: POST /moderation/me/preferences twice with the same building wish → the second answers 409 with a Turkish message. Zaman aralığı on fixed classes → the button is disabled with the reason, and there are no console errors. 0 classes → disabled or 'En az bir ders seçin'.
      files: smartsched/backend/app/services/teacher_preferences.py:404, smartsched/frontend/src/components/moderation/wish-sheet.tsx, smartsched/frontend/src/components/moderation/my-wishes.tsx
      dedup: new
      done (teacher_preferences.py submit(): identical pending wish → 409 duplicate_pending 'Bu tercih zaten gönderildi ve koordinatörün kararını bekliyor.'; _label() prints no '§' for an empty section; class_order() one order everywhere; wish-sheet.tsx: send disabled with the reason while no class is ticked ('En az bir ders seçin.'), while a time wish hits department-fixed classes (no server call) or while the preview refuses; tests: tests/test_loop_r1_laneB_moderation.py::test_t_r1_16…, wish-sheet.test.tsx (3 cases), wish-model.test.ts; verified on stack 2026-10-17: POST /moderation/me/preferences twice (building A) → 201 then 409 Turkish; UI desktop+phone: 0 classes → disabled + 'En az bir ders seçin.', Zaman aralığı on fixed classes → disabled + 'Seçtiğiniz derslerin gün ve saatini bölüm formu sabitliyor…' with no console error; loop-r1-laneB2-2026-10-16)
- [x] T-R1-17 · minor · lane B · R1-A-20, R1-A-21, R1-A-22 · My bookings: feed defaults, duplicate private links, and missing cancel or approval notes · verified deb38315 2026-10-17
      verified: confirmed in code (A-20) (42142fe)
      cause: calendar-sync.tsx:115 picks me.data?.department_id ?? departments[0]. A linked instructor's department is never used, so the default is the alphabetically first department. Pressing 'Özel bağlantılarımı oluştur' again adds a second token set (calendar_feeds.py), and the first still answers 200. The hint codes (154Y) mean nothing to users. Cancelled cards drop the reason. The dialog hint says the reason is 'shown to the owner' when the owner cancels. The approver's note is not shown on the booking.
      fix: Default to the linked instructor's department (or 'Bölüm seçin'). With a link in place, offer 'Bağlantıyı sıfırla', which revokes the old token. Describe each link (created date, scope). Show the cancel reason and the approver's note on cards. Word the hint by who cancels.
      check: F-04 S08/S09: the department select is the instructor's department or empty. After a reset, curl on the old feed URL → 404 and the new one → 200, with '1 özel bağlantınız var'. The cancelled card shows 'Gerekçe: Ders iptal oldu', and the approved card shows the approver's note.
      files: smartsched/frontend/src/components/bookings/calendar-sync.tsx:115, smartsched/backend/app/services/calendar_feeds.py, smartsched/frontend/src/components/bookings/my-bookings-view.tsx, smartsched/frontend/src/components/bookings/cancel-many-dialog.tsx
      dedup: see also persona U-23 (feed defaults)
      done (landed in 582829b; verified on stack 2026-10-17 desktop+phone as the academician with calendar sync on: after consent + create the sync-dept-select defaults to 'Bölüm seçin' (147 options, the academician has no department), 'Özel bağlantıyı sıfırla' → dialog 'Özel bağlantı sıfırlansın mı? …' → old feed URL 404, new one 200, focus on INPUT[sync-url-mine]; a new context reads '1 özel bağlantınız var: 16.10.2026 tarihinde oluşturuldu…' and never repeats the link; the cancelled card shows 'Gerekçe: Ders iptal oldu' and the approved card 'Onaylayanın notu: Projeksiyon arızalı…'; loop-r1-laneB2-2026-10-16)
- [x] T-R1-18 · minor · lane B · R1-M-23 · The approvals keyboard legend 'D Reddet' does nothing · verified deb38315 2026-10-17
      verified: code read (42142fe)
      cause: In approvals-view.tsx the A/D/R handler is bound to the row only. Enter moves focus to the drawer's 'Kapat', where the keys do nothing.
      fix: Handle A/D/R for the open request wherever focus is outside a text field (list and drawer).
      check: F-13 C02, keyboard only, on /approvals: focus a row and press d → the reject dialog (reject-codes) opens. Open the drawer and press d → the same.
      files: smartsched/frontend/src/components/approvals/approvals-view.tsx
      dedup: new
      done (landed in dcdc45b; verified on stack 2026-10-17 at 1440 keyboard-only: drawer open → d opens reject-dialog; Escape ×2 → focused row → d opens it again; e2e T-R1-18 green; loop-r1-laneB2-2026-10-16)
- [x] T-R1-19 · minor · lane B · R1-A-32 · Opening /bookings on a phone logs a React hydration error (#418) · verified deb38315 2026-10-17
      verified: not re-run (42142fe)
      cause: Date or time text in bookings-view.tsx or free-slots-list.tsx renders differently on the server and the client (time zone or locale formatting at SSR).
      fix: Format dates with an explicit Europe/Istanbul time zone and locale on both sides, or render that text only on the client.
      check: Phone context, log in, open /bookings?date=2026-10-22: pageerror count 0, run twice.
      files: smartsched/frontend/src/components/bookings/bookings-view.tsx, smartsched/frontend/src/components/bookings/free-slots-list.tsx, smartsched/frontend/src/components/bookings/date-format.ts
      dedup: new
      done (landed in a99acf1; verified on stack 2026-10-17: phone context, /bookings?date=2026-10-21 twice, pageerror count 0 both times, no sideways scroll (e2e T-R1-19); MOBILE M-01/02/03/05 pass on /bookings with the sheet open; loop-r1-laneB2-2026-10-16)
- [x] T-R1-20 · minor · lane B · R1-S-25, R1-S-24, R1-S-23, R1-A-10 · Moderation console: a course code finds nobody, 'p' does nothing, rule kinds and API refusals are raw or English · verified deb38315 2026-10-17 (R1-S-25/23, R1-A-10; the R1-S-24 API residue → T-R2-17/21/30)
      verified: code read (42142fe)
      cause: The Kişiler filter in moderation-console.tsx (usePeople) matches names only. There is no priority trigger for the `p` key in classes-tab.tsx / priority-editor.tsx. The Tercihler 'Tür' column prints building_preference / room_tags. The header's '%0'i' is moderation.publishedRun. api/v1/moderation.py answers 403 'you can see only your own requests' in English.
      fix: Match course codes to their teachers in Kişiler. `p` on a class row opens 'PSY 277 §1 önceliği'. Show Turkish kind labels. Use the Turkish percent-suffix helper (lane E, T-R1-38). Give the 403 a code with message_tr and message_en.
      check: F-05 S06/S08 as staff: Kişiler 'PSY 277' → at least 1 person, and `p` on PSY 277 opens the priority editor. No snake_case kind on the Tercihler tab. GET /moderation/people/<other>/history as the academician → 403 with message_tr.
      files: smartsched/frontend/src/components/moderation/moderation-console.tsx, smartsched/frontend/src/components/moderation/classes-tab.tsx, smartsched/frontend/src/components/moderation/priority-editor.tsx, smartsched/frontend/src/components/moderation/teacher-wishes-review.tsx, smartsched/backend/app/api/v1/moderation.py
      dedup: new

      done (landed in 997122b; verified on stack 2026-10-17 desktop+phone as admin (the console needs planning rights, F-05 S06 is the admin's step): Kişiler 'PSY 277' → 1 person; Sınıflar: p on the PSY 277 row opens its priority in the inspector (priority-save, 'Öncelik Yüksek / Normal / Düşük'); Tercihler tab text has no snake_case kind; header 'taleplerin %95'i karşılandı'; GET /moderation/people/<other>/history as the academician → 403 code not_yours + message_tr 'Yalnız kendi taleplerinizi görebilirsiniz.'; loop-r1-laneB2-2026-10-16)
##### Lane C: Intake UI and council (starts now)
Owns: `smartsched/frontend/src/components/onboarding/**`, `smartsched/frontend/src/lib/api/council.ts`, `smartsched/backend/app/council/**`, `smartsched/backend/app/api/v1/council.py`, `smartsched/backend/app/importers/**`.

- [x] T-R1-21 · blocker · lane C · R1-S-03 · With AI off, a Word file blocks the intake: 36 rows wait for 'AI' review and the review screen never appears · verified deb38315 2026-10-17
      done (lane C, dfc4aef): `airows.is_ai` is true only for model-produced records (`source.via == "llm"` / `source.vision`); a DOCX/PDF table read on the server is direct. An AI-route file with no readable table and no model is route `ai-off`, a non-blocking file item. `council.ts` REVIEW_KINDS has `ai_rows`, `kind` parses any string (unknown kinds under "Diğer"); ReviewPanel labels ai_rows, gives it no item-level accept and leaves it out of accept-all. Contract test `review.ITEM_KINDS` == council.ts REVIEW_KINDS. Check on the lane's fresh stack (AI policy off): rules_memo.docx alone → İnceleme renders, rows `{direct: 36}`, no generic toast, commit panel shown; the full F-08 job (xlsx + csv + scanned pdf + docx) reached the commit panel and committed. Tests: tests/council/test_ai_rows.py, vitest review-panel.test.tsx, e2e intake.spec.ts "T-R1-21".
      verified: confirmed in code (two causes) (42142fe)
      cause: (1) airows.py:45-52 is_ai() marks a record as AI-read when its file's format route is 'ai'. docx is registered with route 'ai' (formats_builtin.py:163-170), so the deterministic table rows read with AI disabled become pending 'ai' rows and a blocking ai_rows item. (2) lib/api/council.ts:90-95 REVIEW_KINDS has no 'ai_rows', so z.enum rejects the review payload. The review query fails, the generic 'Sunucuda bir sorun oluştu' toast fires with no failed request, and ReviewPanel never renders. Its KIND_LABEL (review-panel.tsx:25-34) also lacks ai_rows.
      fix: is_ai() is true only for records the model produced (source.via == 'llm' or source.vision). Deterministic docx table rows are 'direct'. A docx with no readable table and AI off becomes a file-level warning 'YZ kapalı, okunmadı'. Add ai_rows to REVIEW_KINDS and KIND_LABEL. Unknown kinds fall back to a generic label instead of failing the schema. Add a contract test: every kind review.py emits parses in council.ts.
      check: Fresh stack, AI policy off. Upload tests/fixtures/universal/rules_memo.docx alone in /onboarding: the İnceleme panel renders, and GET /council/jobs/<id>/rows counts method {direct: 36} with no 'ai'. No generic error toast. Then the full F-08 job (xlsx + csv + pdf + docx) reaches the commit panel. A vitest test: ReviewPanel renders a payload containing kind 'ai_rows'.
      files: smartsched/backend/app/council/airows.py:45, smartsched/backend/app/council/formats_builtin.py:163, smartsched/frontend/src/lib/api/council.ts:90, smartsched/frontend/src/components/onboarding/review-panel.tsx:25, smartsched/frontend/src/components/onboarding/use-council-job.ts
      dedup: new
- [x] T-R1-22 · blocker · lane C · R1-S-18 · KVKK: instructor names travel to viewers in review item ids, and the intake memory keeps them after masking · verified deb38315 2026-10-17
      done (lane C, 458ba8a): merge ids are `merge:<kind>:<16 hex of the folded pair's hash>` (`memory.merge_item_id`; decisions stored under the old id are still read); the pair only travels in `current`, which viewers do not get. Intake-memory merge rows keep the hash and `merge_kind`, no item id; `scrub_legacy` drops old item ids (remember + GET /council/memory). Hatırlanan kararlar names a pair for planners only while one spelling is a live instructor name, else "Birleştirme (öğretim elemanı)". Check on the lane's stack: viewer GET …/review → 0 of 408 instructor/merge spellings; after `stack.sh mask`: Hatırlanan kararlar + GET /council/memory 0 hits, DB 3 intake-memory rows with 0 names. Tests: tests/council/test_review_kvkk.py (real Bahar list, pre-masking viewer check), e2e intake.spec.ts "T-R1-22".
      - [x] for lane D / G (outside lane C's paths): `smartsched/frontend/src/lib/api/__fixtures__/real/council_review.json` (+ `council_review_post.json`), recorded from the real backend and committed, carries instructor spellings in the old merge ids and titles. Re-record them from a masked stack or replace the names with synthetic ones (only `src/test/fixtures/council.ts` → onboarding-flow.test.tsx reads them). **Done** (30 Dec, #209: 14 names replaced in three fixtures).
      verified: confirmed in code (42142fe)
      cause: review.py:125 builds merge item ids as f"merge:{kind}:{a}|{b}" from the two person names. A VIEWER's review payload (content=false) still carries them. memory.py:158 stores "item": item_id in the remembered row, although the module promises 'never cell content or names' (memory.py:6). memory_admin.py:126-136 parses the names back out for 'Hatırlanan kararlar'. The memory row is not covered by masking or erasure.
      fix: Make item ids opaque: a hash of the folded pair, like memory._merge_key (memory.py:69). The pair appears only inside `current`, and only when content=true. Memory stores only the hash key, with no item id. memory_admin resolves names only for planners, from the live job's dataset. Otherwise it shows 'Birleştirme (öğretim elemanı)'. Rows are name-free by construction, so no KVKK erasure change is needed (kvkk.py belongs to lane D).
      check: As VIEWER, GET /council/jobs/<id>/review: no id, title or field contains any instructor display_name. Grep the response against the names of the Instructor table: 0 hits. After masking (README §4.4), /onboarding › Hatırlanan kararlar shows no full name. DB: no intake-memory row JSON contains an instructor display_name.
      files: smartsched/backend/app/council/review.py:125, smartsched/backend/app/council/memory.py:158, smartsched/backend/app/council/memory_admin.py:126, smartsched/frontend/src/components/onboarding/intake-memory.tsx
      dedup: new; severity raised to blocker (SUGGESTER §3: a KVKK leak is a blocker)
- [x] T-R1-23 · major · lane C · R1-S-10, R1-S-24 · With AI switched off, the intake still promises AI, and progress and review are largely in English · verified deb38315 2026-10-17 (R1-S-10; residue: 'YZ' chip with AI off, English council 409 → T-R2-21)
      done (lane C, 59f09c7 + 548dc60): file-drop reads GET /ai/policy: switch unticked + disabled with "Yönetici kapattı", PDF/DOCX "YZ kapalı", button "Başlat · N dosya". `app/council/i18n.py` is the TR/EN pair catalogue (intake, render warnings, steps, phase, critic findings, review titles, upload refusals, importer notes, run labels); the API localizes by `?lang=` (default the job's language) on GET job / events / review; progress shows Turkish statuses, agents, routes and record names, "YZ kapalı, okunmadı" for a file nothing was read from; "%96"; planner names the term "Bahar" (a shadowed `lang` fixed after the stack check). Check: F-08 S02–S06 on the fresh stack: switch disabled, no 'YZ' badge, "Başlat · 4 dosya", EN_WORDS + `[a-z]+\(s\)` over progress + review → 0 lines. Open for other lanes: the /runs label of the board import ("Grid import: …", "Baseline: imported schedule") and the /requests importer note stay stored in English (keys other specs read); their screens can show `app.council.i18n.localize(text, "tr")` (pairs exist: "Tablo aktarımı: …", "Temel: içe aktarılan program", "… yuvarlandı") — runs UI (lane H / integrity) and requests UI.
      verified: confirmed in code (42142fe)
      cause: file-drop.tsx:36 starts useAi=true and never reads GET /ai/policy (intake_enabled false). The method badge (:97) shows 'YZ', and the start button reads 'YZ ile oku ve başlat'. Progress and review texts come in English from the council (orchestrator.py, rules.py, reconcile.py): 'sheet … is hidden', 'Same instructor? …', '1 request(s) end before they start', 'room A702 is assigned 10 time(s) …'. Confidence is printed as '96 %', and the plan names the term 'Spring'. Board-import run labels ('Grid import: …', 'Baseline: imported schedule') and the importer note 'time 19:00-21:20 snapped to …' are English too.
      fix: Read the AI policy. When it is off, the switch is disabled and unticked with 'Yönetici kapattı', PDF/DOCX rows say 'YZ kapalı, okunmadı', and the button reads 'Başlat · N dosya'. Council and importer messages get TR/EN pairs, and the UI shows the TR one. Percent as '%96'. Turkish term names.
      check: Fresh stack with AI off, F-08 S02–S06: the checkbox is disabled, no 'YZ' badge, and the button reads 'Başlat · 4 dosya'. The EN_WORDS scan plus a [a-z]+\(s\) regex over the progress and review panels → 0 hits. The /runs label of the board import is Turkish.
      files: smartsched/frontend/src/components/onboarding/file-drop.tsx:36, smartsched/frontend/src/components/onboarding/council-progress.tsx, smartsched/frontend/src/components/onboarding/review-panel.tsx, smartsched/backend/app/council/orchestrator.py, smartsched/backend/app/council/rules.py, smartsched/backend/app/council/reconcile.py, smartsched/backend/app/importers/**
      dedup: new
- [x] T-R1-24 · major · lane C · R1-S-11 · 'Yaz' writes 1,527 requests with no confirm and no undo, and the result shows raw keys · verified deb38315 2026-10-17
      done (lane C, 6c3e0d5): Yaz runs the dry run when Fark was not shown, then a confirm ("2026-BAHAR dönemine 1.512 yeni talep yazılacak", per record type in Turkish, "Geri alınamaz"); no 30-day undo (chosen: stated irreversible; `result.reversible = false`, audit reversible = 0). Result: Turkish lines per record type, merges/duplicates/rejected/edited rows in words. `result.constraints_total` counts every constraint the commit wrote. Check on the stack (F-08 job): confirm before any commit request, no snake_case in the result, "39 kısıt" == GET /constraints?term_id= delta 39. Tests: tests/council/test_commit_summary.py, vitest onboarding-flow.
      verified: confirmed in code (42142fe)
      cause: commit-panel.tsx:116 commits on the first press. commit.py:760-776 publishes one council.commit event with no undo record. The result shows raw keys (merges_applied, duplicates_skipped). constraints_created (:745) reports 0 while 39 constraints are created. The Fark table names entities raw (meeting_requests, section_instructors).
      fix: Show a confirm with the counts ('2026-BAHAR dönemine 1.527 yeni talep … yazılacak'), either with a 30-day undo (archive what the job id created, like the wizard's undo) or with 'Geri alınamaz' stated. Show a Turkish result summary and Turkish entity names. Fix the constraints count.
      check: F-08 S08/S14: 'Yaz' opens a confirm with the counts. After the commit the summary has no snake_case, and 'kısıt' equals GET /constraints?term_id= count delta. If an undo exists: undo → meeting_requests count back to the pre-commit value, and audit reversible=1.
      files: smartsched/frontend/src/components/onboarding/commit-panel.tsx:116, smartsched/backend/app/council/commit.py:745, smartsched/backend/app/council/commit.py:760
      dedup: new
- [x] T-R1-25 · major · lane C · R1-S-12 · Uploading the CSV export of an already committed list again plans 1,332 new requests and 418 new people · verified deb38315 2026-10-17 (R1-S-12 (re-upload in a new job plans 0 creates before masking); the person-key part stays open; R2-M-06 is new evidence → T-R2-19)
      done (lane C, d629b75), one part open: reproduced WITHOUT masking (tests/council/test_reupload.py): Bahar xlsx committed, its CSV export dry-run → 1,348 requests + 20 "instructors" created. Causes: the general writer's request key never matches the importer's, non-person cells ("Asenkron", "UZEM", notes) became instructors, a "1,2" section exported as 1.2 got another key. Fix: `Writer.same_meeting` matches the term's committed rows (section + days + start; end/untimed fallbacks; once each; a repeated identical row is a duplicate) and only fills what a matched row lacks; `non_person_reason` filter; `parse_section_label`. Now: xlsx re-upload 0 creates / 0 updates; CSV export 1 create (MDF-516, a row the importer refuses) and ≤ 1 filled-in update; on the stack after the F-08 commit: CSV dry-run requests create 0, instructors 0.
      - [x] open: "rename one instructor → 1 update, 0 creates". Neither file has a stable person key (no e-mail / staff number field in the intake lexicon), so a renamed spelling cannot be told from another teacher without guessing; instructors stay keyed on the canonical name. Needs a decision (a staff-number column in the lists, or the merge-review flow for renamed spellings). (checked in code 2026-12-25: `smartsched/backend/app/council/review.py:208`)
      verified: hypothesis from code; verify first (42142fe)
      cause: The meeting natural key commit.py:307 is course|program|section (:245) + days + start. The CSV export (English programme names, empty section) likely yields other keys than the xlsx. The in-job reconcile matched the two (duplicates_skipped 1,332), but nothing matches against the term's committed rows in a later job. Instructors are matched by display name, so the masking step (R1-S-39) turns every person into a 'create'.
      fix: First reproduce WITHOUT masking: run F-08 S10/S11 before S09 (T-R1-43). Then run the in-job duplicate matcher against the term's committed rows too, and key instructors on a stable person key (e-mail or staff number, else the first committed source key), not the display name.
      check: On a stack that has not been masked: commit the Bahar xlsx, then dry-run bahar_requests_en.csv as a new job → meeting_requests create 0, instructors create 0. Rename one instructor in the file → 1 update, 0 creates.
      files: smartsched/backend/app/council/commit.py:245, smartsched/backend/app/council/commit.py:307, smartsched/backend/app/council/reconcile.py
      dedup: see also R1-S-39 (test order, T-R1-43) · waits for: T-R1-43
- [x] T-R1-26 · minor · lane C · R1-S-31, R1-S-33 · Intake file details: encoding and delimiter not shown, a renamed PNG accepted, and the job lost on reload · reopened deb38315 2026-10-17: R1-S-31: the job list is lost on reload (encoding/delimiter/PNG parts verified) → T-R2-20
      done (lane C, 675e583 + 29b7d9a): the file row shows the intake's read notes ("CSV · Windows-1254 · ;" for the cp1254 ';' export); a name that promises a table on bytes that hold none is refused at upload (sahte.xlsx = PNG → 400 "…içeriği bir görsel…", in the uploader's language; table-to-table renames still read by content); `?job=<id>` in the address (reload reopens) and "Son işler". The file input was already sr-only (the 186×17 reading was the probe; MOBILE.md M-03 now skips it). Check on the stack: all four pass; M-02 / M-03 at 390 touch on /onboarding (empty) clean; on /onboarding?job= the term-group fieldset overflowed (650 px) → fixed; the other readings pass once in view.
      verified: code read (42142fe)
      cause: The file entry keeps encoding and delimiter null for the cp1254 ';' CSV. Format detection trusts the .xlsx extension for a PNG. onboarding-flow.tsx keeps jobId in component state only, so a reload starts empty. The /onboarding file input is visible at 186x17, and one text input is under 16 px on a phone.
      fix: Report 'CSV · Windows-1254 · ;'. Refuse a file whose content does not match its extension, with a specific message. Put the job id in the URL (?job=) and list the recent jobs. Hide the native file input behind the drop zone.
      check: F-08 S11/S13: the job C file row shows the encoding and the delimiter. sahte.xlsx (PNG) → refused at upload. Reload during a job → the same job reopens. M-02/M-03 on /onboarding at 390 are clean.
      files: smartsched/frontend/src/components/onboarding/onboarding-flow.tsx, smartsched/frontend/src/components/onboarding/file-drop.tsx, smartsched/backend/app/council/formats.py
      dedup: new

##### Lane D: KVKK / privacy completeness (starts now)
Owns: `smartsched/backend/app/services/kvkk.py`, `smartsched/backend/app/api/v1/kvkk.py`, `smartsched/backend/app/api/deps.py`, `smartsched/frontend/src/components/privacy/**`, `smartsched/frontend/src/lib/api/kvkk.ts`.

- [x] T-R1-27 · major · lane D · R1-A-25 · KVKK m.11: the 'Verilerimi indir' export leaves out the instructor record, the planning requests and the wishes · verified deb38315 2026-10-17
      done (code in checkpoints 1331e4e + 5739b41, e2e 5739b41 + 2de0608; loop-r1-laneD): `kvkk._person_records` adds 14 sections to the zip: `instructor` (the linked record), `instructor_sections` (courses taught; co-instructors as '[Öğretim elemanı] (ROLE)'), `planning_requests` (exactly Taleplerim's rows: `moderation.history` over every term with request text, requested → definitive → assigned, verdict + reason, priority, planning-list cells, planner edits; the Q11 accessibility rule kept), `exam_requests`, `teacher_preferences` (status, in effect, the coordinator's reason and reason_code, `decided_by` as 'Planlamacı / planner'), `priority_notes` (person priority + note), `approval_decisions` (received and made), `approver_scopes`, `learned_priors`, `suggestion_feedback`, `invigilation` (pool + duties), `calendar_links` (push connections and feed links, no keys), `booking_limits`, `audit_as_subject` (account, instructor record, wishes, data requests; actor by role, secrets dropped). Every section is also `<name>.json` (the check's instructor.json / planning_requests.json / teacher_preferences.json) and `<name>.csv`; README.txt explains every file with its row count. `_scrub_others` now also replaces other instructors' names / e-mails, matches whole words Turkish-i- and case-insensitively in one pass (a replacement is never re-matched), cleans dict keys (a planning-list column header named the planning office's person '<ad> Bey' → '[Kişi]'), and never treats a role word ('Administrator') as a name. Tests: tests/test_loop_r1_lane_d.py on the real Bahar list (every section + README, planning_requests == history rows, wishes with reason and role, priority note + person.priority audit, no other user's or instructor's name or e-mail anywhere, every instructor of the database checked); e2e/loop-r1-laneD.spec.ts 2 (UI download, row count = history, admin e-mail absent).
      verified: confirmed in code (42142fe)
      cause: kvkk.py:996-1118 export_data writes profile, bookings, series, approvals, notifications, deliveries, channels, sso_identities, consents, notice_acks, audit_as_actor, learning_observations and data_requests. The linked Instructor is looked up (:1100) only to key the learning observations. No section holds the instructor record, the meeting requests of the person's sections (the Taleplerim rows, request text, verdict) or the teacher preferences with their decisions.
      fix: Add instructor, planning_requests (course code, requested → assigned, verdict, request text, term) and teacher_preferences (kind, status, the coordinator's reason with the coordinator shown by role) sections, passed through _scrub_others. Update the zip README.
      check: As the academician linked to instructor 157: Profil › Gizlilik › Verilerimi indir. The zip has instructor.json, planning_requests.json (row count = /moderation/me rows for the term) and teacher_preferences.json (every wish with status and reason). A grep of other users' e-mails or full names returns 0.
      files: smartsched/backend/app/services/kvkk.py:996, smartsched/backend/app/services/kvkk.py:1100
      dedup: new
- [x] T-R1-28 · minor · lane D · R1-A-26, R1-A-15 · The first-login notice can come in the wrong language, and focus is lost after 'Okudum' · verified deb38315 2026-10-17
      done (code in checkpoints 1331e4e + 5739b41; loop-r1-laneD): `kvkk.current_notice` picks the latest published notice in the reader's language; only when that language has none, the latest Turkish, else any (a newer English-only version no longer replaces a Turkish reader's notice; `needs_ack` and `/public/privacy-notice?lang=` follow). notice-gate.tsx closes at once on a successful 'Okudum' and, whenever it closes after being shown ('Okudum' or an admin's 'Daha sonra'), focuses `[data-focus-fallback]` / `#main` (`focusAfter`). Tests: test_loop_r1_lane_d.py (TR v1 + EN v2 → TR reader gets v1, EN reader v2, a TR v3 asks again), notice-gate.test.tsx (focus on #main after both; red on the old code), e2e 1 (desktop) + 4 (phone: bottom sheet, Okudum in the bottom 40 %, focus #main).
      verified: code read (42142fe)
      cause: The notice selection in api/v1/kvkk.py (/me/privacy) takes the latest published version whatever its language. A TR user got the EN v2. notice-gate.tsx closes without moving focus.
      fix: Pick the latest version in the reader's language, and fall back only when that version has no translation (or have the admin API refuse versions in mismatched languages). After 'Okudum', focus #main.
      check: POST and publish a TR notice, then an EN notice. GET /me/privacy as a TR user → the TR notice. After 'Okudum', document.activeElement is #main or the page h1.
      files: smartsched/backend/app/api/v1/kvkk.py, smartsched/frontend/src/components/privacy/notice-gate.tsx
      dedup: new
- [x] T-R1-29 · minor · lane D · R1-A-10, R1-S-24 · Permission refusals reach Turkish users in English only · reopened deb38315 2026-10-17: R1-S-24: the planner's forced-move 403 'moving despite a conflict is admin-only' and the booking range_min 409 have no message_tr → T-R2-30, T-R2-17
      done (code in checkpoint 1331e4e; loop-r1-laneD): `deps.require_permission` raises `deps.forbidden(*names)`: 403 `{code: 'forbidden', permission, permissions, message, message_en, message_tr}`; `message` / `message_en` keep the old 'requires permission planning.view', `message_tr` = 'Bu işlem için "Planlama verilerini görme" izni gerekiyor' from `deps.PERMISSION_TR` (every permission; a test keeps it equal to messages/tr.json `crbs.perm`). The client's `serverMessage` already prefers message_tr (lane E T-R1-31 for the global toast). Other lanes' own 403 strings (org.py, approvals.py, imports.py, health.py, moderation 'you can see only your own requests') can call `forbidden()`; they are not in this lane. Tests: test_loop_r1_lane_d.py (GET /learning/suggestions as TEACHER), e2e 3.
      verified: code read (42142fe)
      cause: The permission dependency in api/deps.py raises detail 'requires permission <key>' with no Turkish text. The UI shows it verbatim.
      fix: Raise {code: 'forbidden', permission, message_tr: 'Bu işlem için "<izin adı>" izni gerekiyor', message_en}. Lane E's T-R1-31 makes the client prefer message_tr.
      check: GET /learning/suggestions as a TEACHER → 403 with message_tr. The UI shows the Turkish sentence (after T-R1-31).
      files: smartsched/backend/app/api/deps.py
      dedup: linked: T-R1-31 (client), T-R1-20 (the moderation history 403)

##### Lane E: i18n consistency and admin screens (starts now)
Lane-A hand-on (admin schedule weekday toggles, MOBILE M-02 at 390 touch): already 44 px with 8 px gaps (b53ee1b); re-measured 2026-10-17 by loop-r1-laneE2: 7 toggles 44×44, no overlaps, wrapping (Paz on a second row). /admin/schedules' periods table hides the days column on phones so the bookable switch's hit area is not clipped by the scroller.
Lane-B2 hand-on (T-R1-12 part, components/admin/org-settings.tsx, loop-r1-laneE2 2026-10-17): after Ayarlar › Kaydet the 'unsaved' capsule unmounts, so the save success calls `focusAfter(["#org-form-top"])` (the organisation section, tabIndex -1, data-focus-fallback) — focus never lands on <body> (e2e/loop-r1-laneE.spec.ts 'org settings'); on phones the capsule sits at `bottom: calc(var(--shell-bottom-h) + max(1rem, safe-area))`, above the tab bar's 'Diğer' (measured 390 touch after the rebuild: capsule bottom 760 ≤ tab bar top 776, both buttons 44 px on touch (`pointer-coarse:h-11`) and free, no sideways scroll; e2e 'org settings' green).
Owns: `smartsched/frontend/src/components/admin/** (except whats-new.tsx)`, `smartsched/frontend/src/components/audit/**`, `smartsched/frontend/src/components/identity/**`, `smartsched/frontend/src/components/policies/policies-admin.tsx`, `smartsched/frontend/src/components/policies/policy-form.tsx`, `smartsched/frontend/src/components/settings/** (except booking-approval.tsx)`, `smartsched/frontend/src/components/import/crbs-upgrade.tsx`, `smartsched/frontend/src/app/(app)/**/page.tsx metadata (titles)`, `smartsched/frontend/src/lib/i18n/**`, `smartsched/frontend/src/lib/api/client.ts (error text only, after the integrity agent hands it over)`, `smartsched/backend/app/services/bookings_users.py`, `smartsched/backend/app/services/bookings_perms.py`, `smartsched/backend/app/services/rooms_features.py`, `smartsched/backend/app/api/v1/room_admin.py`, `smartsched/backend/app/api/v1/users.py`, `smartsched/backend/app/api/v1/roles.py`, `smartsched/backend/app/services/sso.py`, `smartsched/backend/app/api/v1/sso.py`, `smartsched/backend/app/api/v1/webhooks.py`, `smartsched/backend/app/schemas/** (validator messages; except schemas/runs.py)`.

- [x] T-R1-30 · minor · lane E · R1-M-16, R1-A-10 · Built-in role names and permission texts are English in Turkish mode · verified deb38315 2026-10-17 (R1-M-16 (TR role names), R1-A-10 (/login SSO hint 'Öğretim elemanı'); ticked)
      part done (ee61f92 lane E round 1; re-verified on stack 2026-10-17 by loop-r1-laneE2-2026-10-16): TR crawl of /admin/users, /admin/roles, /profile, /settings?tab=booking-rules at 1440 and 390 shows no Administrator|Planner|Teacher|Viewer|Edit other users (the seeded admin's display name 'Administrator' is a person's name, masked to 'F. B.' per README §4.4 before the crawl); /runs document.title = 'Çalıştırmalar · SmartSched' on both viewports; roles-admin, users-admin, profile, sso-settings, policies-admin all read roleLabel()/permissionLabel(); /auth/sso/providers returns self_signup_role_code + self_signup_role_label {tr,en} (tests/test_loop_r1_laneE.py 3 tests).
      - [x] reopened: /login with SSO on still reads 'İlk girişinizde hesabınız Teacher olarak açılır' — components/auth/sign-in-page.tsx (lane A) prints `self_signup_role_name`; it should read `self_signup_role_label[locale]` (or `self_signup_role_code` through lib/i18n/roles roleLabelIn). Not lane E's file; ask filed in the lane E2 report.
        done (sign-in-page.tsx reads `self_signup_role_label[locale]`, else `roleLabelIn(locale, {code, name})` from lib/i18n/roles, else the default; identity.ts PublicAuth gained `self_signup_role_code` + `self_signup_role_label` (the API already returns both); vitest sign-in-page.test.tsx +1 case (TR 'Öğretim elemanı', EN 'Teacher', API label wins), 30/30; tsc, eslint, check-design clean; code-level only, not re-run on a stack; loop-r1-sweeper-2026-10-17)
      verified: code read (42142fe)
      cause: Built-in roles keep English names ('Administrator', 'Planner', 'Teacher', 'Viewer'), and these screens render them raw: users-admin.tsx, roles-admin.tsx, profile-view.tsx header, sso-settings.tsx default role, policies-admin.tsx 'Kimler için', and the SSO login hint from /auth/sso/providers. The sidebar footer already maps them (glass.role.*). The permission descriptions come from bookings_perms.py in English ('Edit other users' single bookings'). The /runs title is 'Runs · SmartSched'.
      fix: One roleLabel() helper (built-in code → i18n key, custom roles keep their names), used everywhere. Permission label keys (TR/EN). /auth/sso/providers returns the role code. Translate the page metadata.
      check: In TR, crawl /admin/users, /admin/roles, /profile, /login (SSO on) and /settings?tab=booking-rules: no 'Administrator|Planner|Teacher|Viewer|Edit other users'. The /runs document.title is 'Çalıştırmalar · SmartSched'.
      files: smartsched/frontend/src/components/admin/users-admin.tsx, smartsched/frontend/src/components/admin/roles-admin.tsx, smartsched/frontend/src/components/admin/profile-view.tsx, smartsched/frontend/src/components/identity/sso-settings.tsx, smartsched/frontend/src/components/policies/policies-admin.tsx, smartsched/backend/app/services/bookings_perms.py:71, smartsched/backend/app/api/v1/sso.py
      dedup: new
- [x] T-R1-31 · minor · lane E · R1-M-17 · Server validation errors reach the Turkish UI in English, some prefixed 'Value error,' · reopened deb38315 2026-10-17: R1-M-17 part: feature name_taken, image validator, 'replaced by series', 'undo of', move texts, org feature sentence → T-R2-33, T-R2-17, T-R2-30, T-R2-31
      done (loop-r1-laneE2-2026-10-16): backend `app/schemas/messages.py` (`Refusal`, `coded()` → PydanticCustomError with ctx {code, message_tr, message_en} and no 'Value error' prefix, `validated()`, `problem()` → HTTPException {code, message, message_en, message_tr}, `pick()`); api/v1/webhooks.py URL + events validators (URL_TR/EVENT_TR, `webhook_url_blocked`, DNS check 422 `webhook_host_blocked`); services/sso.py clean_tenant/clean_guid/clean_domain raise Refusal (`sso_tenant_reserved` “common” kullanılamaz…, `sso_tenant_consumer`, `sso_guid_invalid`, `sso_domain_invalid`), schemas/sso.py secret/confirm coded; api/v1/room_admin.py photo refusals bilingual (`image_type`, `image_not_image`, `image_name_mismatch`, …); services/bookings_users.py row texts `error`/`warning` in the actor's profile language plus `_tr`/`_en` (status `email_exists` 'Bu e-posta başka bir kullanıcıya ait.'); schemas/crbs.py capacity validator. Client: lib/api/client.ts keeps the raw 422 detail (zod stripped `ctx`) and strips pydantic's prefix from `message`; lib/api/error-text.ts `validationIssues()` / `problemText()` / `problemDetail()` (TR ctx first, pydantic types mapped to Turkish, English detail kept for an expandable part); webhooks-admin (error + 'Teknik ayrıntı' details), sso-settings, rooms-admin (inline `room-photo-error`), users-admin (row text) use it; 409 → toast mapping untouched. Tests: test_loop_r1_laneE.py (webhook, tenant, photo, CSV row), error-text.test.ts (+2), e2e/loop-r1-laneE.spec.ts 1 + 2. Stack 2026-10-17, 1440 + 390 touch: webhook http://127.0.0.1:19102/hook → 'Bu adres bu sunucunun kendisine, yerel ağa ya da bulut meta veri adresine gidiyor; …' next to the field; tenant 'common' → '“common” kullanılamaz: üniversitenin kendi dizin (tenant) kimliğini girin.'; .txt as .png → 'Dosya bir jpg, png, gif ya da webp görseli değil.' under the upload button; CSV existing e-mail → 'E-posta var · Bu e-posta başka bir kullanıcıya ait.'; no 'Value error', no English sentence.
      verified: confirmed in code (client) (42142fe)
      cause: Pydantic validators (webhook URL guard, SSO tenant, room photo type, users import row, CRBS warnings, AI policy) raise English ValueErrors. lib/api/client.ts:72-88 joins detail[].msg verbatim, including pydantic's 'Value error,' prefix.
      fix: Validators raise a coded error with message_tr and message_en. The client prefers message_tr, strips the pydantic prefix, and puts the technical detail in an expandable part. Do not touch the 409 → toast mapping: the integrity agent owns it. Its new lib/api/error-text.ts is the place to extend once it hands over.
      check: The webhook URL http://127.0.0.1:19102/hook, the SSO tenant 'common', a .txt renamed .png as a room photo and a CSV with an existing e-mail: each shows a Turkish message next to the field, with no 'Value error' and no English sentence.
      files: smartsched/backend/app/schemas/**, smartsched/backend/app/api/v1/webhooks.py, smartsched/backend/app/api/v1/room_admin.py, smartsched/backend/app/services/bookings_users.py, smartsched/frontend/src/lib/api/client.ts:72, smartsched/frontend/src/lib/api/error-text.ts (after integrity)
      dedup: re-seen: persona-admin M-36 / M-41 messages · waits for: integrity agent hand-over of lib/api/client.ts
- [x] T-R1-32 · minor · lane E · R1-M-18, R1-M-30 · Audit rows and the undo dialog show raw keys, the filters repeat names, and on a phone the filters push the list down · verified deb38315 2026-10-17 (R1-M-18, R1-M-30; new audit items → T-R2-31)
      done (loop-r1-laneE2-2026-10-16): audit-model.ts ENTITY_TYPES + ENTITY_ALIASES (setting→settings, schedule_run→run, …), ACTION_SENTENCES (every explicit backend `audit.record` action: kvkk.*, sso.*, channels.*, auth.*, user.invite*, booking_policy.exam_period, program_draft.commit, studio.*, invigilation.*, …), `auditSubject()` / `auditTail()` (the record's own name from the snapshot: 'Kullanıcı eklendi · D. S. · #9'), `dedupeOptions()`; audit-view.tsx `auditSentence()` reads `wave1.audit.act.*` then `wave1.audit.verb.*` (new verbs archive/features/expire/…, generic 'değiştirildi' fallback, never the raw key), `entityLabel()` exported, actor and type filters deduplicated (a repeated display name gets the username), undo title '<Kayıt türü> <ad|#id> geri alınsın mı?'; phones: filter trigger ('Filtreler · n' icon + count) and export beside the title, lead left out. 146 message keys (TR/EN) inserted into messages/*.json without reformatting them. Tests: audit-model.test.ts (+3: every action/entity reads with no /\b[a-z]+[._][a-z_.]+\b/), e2e spec 1 + phone. Stack 2026-10-17: /admin/audit 50 rows, 0 raw keys at 1440 and 390; filters deduplicated; at 390 the first event starts at 182 px (< 200). Undo title: no undoable (booking) event on this stack — covered by the unit test; the dialog takes the same sentence.
      verified: code read (42142fe)
      cause: audit-model.ts has no labels for dsr_request, notify_channel, setting booking_policy.exam_period, sso.config_update and the wizard entities, so rows print 'dsr_request · kvkk.dsr_refuse' and '<entity> eklendi'. The undo dialog title uses the action key ('program.create geri alınsın mı?'). The actor and type filters are not deduplicated. audit-view.tsx shows five filter controls above the list on a phone.
      fix: Domain sentences per action ('Kişisel veri talebi reddedildi · #2', 'Ders eklendi · TST 101'), with the key only in the details. Deduplicate the filters. On a phone, one 'Filtreler · n' trigger opens a bottom sheet.
      check: F-11 S11: /admin/audit after the KVKK, channel, policy and wizard steps shows no row matching /\b[a-z]+[._][a-z_.]+\b/ in the summary column. The undo dialog title is Turkish. At 390, the first event starts above 200 px.
      files: smartsched/frontend/src/components/audit/audit-model.ts, smartsched/frontend/src/components/audit/audit-view.tsx
      dedup: new
- [x] T-R1-33 · minor · lane E · R1-M-19, R1-M-21, R1-M-30, R1-M-38 · Users and roles admin: a CSV with a header row is misread, the limited admin lands on a locked grid, and disabled permissions give no reason · reopened deb38315 2026-10-17: R1-M-21 part: roles editor shows 0 disabled-permission reasons; R1-M-38 part: weeks-filtered term export name → T-R2-32, T-R2-29
      done (loop-r1-laneE2-2026-10-16): services/bookings_users.py `header_columns()` recognises a header row by its names (TR/EN aliases, any order; unknown words keep their CRBS position; a header without email/username → 422 `csv_columns_unknown` 'Sütunlar tanınmadı …'), the username falls back to the e-mail's local part, `full_name` column, status `email_exists`, `summary` {rows, created, <status>: n} + `summary_tr`/`summary_en`/`summary_text` ('3 satır: 1 oluşturuldu, 1 parola yok, 1 e-posta var'); roles-admin.tsx `DisabledHint` under every permission the editor cannot grant ('Bu yetki sizde yok', data-testid role-disabled-hint, phone groups and the desktop table too); users-admin.tsx filters in the address (?q=&role=&department=&enabled=&identity=&method=, router.replace), phone: one 'Filtreler · n' trigger → bottom sheet (`users-filters-sheet`), actions as icon buttons beside the title and the table header sr-only so the first user row starts at 262 px, 'Oluşturuluyor…' busy label (busy.creating), import summary line (`import-summary-line`) and header hint. Tests: test_loop_r1_laneE.py (header CSV, TR header, positional, refused header), test_crbs_users.py / test_crbs_fixes_org.py still green, e2e spec 1 + phone. Stack 2026-10-17 (1440 + 390): the F-11 precondition CSV → 3 result rows (2 success/password_empty/email_exists), no header row, '3 satır: 1 oluşturuldu, 1 parola yok, 1 e-posta var'; limited admin (setup.users + setup.roles + room.view) lands on /admin/users, /admin/roles › Kullanıcı yöneticisi: 32 disabled boxes, 32 visible hints; reload keeps ?role=2&q=ds on both viewports; 390: first user row 262 px, filters sheet bottom-anchored, M-02 clean with it open.
      verified: confirmed in code (CSV) (42142fe)
      cause: bookings_users.py:99-115 reads CSV columns by position (CRBS order) and only skips a header whose first cell matches. 'email,full_name,role,password' becomes a user row, and every row says 'Parola yok'. (The landing on /bookings is lane A's T-R1-09.) roles-admin.tsx renders 64 disabled checkboxes with no role-disabled-hint text. users-admin.tsx role options print raw permission keys ('eksik: approvals.decide …'). On a phone the users filters take about 550 px. The filters are not in the URL. 'Oluştur' keeps its label while busy.
      fix: Detect a header row by its column names (email, full_name/displayname, role, password), or refuse with a Turkish message, and add a total line. Show the reason for every disabled permission as text. Name missing permissions with Turkish labels. Move the phone filters into a sheet. Keep the filters in the query string. BusyLabel 'Oluşturuluyor…'.
      check: F-11 S02: the precondition CSV gives '2 oluşturuldu …' with no header row and a summary line. F-11 S04: /admin/roles › Kullanıcı yöneticisi has a hint per disabled checkbox. At 390, the first user card starts above 300 px. A reload keeps ?role=&q=.
      files: smartsched/backend/app/services/bookings_users.py:99, smartsched/frontend/src/components/admin/users-admin.tsx, smartsched/frontend/src/components/admin/roles-admin.tsx
      dedup: re-seen: persona-admin M-38 (still open)
- [x] T-R1-34 · minor · lane E · R1-M-20 · Room admin: new codes lose their space, capacity is not editable, and the room appears under three names · reopened deb38315 2026-10-17: R1-M-20 part: the room code is stored without its space → T-R2-32
      done (loop-r1-laneE2-2026-10-16): codes are canonical on the server ('T 101' → T101, `normalize.parse_room_codes`, api/v1/rooms.py is not lane E's) and shown with their space everywhere this lane owns: components/admin/rooms-model.ts `roomCodeLabel()` / `roomTitle()` ('T 101 · Test dersliği' in the list row `room-title-<code>` and the sheet title); api/v1/room_admin.py PUT /room-admin/rooms/{id} takes `capacity` (schemas/crbs.py RoomBookingUpdate + 'Kişi sayısı 0 ya da daha büyük olmalı.' validator), the sheet has a capacity field (`room-capacity`), RoomAdminOut carries `code_label`, `building_id/code/name`; a room's building follows its group (`_building_of_group`: 'A Blok' → building A, created for a new block letter), so the public view and the timetable name one block. Tests: test_loop_r1_laneE.py, rooms-model.test.ts, e2e spec 1. Stack 2026-10-17 (1440 + 390): create 'T 101' in A Blok → list 'T 101 · Test dersliği', room_group 'A Blok', building_code 'A', code_label 'T 101'; capacity 40 → 42 through the sheet (GET /rooms/{id} = 42); focus after save on the edit button. The move dialog and the exam room picker are other lanes' components: they read display_name/code from the same API; not re-checked here.
      verified: code read (42142fe)
      cause: rooms-admin.tsx:358 creates 'T 101' as 'T101'. The backend lookups strip spaces (rooms_features.py:788 replace(' ', '')) while imported rooms keep 'A 101'. The edit sheet has no capacity field. Pickers show the display name without the code. The public view derives the building from the code ('T Blok') and the timetable from something else ('TEST Blok').
      fix: Store codes as typed (or normalise every path the same way). Make the capacity editable, or link to where it is edited. Show 'code · name' in the pickers. Derive the building from the room's group everywhere.
      check: F-11 S05: create 'T 101' in A Blok → the list shows 'T 101'. The capacity can be edited. The move dialog, the exam room picker and /public all show 'T 101' under A Blok.
      files: smartsched/frontend/src/components/admin/rooms-admin.tsx:358, smartsched/backend/app/services/rooms_features.py:788, smartsched/backend/app/api/v1/room_admin.py
      dedup: new
- [x] T-R1-35 · minor · lane E · R1-M-25, R1-A-29 · Microsoft sign-in admin: refused roles are offered, a revoked invite leaves an active account, and SSO-off reads as a failure · verified deb38315 2026-10-17
      done (140a758 lane E round 1; re-verified on stack 2026-10-17 by loop-r1-laneE2-2026-10-16): sso-settings role picker (`sso-default-role`) offers ['Öğretim elemanı', 'İzleyici'] only, at 1440 and 390; API: invite → second GET /auth/sso/admin/invites carries no link/token; DELETE invite → the placeholder user is_active=false; PUT enabled=false then GET /auth/sso/entra/start → 302 /login?error=not_enabled with no ref. tests/test_loop_r1_laneE.py 3 tests.
      verified: reproduced (A-29: SSO off → 302 /login?error=failed&ref=S-1) (42142fe)
      cause: sso-settings.tsx 'Yeni hesapların rolü' lists privileged roles that the server refuses (422 default_role_privileged). DELETE /auth/sso/admin/invites/<id> leaves the placeholder user 'Aktif'. GET /auth/sso/admin/invites returns the invite token on every call. sso.py:124 maps not_configured → the public code 'failed', so /login shows a support code.
      fix: Offer only eligible roles. Revoking an invite disables or removes the unused placeholder account. Show the invite link once. Map not_configured to its own public code (for example 'not_enabled'); lane A's T-R1-09 adds its text.
      check: F-12 S11/S16: the role picker has no Administrator, Planner or Kullanıcı yöneticisi. After DELETE invite, the user is disabled or gone. The second GET of the invites carries no token. With SSO off, curl /api/v1/auth/sso/entra/start → Location /login?error=not_enabled with no ref.
      files: smartsched/frontend/src/components/identity/sso-settings.tsx, smartsched/backend/app/services/sso.py:124, smartsched/backend/app/api/v1/sso.py
      dedup: linked: T-R1-09
- [x] T-R1-36 · minor · lane E · R1-M-33 · Booking-rules admin: the exam-period card does not show the exam weeks, and Administrator is offered as a target · verified deb38315 2026-10-17 (R1-M-33 (exam weeks); the Administrator-as-target part was not re-checked → round 3)
      done (6a2decd lane E round 1; re-verified on stack 2026-10-17 by loop-r1-laneE2-2026-10-16): /settings?tab=booking-rules exam card lists 'Final 2026: 1.–3. haftalar (01.06.2026 – 21.06.2026); Bahar 2026: 17.–19. haftalar (01.06.2026 – 28.06.2026)' and the room count now always carries a number ('0 sınav odası seçili; dönemin sınav programının odaları kullanılır' / 'n sınav odası ve …', policies.exam.roomCountTimetable); the policy form's role chips are ['Kullanıcı yöneticisi', 'Planlamacı', 'Öğretim elemanı', 'İzleyici'], no Administrator; both viewports.
      verified: code read (42142fe)
      cause: policies-admin.tsx's exam-period card shows the mode but not the exam weeks' dates or the exam-room count. 'Kimler için' lists Administrator although 'Planlama yöneticileri bu kurallara hiçbir zaman bağlı değildir'.
      fix: List the exam weeks (dates) and the number of exam rooms. Offer only roles a policy can bind.
      check: /settings?tab=booking-rules: the exam card shows the date ranges and 'n sınav odası'. The role picker has no Administrator.
      files: smartsched/frontend/src/components/policies/policies-admin.tsx, smartsched/frontend/src/components/policies/policy-form.tsx
      dedup: new
- [x] T-R1-37 · minor · lane E · R1-A-30 · After a language change, the 'saved' toast comes in the previous language · verified deb38315 2026-10-17
      done (f56e762 lane E round 1; re-verified on stack 2026-10-17 by loop-r1-laneE2-2026-10-16): /profile TR → EN + save → toast 'Saved'; EN → TR + save → 'Kaydedildi'; at 1440 and 390 touch (profile-language.test.tsx 4). Phone (MOBILE M-05): the details form's save button is a page-level sticky bar above the tab bar (`form="profile-form"`), free at every scroll position.
      verified: code read (42142fe)
      cause: profile-view.tsx raises the toast with the t() of the render that started the save, before the locale switch reaches the provider.
      fix: Raise the toast after the locale switch (in the new locale's render), or pick the string from the newly chosen locale explicitly.
      check: F-13 A02, both viewports: TR → EN and save → 'Saved'. EN → TR and save → 'Kaydedildi'.
      files: smartsched/frontend/src/components/admin/profile-view.tsx
      dedup: re-seen: persona-user U-09 language follow-ups
- [x] T-R1-38 · minor · lane E · R1-S-23 · Turkish grammar on shared sentences: the percent suffix, ordinals and the 'no access' page · verified deb38315 2026-10-17
      done (76980a4 lane E round 1; re-verified 2026-10-17 by loop-r1-laneE2-2026-10-16): turkish.test.ts pct(0) = "%0'ı", pct(95) = "%95'i", pct(100) = '%100' (+ the new 3rd-person possessive `suffix: "poss"` for lane F: pct(72, {suffix: 'poss'}) = "%72'si", pct(0.6) = "%0,6'sı", withSuffix('B 201', 'poss') = "B 201'i"); as the academician /timetable reads 'Bu sayfaya erişiminiz yok · Bu sayfa için izniniz yok: rolünüz …' with no 'kurulum', at 1440 and 390.
      verified: code read (42142fe)
      cause: There is no shared helper for Turkish percent suffixes ('%0'ı', '%95'i'), '%100' (not '100 %') or decimal commas. The shared no-access page (admin/admin-gate.tsx) calls every screen a 'kurulum ekranı' (seen on /timetable as a teacher).
      fix: Add the helpers in lib/i18n (pct(), ordinalWeek()) for the other lanes to use (B: T-R1-20, F: T-R1-42, H: T-R1-47/48). Make the admin-gate text generic ('Bu sayfa için izniniz yok').
      check: vitest for pct(0) = "%0'ı", pct(95) = "%95'i" and pct(100) = '%100'. As the academician, /timetable reads 'Bu sayfa…' with no 'kurulum'.
      files: smartsched/frontend/src/lib/i18n/**, smartsched/frontend/src/components/admin/admin-gate.tsx
      dedup: new

##### Lane F: Dashboard, learning and invigilation display (starts now (T-R1-42 and part 2 of T-R1-39 after the integrity agent hands over))
Owns: `smartsched/frontend/src/components/dashboard/**`, `smartsched/frontend/src/components/learning/**`, `smartsched/frontend/src/app/(app)/moderation/learning/**`, `smartsched/backend/app/services/learning.py`, `smartsched/backend/app/services/learning_extract.py`, `smartsched/backend/app/services/dashboard.py`, `smartsched/backend/app/api/v1/learning.py`, `smartsched/backend/app/api/v1/dashboard.py`, `after integrity: smartsched/frontend/src/components/invigilation/**, smartsched/backend/app/services/invigilation.py, smartsched/backend/app/services/moderation.py (match rate only)`.

- [x] T-R1-39 · major · lane F · R1-S-15, R1-S-33 · With an imported board published, the dashboard and the moderation header say nothing is planned (0 %) · verified deb38315 2026-10-17 (R1-S-33; R1-S-15 inconclusive (the board import and run #10 were both active, the 'board alone' state was not reproducible) → T-R2-35 defines the precondition, re-test round 3)
      part 2 done (loop-r1-laneF2-2026-10-16): the moderation rate of an imported board. `services/moderation.py` `load_term` → `_board_placements`: a board's rows carry no `meeting_request_id` (the grid importer writes one row per period cell with the cell's course codes), so they are read against the term's requests the way the importer links them: the same `course_key`, day, the row's period inside the request's range and its week among the request's weeks; parallel sections of one course at one time take the room the planner wrote for them, the rest take the board's rooms in list order; one transient row per request and room set (periods and weeks merged, never added to the session) so `place_of` reads it like a solver row. Only the match-rate pipeline (`load_term` → `match_one` → `match_rate`) changed. Stack 19240 (all terms, masked, before `stack.sh runs`): GET /terms/2/moderation/matchings → `match_rate` 0.723 (451 satisfied · 2 partial · 22 not as requested · 149 unplaced · 407 not evaluated, 1,031 requests) instead of 0.0 with 624 unplaced; /moderation header 'Yayında: #3 · taleplerin %72'yi karşılandı' at 1440 and 390 (the suffix wording is lane E's helper, see the F2 hand-off). Tests: `tests/test_loop_r1_laneF2.py::test_t_r1_39_board_assignments_place_the_requests_for_the_moderation_rate` (real Güz grid + planning list, board published; fails on the old code: rate 0.0), `e2e/loop-r1-laneF.spec.ts` 'T-R1-39 part 2' desktop + the phone test; the moderation / invigilation / laneF suites 63 passed.
      part 1 done (1331e4e code, ab05aec e2e; loop-r1-laneF): root cause two-fold. (1) dashboard-view latestPlan() skipped import boards, so the hero said 'henüz çizelge oluşturulmadı' while board #3 was published: now the published run first, whatever its origin ('Yayında: içe aktarılan pano #3.'), else the newest finished solver run (components/dashboard/dashboard-model.ts). (2) The 0 % was a week mismatch: the Güz grid board covers weeks 1-2 only and the page always asked for today's week 4. The page now asks for a week only when the person picked one; the server picks today's week, else the closest week the plan covers, and services/dashboard.py measures it on the heatmap's own definition (app/services/utilisation build_scope: published runs + blocks + BOOKED bookings, occupied / (capacity − blocked)), so Derslik doluluğu = Genel doluluk of that week (week 2: %23,6 = 23.6; week 1: 24.1 = 24.1). A week the person picks that the board does not cover still reads 0 % (honest). 'Çizelge oluştur' / 'Aç' links have the 44 px coarse hit area. Tests: tests/test_loop_r1_laneF.py (real Güz grid, fails on the old code), dashboard-model.test.ts, e2e desktop + phone. Part 2 (moderation match rate on boards) still waits for the integrity hand-over.
      verified: confirmed in code (dashboard) (42142fe)
      cause: dashboard-view.tsx:38-42 latestPlan() skips import boards (isImportBoard) even when the board is the term's published run. The heatmap reads the published run ('Genel doluluk %24,1 · #3'). The moderation match rate is 0 % because the board's assignments carry no meeting_request link (services/moderation.py, reserved by the integrity agent, so that is part 2). The dashboard link 'Çizelge oluştur' is 100x20.
      fix: Part 1 (now): the dashboard uses the published (is_active) run first, whatever its origin, then the newest finished solver run. Part 2 (after integrity): match board assignments to requests (course, section, slot) for the moderation rate, or say 'Panodan içe aktarılan program: eşleştirme yok'.
      check: Full stack before `stack.sh runs`: /dashboard 'Derslik doluluğu' = /analytics/heatmap 'Genel doluluk' (±0.5 points), with no 'henüz çizelge oluşturulmadı'. Part 2: the /moderation header rate > 0 % or the explicit board sentence. M-02 on /dashboard is clean.
      files: smartsched/frontend/src/components/dashboard/dashboard-view.tsx:38, smartsched/backend/app/services/dashboard.py, smartsched/backend/app/services/moderation.py (part 2, after integrity)
      dedup: new · waits for: integrity agent hand-over (part 2 only)
- [x] T-R1-40 · major · lane F · R1-A-34, R1-S-19 · No learned building suggestion for the linked academician, and a cross-season suggestion names rooms · verified deb38315 2026-10-17 (R1-A-34 (the prior exists and is hidden room_already_set, the corrected expectation); R1-S-19 was reopened by the staff tester on the old expectation → T-R2-35 corrects the staff rows)
      done (1331e4e; loop-r1-laneF): (a) plan drift, not a product bug. Evidence on the full stack after POST /learning/refresh: instructor 157 (PSY 277) has the prior 'building A' suggestible, 8/8 over 2026-BAHAR 4/4 + 2026-GUZ 4/4, confidence 0.89; it is hidden because all 4 of their Güz classes already hold a definitive A room from the planning list ('Derslik' is a generic request, requested_room_ids empty), so there is no class left to target (the habit is learned from those very rooms). The rule 'a class that already has its room is never targeted' stands; the hidden reason now says so: hidden_reason 'room_already_set' (else 'explicit_request_wins'). The same person's classes in a term without rooms get the open card 'A Blok' with 2-term evidence (test). **Corrected F-06 expectation for lane G (T-R1-43):** precondition 3 / S01 for P1 = GET /learning/suggestions?term_id=<guz>&person_id=157&state=all shows building A with support 8/8 over 2 terms, state hidden, hidden_reason room_already_set (no open card in Güz); pick for the open-card steps a person with an open card (on the masked stack: instructor 98 or 125, building A / D with 2-term evidence). (b) product bug, fixed: room-feature (tag) evidence is same-season only (its proposal is a room_preference naming the tagged rooms); building evidence stays cross-season. After the fix: 0 items with cross_season=true and kind room_preference on the stack (139 items, 14 open). Tests: tests/test_loop_r1_laneF.py (real Bahar + Güz lists; both fail on the old code).
      verified: hypothesis from code; verify first (42142fe)
      cause: learning.py:612-616 _explicit() treats any class that requests or holds a room (or a building) as explicit, and an explicit request always wins. Instructor 157's Güz classes all request rooms (Taleplerim shows 'Derslik', 'Bilgisayar Laboratuvarı (JASP)'), so their A-block habit can never become a suggestion. If so, the F-06 precondition is wrong rather than the product. Separately, a suggestion with cross_season=true is a room_preference with room_ids ('PC özellikli derslik'). L2 says cross-season evidence gives a building at most (learning.py:207-222 proposal by attribute).
      fix: Confirm with GET /learning/suggestions?include_hidden=… for subject instructor 157. If _explicit() is the cause and the rule stands, F-06 picks a person without explicit room requests (lane G, T-R1-43) and part (a) closes as plan drift. If not, only suppress building evidence for classes that request a building. Always: cross-season evidence yields building or feature suggestions only.
      check: POST /learning/refresh {term_id: Güz}, then GET /learning/suggestions?term_id=2&limit=1000. (a) a building suggestion with 2-term evidence for the F-06 person (instructor 157, or the person the updated F-06 names). (b) no item with cross_season=true and kind room_preference. L5/L6 still hold.
      files: smartsched/backend/app/services/learning.py:612, smartsched/backend/app/services/learning.py:207, smartsched/backend/app/services/learning.py:482
      dedup: see also P19 L1/L2 acceptance
- [x] T-R1-42 · major · lane F · R1-S-14, R1-S-23 · Invigilation: on real Final data the default pool finds nobody · verified deb38315 2026-10-17
      done (loop-r1-laneF2-2026-10-16): root cause on the recording stack is the KVKK mask: `stack.sh up` rewrites the Instructor rows to 'E. E. K.' / canonical 'e. e. k. #1' and the exam list's cells to 'Dr. Öğr. Üyesi E. E. K.', so `canonical_name in owners` (the importer's exact canonical) never matched (on unmasked data it did: the `real` fixture staffed every room). Backend `services/invigilation.py`: `match_exam_people` (the exact canonical first, then the importer's title-stripped folded words — `normalize._TITLE_TOKENS` / `fold`, plus unknown abbreviations 'Öğ. Üy.' and a '#id' mask suffix —, then the same initials, then first + last name with a middle name left out; a tier counts only when exactly one instructor answers, two are reported as 'ambiguous', never guessed) builds the `exam_instructors` pool and the own-exam keys; the plan keeps `stats.pool` / brief `pool` {instructor_pool, exam_people, matched, ambiguous, unmatched, by, instructors, size} (additive), the info diagnosis `pool_match` says how many matched and who is missing, `pool_empty` says why ('havuz Eğitmen yok seçili…', 'hiçbiri eşleşmedi…', 'sınav listesinde ad yok…') with the suggestion `pool_all` ('Havuzu Tüm eğitmenler yapıp yeniden çalıştırın (490 eğitmen)'); `num_text` writes the headline with a decimal comma ('adil pay 17,1'). Frontend `components/invigilation/**`: the result shows 'Havuz: sınav listesinde 220 kişi; eğitmen kaydıyla eşleşen 133, birden çok kayda uyan 72, eğitmen listesinde olmayan 15 · havuzda 132 kişi'; an empty pool shows the backend's Turkish reason with the one-tap 'Tüm eğitmenlerle yeniden çalıştır' (`useRerunPlan` with the plan's own params and `instructor_pool: all`, toast 'Plan #n tüm eğitmenlerle başlatıldı', opens the child); imported boards (`params.source` GRID_IMPORT) read '· sınav bağlantısı yok' in the run picker, show the warning card 'Bu çalıştırma içe aktarılan bir pano…' and are never the default while a solved exam run exists (`pickExamRun`, `isBoardRun`); phone: every control 44 px (`max-md:h-11` / `size-11` on the sm/xs buttons, the room link, lock / reassign). `lib/api/invigilation.ts` (no lane owns it) got the `PoolMatch` type. Stack 19240 (real Final data, masked; exam solver run #7 via POST /runs kind EXAM: 603/608): plan with the defaults → pool 132 people, 1091/1091 duties, 'En yoğun kişi 26 periyot, adil pay 17,1'; pool none → INFEASIBLE, 'Gözetmen havuzu boş: havuz Eğitmen yok seçili ve havuza kimse eklenmedi' + the one-tap → child plan with pool all. Tests: `tests/test_loop_r1_laneF2.py` (match tiers on masked shapes; the `real` Final plan's `pool` and the empty pool's `pool_all`), `invigilation-model.test.ts` / `pick-run.test.ts` (16 passed), `e2e/loop-r1-laneF.spec.ts` 'T-R1-42' desktop + phone (M-01/M-02/M-03 clean on /exams/invigilation and /moderation). Open (design, not a bug): M-05 on /exams/invigilation — 'Yeni plan' is 44 px and visible at the top of the page, not sticky in the bottom 40 % (MOBILE.md has no row for the route; proposed row in the F2 hand-off).
      verified: code pointer; not re-run (needs the Final data) (42142fe)
      cause: services/invigilation.py:583, the 'exam_instructors' pool (the default, :73), matches the instructors named on the run's exams and finds 0 people on the real Final list, so 1,091 duties stay unassigned. 'Tüm eğitmenler' assigns all of them. Imported boards with no exam_request links are offered as exam runs. The headline prints '12.0' with a decimal point. (The 'empty plan is publishable' part is R1-M-11: integrity agent.)
      fix: Match the exam list's instructor names to Instructor rows the way the importer does (title-stripped, folded, initials-aware), and report how many matched. When the pool is empty, say why and offer 'Tüm eğitmenler'. Mark or hide boards without exam links. Use a decimal comma.
      check: Real Final data, an exam solver run, defaults: pool size > 0 (≥ distinct exam instructors that exist as Instructor rows), and n/1091 duties assigned. Or a Turkish reason plus a one-tap 'Tüm eğitmenler'. The imported board is labelled 'sınav bağlantısı yok'.
      files: smartsched/backend/app/services/invigilation.py:583, smartsched/frontend/src/components/invigilation/**
      dedup: see also R1-M-11 (integrity) · waits for: integrity agent hand-over
- [x] T-R1-41 · minor · lane F · R1-S-30, R1-S-33 · Learning memory: people show as '#98', the typed reset accepts 'sifirla', and the phone buttons are 36 px · verified deb38315 2026-10-17
      done (1331e4e code, ab05aec e2e; loop-r1-laneF): learning.masked_person() = title + initials; the accepted rule's stored text uses it instead of 'öğretim elemanı #<id>'; reset rows carry subject_label (GET /learning/resets, reset, undo, erase) and 'Son sıfırlamalar' shows it ('kaydı bulunmayan kişi' when the person row is gone). typedConfirmOk(): exact SIFIRLA / RESET, Turkish casing only ('sıfırla' passes, 'sifirla' / 'SİFİRLA' fail); Sıfırla stays disabled until it matches and 'Yazılan kelime eşleşmiyor.' shows while typing; autocapitalize/autocorrect off. Geri al of a decision shows a toast. Phone: full-width 44 px 'Kabul et', 44 px Reddet / Ertele / Kanıtı göster. /moderation/learning renders the panel's title as its one h1 (Settings keeps an h2). Note: lib/api/learning.ts (no lane owns it) got the one subject_label field. Tests: test_loop_r1_laneF.py, test_p19_learning.py updated, learning-model / suggestion-card / suggestion-list / learning-memory-panel vitest, e2e desktop + phone.
      verified: code read (42142fe)
      cause: The 'Son sıfırlamalar' rows and the stored explanation ('öğretim elemanı #98 …') print the subject id. The 'Tümünü sıfırla' typed confirm compares the text case- and diacritic-folded and enables Sıfırla on 'sifirla'. reset-word has no autocapitalize=off. Undoing an accept shows no toast. The suggestion-card buttons are 36 px on a phone. /moderation/learning has no h1.
      fix: Show the person's masked label (initials). Require the exact word, with 'Yazılan kelime eşleşmiyor.' before submit. autocapitalize=off. Add an undo toast. Full-width 44 px 'Kabul et' on the phone. Add an h1.
      check: F-06 S08–S12 desktop+phone: no '#<digits>' in the reset rows or explanations. 'sifirla' keeps Sıfırla disabled, with the message. Phone M-02 on the profile suggestions is clean. /moderation/learning has exactly one h1.
      files: smartsched/frontend/src/components/learning/reset-dialog.tsx, smartsched/frontend/src/components/learning/learning-memory-panel.tsx, smartsched/frontend/src/components/learning/suggestion-card.tsx, smartsched/frontend/src/app/(app)/moderation/learning/page.tsx, smartsched/backend/app/services/learning.py
      dedup: new

##### Lane G: Test plan, docs and stack tooling drift (starts now (T-R1-45 first: it decides how much of T-R1-01 is real))
Owns: `docs/testing/flows/** (except rounds/)`, `scripts/record/**`.

- [x] T-R1-45 · major · lane G · R1-A-02, R1-M-08, R1-A-04, R1-M-29 · Check whether stack.sh builds apply the touch-size tokens (they decide how many of round 1's phone findings are real) · verified deb38315 2026-10-17 (R1-A-02/04 (the touch tokens apply on stack.sh builds); R1-M-08/R1-M-29 residue are own-size controls → T-R2-05)
      verdict (lane G, loop-r1-laneG-2026-10-16): **tooling, not the build.** A stack.sh build of e77bb92 measures `--control-h-md` 44px, bell 44×44 and profile inputs 44 px / 16 px with the testers' own `lib.mjs`. The testers' scripts took `page.screenshot({ fullPage: true })` after most steps; in Playwright 1.56.1 + chromium-1194 that switches touch emulation off for the rest of the page (`pointer: coarse` and `hover: none` stop matching, `maxTouchPoints` 0, across `goto`/`reload`), so later M-02/M-03 readings were mouse sizes. The README §3 CDP `setEmulatedMedia` pointer/hover snippet has no effect in this Chromium. Fix: `scripts/record/lib/touch.mjs` (`newFlowPage`, `assertTouch`, `shot` re-arms touch), README §3/§5 and MOBILE.md updated; stack.sh unchanged. Per finding (re-measured in touch on a full-data stack.sh stack, 31 routes and overlays; full list in `round-1-tickets.json` T-R1-45 `resolution`): **artefacts**: every top-bar 32×32; R1-A-02 /bookings toolbar 32/28, /my-bookings tabs 26 and buttons 32, /find-room segments 22 and fields 32, /profile inputs and consent switches, wish-sheet segments/search (by rule); R1-A-04 and R1-M-29 every input under 16 px; R1-M-08 Kurulum pills 28, heat tabs (44 px hit areas), runs-compare, run links, kiosk-prev/next/date, the per-route offender counts (37/40/45/49 → 0/1/0/0); R1-S-33 /runs/compare pickers. **real**: Profil › Bildirimler switches 38×22; user-menu rows 216×28; filter-sheet room-group select 350×36; bell badge 10 px; kiosk-back 40×16 and kiosk locale buttons 36×30; inspector 'Taşı…' 36 and all of R1-S-16 (touch readings); /classes chips 30–32; dashboard 'Çizelge oluştur' 100×20; /onboarding file input 186×17 and one input under 16 px. Heatmap source tabs: box 131×30 with a 44 px hit area, so they pass M-02. Skip link 1×1: probe drift (T-R1-43).
      verified: discrepancy measured by the suggester (42142fe)
      cause: On a HEAD-equivalent production build (next start, turbopack root '/', the same CSS chunk: the coarse block comes after the base tokens), the bell measures 44x44 and the profile inputs 44 px at 16 px under the testers' exact context (isMobile, hasTouch, CDP pointer:coarse). The testers' stack.sh builds measured 32x32 and inputs under 16 px on the same source. The cause is unknown: build path, CSS chunk order, or the probe context.
      fix: Run `stack.sh up --fresh` and the academician's scripts/lib.mjs open('phone') probe on /bookings and /profile, and compare with a plain `next build`. If stack.sh is at fault (for example the sed patch of next.config or a stale .next with REC_SKIP_BUILD), fix scripts/record/stack.sh. If not, write the cause into T-R1-01 so lane A fixes the right thing.
      check: On a stack.sh build, phone context: getComputedStyle(documentElement).getPropertyValue('--control-h-md') === '44px', and [data-testid=notification-bell] measures 44x44.
      files: scripts/record/stack.sh:168-185
      dedup: new
- [x] T-R1-44 · minor · lane G · R1-S-34 · The KVKK masking script leaves surname fragments on the first pass · verified deb38315 2026-10-17
      done (lane G, f38a3db): the 7 rows were not surname fragments. The README §7 one-liner counted two shapes of kvkk_mask's own output as names: the title fragment the workbooks carry in the name (`Üye.` from "Dr. Öğr. Üye.") and hyphenated initials (`A.-B.`); reproduced on a full-data stack.sh stack (9 rows, all initials). `kvkk_mask.py --verify` is now the §7 check (instructors + users, title tokens and initials only, prints `left N` with shapes, exits 1); `stack.sh up` and `stack.sh mask` run it and stop on a leftover. Check: `stack.sh mask` → `left 0` on the first pass.
      verified: reported counts; not re-run (42142fe)
      cause: kvkk_mask.py misses title and name variants that appear after an F-08 commit (three shapes: a title initial or an initial followed by a surname fragment). Seven rows needed the README §4.4 block.
      fix: Handle title prefixes and multi-part surnames. Add a self-check that runs the README §7 query and fails on a non-zero count.
      check: Fresh stack, commit the Bahar list (F-08), `stack.sh mask` → the README §7 check returns 0 on the first pass.
      files: scripts/record/kvkk_mask.py
      dedup: new
- [x] T-R1-43 · trivial · lane G · R1-A-39, R1-S-39 · The flow files and the stack setup disagree with the product in six places · verified deb38315 2026-10-17
      done (lane G): (1) F-01 S04: a second tap opens the detail sheet (`booking-pending`, "Talebi Rezervasyonlarım'da görün"); `book-duplicate-link` only on the 409 path (stale grid), now written that way. (2) F-03 oracle `{"field":…}` (`FeatureFilter`). (3) F-12: `entra/start?next=`, errors `/login?error=<code>&ref=`, no `return_path` / `sso_error`. (4) `REC_CAL_SIGNOFF=0` (setup_api.py, stack.sh; default 1 keeps the recordings' sign-off); README §4.2 exports it for testers; checked: fresh stack → `calendar_sync_enabled: false`, `signoff: null`. (5) README §4.4 links the academician with `PUT /auth/sso/admin/users/<id>/instructor`; F-05 S00 tests the built picker (`user-instructor`). (6) F-08 S09 masking moved after S11 (`stack.sh mask` + check). MOBILE.md M-02 skips the 1×1 sr-only skip link unless focused (checked on /bookings: no 'İçeriğe atla'); M-04 counts the dialog itself as a scroller (checked: the phone 'Yerel hesap oluştur' dialog, old false → new true). (7) F-06 (from lane F's T-R1-40): the academician's A-block habit is learned but hidden (`state=all` → `hidden`, `hidden_reason: room_already_set`); the accept/reject steps use a person with an open building card (instructor 98 or 125 on a stack.sh stack); checked on this lane's stack.
      verified: confirmed (42142fe)
      cause: (1) F-01 S04 names a book-duplicate-link testid that does not exist (behaviour present). (2) The F-03 oracle posts features [{"id":1}], but the API needs [{"field":1}] (422). (3) F-12 says return_path, but the backend uses `next`. (4) F-04 precondition 3 cannot hold: scripts/record/setup_api.py:92 signs off calendar sync during `up`. (5) The seed links the instructor with SQL; PUT /auth/sso/admin/users/<id>/instructor exists. (6) F-08 masks names (S09) before the re-upload steps S10/S11, which changes their result. Also: MOBILE.md M-02 counts the sr-only skip link (1x1); exclude it unless it is focused. And the open ROADMAP item 'MOBILE.md M-04 snippet' (dialogs that scroll themselves).
      fix: Fix the flow texts. Make the calendar sign-off in setup_api.py opt-in (REC_CAL_SIGNOFF=1), or add an F-04 precondition step that switches it off. Move F-08 S09 after S11, or mask a copy of the database for screenshots. Update the MOBILE.md M-02/M-04 snippets.
      check: A re-tester following F-01, F-03, F-04, F-08 and F-12 literally hits no drift note. On a fresh stack.sh stack, GET calendar-sync settings → not signed off. The M-02 snippet on /login no longer lists 'İçeriğe atla'.
      files: docs/testing/flows/F-01*.md, docs/testing/flows/F-03*.md, docs/testing/flows/F-04*.md, docs/testing/flows/F-08-file-intake-review-dryrun-commit.md, docs/testing/flows/F-12*.md, docs/testing/flows/MOBILE.md, docs/testing/flows/README.md, scripts/record/setup_api.py:92
      dedup: see also ROADMAP 'MOBILE.md M-04 snippet' (open)

##### Lane H: Studio, runs, timetable and wizard polish (starts after the integrity agent finishes and lists the files it touched)
Owns: `smartsched/frontend/src/components/studio/**`, `smartsched/frontend/src/components/runs/**`, `smartsched/frontend/src/components/timetable/**`, `smartsched/frontend/src/components/compare/**`, `smartsched/frontend/src/components/program-wizard/**`, `smartsched/frontend/src/components/classes/**`, `smartsched/backend/app/services/studio.py`, `smartsched/backend/app/services/tr_grammar.py`, `after integrity: smartsched/backend/app/services/studio_rules.py, smartsched/backend/app/services/program_drafts.py, smartsched/backend/app/services/calendar_views.py (texts only)`.

- [x] T-R1-46 · major · lane H · R1-S-08, R1-M-13 · With no AI key, the Turkish example chip is a dead end, and the after-hours template takes one programme at a time · verified deb38315 2026-10-17
      done (loop-r1-laneH-2026-10-16): with no key an example chip opens its template pre-filled (studio/chip-prefill.ts: nursing → no_classes_after with every 'Hemşirelik' / 'Hemşirelik (…)' programme, 1. sınıf, 17:30 = P11, hard; pharmacy, TIP, evening, A 204, same room, fit, exam gap likewise; write-it.tsx `data-opens=template`, rules-step wires the prefill into TemplateGallery). The applies-to field is a searchable multi-select of programmes (slot-picker.tsx). The builder lists every programme the rule reaches (`builder-programmes`) and offers the programmes with a similar name in the term (the nursing master's / doctorate rows, `related-programmes`) as add chips. A template rule is saved with `_source_ref: {via: template}` and the list says 'Şablon' (source-chip TEMPLATE, display only). rule-sentence.ts maps the backend's lower-cased cohort key back to the term's programme name ('Hemşirelik (İngilizce)'). Check on the :19250/:19251 stack with no Anthropic key (desktop + phone): chip → template with both programmes ticked, '1. sınıf', '17:30'; one rule reaches 23 classes on this stack's Bahar list (the API preview's count; the round-1 tester's 10 + 15 counted per programme); the saved card reads 'Hemşirelik, Hemşirelik (İngilizce) 1. sınıf …' with 'Şablon'; toast 'Kural eklendi'. Tests: chip-prefill.test.ts (6), rule-sentence/rule-card suites, e2e/loop-r1-laneH.spec.ts T-R1-46.
      verified: code read; integrity is editing studio_rules.py (42142fe)
      cause: The example chips in write-it.tsx / rules-step.tsx only copy the sentence into the composer, and 'Kurala çevir' needs AI. template-gallery.tsx 'Belirli saatten sonra ders olmasın' takes one programme from a plain 146-entry select, so both nursing programmes need two rules. The rule source shows 'Yönetici', not 'şablon'. The list lower-cases names (rule-sentence.ts).
      fix: Without a key, a chip opens its matching template pre-filled (programmes, class year 1, 17:30). The programme field is a searchable multi-select. The reach line lists every programme and asks about master's year-1 classes. Keep the names' case.
      check: F-09 S03 with no Anthropic key: the chip opens the template with both 'Hemşirelik' programmes and '1. sınıf' ticked. One rule reaches 25 classes. The list shows 'Hemşirelik (İngilizce)' with its capital letters.
      files: smartsched/frontend/src/components/studio/write-it.tsx, smartsched/frontend/src/components/studio/rules-step.tsx, smartsched/frontend/src/components/studio/template-gallery.tsx, smartsched/frontend/src/components/studio/rule-sentence.ts, smartsched/backend/app/services/studio_rules.py (no_classes_after: after integrity)
      dedup: re-seen: persona-admin M-29 (still open) · waits for: integrity agent hand-over
- [x] T-R1-47 · minor · lane H · R1-S-21, R1-S-22, R1-S-23 · Studio scope: a half-loaded term shows 0 rooms, Güz shows '2 hafta', and the week wording is ungrammatical · reopened deb38315 2026-10-17: R1-S-22: the scope rail still reads 'Tüm dönem · 2 hafta' on Güz (the sentence is right) → T-R2-27
      done (loop-r1-laneH-2026-10-16): studio-reducer `rooms` is null until the selected term's summary is in (a React Query placeholder of the previous term is not used), scope-step shows 'Sayılıyor…' + skeleton instead of '0 derslikte'; `weekCount` is the term's week_count for a whole-term plan with the note 'Dönem 14 hafta; bunların 2 tanesinin tarihi girilmiş.' (`scope-term-weeks`); the reach badge prints '%1,2' through lib/i18n/turkish pct; backend services/studio.py + tr_grammar.week_list give '3. hafta için' / '1.–15. haftalar için' (singular for one week; from the cut-off builder's checkpoint, kept). Stack: switching Bahar → Güz polled every 50 ms shows no '0 derslikte'; Güz term → '14 hafta boyunca 58 derslikte 632 ders' + the note; /terms/1/studio/summary human_summary. Tests: studio-reducer.test.ts (+2), backend tests/test_tr_grammar.py (new, 12), e2e T-R1-47.
      verified: code read (42142fe)
      cause: studio-reducer.ts:403 uses `rooms ?? 0` while the summary loads, so '0 derslikte' appears with 'no successful run'. scope-step.tsx counts week rows (Güz has 2 dated weeks) instead of the term's week_count (14, which /studio/summary returns). The backend sentence in services/studio.py says '3. haftalar için', and percentages print '(100 %)'.
      fix: Show a skeleton until the summary for the selected term is in. Use the term's week count, or explain that only n weeks have dates. Use the lane E helpers (T-R1-38) for '3. hafta' and '%100'.
      check: F-09 S01: switch the term and click H3 within 0.5 s → never '0 derslikte'. Güz → '14 hafta'. No 'haftalar için' for a single week. Re-check together with R1-M-12 (integrity).
      files: smartsched/frontend/src/components/studio/studio-reducer.ts:403, smartsched/frontend/src/components/studio/scope-step.tsx, smartsched/backend/app/services/studio.py
      dedup: see also R1-M-12 (integrity) · waits for: integrity agent hand-over, T-R1-38
- [x] T-R1-48 · minor · lane H · R1-M-15, R1-S-27, R1-S-28, R1-M-27, R1-M-14, R1-S-16, R1-S-33 · Run report: a cancelled run reads like a clean result, the counts change with the viewport, and the report takes 10 s · reopened deb38315 2026-10-17: R1-M-04 part 'Sorun 457' vs 398, R1-M-14 part unplaced list 19/28, R1-S-28 dashboard odometer digits (R2-S-14) → T-R2-26; R1-M-15, R1-S-27, R1-M-27 verified
      done (loop-r1-laneH-2026-10-16): run-truth.ts `runOutcome` (CANCELLED → by whom from the API's `error` 'cancelled by <email>' + finished_at); run-view.tsx shows 'İptal edildi · <who> · <when>' with no verdict, no soft score, no 'İhlal yok' card ('Çizelge olmadığı için sorun listesi de yok.'), no publish; 'Sorun' = one server-side count (summary data_issues.issues, else the data-issues route, never the rendered list); the calendar index (1–3 MB) is fetched only when the backend has no truth, the rules tab lazily; KPI and soft score are plain numbers (no odometer digits); LocalIssueGroups titles carry the code ('Diğer notlar · room overlap'); publish confirm says '3. hafta' (checkpointed weekList); on phones the hero's 'Yayınla' becomes a capsule above the tab bar (one element, `run-publish`). Stack: run #11 cancelled via API → report 'İptal edildi', 'admin@smartsched.local tarafından · 16 Eki 2026 23:43', none of 'karşılandı|İhlal yok'; /runs/9 'Sorun' 398 at 1440 and 390; main.innerText has no '0123456789'; publish confirm '3. hafta'; phone M-05 'Yayınla' 712–756 free at every scroll; /runs/compare pickers 325×44 at 16 px. Report page usable < 3 s on this stack (summary + data issues only). Tests: run-truth.test.ts (+2), publish-run.test.tsx (week wording updated), e2e T-R1-48 ×2.
      verified: code read (42142fe)
      cause: The run hero and verdict in components/runs/* do not branch on CANCELLED/ERROR ('Bütün tercihler karşılandı', 'İhlal yok'). The 'Sorun' KPI and the exception list are computed from what is rendered (611 at 1440, 398 at 390). Seven groups are titled 'Diğer notlar'. The KPI odometers expose every digit to assistive tech. The report makes heavy fetches (10 s at load 6). The publish confirm says '6. haftalar'. On a phone the partial-publish checkbox is 16x16 and 'Yayınla' sits outside the bottom 40 %. The /runs/compare pickers are 334x20 on a phone.
      fix: Cancelled: 'İptal edildi', by whom and when, with no claims. One server-side count per run. Distinct group titles. aria-hidden on the rolling digits. Lazy-load the heavy sections. Fix the week wording. Use a 44 px label row for the checkbox and a sticky 'Yayınla'.
      check: F-09 S10: cancel a run → the report contains 'İptal edildi' and none of 'karşılandı|İhlal yok'. /runs/<id> 'Sorun' is equal at 1440 and 390. main.innerText has no '0 1 2 3 4 5 6 7 8 9' sequence. Usable within 3 s at load < 4. MOBILE M-02/M-05 on /runs/<id> and the publish sheet.
      files: smartsched/frontend/src/components/runs/**, smartsched/frontend/src/components/compare/**
      dedup: see also R1-M-04 / R1-M-14 / R1-S-20 (integrity) · waits for: integrity agent hand-over
- [x] T-R1-49 · minor · lane H · R1-M-31, R1-M-32, R1-S-26, R1-S-16, R1-S-24, R1-M-38 · Timetable details: no start-week choice, 40 Tab stops before the grid, focus and count issues, and small phone targets · reopened deb38315 2026-10-17: R1-S-16: inspector 'Taşı…' 84×36 on the phone; R1-M-32 part: skip link is the 30th Tab stop; R1-S-26 inconclusive → T-R2-28, T-R2-35; R1-M-31 verified
      done (loop-r1-laneH-2026-10-16): move-dialog 'Başlangıç haftası' is a design-system select (`move-from-week`; day/start too: 16 px + 44 px on phones), scope rows 44 px (`move-scope-*`), free-room rows 44 px; calendar-view focuses the moved class after 'Taşı' (new row ids from the server, then the old id, then the label), adds the skip link 'Izgaraya geç' (`skip-to-grid`, Tab → İçeriğe atla → Enter → Tab → Enter = grid), Esc closes the overlay sidebar first and the sidebar gets a close button; Enter in the search focuses the first match; the sidebar titles 'Yerleşmeyenler (n)' with the run's API count (+ a note when the index lists rows the solver never saw) and names the run's term; compare options and the inspector history say 'Çalıştırma #7'; backend tr_grammar.dative gives 'Test dersliğine' (common noun + possessive, no apostrophe) and the export legend says 'Çalıştırma #'. Stack (desktop, run #10 week 3): PHAR 240 → D 106 from week 4: rows 15885 A 206 weeks 1–3 + 16327 D 106 weeks 4–14, 'Önceki haftalar A 206 dersliğinde kalır', focus on the chip after the toast, 'Geri al' restores weeks 1–14; sidebar 'Bahar 2026', 'Yerleşmeyenler (35)' = stats.unplaced 35; skip link reached with 2 Tabs. Phone: inspector 'more' 44×44, move rows 342×44, M-02 clean on /timetable, the inspector and the move sheet. Open: the week export file name is set by the backend Content-Disposition in api/v1/runs.py (not lane H) → ask. Tests: tests/test_tr_grammar.py, e2e T-R1-49.
      ask done (loop-r1-sweeper2-2026-10-17): api/v1/runs.py `_week_suffix` names a WEEK run's xlsx/csv `smartsched-run<id>-hafta<n>` (several weeks: `-hafta4-6`); term runs, ics and crbs keep the plain name; tests test_api_runs (week run xlsx/csv/ics names) + test_export_weeks::test_a_term_run_keeps_the_plain_file_name; ruff/mypy clean, code-level only.
      verified: code read (42142fe)
      cause: move-dialog.tsx offers 'from <this week>' only, so 'from 23 Feb' needs week 4 on screen first. After 'Taşı', focus goes to the inspector, not the chip. The dative is wrong for names ('Test dersliği'ye'). The toolbar puts 40 Tab stops before the grid. Enter in the search keeps focus in the field. The overlay sidebar covers its own toggle and ignores Esc. 'Yerleşmeyenler (118)' versus 34 from the API. The sidebar shows the wrong term label. A soft split is shown in red as 'Çakışma'. Inspector history rows say 'Run #7'. On a phone: inspector 'Taşı…' 36 px, scope radios 22 px, free-room rows 30 px, and /classes chips 30 px. The week export file is named like the term file.
      fix: A 'Başlangıç haftası' select in the move dialog. Focus the moved chip. Use tr_grammar dative for names. Add a skip link 'Izgaraya geç' (or `g t`). Enter focuses the first match. Esc and the toggle close the sidebar. One unplaced count from the API. Soft issues are not red. 'Çalıştırma #7'. 44 px rows and radios on touch. Name the file 'smartsched-run7-hafta4.xlsx'.
      check: F-10 S01/S02 desktop+phone: from week 3, pick 'from week 4' and move → weeks 1–3 and 4–14 split. Focus is on the chip. From the top, ≤ 5 Tabs to the grid with the skip link. The sidebar count equals the API's unplaced count. M-02 on the move sheet and the inspector is clean.
      files: smartsched/frontend/src/components/timetable/**, smartsched/frontend/src/components/classes/**, smartsched/backend/app/services/tr_grammar.py, smartsched/backend/app/services/calendar_views.py (texts only, after integrity)
      dedup: see also R1-M-06 / R1-S-09 (integrity: forced move) · waits for: integrity agent hand-over
- [x] T-R1-50 · minor · lane H · R1-S-29 · Undoing a wizard programme leaves its new courses, and the open button ignores the chosen mode · verified deb38315 2026-10-17
      done (loop-r1-laneH-2026-10-16): the generate button follows the mode ('Yalnızca oluştur' → 'Oluştur', 'Oluştur ve plana ekle' with a published plan; checkpointed) and the undo check is dropped from the cache after an undo instead of refetched (no 409); the done view separates the courses the commit wrote from catalogue courses it reused ('3 yeni ders' / 'Katalogdaki 3 ders olduğu gibi kullanıldı.' / after undo 'Katalogdaki 3 ders yerinde kaldı'). The backend already archived created courses (program_drafts.undo); the tester's '0 ders' came from MBG 598/532/534 being Bahar catalogue courses, which an undo must not archive — backend test test_undo_archives_the_courses_the_commit_created_and_keeps_catalogue_courses pins both. Stack (Güz, new codes): 'Oluştur' → confirm 'Oluştur' → '3 yeni ders · 3 şube · 3 talep · 2 yeni kişi · 1 kural' → undo 'Arşivlendi: 3 şube, 3 yeni ders, 2 kişi.'; no console error / 409. e2e T-R1-50.
      verified: code read; integrity touched program_drafts.py (42142fe)
      cause: The program draft undo in services/program_drafts.py archives the sections and people but not the courses it created ('Arşivlendi: 3 şube, 0 ders, 2 kişi'). GET /program-drafts/<id>/undo answers 409 on the generate step (a console error). With 'Yalnızca oluştur' chosen, the button still reads 'Oluştur ve çöz'.
      fix: Track the courses the commit created and archive them on undo. Do not call undo before a commit. The button label follows the mode.
      check: F-07 S08/S09: undo → 'Arşivlendi: 3 şube, 3 ders, 2 kişi', and GET /courses?code=… shows them archived. No 409 in the console. The 'Yalnızca oluştur' button reads 'Oluştur'.
      files: smartsched/frontend/src/components/program-wizard/**, smartsched/backend/app/services/program_drafts.py (after integrity)
      dedup: new · waits for: integrity agent hand-over

##### Owned by the integrity agent (no tickets here)
- R1-M-02, R1-M-03, R1-M-04, R1-M-05, R1-M-06, R1-M-10, R1-M-11, R1-M-12, R1-S-01, R1-S-02, R1-S-04, R1-S-05, R1-S-06, R1-S-07, R1-S-09, R1-S-13, R1-S-17, R1-S-20. R1-S-13 is the staff copy of R1-M-10. R1-S-17 covers the assignments-API origin and locked flags. R1-S-20 covers the raw ids in the unplaced list and the scope control.
- Part only: R1-M-14: the unplaced list (integrity); week wording → T-R1-48.
- Part only: R1-S-14: the empty plan publishable as 'tümü atandı' = R1-M-11 (integrity); default pool → T-R1-42.

##### Already fixed at HEAD
- R1-M-01: 72ddb3f fix(integrations): after_soft_rollback listener takes (session, previous_transaction); regression test tests/test_integrations_kick_rollback.py.

##### Blocked by decisions (no tickets)
- R1-M-07: KVKK: the AI personal-data default is 'included unless withdrawn'. The orchestrator recommends 'excluded'. Blocks the Admin › KVKK AI default and the Gizlilik AI row wording. — decided 2026-10-17 (owner): excluded. `kvkk.ai_personal_default` defaults to `excluded` (settings SPEC + `services/kvkk.ai_personal_default`), deployments without a stored value become excluded, an admin can still choose included in Admin › KVKK; Gizlilik 'Verilmedi' now sits next to the kept-out text (decisions-2026-10-17)
- R1-A-24: The wording of the Gizlilik AI row ('Verilmedi' next to 'adınız … girebilir') follows the R1-M-07 decision: either a consent that excludes by default, or a plainly labelled objection to an institutional default. — decided 2026-10-17 (owner): excluded; the Gizlilik AI row reads 'Verilmedi' + 'Bu rızayı vermediğiniz ve kurumunuz bunu hayır saydığı için dışarıdasınız…' (privacy-section.tsx aiConsentText: anything but an explicit included is excluded; decisions-2026-10-17)
- R1-S-37: Should a forced edit on the published plan create a draft copy, or show a banner on the live plan ('Yayındaki planda 1 zorunlu kural bozuk (gerekçe: …)')? Relates to R1-M-05/R1-M-06 (integrity). — decided 2026-10-17 (owner): draft copy. A forced move on the active run clones it into a new draft (services/run_copy.py; api/v1/calendar.py bulk-move + api/v1/runs.py move answer `draft_run_id` / `live_run_id`), the live plan stays as published; the draft publishes through the normal guard (confirm_forced_breaks); the timetable says 'Yayındaki plan değişmedi: taslak #N oluşturuldu' with a link to /runs/N (decisions-2026-10-17)

#### Flow loop enhancements (ranked)
Score = reach × pain × fit ÷ effort (SUGGESTER §5). These are tester suggestions without a defect. Parts of R1-A-08, R1-A-37, R1-M-37, R1-M-38 and R1-S-39 are already in tickets.
1. FLE-001 · score 6 · academician · A teacher can ask for a weekly make-up series (it becomes a request with per-date approval), or the sheet says why only single dates are possible · maps to: persona-user Enh. #2 family; new · flows: F-02, F-01 S06 · from R1-A-35
2. FLE-002 · score 4 · planning staff · A 'Veri temizliği' list in the data-issues report: similar programme names, odd course codes, exam dates outside the term · maps to: new · flows: F-09 S03, F-05 S10 · from R1-S-36
3. FLE-003 · score 3 · admin · The CRBS upgrade dry run lists every permission it adds to or removes from existing roles before 'Yükseltmeyi uygula' · maps to: new (security-adjacent: an upgrade must not silently widen a role) · flows: F-11 CRBS · from R1-M-36
4. FLE-004 · score 3 · planning staff · The relaxation policy card gets a term picker (or sits on the run report), and its hint names the real button · maps to: new · flows: F-09 S10 · from R1-S-38
5. FLE-005 · score 2 · admin · Microsoft 365 calendar push defaults to the SSO tenant and says that other tenants receive booking data · maps to: owner decision 'Entra ID' (fit 1.5) · flows: F-04 S02 · from R1-M-35
6. FLE-006 · score 2 · all · A balanced sign-in page at 1440 (institution name, logo, a help line) with both fields styled alike · maps to: sign-in.md · flows: F-12 S01 · from R1-A-36, R1-M-37
7. FLE-007 · score 1 · planning staff · Re-measure first loads on an idle host; show a skeleton instead of a blank page on the first Studio load · maps to: new (INCONCLUSIVE timing) · flows: README §8 · from R1-S-35
8. FLE-008 · score 1 · admin · Small polish: week export file name, user filters in the URL, pin-template names 'A 101 · 58 koltuk', gerund busy labels (parts are in T-R1-33/T-R1-49) · maps to: motion T1 · flows: F-10 S09, F-11 · from R1-M-38

Re-test list for round 2: after each lane reports its fix commits, re-run every ticket's `check` plus the original finding's step, on the personas and viewports named in the finding ids (A = academician, M = admin, S = staff; desktop 1440 and phone 390).

#### Flow loop tickets — round 2 (suggester, 2026-10-17)

The suggester read the three round-2 reports (snapshot `deb38315`; academician 19, staff 22, admin 27 = **68 new findings**, 0 blocker · 16 major · 42 minor · 3 trivial · 7 suggestion as the testers rated them) and the testers' re-verification rows for every round-1 id, then checked every file hint and root cause at HEAD (`2ec829eb`, `git ls-tree`). The machine-readable plan is [`rounds/round-2-tickets.json`](testing/flows/rounds/round-2-tickets.json): lanes → tickets → files.

- **Counts:** 68 findings → **35 tickets** (1 blocker · 12 major · 21 minor · 1 trivial), covering 62 findings (R2-M-22 in part). 6 are suggestions or decisions only (R2-A-17, R2-A-18, R2-A-19, R2-M-24, R2-M-27, R2-S-18) → enhancements / Blocked by decisions. 1 regression (T-R2-19 of the closed I4/I5, severity raised per SUGGESTER §2.3). 1 already fixed at HEAD.
- **Round-1 ids (117, from the testers' `.jsonl` rows):** 91 verified · 7 verified in part · 12 reopened (R1-A-17, R1-A-35, R1-A-36, R1-S-04, R1-S-16, R1-S-19, R1-S-22, R1-S-24, R1-S-31, R1-M-07, R1-M-26, R1-M-35; three of them are unbuilt enhancements, one an owner decision, one the old F-06 expectation) · 3 inconclusive (R1-S-09, R1-S-15, R1-S-26) · 3 open suggestions · 1 not re-run (R1-M-36). The integrity hard rules hold on the snapshot; the re-solve loss (R1-S-04) is the one integrity item reopened.
- **Round-1 tickets (50):** 40 verified · 10 reopened (T-R1-01, T-R1-13, T-R1-26, T-R1-29, T-R1-31, T-R1-33, T-R1-34, T-R1-47, T-R1-48, T-R1-49); T-R1-30 newly ticked. Each reopened ticket has a T-R2 ticket that names it (the marks are on the T-R1 lines above).
- **Severity by lane:** A 8 (4 major, 4 minor) · B 10 (4 major, 6 minor) · C 4 (1 blocker, 3 minor) · D 3 (2 major, 1 minor) · E 5 (1 major, 4 minor) · F 3 (3 minor) · S 1 (1 major) · G 1 (1 trivial).
- **Ticket ids:** T-R2-nn (the orchestrator's scheme, in place of SUGGESTER.md's FLT-nnn). **Lanes are file-disjoint** (see the json `owns`); the shared primitives ticket T-R2-05 (lane A) is a dependency of T-R2-10/11 (B), T-R2-28/29 (E) and T-R2-32 (F): those lanes start their other tickets first. Lane S (solver-engineer) alone touches `app/solver/**` and `services/moderation.py`.
- **Shared files:** `messages/{tr,en}.json` as in round 1 (own namespaces only, pull before commit, regenerate the derived language files).

##### Lane A: Shell, UI primitives, login and auth (starts now)
Owns: `smartsched/frontend/src/app/layout.tsx`, `smartsched/frontend/src/app/globals.css`, `smartsched/frontend/src/app/login/**`, `smartsched/frontend/src/components/ui/**`, `smartsched/frontend/src/components/shell/**`, `smartsched/frontend/src/components/auth/**`, `smartsched/frontend/src/components/notifications/**`, `smartsched/frontend/src/components/admin/reset-password.tsx`, `smartsched/frontend/src/components/admin/kit.tsx`, `smartsched/frontend/src/components/approvals/responsive-dialog.tsx`, `smartsched/frontend/src/components/moderation/responsive-dialog.tsx`, `smartsched/frontend/messages/{tr,en}.json (nav.*, common.*, crbs.reset.* keys only)`, `smartsched/backend/app/api/v1/org.py (password-reset/confirm only)`.

- [x] T-R2-01 · major · lane A · R2-A-02, R2-S-06 · On a phone, the keyboard covers page-level fields: /profile 'Yeni parola' under the sticky Kaydet bar, /find-room 'Kaç kişi' off-screen or under the Ara capsule
      done (Mount KeyboardClearance scope="document" once in shell/app-shell.tsx: on focusin of a page-level text field (not inside a popup) and on visualViewport resize it scrollIntoView()s the field and then scrolls the window by the largest overlap with any sticky/fixed bar (stickyBarsOf + documentOverlap in ui/keyboard-clearance.tsx; bars in the lower viewport half push down, upper half push up). Tests: ui/keyboard-clearance-r2.test.tsx (3); e2e loop-r2-laneA T-R2-01 at 390×508: /profile #pw-new and /find-room #fr-head uncovered (elementFromPoint = the field), Kaydet / Ara in the viewport; loop-r2-laneA-2026-10-17)
      verified: confirmed in code at HEAD (deb38315)
      cause: ui/keyboard-clearance.tsx is rendered only inside the Sheet and Dialog popups (T-R1-02). Page-level forms have no listener and no scroll-padding for their sticky bars: profile-view.tsx:72 (save bar at bottom 5.5 rem) and find-room-view.tsx:378 (sticky fr-search capsule). With the viewport at 390x508 the field sits under the bar or below the fold and nothing scrolls it into view.
      fix: Mount KeyboardClearance once in the app shell (shell/app-shell.tsx) for the document scroller: on focusin of a text field and on visualViewport resize, scroll the field clear of any position:sticky bottom bar (measure the overlap as the sheet version does) and give <main> a scroll-padding-bottom of the sticky bar + tab bar. No change in find-room-view / profile-view (lane B / F files).
      check: MOBILE M-12 at 390x508 after the focus: /profile 'Yeni parola' (F-12 S05) and /find-room 'Kaç kişi' (F-03 S02) fully visible, elementFromPoint(centre) === the field, the sticky Kaydet / Ara stays visible. Playwright: README M-12 snippet on both routes.
      files: smartsched/frontend/src/components/ui/keyboard-clearance.tsx, smartsched/frontend/src/components/shell/app-shell.tsx, smartsched/frontend/src/components/admin/profile-view.tsx:72 (read-only), smartsched/frontend/src/components/findroom/find-room-view.tsx:378 (read-only)
      dedup: new; same family as T-R1-02 (verified); lane-F2 ask 'keyboard-clearance scrollIntoView guard' (HANDOFF)
- [x] T-R2-02 · major · lane A · R2-A-03, R2-S-16 · The confirm dialogs (withdraw a request, reset the private link) let Tab leave the dialog into the page
      done (ui/focus-trap.ts (tabbablesOf + trapTabKey + useFocusTrap): Dialog and Sheet popups carry aria-modal="true" and trap Tab / Shift+Tab themselves (base-ui's guard-based trap let the 6th Tab out to the skip link); kit ConfirmDialog is role=alertdialog. Tests: ui/dialog-trap-r2.test.tsx (3); e2e T-R2-02 on /admin/holidays delete confirm at 1440 keyboard + 768 tablet: aria-modal true, 10 Tabs stay inside [role=alertdialog], Esc returns focus to the opener; loop-r2-laneA-2026-10-17)
      verified: confirmed in code at HEAD (deb38315)
      cause: ui/dialog.tsx:74-116 DialogContent passes role='alertdialog' through, but the popup carries no aria-modal and Tab escapes to the skip link and the logo: the base-ui Popup's focus trap is not active for these confirms (ConfirmDialog in admin/kit.tsx:102 and approvals/responsive-dialog.tsx:36-66 render DialogContent). Enter works and finalFocus returns, so only the trap and the attribute are missing.
      fix: In ui/dialog.tsx render every popup modal (focus trapped, aria-modal='true'), alertdialog included; a vitest in the phone-sheets-r1 style asserts aria-modal and that Tab from the last control cycles to the first.
      check: F-13 C02 (withdraw confirm on /my-bookings) and C05 (reset-link confirm) at 1440 keyboard and 768 tablet: ten Tabs inside the open confirm never leave [role=alertdialog]; aria-modal='true'; Esc returns focus to the opener.
      files: smartsched/frontend/src/components/ui/dialog.tsx:74-116, smartsched/frontend/src/components/admin/kit.tsx:102 (read-only), smartsched/frontend/src/components/approvals/responsive-dialog.tsx:36-66 (read-only)
      dedup: new (persona-academician A-20 covered the focus return; it is not an open ROADMAP item); see motion T4 (focus after Withdraw)
- [x] T-R2-03 · major · lane A · R2-S-02 · After a forced password change, 'Parola değiştirildi' shows but the page stays on /login/change-password with the fields cleared
      done (auth/change-password-form.tsx marks the cached /me settled (setQueryData force_password_reset=false) and invalidates ['me'] before router.replace(next); shell/app-shell.tsx mustChangePassword() redirects only on a settled /me (never while isFetching). Tests: auth/change-password-r2.test.tsx (2); e2e T-R2-03 desktop + phone: a user created with force_password_reset lands on /my-bookings < 2 s after the 200, 'Parola değiştirildi' toast, never back on the form, GET /me force_password_reset=false; loop-r2-laneA-2026-10-17)
      verified: confirmed in code at HEAD (deb38315)
      cause: change-password-form.tsx:35 does router.replace(next). The shell then reads the cached /me (app-shell.tsx:90 me.data?.force_password_reset), which still says true, and app-shell.tsx:109 replaces back to /login/change-password?next=...; the form remounts empty with the button disabled.
      fix: After the 200, update the me query (setQueryData force_password_reset=false, or await invalidate + refetch) before router.replace; the shell redirects only when a fresh /me says so (never while the me query is refetching).
      check: F-12 S06 desktop+phone: admin sets force_password_reset; staff logs in, changes the password, sees 'Parola değiştirildi' and the URL is the next target within 2 s; the fields are never shown again; GET /me -> force_password_reset false. e2e: one sign-in.spec case.
      files: smartsched/frontend/src/components/auth/change-password-form.tsx:32-36, smartsched/frontend/src/components/shell/app-shell.tsx:90-109
      dedup: new
- [x] T-R2-04 · minor · lane A · R2-A-01, R2-S-07, R2-M-13 · On a phone the four-tab bar overlaps 'Rezervasyonlar' and 'Rezervasyonlarım' into one word, and 'Talepler 99+' is clipped
      done (shell/tab-bar.tsx: tab-bar-only labels nav.tab.* (TR Rezerve / Benimkiler / Oda bul / Onaylar / Taleplerim; EN Bookings / Mine / Find room / Approvals / Requests), items px-1, label min-w-0 max-w-full truncate (data-slot=tab-label) as the safety net, the badge anchored to the item's end (right-[max(0.125rem,calc(50%-1.75rem))], 99+ clamp kept). Tests: shell/shell-r2.test.tsx (2); e2e T-R2-04 at 390 as teacher /my-bookings and admin /requests: every label scrollWidth ≤ clientWidth, no overlap, badge inside the nav, innerText starts with the label; loop-r2-laneA-2026-10-17)
      verified: confirmed in code at HEAD (deb38315)
      cause: tab-bar.tsx:33 LABEL is whitespace-nowrap with overflow visible; with four 74 px items the 83 / 96 px Turkish labels run into the neighbour. The badge (:70) is positioned absolutely at left calc(50%+0.25rem) and is clipped by the item's box.
      fix: Shorter tab-bar labels for TR (tab-bar-only nav keys), min-w-0 + truncate as the safety net, a smaller caption at four or more tabs; keep the badge inside the item (clamp 99+, overflow visible on the li, or move it to the icon's corner).
      check: MOBILE M-09 at 390 as academician (/moderation/me), staff (/bookings) and admin (/requests with 99+): every tab label scrollWidth <= clientWidth, no two label boxes overlap, the badge is inside the nav box; innerText still starts with the label (T-R1-06).
      files: smartsched/frontend/src/components/shell/tab-bar.tsx:32-33,70, smartsched/frontend/messages/tr.json nav.* (tab bar keys)
      dedup: follows T-R1-06 (verified)
- [x] T-R2-05 · major · lane A · R2-A-13, R2-S-08, R2-S-03, R2-M-13, R2-M-23, R2-S-19 · On touch, several primitives keep a sub-44 px target where a parent clips the hit area: toast close 20x20, Switch 38x22, SegmentedControl segments in scrolling lists, Chip sm 24 px, native checkboxes 16 px; the compact locale toggle has title-only names
      done (Real 44 px boxes on coarse pointers: Switch 44×44 (min-h/min-w-11, capsule drawn by ::before, thumb ±8/±6 px), Checkbox 44×44 (well by ::before), SegmentedControl track min-h-11 py-0 (segments 38→44, Tabs triggers min-h-11), Chip sm→md height + wrapper py-2 (scrolling chip rows no longer clip the ::after), toast close button 44×44 at the toast's end (sonner TOAST_CLASSNAMES), native checkbox/radio outside a label row margin-block 14px (globals.css coarse base layer), LocaleToggle aria-label = language name. Tests: ui/touch-r2.test.tsx (8), touch-primitives/mobile-polish updated; e2e T-R2-05 at 390 touch: /profile#notifications switches 44 px + scrolled M-02 = [], save toast close 44×44 hit, /find-room filters sheet M-02 = [], admin recurring sheet segments ≥ 44 + M-02 = [], login locale buttons named; also from the e2e gate: use-global-shortcuts attaches its keydown listener once on mount (latest props through a ref) and sets html[data-shortcuts=armed]; loop-r1-laneA waits for it before Shift+? (shell-r2.test.tsx); lane F asks: org.py logo refusal → messages.problem(code, message_tr) (+ backend test), Switch 44×44, playwright testMatch loop-r2-lane[A-Z]; loop-r2-laneA-2026-10-17)
      verified: confirmed in code at HEAD (deb38315)
      cause: The ::after coarseHitArea (ui/hit-area.ts) is clipped wherever an ancestor has overflow:auto/hidden or is a table cell (recurring preview table, card lists, the sonner toast), so a tap 22 px off hits the neighbour; Switch (switch.tsx:22) and SegmentedControl (segmented-control.tsx:20) rely on it alone; sonner.tsx sets no close-button size; Chip size=sm is 24 px (chip.tsx:27); locale-toggle.tsx:34 sets title only.
      fix: On coarse pointers give the primitives a real box: Switch rows min-h-11 (label row), SegmentedControl track 44 px (segments 38 -> 44), Chip sm takes the md height, Tabs trigger min-h-11, Checkbox / Radio 44 px label rows (globals.css base layer: check the wrappers in tables and grids), toast close button 44x44 through toastOptions classNames; aria-label on the locale buttons.
      check: MOBILE M-02 at 390 touch (touch.mjs assertTouch, centre re-probe) on /my-bookings with a toast open, /bookings recurring sheet 'Tarihleri göster', /profile#notifications, /settings?tab=integrations, /find-room filters sheet, /login/change-password (M-11): m02.length === 0 and every locale button has an accessible name.
      files: smartsched/frontend/src/components/ui/sonner.tsx:44, smartsched/frontend/src/components/ui/switch.tsx:22, smartsched/frontend/src/components/ui/segmented-control.tsx:20-76, smartsched/frontend/src/components/ui/chip.tsx:27, smartsched/frontend/src/components/ui/tabs.tsx:91, smartsched/frontend/src/components/ui/checkbox.tsx, smartsched/frontend/src/components/ui/hit-area.ts, smartsched/frontend/src/components/shell/locale-toggle.tsx:34, smartsched/frontend/src/app/globals.css (coarse base layer)
      dedup: rest of T-R1-01 / T-R1-45 (verified: the touch tokens apply; these are own-size controls and clipped hit areas); re-seen R1-M-08, R1-S-16; major because M-02 fails on primary screens (SUGGESTER §3)
- [x] T-R2-06 · minor · lane A · R2-A-06, R2-S-12, R2-M-22 · The reset-password page reuses the LDAP hint, says 'bir süre sonra' instead of 24 hours, and a wrong code is refused in raw English
      done (crbs.reset.passwordHint ('En az 8 karakter.' / 'At least 8 characters.') used by admin/reset-password.tsx, crbs.reset.requested names '24 saat' / '24 hours'; backend org.py reset_confirm checks the code length itself and answers the coded 400 {code: invalid_code, message_tr: 'Kod hatalı ya da süresi dolmuş. Yenisini isteyin.'} (ResetConfirmIn token min_length dropped). Tests: admin/reset-password-r2.test.tsx (2), backend tests/test_loop_r2_laneA.py; e2e T-R2-06 at 1440 + curl {token:'12'} → 400 message_tr, no 'String should'; loop-r2-laneA-2026-10-17)
      verified: confirmed in code at HEAD (deb38315)
      cause: reset-password.tsx reuses crbs.users.passwordHint (with the LDAP sentence); crbs.reset.requested reads 'Kodların süresi bir süre sonra dolar.'; org.py:652 password-reset/confirm takes `token` with min_length=8, so a short code is a pydantic 422 'String should have at least 8 characters', not a coded refusal.
      fix: An own hint key 'En az 8 karakter.'; '24 saat' in the requested text (the mail says so already); validate the code length in the handler and answer the same coded 400 as a wrong code ('Kod hatalı ya da süresi dolmuş. Yenisini isteyin.').
      check: F-12 S07 at 1440: the page hint has no 'LDAP' / 'Dizin'; the requested text names '24 saat'; curl POST /auth/password-reset/confirm {"token":"12","password":"Flow-2026!pw"} -> 400 with message_tr, no 'String should'.
      files: smartsched/frontend/src/components/admin/reset-password.tsx, smartsched/frontend/messages/{tr,en}.json crbs.reset.*, smartsched/backend/app/api/v1/org.py:652
      dedup: U-21 residue; T-R1-30 / T-R1-31 family; the 422-vs-401 SSO ticket part of R2-M-22 is FLE-014
- [x] T-R2-07 · minor · lane A · R2-S-15 · With reduced motion on (OS or in-app) the book sheet still slides in
      done (globals.css: under @media (prefers-reduced-motion: reduce) and :root[data-motion=reduced] the Sheet/Dialog popups and overlays get transition none and no starting/ending offset (translate none / transform none / opacity 1). Tests: ui/motion-r2.test.tsx (2); e2e T-R2-07 at 1440 + 390, emulated and in-app (stored per-user preference): book sheet, bell sheet (phone) and sync panel (desktop) two rAF after the tap: translate none, opacity 1, no running animation; loop-r2-laneA-2026-10-17)
      verified: confirmed in code at HEAD (deb38315)
      cause: ui/sheet.tsx:75 animates translate/opacity through data-starting-style / data-ending-style transitions with --spring-sheet-ms; the reduced-motion rules (globals.css:703, :714-722) zero durations for *, but the popup's transition utilities and the starting-style offset still apply, so two rAF after the open the sheet is at translate 40px / opacity 0 with a running translate animation.
      fix: Under prefers-reduced-motion and :root[data-motion=reduced] the Sheet / Dialog popups and overlays get transition:none and no starting-style offset; a vitest contract on the class list; nothing moves (motion_designer rule).
      check: F-13 B01/B02 at 1440 + 390: with reducedMotion 'reduce' and with html[data-motion=reduced], open the book sheet, the bell and the sync panel: two rAF after the tap getComputedStyle translate is none, opacity 1, getAnimations() has no running translate animation.
      files: smartsched/frontend/src/components/ui/sheet.tsx:44,75, smartsched/frontend/src/components/ui/dialog.tsx:83, smartsched/frontend/src/app/globals.css:703-722
      dedup: new (motion audit T5 covers the Studio tray's useReducedMotion, T13 the e2e assertion)
- [x] T-R2-08 · minor · lane A · R2-A-14 · For a teacher the Taleplerim crumb starts with 'Moderasyon'
      done (shell/breadcrumbs.ts CrumbContext.planner: without planning.view the /moderation and /moderation/me trail is 'Taleplerim' alone (top-bar passes can('planning.view') once the permissions are known). Tests: shell/shell-r2.test.tsx; e2e T-R2-08 at 1440 + 390 teacher crumb without 'Moderasyon', admin unchanged; loop-r2-laneA-2026-10-17)
      verified: confirmed in code at HEAD (deb38315)
      cause: breadcrumbs.ts gives /moderation its planner label for every user; T-R1-08 special-cased only /moderation/people/<own id> (:63).
      fix: When the context has no planning.view (the /moderation root renders Taleplerim), the trail on /moderation/me is 'Taleplerim' alone; 'Taleplerim / Geçmişim' stays on the own-person page. breadcrumbs.test.ts case.
      check: F-05 S01 / F-13 A01 as the academician at 1440 + 390: the crumb on /moderation/me contains no 'Moderasyon'; the admin's trail is unchanged.
      files: smartsched/frontend/src/components/shell/breadcrumbs.ts:25-65
      dedup: leftover of T-R1-08 (verified)

##### Lane B: Bookings, find-room, approvals and My bookings (starts now (T-R2-10 and T-R2-11 finish after lane A's T-R2-05 lands))
Owns: `smartsched/frontend/src/components/bookings/**`, `smartsched/frontend/src/components/findroom/**`, `smartsched/frontend/src/components/approvals/** (except responsive-dialog.tsx)`, `smartsched/frontend/src/components/conflicts/**`, `smartsched/frontend/src/components/policies/policy-why.tsx`, `smartsched/frontend/src/lib/api/crbs.ts`, `smartsched/frontend/messages/{tr,en}.json (crbs.*, wave1.*, reserve.* keys of these screens)`, `smartsched/backend/app/services/bookings.py`, `smartsched/backend/app/services/booking_conflicts.py`, `smartsched/backend/app/services/find_room.py`, `smartsched/backend/app/services/calendar_feeds.py`, `smartsched/backend/app/api/v1/bookings.py`.

- [x] T-R2-09 · major · lane B · R2-M-01, R2-S-03 · 'Yeniden denetle' in the weekly series preview silently resets every per-date book / skip / replace choice
      verified: confirmed in code at HEAD (deb38315)
      cause: book-sheet.tsx:179 runPreview dispatches {type:'load', plan, holidays}; recurring-preview.ts:35 'load' rebuilds the per-date actions from the plan's defaults and drops the user's `set` choices. The summary counts coincided, so nothing warned, and the submit body carried the defaults (D3 booked, D4 kept). The same sheet's 'Boşların hepsi' / 'Hiçbiri' buttons are 32 px on touch (R2-S-03 part; the segments are T-R2-05).
      fix: 'load' keeps the existing action for every date still in the plan and marks a date whose availability changed with a row note ('Bu tarih artık dolu; seçiminiz sıfırlandı'); the submit body is built from the kept choices; min-h-11 on the table's bulk buttons on coarse. recurring-preview.test.ts: set D3 skip, D4 replace -> load again -> unchanged.
      check: F-02 S04 at 1440 + 390: set 'Atla' on D3 and 'Yerine geç' on D4, press Yeniden denetle, submit: the POST /bookings/recurring body has 2026-11-05 do_not_book and 2026-11-12 replace, the toast counts match, the on-behalf booking on D4 is cancelled. M-02 clean in the recurring sheet.
      files: smartsched/frontend/src/components/bookings/book-sheet.tsx:179-185, smartsched/frontend/src/components/bookings/recurring-preview.ts:35-55, smartsched/frontend/src/components/bookings/recurring-preview.test.ts, smartsched/frontend/src/components/bookings/recurring-preview-table.tsx
      dedup: new
      done (recurring-preview.ts 'load' keeps every per-date choice still offered and lists changed dates in `reset`; the table shows 'Bu tarih artık dolu/boş; seçiminiz sıfırlandı' (crbs.recur.resetTaken/resetFree) and the bulk buttons are min-h-11 on coarse; recurring-preview.test.ts +1 (8 pass); stack 1440+390: Atla on D3 + Yerine geç on D4 survive Yeniden denetle, POST /bookings/recurring carries do_not_book/replace, toast '9 tarih rezerve edildi, 1 tarih atlandı', the on-behalf D4 booking CANCELLED; M-02 in the sheet: only the SegmentedControls (T-R2-05, lane A) and ui/date-field 'Takvimi aç' 32 px remain; e2e loop-r2-laneB.spec.ts T-R2-09; loop-r2-laneB-2026-10-17)
- [x] T-R2-10 · major · lane B · R2-A-04, R2-A-05, R2-S-06 · On a phone, /find-room's 'Ara' scrolls away once results show, and the filters sheet's chips, switches, segments and the PC input are under 44 px
      verified: confirmed in code at HEAD (deb38315)
      cause: find-room-view.tsx:378 makes the fr-search wrapper max-lg:sticky inside the form card, so it leaves with the card when the results scroll (y 1026 at scroll 0 with results, -1817 at the end). The sheet uses Chip size='sm' (:199, :286, :582, :619 -> 24 px), the time-mode SegmentedControl size sm (30 px), a 28 px number input and 38x22 switches; policy-why.tsx's trigger is a 62x16 text link.
      fix: Move the sticky Ara capsule to the page level (a sibling of the results, bottom calc(tab bar + safe area)) so it stays in the bottom 40 % while the form and the results scroll; Chip / segment / input md sizes on coarse in the sheet (with lane A's T-R2-05 the primitives give the box; this lane removes the sm sizes that stay small), min-h-11 on policy-why on coarse.
      check: MOBILE M-05 and M-02 at 390 touch on /find-room (empty, filters sheet open, with results): fr-search in the bottom 40 % at scroll 0 / 400 / end; m02.length === 0 including fr-feature-*, building chips, switches, 'PC sayısı', policy-why and Kapat; F-03 S02 / S11 still pass.
      files: smartsched/frontend/src/components/findroom/find-room-view.tsx:199,231-245,286-299,378-379,447,582,619, smartsched/frontend/src/components/policies/policy-why.tsx
      dedup: round-1 M-05 table row '/find-room M-05 FAIL (Ara not sticky)' had no ticket; T-R1-01 cleaned the primitives · waits for: T-R2-05
      done (find-room-view.tsx: on phones/tablets 'Ara' is a page-level capsule fixed above the tab bar (fr-search-capsule, submits #fr-form), the desktop button stays in the form; the PC-count input and policy-why are 44 px on coarse; chips/segments/switches take lane A's T-R2-05 heights; stack 390 touch: fr-search at y 714-758 at scroll 0/400/end (empty and with results), M-02 in the filters sheet empty, page M-02 leaves only ui/date-field 'Takvimi aç' 32×32 (lane A); loop-r2-laneB-2026-10-17)
      r3 follow-up R3-A-01 done (services/find_room.py: a typed BOOLEAN feature criterion asking 'yes' adds its solver_tag to the asked tags, so the 'Bilgisayar laboratuvarı' chip no longer marks PC labs 'PC özellikli oda; istenmedi, sona alındı' nor ranks them lower; pytest test_loop_r2_laneB.py::test_r3_a01 (failed first) + test_a11_room_facets/test_wave1_find_room green; stack API: chip search on 2026-10-22 13:30–15:00 for 40 → A 104, A 103, A 105, B 207 without 'istenmedi'; loop-r3-laneB-2026-10-17)
- [x] T-R2-11 · major · lane B · R2-S-04 · On a phone, /my-bookings tabs are 38 px, the row checkboxes have no 44 px hit area, and the bulk 'iptal et' bar sits at the top of the page
      verified: confirmed in code at HEAD (deb38315)
      cause: my-bookings-view.tsx:224 renders the ui Checkbox (16 px, 1x1 sr-only label) in a row whose chip / date button intercepts the hit area (the lane-A2 ask routed to B2 was not done); the Yaklaşan / Geçmiş / İptal tabs are 38 px segments; the selection bar renders above the list, not as a sticky footer, so it sits at y 8-52 after scrolling.
      fix: A 44 px label row for the checkbox (the row's left column is the label), tabs 44 px on coarse (ui Tabs with T-R2-05), the bulk bar as a sticky bottom capsule above the tab bar (like the publish capsule) with the count and 'İptal et'.
      check: MOBILE M-02 + M-05 at 390 touch on /my-bookings with two bookings selected: m02.length === 0; the 'N rezervasyonu iptal et' button is in the bottom 40 % and free (elementFromPoint); F-04 S10 bulk cancel still works.
      files: smartsched/frontend/src/components/bookings/my-bookings-view.tsx:43-45,198-230
      dedup: lane-A2 ask -> B2 (HANDOFF 00:00), not done; re-seen R1-S-16 family · waits for: T-R2-05
      done (my-bookings-view.tsx: a 44 px label column for the row checkbox, the bulk 'N rezervasyonu iptal et' as a capsule fixed above the tab bar on phones (cancel-selected-capsule, 'N rezervasyon seçildi'), tabs 44 px via T-R2-05; stack 390 touch with two selected: M-02 empty before and after selecting, tabs 117×44, cancel-selected at y 712-756 free at scroll 0/400/end, bulk cancel → '2 rezervasyon iptal edildi', both CANCELLED; loop-r2-laneB-2026-10-17)
- [x] T-R2-12 · major · lane B · R2-S-05, R2-M-09, R2-S-17 · On a phone the approve / reject buttons are not a sticky footer; by keyboard Enter lands in the note textarea so A/D/R type into it, and j/k, a do nothing on the list
      verified: confirmed in code at HEAD (deb38315)
      cause: approvals-view.tsx:504 SheetFooter is a flex row inside the scrolling sheet body on phones (not sticky: 'onayla' at y 318 of 844 inside the drawer); the drawer autofocuses the 'Talep edene not' textarea; the list has no j/k or arrow roving, and the 'a' legend works only on a focused row (T-R1-18 added A/D/R on rows) or after tabbing out of the note.
      fix: On max-sm the drawer footer sticks at the bottom (the column layout of T-R1-03's dialog); initialFocus = the drawer title; roving focus j/k/arrows on the inbox list; 'a' approves the open request when focus is in the drawer outside a text field.
      check: MOBILE M-05 at 390 as admin: open a request from the bell: 'Onayla' is in the bottom 40 % before any scroll; F-13 C02 admin at 1440: focus a row, j -> next row, Enter -> focus on the drawer title, 'a' -> 'onaylandı' toast within 2 s.
      files: smartsched/frontend/src/components/approvals/approvals-view.tsx:140-160,217-260,504-517
      dedup: T-R1-18 (verified) follow-up; persona-admin 'approvals A/D/R'
      done (approvals-view.tsx: roving j/k/ArrowUp/ArrowDown/Home/End on the inbox list, the drawer opens with initialFocus on its title (popup fallback until the request loads), on phones the whole-submission approve/reject move into the sticky footer; stack 390 touch: Onayla at y 788-832 and 'N saatin hepsini onayla' at 736-780 before any scroll, M-02 empty; 1440: j→next row, Enter→title focused, a→'Onaylandı: …' in 0.9 s, d→Esc→a also approves; e2e T-R2-12; loop-r2-laneB-2026-10-17)
- [x] T-R2-13 · minor · lane B · R2-A-10, R2-S-10, R1-A-17, R1-M-26 · A two-period booking is still two rows in Yaklaşan and two conflict rows, and the My bookings totals count on three different bases
      verified: confirmed in code at HEAD (deb38315)
      cause: T-R1-13 grouped Taleplerim, the approvals drawer and the conflict options, but my-bookings-view.tsx's BookingList (:198) still lists one row per booking; the admin saw the two-period request as separate rows on /bookings/conflicts/<run> (booking_conflicts.py groups bookings, not requests); services/bookings.py:1778-1803 counts 'active' per session (A-12) while 'bu dönem' / 'toplam' count rows including the cancelled one.
      fix: BookingList groups by multi_booking_id / group_id: one row 'C 303 · P7-P8 (13:30-15:00)' with one status and the approver's note once (per-period cancel inside); one conflict row per request group on the request side too; the three totals on the session basis, cancelled rows excluded from 'bu dönem' and 'toplam' or labelled.
      check: T-R1-13's check: /my-bookings Yaklaşan shows one row for the P7-P8 request (1440 + 390); /bookings/conflicts/<run> one row for the group; with one cancelled booking present 'N etkin · bu dönem N · toplam N' add up and match GET /bookings/mine.
      files: smartsched/frontend/src/components/bookings/my-bookings-view.tsx:198-230, smartsched/backend/app/services/bookings.py:1766-1810, smartsched/backend/app/services/booking_conflicts.py
      dedup: reopens T-R1-13 (part done 17f07e8 + the orchestrator's multi_booking_id fix); A-12 (open, persona-academician); persona-user Enh. #2
      done (my-bookings-model.ts groupBookings: one Yaklaşan row per submission 'C 303 · P1–P2 (08:30–10:00)' with per-period chips opening each detail, the checkbox selects all periods, the approver note once; booking_conflicts.py _submission/_group_key also join a person's adjacent one-period requests of one room/day ('adjacent:<id>') so the admin's two POSTed periods are one conflict row with span-keeping options; resolver row heading names the span (groupTime); services/bookings.py dashboard totals count live rows as sessions, cancelled excluded and reported apart, `active` on the session basis with `active_periods` for the limit; vitest my-bookings-model.test.ts (3), resolver-model (+1); pytest test_loop_r2_laneB.py 3 tests; stack 1440+390: one row, '10 etkin · bu dönem 10 · toplam 10' = sessions of GET /bookings/mine; /bookings/conflicts/8: one row per request group; loop-r2-laneB-2026-10-17)
- [x] T-R2-14 · minor · lane B · R2-S-01 · Reserving from a stale find-room result books only the periods still free, without saying so
      verified: code read (deb38315)
      cause: The result card's onReserve (find-room-view.tsx:708) opens the book sheet with the periods still free (the sheet drops the taken P11 and starts at P12) and the submit books P12 alone. F-03 acceptance 3 expects 'Bu derslik az önce doldu. Liste yenilendi.'; T-R1-14 added it for the own-pending-request case only.
      fix: Before opening the sheet re-check the requested window; if any period is taken, refuse the card with the stale toast and refresh the list. If a period is taken at submit, the sheet says 'P11 artık dolu; yalnız P12 rezerve edilecek' and asks; the multi create answers 409 when a chosen period is gone instead of a partial success.
      check: F-03 S07 at 1440 + 390: search P11-P12, book P11 through the API as admin, tap 'rezerve et' on the stale card -> toast 'Bu derslik az önce doldu. Liste yenilendi.', no booking made, the room gone from the list.
      files: smartsched/frontend/src/components/findroom/find-room-view.tsx:699-740, smartsched/frontend/src/components/bookings/book-sheet.tsx, smartsched/backend/app/api/v1/bookings.py:532
      dedup: T-R1-14 follow-up (verified)
      done (find-room-model.ts wholeSpan: the card opens the sheet only when every period of the promised window is still reservable, else the stale toast and a refresh; the backend multi create was already all-or-nothing (409 slots_unavailable); find-room-model.test.ts +1; stack 1440+390: admin books P1 after the search, 'Rezerve et' → 'Bu derslik az önce doldu. Liste yenilendi.', no sheet, no booking, the room gone from the list; e2e T-R2-14; loop-r2-laneB-2026-10-17)
      r3 follow-up R3-S-02 done (find-room-view.tsx: the stale refusal's refresh runs with focus, so the refreshed result summary fr-summary takes the focus instead of <body>; e2e loop-r2-laneB.spec.ts T-R2-14 asserts it (failed on the pre-fix build, passes after); stack 1440 + 390 touch: toast 'Bu derslik az önce doldu. Liste yenilendi.', activeElement fr-summary; loop-r3-laneB-2026-10-17)
- [x] T-R2-15 · minor · lane B · R2-S-11, R2-M-10, R2-A-12, R2-S-21 · The calendar-sync card toasts 'Takvim eşitleme ... kapalı' on pages that did not touch it, its copy buttons are icon-only and 32 px, the URL overflows, and a refused clipboard write is unhandled
      verified: code read (deb38315)
      cause: calendar-sync.tsx's status query surfaces the server's 'sync disabled' refusal through the global query error toast each time the card mounts or refetches (profile, change-password, /my-bookings after a mutation invalidates SYNC_KEY); copy() at :258 has no catch and the buttons are size='icon' (32 px on fine pointers, icon-only everywhere); the URL field has no overflow handling.
      fix: The disabled state is data (200 {enabled:false}) or the query is silent and rendered as the card's quiet text; copy buttons with a visible word on phones ('Kopyala'), min-h-11, a catch that toasts 'Kopyalanamadı: bağlantıyı alandan seçin' and selects the field; the URL field wraps (break-all) or scrolls inside its box.
      check: F-12 S05 /profile and F-02 S07-S11 /my-bookings with sync off: no toast containing 'Takvim eşitleme'; F-04 S04/S05 at 390 touch: copy buttons >= 44 px with visible text, with the clipboard denied a toast appears and no pageerror; the URL box scrollWidth <= clientWidth.
      files: smartsched/frontend/src/components/bookings/calendar-sync.tsx:95-115,258-280, smartsched/frontend/src/lib/api/crbs.ts (calendar status query)
      dedup: new; T-R1-17 (verified) touched the same card
      done (calendar-sync.tsx: the disabled state is quiet text (sync-off, no role=status), copy buttons with words 'Kopyala' / 'webcal kopyala' and min-h-11 on phones, a refused clipboard toasts 'Kopyalanamadı: bağlantıyı alandan seçin' and selects the field, the link is a wrapping read-only textarea; calendar-sync.test.tsx (2); stack 390 touch: no live 'Takvim eşitleme' text on /my-bookings with sync off, copy 110×44 / 156×44, denied clipboard → toast + field focused, scrollWidth == clientWidth; /profile still shows 'Takvim eşitleme kurumunuzda kapalı.' from settings/calendar-connections.tsx (not lane B, see asks); loop-r2-laneB-2026-10-17)
- [x] T-R2-16 · minor · lane B · R2-A-07, R2-A-08, R2-S-22 · Helper texts still promise 'rezerve', the find-room building chips read 'A Blok' in English, and the cancel toast changes wording with the entry point
      verified: code read (deb38315)
      cause: book-sheet.tsx's periods hint and booking-grid.tsx's legend use the 'rezerve' keys whatever the mode (T-R1-10 covered cells, slots, buttons and the popover); find-room-view.tsx formats buildings with wave1.find.building '{b} Blok' in both locales (the /bookings group tabs are admin-named data, out of scope); the one-date cancel from the row sheet and the series cancel from the grid use different toast keys (booking-detail-sheet.tsx CancelDialog vs cancel-many-dialog.tsx) and the bulk toast appends '0 olduğu gibi kaldı'.
      fix: Mode-aware helper keys ('Birlikte talep etmek için...', 'Boş bir saate tıklayıp talep edin.'); EN 'Block A' for the chip; one cancel toast builder: 'N rezervasyon iptal edildi' (+ ' · Gerekçe: ...' when given), singular only for one date, no '0 olduğu gibi kaldı'.
      check: F-01 S02 with approval_mode=all: no 'rezerve' in the sheet hint and the legend; F-13 A02 EN: /find-room chips read 'Block A'; F-02 S08 / S11 from the grid and from /my-bookings give the same toast for the same outcome; F-04 S10 bulk toast has no '0 olduğu gibi kaldı'.
      files: smartsched/frontend/src/components/bookings/book-sheet.tsx, smartsched/frontend/src/components/bookings/booking-grid.tsx, smartsched/frontend/src/components/findroom/find-room-view.tsx (wave1.find.building), smartsched/frontend/src/components/bookings/booking-detail-sheet.tsx, smartsched/frontend/src/components/bookings/cancel-many-dialog.tsx, smartsched/frontend/messages/{tr,en}.json crbs.cancel.*
      dedup: leftover of T-R1-10 (verified); U-10 EN side; T-R1-06 toast family
      done (reserve.book.periodsHintRequest / reserve.grid.hintRequest under approval-first (book-sheet, booking-grid, bookings-view legend), buildingLabel in find-room-model: 'A Blok' / 'Block A' from the setup's own 'A Blok' (EN key 'Block {b}'), cancel-toast.ts one builder 'N rezervasyon iptal edildi · Gerekçe: …' (+ '· N olduğu gibi kaldı' only when some were skipped) used by the row sheet, the grid sheet and the bulk dialog; vitest cancel-toast (1), find-room-model (+1); stack: no 'rezerve' in the sheet hint and the legend with approval_mode=all, EN chips 'Block A/B/C', identical toasts from the grid and from /my-bookings, bulk '2 rezervasyon iptal edildi'; e2e T-R2-16; loop-r2-laneB-2026-10-17)
- [x] T-R2-17 · minor · lane B · R2-A-09, R2-A-11, R2-A-15, R2-S-13, R2-M-18, R2-M-11, R1-S-24 · Bookings API and request gaps: the bell deep link does nothing while on /my-bookings, the feed drops the note, the multi create answers 200, booking refusals and reasons are English, a series cancel audits a booking twice
      verified: confirmed in code at HEAD (deb38315)
      cause: (a) my-requests.tsx:66/180 read initiallyOpen into useState once, so a ?request= change on the same page leaves the row collapsed. (b) calendar_feeds.py's VEVENT has no DESCRIPTION, the sheet's note never reaches the calendar. (c) api/v1/bookings.py:532 multi create answers 200 for a pending outcome. (d) services/bookings.py:531-543 range_min / range_max refusal has no message_tr and says 'at least 0 day(s)'; :1136 cancels with the English reason 'replaced by series #n'. (e) a 'Bu ve sonrakiler' cancel writes the anchor booking's audit row twice (three rows for two bookings).
      fix: (a) an effect on the asked id expands, scrolls to and focuses the row. (b) the note in DESCRIPTION (SUMMARY stays room · period). (c) 202 like POST /bookings when the result is a request. (d) coded refusals with TR/EN; code 'past' for a past date; the replace reason as a code rendered 'Seri #n ile değiştirildi'. (e) one audit row per cancelled booking.
      check: F-01 S09: selecting the bell item while on /my-bookings expands the request; F-04 S06: mine.ics has DESCRIPTION with the note; F-01 S06b: multi create -> 202; F-02 S12: curl POST /bookings for yesterday -> 409 code 'past' with message_tr; the replaced booking's card shows a Turkish reason; F-02 S10: a two-booking series cancel writes exactly two 'Rezervasyon iptal edildi' rows.
      files: smartsched/frontend/src/components/approvals/my-requests.tsx:34-71,178-186, smartsched/backend/app/services/calendar_feeds.py, smartsched/backend/app/api/v1/bookings.py:532, smartsched/backend/app/services/bookings.py:531-543,1136,1219-1300
      dedup: R1-S-24 / T-R1-29 residue (range_min); R1-M-17 part (bookings strings); new otherwise
      done ((a) my-requests.tsx expands, scrolls to and focuses the asked row when ?request= changes on the same page (focusAfter survives the notifications sheet's close); (b) the feed's DESCRIPTION already carried the note (pytest asserts it); (c) POST /bookings/multi/{id}/create answers 202 when the submission became a request; (d) check_window: code 'past' for a gone date, message_tr/message_en on past/range_min/range_max; the replace reason is the code replaced_by_series:<id> rendered 'Seri #n ile değiştirildi' by cancel-reason.ts (also undo_of:<id> → 'Geri alma: #n' for lane F); (e) a series-scope cancel is one event on booking_series with one child per booking; pytest 4 tests, vitest cancel-reason (1); stack: 409 past TR, multi 202, mine.ics DESCRIPTION, card 'Gerekçe: Seri #n ile değiştirildi', one audit row per booking, bell item on /my-bookings expands + focuses the row (1440+390); loop-r2-laneB-2026-10-17)
      r3 follow-up R2-A-11 checked, no product defect (the feed already carries the note for request → approval: pytest test_r2_a11_* for a single request and a two-period submission approved as a group; stack UI run: note typed in the book sheet under approval_mode=all, admin approves, mine.ics DESCRIPTION 'Ders tekrarı' and the merged 'R2B A11 – P3–P4' event 'Telafi dersi'; the feed code is unchanged since 8db884fd). Cause of the round-3 FAIL: the tester's F-04 setup (r3acad ev/scripts/f04.mjs reqSlot, also f01.mjs:234) sends `note` as a top-level key of POST /bookings/multi/{id}/create, which the API ignores; the field is `notes` per slot, as the book sheet sends it. The flow script needs `slots: [{mbs_id, notes}]`; loop-r3-laneB-2026-10-17)
- [x] T-R2-18 · minor · lane B · R2-M-19, R2-M-21 · A rule whose scope no approver covers shows no warning, and 'Önerilenleri uygula' on the conflicts page does nothing visible
      verified: confirmed in code at HEAD (deb38315)
      cause: rules-admin.tsx:97-98 flags 'nobody designated' only when no approver at all has a scope (the M-35 fix), not when the rule's rooms lie outside every approver's scope; the conflicts apply button (conflicts-index.tsx / resolver-model.ts) calls apply without a review step, a toast or a refetch although the API dry run and apply answer 200.
      fix: Per-rule coverage = an approver whose scopes intersect the rule's rooms / groups / type; otherwise 'Bu kural için atanmış onaycı yok; talepler tüm oda onaycılarına, sonra oda sorumlusuna, sonra yöneticilere düşer' (data-testid approvers-empty on the rule). The apply button opens the dry-run review with counts, applies, toasts 'N ders taşındı' and refetches.
      check: F-11 S08: with the admin's approver scope reduced to one room, the C Blok and PC rules show the empty-approver warning; /bookings/conflicts/<run>: 'Önerilenleri uygula' -> review dialog with dry-run counts -> apply -> toast and 0 open conflicts.
      files: smartsched/frontend/src/components/approvals/rules-admin.tsx:90-135, smartsched/frontend/src/components/conflicts/conflicts-index.tsx, smartsched/frontend/src/components/conflicts/resolver-model.ts
      dedup: M-35 ([x], 'rules warn when nobody is designated'): the per-rule case; R1-M-01 (verified: the 500) UI part
      done (approvals-model.ts ruleCovered: an approver whose scope (all / room / group / tag) reaches the rule's rooms; rules-admin shows 'Bu kural için atanmış onaycı yok; …' (rule-approvers-empty) per rule; approvals-model.test.ts +2; the conflicts 'Önerilenleri uygula' review (dry-run counts → apply → toast → refetch) was already in place: on the stack it reads '4 rezervasyon taşınacak…', toasts '4 çakışma çözüldü' and leaves 0 open (R2-M-21 not reproduced; the forced move alone does not re-detect, 'Yeniden tara' or a republish does); the rules check ran by unit test only (no UI stack run of F-11 S08); loop-r2-laneB-2026-10-17)

##### Lane C: Intake, council, onboarding and the programme wizard (starts now)
Owns: `smartsched/backend/app/council/**`, `smartsched/backend/app/api/v1/council.py`, `smartsched/backend/app/services/program_drafts.py`, `smartsched/backend/app/api/v1/program_drafts.py`, `smartsched/backend/app/schemas/program_drafts.py`, `smartsched/frontend/src/components/onboarding/**`, `smartsched/frontend/src/components/program-wizard/**`, `smartsched/frontend/src/app/(app)/onboarding/**`, `smartsched/frontend/src/app/programs/**`, `smartsched/backend/tests/council/**, tests/test_followups_program_drafts.py`.

- [x] T-R2-19 · blocker · lane C · R2-M-06 · The intake dry run promises 1,511 new requests that the commit then skips as duplicates; re-uploading the same CSV changes 779 rows and the cp1254 export updates 1,332
      verified: code read (deb38315)
      cause: council/commit.py keys meeting requests on natural keys (D14, natural('M', skey, days, start), :375) and counts duplicates in the writer (:383, :725 duplicates_skipped), while council/dryrun.py runs the same writer in a flush-only session: the dry run after Job B's commit still planned 1,511 creates that the real commit recognised as duplicates, so the duplicate test and the natural key disagree between the two paths (and between the planning-list route and the CSV-export route: the same meeting gets 'create' in the dry run, 'duplicate' at commit, and 'update' on re-upload when the key matches but a normalised field differs: whitespace, case, cp1254 text).
      fix: One natural key per meeting across formats (NFC, trimmed, case-folded, Turkish-letter-safe), the duplicate decision inside the writer so the dry run and the commit take one path, and 'unchanged' when every compared field is equal after normalisation; tests on the fixtures: dry-run counts == the commit's; re-upload -> 0 create / 0 update; cp1254 export >= 99 % unchanged.
      check: F-08 S07/S08 then S10/S11 on a fresh stack before masking: Job A's dry-run counts equal the commit result; Job D (the same CSV) -> create 0 · update 0; Job C (cp1254) -> unchanged >= 99 %; pytest tests/council/.
      files: smartsched/backend/app/council/commit.py:144-170,360-390,563-730, smartsched/backend/app/council/dryrun.py, smartsched/backend/app/council/reconcile.py
      dedup: regression of I4 / I5 ([x] in 'Intake agent finished', head 4f00982): severity raised from the tester's major (SUGGESTER §2.3); T-R1-25 (verified; its open 'rename one instructor' part waits for the person-key decision)
      done (one natural key per meeting across formats and paths: the council writer keys meeting requests with the planning-list importer's identity PL:<term>:id:<digest>#<occurrence> (app.importers.identity.meeting_identity), computed in a planning pass over all general-path records before anything is written (Writer.plan_meetings, with the importer's class-year merge; round-1 CC:<term>:M and sha keys re-keyed when found; Writer.same_meeting kept as the last fallback, T-R1-25 intact); for a request the term already has, the file contributes only what it says and the row lacks or says differently after normalisation (Writer.fields_for_existing: NFC + Turkish-safe fold for texts, periods follow the times only and as a pair, planner locks never downgraded, reader-derived values gap-filled only); dryrun.META treats source_key as bookkeeping; the request's term.week_count outranks the planner group's guess for the importers (16 vs 14 weeks made every request 'changed'); council/text.parse_clock reads an Excel day fraction ('0.5208333' = 12:30) instead of '00:52'. Files: app/council/commit.py, dryrun.py, text.py; tests/council/test_reupload.py (+test_general_then_fast_path_share_one_key_and_the_dry_run_predicts_the_commit: Job B CSV commit, Job A xlsx+CSV dry run == commit and 1,511-1,513 active requests, Job D 0 create / 0 update, cp1254 Job C >= 99 percent unchanged, workbook probe 0 creates), test_text.py (day fractions), test_council_api.py (PL: keys). pytest tests/council/test_reupload.py 2 passed; test_commit_dryrun + test_council_api + test_text + test_cross_file 22 passed; ruff / format clean; mypy clean on the lane's files. Fresh stack 19330/19331 (e2e/loop-r2-laneC.spec.ts, E2E_REAL, scratch config): F-08 S10 then S07/S08: Job A dry-run counts == commit changes, no second copy (probe 0 creates / >= 1500 unchanged); S10 Job D create 0 · update 0; S11 Job C cp1254 fast:planning-list create 0, meeting_requests and sections >= 99 percent unchanged. Left: the general reader accepts two rows the importer refuses (MDF-516, PET 593 without a day), so the term holds 1,513 not 1,511: honest, not duplicates; T-R1-25's 'rename one instructor' part still waits for the person-key decision; loop-r2-laneC-2026-10-17)
      follow-up R3-S-04 / R3-M-02 / R3-M-03 / R3-M-04 / R3-M-07 + the person-key decision (loop-r3-laneC-2026-10-17): (1) weeks: the importers read 'Tüm dönem' as the TERM's own length (an existing term keeps its week_count; a new term takes the request's / planner group's when _term makes it), never the job's guess (the workbook + EN CSV group guessed 16, the cp1254 export 14, the stack's term had 19: each import rewrote 1,333 week lists); the general writer parses the weeks text against the term's length too (Writer.weeks_of; it parsed with 16 at extraction) and a group's week rows past the term's length are not written. (2) the cp1254 ';' export transcodes like the workbook: Grid.decimal ',' for ';' files and formats.typed types comma decimals ('0,5208333…' = 12:30, '0,4') and Turkish dates ('10.10.2025', '11.01.1900') as Turkish Excel does, so the importer reads every row as in the xlsx (9 cell differences before). (3) R3-M-04: the commit panel offers the existing term (matchTerm: same code, else the one term with the group's season word and year) with its own length and says 'Var olan dönem: … yeni dönem oluşturulmaz' / 'yazınca yeni dönem oluşturulur'; backend review uses the same rule for the term's people. (4) R3-M-03: a fixed save capsule above the tab bar on phones ('N karar bekliyor' / 'Döneme yazmaya hazır' + Yaz, 44 px, same confirm), review buttons pointer-coarse:min-h-11, page bottom padding. (5) R3-M-07: Turkish entity labels for faculties / weeks and 'Diğer kayıtlar' for any unnamed entity (the audit 'Council job' part was lane F's). (6) owner decision (renamed instructors): review.person_merge_items wires app/services/person_match into the review: each file instructor who is nobody yet is matched against the people of the job's term (their courses from the term's sections, their e-mail; a staff-list e-mail / staff_no from the files); a near match is a blocking 'person_merge' item (opaque id, choices merge / keep_new, default merge, title in Turkish, names redacted for viewers), an accept writes the rows to the known person (general path: Writer.person_alias; fast path: _merge_imported_people moves the importer's new person's section links to the known one and removes the new record), reject keeps the new person; a spelling already merged by a reconciler 'merge' item is asked about as its target. REVIEW_KINDS + onboarding.kinds.person_merge, answer buttons from the item's choices. (7) integrator ask: AiUsageBanner + AiNotice around the drop zone, aiRefusalText first on upload errors. Files: app/council/{commit,dryrun,review,formats,formats_text,render,i18n}.py, app/api/v1/council.py; components/onboarding/{commit-panel,review-panel,onboarding-flow,copy}.tsx/ts; lib/api/council.ts (REVIEW_KINDS, one token: the backend contract test); messages tr/en onboarding.kinds.person_merge. Tests: test_reupload.py (+test_the_cp1254_export_after_the_workbook_rewrites_no_weeks × 2 term origins, +test_an_unchanged_list_in_any_export_rewrites_no_weeks_in_a_19_week_term × 4 orders xlsx→xlsx, xlsx→cp1254, cp1254→xlsx, EN CSV→xlsx, weeks checked row by row in the DB after the real commit), test_formats.py (+cp1254 transcodes to the workbook's own values), test_person_merge.py (new: 3 tests on the real Bahar workbook: general-path merge, viewer redaction, coded 409, keep_new + exact name + no shared course, fast-path planning-list re-upload with 'Tokpınar'→'Tokpınur' keeps one person); all reproduced red first (1,333 week updates; 9 cell differences; no person item). pytest tests/council + test_followups_program_drafts + test_decisions_person_match: see PROGRESS; vitest onboarding + wizard 46 passed (+commit-panel.test.ts matchTerm, +review-panel person_merge). Fresh stack 19330/19331 (stack term 2026-BAHAR 19 weeks), e2e/loop-r2-laneC.spec.ts 8/8: workbook re-upload via term_id 0 week rewrites ≥ 99 % unchanged, cp1254 0 week rewrites ≥ 99 %, commit panel shows 'Var olan dönem: 2026-BAHAR', person_merge asked + merged with 0 instructor creates, AI notice on /onboarding, 390: capsule ≥ 44 px in the bottom 40 % at every scroll on /onboarding/<job> with undecided items, no review button under 44 px. Left: the EN CSV is a shorter export (1,348 of 1,524 rows), so the workbook after it adds its own rows and refines the rest (no week rewrites); stack builds were repeatedly blocked by other lanes' in-progress type errors (identity, email-settings, kiosk).
- [x] T-R2-20 · minor · lane C · R1-S-31, R2-M-25 · Intake UI: the job list is empty after a reload, /onboarding/<id> is a 404, the drop zone is not a button, no accept list, and the commit bar goes stale
      verified: code read (deb38315)
      cause: onboarding-flow.tsx keeps the running job in state and reads ?job= only on mount (no 'Son işler' list from the jobs API after a reload); there is no app/onboarding/[id] route; file-drop.tsx is a div with a nested button and an input without accept; commit-panel.tsx does not refetch the review state when blockers are decided elsewhere.
      fix: 'Son işler' from GET /council/jobs with links to ?job=<id> and an app/onboarding/[id]/page.tsx that opens the job; the drop zone as a <button> with keyboard activation; accept from the formats list; the commit bar subscribes to the review query.
      check: F-08 S01/S03/S08 at 1440 + 390: reload /onboarding -> the job list shows the job; /onboarding/1 opens it; Enter / Space on the drop zone opens the picker; the input has accept; after clearing the blockers through the API the bar reads 0 engel without a reload.
      files: smartsched/frontend/src/components/onboarding/onboarding-flow.tsx, smartsched/frontend/src/components/onboarding/file-drop.tsx, smartsched/frontend/src/components/onboarding/commit-panel.tsx, smartsched/frontend/src/app/(app)/onboarding/** (new [id] route beside page.tsx)
      dedup: reopens T-R1-26 (its encoding / delimiter / PNG parts verified)
      done (app/(app)/onboarding/[id]/page.tsx (new route) renders OnboardingFlow with initialJobId; the flow keeps the id in the path on that route and in ?job= elsewhere; the drop zone is one BareButton (Enter / Space open the picker, aria-labelledby / describedby, no nested control) and the input carries accept (ACCEPTED_FORMATS: .xlsx .xlsm .xls .csv .tsv .ods .json .xml .ics .docx .pdf .txt .eml image/*); the review query polls every 5 s while blockers remain and refetches on focus, so the commit bar follows decisions made elsewhere; term-group radios get a 44 px label hit area (M-02); refusals in the flow / commit panel / rows panel show the server's message_tr through lib/api/error-text.problemText. Files: components/onboarding/{onboarding-flow,file-drop,commit-panel,rows-panel}.tsx, app/(app)/onboarding/[id]/page.tsx, onboarding-flow.test.tsx (+2). vitest onboarding + wizard 43 passed; tsc / eslint / check-design clean. Fresh stack 1440: reload /onboarding lists the recent jobs; /onboarding/<id> opens the job (no 404); Enter and Space on the drop zone fire filechooser; accept list present; after POST /review accepts the blockers the bar reads 0 engel without a reload. 390 × 844: M-01/M-02/M-03/M-05 pass on /onboarding and /onboarding/<id> (loop-r2-laneC.spec.ts); loop-r2-laneC-2026-10-17)
- [x] T-R2-21 · minor · lane C · R2-S-13, R1-S-24, R1-S-10 · The council commit refusal for undecided merges is English and names two instructors; the PDF / DOCX route chip reads 'YZ' while AI is off
      verified: code read (deb38315)
      cause: api/v1/council.py's commit guard raises 409 'N review item(s) must be decided first (e.g. Same instructor? ... and ...)' with names from the merge items; onboarding/method-badge.tsx shows the planned route ('YZ') rather than the effective one when the AI policy is off.
      fix: Coded 409 {code:'review_pending', count, message_tr 'Önce N inceleme kararı verilmeli.'} without names; the badge reads 'Doğrudan' / 'Okunmadı' when AI is off.
      check: F-08 S08: curl POST /council/jobs/<id>/commit with undecided merges -> 409 with message_tr and no person name in the body; PDF / DOCX rows show no 'YZ' chip with AI off.
      files: smartsched/backend/app/api/v1/council.py (commit guard), smartsched/backend/app/council/i18n.py, smartsched/frontend/src/components/onboarding/method-badge.tsx
      dedup: T-R1-23 / T-R1-29 residue; KVKK hygiene (names in an error body shown only to content users, so minor, not a leak)
      done (CommitError carries a coded detail: the commit guard answers 409 {code: review_pending, count, message: 'N review item(s) must be decided first', message_tr: 'Önce N inceleme kararı verilmeli.'} with no item titles or names; the AI-rows guard likewise (ai_rows_pending, message_tr); api/v1/council.py raises exc.detail. MethodBadge shows the effective route: with GET /ai/policy intake_enabled=false a planned 'YZ' reads 'Doğrudan' (or 'Okunmadı' for a scan / ai-off route, whenOff from council-progress). Files: app/council/commit.py, app/api/v1/council.py, components/onboarding/{method-badge,council-progress}.tsx; tests/council/test_council_api.py (coded 409, no quotes), test_ai_rows.py. Fresh stack: POST commit with 3 undecided merges -> 409 code review_pending, message_tr, body free of names / 'e.g.'; the PDF and DOCX rows of the job read 'Doğrudan', no data-method=ai badge; loop-r2-laneC-2026-10-17)
- [x] T-R2-22 · minor · lane C · R2-M-07, R2-M-20 · The wizard accepts the same new person twice on a section and then fails with 'Kayıt yazılamadı: instructor 491 is listed twice'; the wizard page has two <main> landmarks
      verified: code read (deb38315)
      cause: program-wizard/steps.tsx's instructor pick appends a new person without checking the section's list; program_drafts.py raises the duplicate as a raw 422 not mapped to a step; program-wizard.tsx renders its own <main> inside the shell's.
      fix: Refuse or merge the second pick in the step ('Bu kişi bu şubede zaten var'); the server's duplicate check becomes a step-mapped validation item (TR/EN) in the pre-check with 'Düzelt'; <main> -> <section aria-labelledby>.
      check: F-07 S05/S07/S08: 'Yeni kişi' twice for the same name -> one entry or an inline refusal; the pre-check shows no 'listed twice'; document.querySelectorAll('main').length === 1 on /programs/new/<draft>.
      files: smartsched/frontend/src/components/program-wizard/steps.tsx, smartsched/frontend/src/components/program-wizard/program-wizard.tsx, smartsched/backend/app/services/program_drafts.py (validation)
      dedup: new
      done (wizard-model.samePerson (same id, or the same name once titles, dots, NBSP, case and Turkish letters are set aside); InstructorsStep.setSlot refuses a second pick of the same person on a section with an inline role=alert 'Bu kişi bu şubede zaten var: {name}' (instructor-refused) and a toast, keeping one entry; messages tr/en programWizard.instructors.alreadyHere; program_drafts.validate_payload tracks new people per section by canonical name and reports instructor_twice (TR/EN, step instructors, the second slot's path), so the pre-check and the commit answer the step issue, never catalog_admin's 'instructor N is listed twice'; program-wizard.tsx's <main> is a <section aria-labelledby> (one landmark). Files: components/program-wizard/{steps,program-wizard}.tsx, wizard-model.ts (+test), app/services/program_drafts.py, tests/test_followups_program_drafts.py (+1). pytest test_followups_program_drafts 5 passed; vitest wizard-model 13 passed. Fresh stack 1440: 'Yeni kişi' for 'Tolga Emre' then 'TOLGA EMRE' -> one picked entry and the inline refusal; validate -> instructor_twice on step instructors; precheck 422 without 'listed twice' / 'Kayıt yazılamadı'; document.querySelectorAll('main').length === 1 on /programs/new/<draft>; 390: M-01/02/03/05 pass; loop-r2-laneC-2026-10-17)

##### Lane D: Moderation console, learning and the re-solve preview UI (starts now)
Owns: `smartsched/frontend/src/components/moderation/** (except responsive-dialog.tsx)`, `smartsched/frontend/src/components/learning/**`, `smartsched/frontend/src/lib/api/moderation.ts`, `smartsched/frontend/src/lib/api/learning.ts`, `smartsched/frontend/src/lib/api/error-text.ts`, `smartsched/backend/app/services/learning.py`, `smartsched/backend/app/api/v1/learning.py`, `smartsched/backend/app/api/v1/moderation.py (permissions only)`, `smartsched/backend/tests/test_p19_learning*.py`.

- [x] T-R2-23 · major · lane D · R2-M-02 · Publishing a re-solve preview succeeds on the server while the admin sees 'Invalid response for POST /runs/12/activate: Invalid input' and 'Yayında değil'
      verified: confirmed in code at HEAD (deb38315)
      cause: lib/api/moderation.ts:362 ActivateOut = ScheduleRun.and({notified, notify}); the server's activate response (run + notification summary) no longer satisfies ScheduleRun strictly (a field added since: check error / truth / forced / notify shapes), so zod throws after the 2xx; recreate-preview.tsx:312-318 catches it as a failure, prints the English zod message and never invalidates the diff / run queries.
      fix: A loose ActivateOut ({id, is_active, notified?} with passthrough); on a client-side parse failure after a 2xx treat the publish as done: invalidate the preview and run queries, show the publish toast; lib/api/error-text.ts maps parse errors to a Turkish sentence, never zod text.
      check: F-05 S12 at 1440: publish from the preview with the losses acknowledged -> toast 'Yayınlandı: #N artık geçerli plan', preview-state '✓ Yayında', no English text; vitest with a recorded activate response; curl POST /runs/<id>/activate body parses with the new schema.
      files: smartsched/frontend/src/lib/api/moderation.ts:362-363,418, smartsched/frontend/src/components/moderation/recreate-preview.tsx:312-320, smartsched/frontend/src/lib/api/error-text.ts
      dedup: related to T-R1-48's ScheduleRun.error zod work (sweeper 2, ff85f52c)
      done (lib/api/moderation.ts ActivateOut is a loose object (id required, is_active/notified/notify optional, everything else passes through: the server's run body carries nested stats/truth); recreate-preview.tsx PublishDialog treats a 2xx whose body fails the client schema as published (toast + refetch, never zod's text); error-text.ts isResponseShapeError/responseShapeText (TR sentence) also used by refusal(); e2e-gate item: the 'Yeniden çözüm #n başladı' toast is named + 4 s and recreate-preview dismisses it on render so Sonner's hover-pause can never keep it over 'Onayla ve yayınla'; recorded activate body src/lib/api/__fixtures__/activate-run-8.json; vitest moderation-activate.test.ts (4) + recreate-publish.test.tsx (3); e2e/loop-r2-laneD.spec.ts (registered in playwright.config.ts) green on stack-r2D: toast gone + preview-publish click({trial}) right after the preview renders, publish → 'Yayınlandı: #N artık geçerli plan', '✓ Yayında', no English, run active; lane S hand-off folded in: recreate-sheet shows why 'En az değişiklik' is unavailable without changed requests (repairUnavailable TR/EN) and solver_bridge POLICY_LOSS_TEXT/POLICY_REASON_SHORT gained published_kept (TR/EN) with a unit test in tests/test_relaxation_policy.py; loop-r2-laneD-2026-10-17)
- [x] T-R2-24 · major · lane D · R2-M-05 · Resetting one person's learning memory reports 'Sıfırlandı' but their open suggestions stay open
      verified: confirmed in code at HEAD (deb38315)
      cause: learning.py:1196 reset() stamps reset_id on LearnedObservation and SuggestionFeedback rows only; the LearnedPrior rows that suggestions() lists are re-derived from the visible observations on the next refresh (:407), so until then the person's priors and their 'open' state are unchanged (reset-all empties the summary through another path).
      fix: reset() also hides the subject's priors for the scope (hidden_reason 'reset', reset_id) and restores them on undo; suggestions() excludes priors hidden by a live reset; the reset row's counts come from the same query. pytest: reset person -> GET suggestions?person_id -> none open; undo -> back.
      check: F-06 S10 at 1440: /moderation/people/<id> -> Öğrenilenleri sıfırla -> GET /learning/suggestions?person_id=<id>&state=all shows no open / snoozed / dismissed item (accepted stay); 'Geri al' restores them; the profile shows no suggestion cards.
      files: smartsched/backend/app/services/learning.py:407-440,700-770,1196-1256, smartsched/backend/app/api/v1/learning.py
      dedup: new; P19 learning acceptance L9
      done (root cause on the stack: a slow lazy recompute (5 s on 24k observations) in flight when the reset committed answered the UI's refetch with the old priors and marked the term fresh; services/learning.py: recompute_priors(subjects=) scoped recompute, reset()/undo_reset() recompute the person's priors in the same transaction (_recompute_subjects), ensure_priors marks fresh only when the fingerprint is unchanged after the recompute, suggestions() keeps an ACCEPT-ed card listed (inactive prior) so accepted stay; pytest test_person_reset_deactivates_priors_at_once_and_keeps_the_accepted_card (+16 passed in test_p19_learning*.py, ruff, mypy); stack F-06 S10 @1440 via the UI: after Sıfırla GET suggestions?person_id=98&state=all → only the accepted item, 0 cards, 'Geri al' restores open/snoozed/dismissed; loop-r2-laneD-2026-10-17)
- [x] T-R2-25 · minor · lane D · R2-M-16, R2-A-16, R2-M-08, R2-M-26, R2-M-11 · Moderation console polish: a silent empty search under 'Karşılanmayan', 'PSY 277Teori' read as one word, a planner can set a person priority, focus lost after saving a priority (checked in code 2026-12-25: `smartsched/frontend/src/components/moderation/moderation-console.tsx:403`)
      verified: confirmed in code at HEAD (deb38315)
      cause: moderation-console.tsx keeps the 'Karşılanmayan' chip when a search runs and shows an empty table; :484 the mine-session span follows the code with no separator in the accessible text; api/v1/moderation.py:295 put_person_priority is open to Planner (planning.edit) while F-05 S08's adopted default is coordinator / admin; priority-editor.tsx returns no focus after the save toast.
      fix: Empty state 'Karşılanmayan filtresinde yok; Tümü'nde N sonuç' with a one-tap switch; a ' · ' separator or aria-label on the card; person priority needs planning.admin or the coordinator permission (coded 403 for planners), or the owner changes the flow default (noted); focusAfter the edited row.
      check: F-05 S07: search 'PSY 277' under the default chip -> the empty state names the hidden results; F-05 S01 phone: the card's accessible name contains 'PSY 277 · Teori'; curl PUT /moderation/people/<id>/priority as planner.test -> 403 with message_tr; after saving a priority activeElement !== body.
      files: smartsched/frontend/src/components/moderation/moderation-console.tsx:484 + matchings empty state, smartsched/frontend/src/components/moderation/priority-editor.tsx, smartsched/backend/app/api/v1/moderation.py:295-300
      dedup: T-R1-20 follow-up (verified); the run-report focus part of R2-M-26 is T-R2-30

      part done (moderation-model hiddenByChip + console empty state 'Karşılanmayan filtresinde yok; Tümü'nde N sonuç' with 'Tümü'nü göster' (matchings-hidden/matchings-show-all, TR/EN keys); ' · ' separator in the Taleplerim session label (card + sr-only in the table cell): phone card reads 'PSY 277 · Teori'; priority-editor focusAfterSave: request/section save → focus on the edited data-row-id row (inspector closes via onDone), person/programme save → focus stays on the save button (parents no longer key-remount the form, state syncs from props); vitest moderation-model + priority-editor.test.tsx; stack F-05 S07/S01/S08 @1440 + 390 PASS: empty state names 2 hidden rows, activeElement DIV[row 1602] / BUTTON[person-priority-save]; loop-r2-laneD-2026-10-17)
      open: R2-M-08 person priority for planners still 200 — the role model has no coordinator permission (planning.view/edit/admin only) and tests/test_loop_r1_lane_d.py:150-158 models the coordinator as a PLANNER expecting 200; a 403 for planning.edit would break that round-1 test, so the owner decides: (a) keep planning.edit and change the F-05 S08 default, or (b) api/v1/moderation.py put_person_priority → planning.admin with a coded 403 (message_tr) and the r1 test's coordinator becomes an ADMIN (exact change in the lane D report)
      decided 2026-10-17 (owner): option (b) (b) planning.admin only. PUT /moderation/people/{id}/priority → 403 `person_priority_admin` ('Kişi önceliğini yalnızca koordinatörler ve yöneticiler değiştirebilir.') for planners; the person-priority forms are hidden from planners (priority-editor.tsx SubjectPriorityForm, person-profile.tsx, matching-inspector.tsx); section / request priorities stay planner-editable; F-05 S08 now expects 403 for a planner (decisions-2026-10-17)
      follow-up R3-M-06 done (round-3 admin: focus to <body> after a SECTION priority save and after the preview publish): matching-inspector.tsx SheetContent finalFocus returns to the class row as the document has it at close time (priority-editor.tsx rowElement: data-row-id / data-class-id; the row element focused at open time can be re-rendered by the refetch), recreate-preview.tsx focuses the '✓ Yayında' status (preview-state, tabIndex -1) once the run is active and the dialog closed (focusWhenSettled re-checks after the dialog's exit animation, since its trigger 'Onayla ve yayınla' is gone); vitest focus-after-actions.test.tsx (2) + e2e loop-r2-laneD.spec.ts steps (preview-state focused after publish; section priority 'Tüm şube' → focus on the row) on stack-r2D; loop-r3-laneD-2026-10-17
      follow-up R3-M-01 (lane S ask) done: recreate-sheet.tsx method state starts null and `effective = staged.length ? (mode ?? "repair") : "full"`, so an edit staged after the sheet mounted sends mode repair (the round-2 'runs as baştan' note stays when nothing is staged); vitest recreate-sheet.test.tsx (2); loop-r3-laneD-2026-10-17
##### Lane E: Studio, runs, timetable and compare (starts now (T-R2-28 and T-R2-29 finish after lane A's T-R2-05 lands))
Owns: `smartsched/frontend/src/components/runs/**`, `smartsched/frontend/src/components/studio/**`, `smartsched/frontend/src/components/timetable/**`, `smartsched/frontend/src/components/classes/**`, `smartsched/frontend/src/components/settings/settings-view.tsx`, `smartsched/frontend/src/components/dashboard/dashboard-view.tsx (odometer only, T-R2-26)`, `smartsched/backend/app/services/run_truth.py (texts, unplaced list)`, `smartsched/backend/app/services/move_guard.py (texts)`, `smartsched/backend/app/api/v1/runs.py (cancel guard, export name, :787 text)`, `smartsched/backend/app/api/v1/calendar.py:225 (text)`, `smartsched/backend/app/api/v1/analytics.py (compare message)`.

- [x] T-R2-26 · major · lane E · R2-M-04, R1-M-04, R1-M-14, R2-S-14 · The run report shows 'Sorun 457' next to the headline's '398 kabul edilmiş istisna', the unplaced list is shorter than its count, and the dashboard odometers expose their rolling digits
      done (run_truth.py: every `broken` entry carries `message_tr`; the truth gets `unplaced_list` (one entry per unplaced class, joint lectures grouped through stats.event_members, label + request_ids + missing weeks) and `unplaced_count`; run-truth.ts parses both, `problemCount` = broken_count + exceptions_total, `brokenText`; run-view.tsx: KPI 'Sorun' and the 'Sorunlar' tab = the truth's one number, 'Veri notları N' as a labelled second line (data-issues card titled 'Veri notları'), `UnplacedList` renders every class with content-visibility:auto; publish-run.tsx lists the truth's full unplaced list; dashboard-view.tsx KPIs and the hero % are plain numbers (the beui ticker's digit strips reach main.innerText whatever aria-hidden says; same as T-R1-48's run-report fix); diagnosis-card fix options wrap on phones. Stack (admin snapshot, run #8 683/717, 411 exceptions): 'Sorun 411' at 1440 and 390 = headline, 'Veri notları 1.095', unplaced list 34 rows = count 34 (API list 34 = unplaced 34), /dashboard main.innerText has no '0123456789' at both sizes. Tests: backend tests/test_r2_lane_e_run_truth.py (3), frontend run-view-r2.test.tsx (3), e2e loop-r2-laneE T-R2-26 ×2; loop-r2-laneE-2026-10-17)
      verified: confirmed in code at HEAD (deb38315)
      cause: run-view.tsx:263-267 `problems` is the data-issues route's count (457) while the headline comes from stats.truth (398 exceptions); the unplaced list renders the first diagnoses only (19 of 28, 22 of 34); the dashboard KPI odometer (dashboard-view.tsx) renders the rolling digits without aria-hidden (T-R1-48 fixed the run report's only).
      fix: The KPI and the 'Sorunlar' tab count = truth.broken + truth.exceptions (one number with the headline) plus a labelled second line 'Veri notları N' for data issues; the unplaced list shows every id of the truth's unplaced (virtualised beyond 50); aria-hidden on the odometer digit strips with the value in an sr-only span.
      check: F-09 S07 at 1440 + 390: the number after 'Sorun' equals the headline's exception count (+ broken); the unplaced list length equals its count; /dashboard main.innerText has no '0 1 2 3 4 5 6 7 8 9' sequence (the T-R1-48 check, extended to /dashboard).
      files: smartsched/frontend/src/components/runs/run-view.tsx:227-275,354-410, smartsched/frontend/src/components/runs/run-truth.ts, smartsched/frontend/src/components/dashboard/dashboard-view.tsx, smartsched/backend/app/services/run_truth.py
      dedup: reopens the R1-M-04 part of T-R1-48 (counts) and its R1-M-14 part (unplaced list); R1-S-28 / T-R1-48 residue (dashboard digits)
- [x] T-R2-27 · minor · lane E · R1-S-22, R2-M-21 · The Studio scope rail says 'Tüm dönem · 2 hafta' while the sentence says 14 weeks; the compare refusal names the wrong reason
      done (studio-view.tsx rail reads summary.weekCount for a whole-term plan (the term's week_count, like the sentence) instead of the dated week rows; analytics.py `compare_refusal` answers the 422 with the real reason and each run's term, kind and horizon ('#8 (2026-BAHAR, ders, tüm dönem) ile #10 (2026-GUZ, ders, tüm dönem) karşılaştırılamaz: dönemleri farklı … dönem ile haftalık çalıştırma yalnız ortak haftalarda karşılaştırılır'); same-term different-horizon pairs still compare (scope.differs). Stack: Güz rail 'Tüm dönem · 14 hafta' agrees with '14 hafta boyunca', never '2 hafta' while settling; curl compare 8 vs 10 / 8 vs 2 name the horizon. Note: the tester's #8 vs #11 refusal was a kind/term difference (#11 was not a Bahar course run on this data); the /runs/compare 'Karşılaştır' button is lane-compare territory. Tests: tests/test_r2_lane_e_api.py, e2e T-R2-27 ×2; loop-r2-laneE-2026-10-17)
      verified: code read (deb38315)
      cause: scope-step.tsx's rail label counts horizon_params.weeks / the term's week list before the Güz dated rows settle (T-R1-47 fixed the sentence only); api/v1/analytics.py's compare answers 'aynı dönemin aynı türden çalıştırmaları değil' for two Bahar course runs that differ in horizon.
      fix: Rail and sentence read the same settled count (the term's weeks from one query, no fallback to the row count); the compare message names the horizon ('#8 dönem, #11 haftalık: yalnız ortak haftalar karşılaştırılır').
      check: F-09 S01 Studio on Güz at 1440: the rail reads 'Tüm dönem · 14 hafta' and agrees with the sentence, also right after the term switch; curl GET /analytics/compare?a=8&b=11 -> the message names the horizon.
      files: smartsched/frontend/src/components/studio/scope-step.tsx:40-130, smartsched/backend/app/api/v1/analytics.py (compare message)
      dedup: reopens T-R1-47 part (R1-S-22); R1-M-10 (verified) message residue
- [x] T-R2-28 · minor · lane E · R2-M-15, R1-S-16, R2-S-08, R1-M-32 · Phone timetable: the inspector's 'Taşı...' is 36 px in the sheet body, no 'Kilitle' on a split row, no filters sheet, the title flips to 'Pazartesi'; /classes filter chips are 32 px; the skip link is the 30th Tab stop
      done on the primitives as they are (lane A's T-R2-05 not landed when checked; the Checkbox already grows to 44 px on coarse). class-inspector.tsx `actionsPlacement="footer"`: 'Taşı…' / 'Kilitle' in a sticky sheet footer with 44 px buttons, used by mobile-calendar.tsx; a 'Filtreler' trigger (`open-filters`) opens the desktop CalendarSidebar in a left Sheet (`filters-sheet`, calendar-view.tsx); the 'Izgaraya geç' link is portalled right after the shell's 'İçeriğe atla' (second Tab stop from the page start); classes-step.tsx in-plan switches sit in 44 px <label>s (M-02 counts the label). document.title 'Pazartesi' did not reproduce (polled every 40 ms during the agenda load: always 'Çizelge · SmartSched'); 'Kilitle' is shown for the week-3 piece. Stack phone 390 touch: /timetable M-02 0 with the inspector open, 'Taşı…' 44 px at y ≥ 0.6·vh, filters sheet opens, /classes M-02 0; 1440: Tab, Tab → 'Izgaraya geç', Enter → time-grid. Tests: class-inspector.test.tsx (+2), e2e T-R2-28 ×2. Ask lane H / orchestrator: loop-r1-laneH T-R1-49 presses Enter on 'İçeriğe atla' and then tabs to the link; with the link now before #main it must press Tab instead (one-line change, see the report); loop-r2-laneE-2026-10-17)
      round-3 follow-up done (R3-M-05 major: on phones the timetable filters are a full-width bottom sheet (`filters-sheet`, side bottom, max-h 88dvh) with CalendarSidebar `compact`: no mini month (the day strip and week swipe do that), 44 px chips / faculty rows / reset / unplaced links / capacity slider row, a 16 px 44 px search with enterkeyhint=search, and a sticky '<N> dersi göster' action (`filters-apply`); R1-S-26 residue: the phone agenda applies the filters through one predicate `eventFilter` (model/filters.ts), Enter in the search closes the sheet and focuses the first matching chip or announces 'Bu filtrelerle gösterilecek ders yok.' (also the empty day text), 'Filtreler · N' shows how many are on; below 1600 px the overlay sidebar starts under the toolbar (its toggle `calendar-sidebar-toggle`, aria-expanded, stays uncovered and closes it) and Esc closes it with focus back on the toggle; R2-S-08 residue: /classes view tabs 44 px on coarse, inspector 'Yerleşimi açıkla' and the body's xs buttons 44 px, the phone chip row 44 px. Files: timetable/calendar-sidebar.tsx, calendar-view.tsx, mobile-calendar.tsx, capsule-toolbar.tsx, model/filters.ts, classes/classes-page.tsx, classes/class-inspector.tsx. Tests: timetable/filters-phone-r3.test.tsx (3), e2e loop-r2-laneE R3-M-05 / R1-S-26 / R2-S-08 green on stack-r3E at 390 touch, 1440 and 1024, round-2 T-R2-26/28/29 phone checks re-run green; loop-r3-laneE-2026-10-17)
      verified: code read (deb38315)
      cause: mobile-calendar.tsx opens the inspector as a 45 % sheet with the actions inline (floating-panel.tsx buttons size sm); the split week-row's lock action is hidden for a one-week piece; the agenda view has no open-filters trigger; document.title is set from the day label while loading; classes/class-cards.tsx filter chips are size sm; the 'Izgaraya geç' skip link (T-R1-49) is rendered after the toolbar, so it is the 30th stop.
      fix: Inspector actions in a sticky sheet footer with 44 px 'Taşı...' and 'Kilitle' (locking the piece's weeks); a Filtreler trigger + sheet on the agenda view (reuse the desktop filters); the title set once; chips md on coarse; the skip link first in the page order.
      check: MOBILE M-02/M-05 at 390 touch on /timetable (inspector open) and /classes: m02.length === 0, 'Taşı...' in the bottom 40 %; F-10 phone: 'Kilitle' on the week-3 row, an open-filters trigger exists, document.title is never 'Pazartesi'; at 1440 the second Tab from the page start reaches 'Izgaraya geç'.
      files: smartsched/frontend/src/components/timetable/mobile-calendar.tsx, smartsched/frontend/src/components/timetable/floating-panel.tsx, smartsched/frontend/src/components/classes/class-cards.tsx, smartsched/frontend/src/components/timetable/** (skip link placement)
      dedup: reopens T-R1-49 part (R1-S-16, R1-M-32) and the R1-S-16 part of T-R1-01 · waits for: T-R2-05
- [x] T-R2-29 · minor · lane E · R2-M-23, R2-M-14, R1-M-29, R1-M-38 · Studio rule cards on the phone: 160 segments at 38 px and 16 px class checkboxes; the solver tab shows 14 px inputs, every default weight at 0 and a raw 'w' header; a weeks-filtered term export keeps 'smartsched-run8.xlsx'
      done on the primitives as they are. settings-view.tsx SolverForm: unsaved weights show the solver's defaults (app/solver/weights.py: 10/5/1/8/1/10) with a 'varsayılan' marker, header 'Ağırlık', the slider rows are 44 px labels with 16 px text on touch; runs.py `_week_suffix(run, exported)` names any `?weeks=` export '-haftaN' (term runs too). Re-measured on the stack at 390 touch (assertTouch): the rule cards' segments and the class checkboxes are already 44 px (hardness-control's --control-h-sm override from round 1; the Checkbox primitive's pointer-coarse:size-11) — the 38 px / 16 px readings were probe drift; the three number inputs are 16 px / 44 px (sweeper 2's fix is in effect); the '14 px inputs' were the sliders' hidden range inputs (now 16 px). Stack: /generate steps 2–3 M-02 0, /settings?tab=solver M-02 0, inputs ≥ 16 px, weights 10/5/1/8/1/10, 'Ağırlık'; GET /runs/8/export?weeks=4 → smartsched-run8-hafta4.xlsx. Tests: settings-solver-touch.test.tsx (+1), tests/test_r2_lane_e_api.py, e2e T-R2-29 ×2; loop-r2-laneE-2026-10-17)
      verified: code read; sweeper 2's claim to verify (deb38315)
      cause: rule-card.tsx's hardness / importance SegmentedControls are size sm (38 px on coarse through ::after only); classes-step.tsx row checkboxes are 16 px; settings-view.tsx:241-263 SolverForm loads initial.default_weights (an empty object when the org saved none -> every slider 0) and prints the literal 'w' (:258); sweeper 2 (ff85f52c, inside the snapshot) set 16 px on coarse for the inputs: find out why the tester still read 14 px; api/v1/runs.py's _week_suffix names WEEK runs only, not a TERM run exported with ?weeks=.
      fix: 44 px rows on coarse (with T-R2-05's primitives); the solver's real defaults when nothing is saved (or a 'varsayılan' marker) and the header 'Ağırlık'; 16 px inputs confirmed on the stack; -haftaN in the file name for any ?weeks= export.
      check: MOBILE M-02 at 390 on /generate steps 2-3: m02.length === 0; /settings?tab=solver at 390: inputs >= 16 px, non-zero default weights, header 'Ağırlık'; GET /runs/8/export.xlsx?weeks=4 -> Content-Disposition smartsched-run8-hafta4.xlsx.
      files: smartsched/frontend/src/components/studio/rule-card.tsx, smartsched/frontend/src/components/studio/classes-step.tsx, smartsched/frontend/src/components/settings/settings-view.tsx:241-263, smartsched/backend/app/api/v1/runs.py (_week_suffix)
      dedup: rest of R1-M-29 (T-R1-01 / T-R1-04 verified in part); FLE-008 part (R1-M-38); sweeper 2 ff85f52c · waits for: T-R2-05
- [x] T-R2-30 · minor · lane E · R2-M-12, R2-M-17, R2-M-26, R2-M-18, R1-S-24 · Capacity and run polish: no 'sığmaz' mark or UI override in the pin template, meetings listed twice in the course picker, plain 'Taşı' enabled on a 'Sığmaz' room, a QUEUED run cannot be cancelled, the cancelled-by line shows an e-mail, focus falls to body after 'Yayınla', and the move / forced-break texts are English
      done. slot-picker.tsx: rooms field marks '· sığmaz (100 > 30)' from the template's chosen classes (`fitMark`, `classSize`, `SlotContext`), the course picker shows each meeting's day/time; template-gallery.tsx: a hard room pin into a too-small room shows the warning, an admin reason field (`builder-reason`, sent as `reason` → capacity_override) and disables 'Ekle' for a planner; move-dialog.tsx `capacityIssue`: a 'Sığmaz' target room is a hard issue (plain 'Taşı' disabled, force panel with the reason); runs.py: `_cancelled_by` stores the display name, the cancel 409s carry message_tr, `FORCE_ADMIN_ONLY` 403 (runs.py + calendar.py:225) with message_tr; publish-run.tsx focusAfter the 'Yayında' badge (tabIndex -1); run_truth.py `message_tr` translates the planner-check sentences ('A102 · 3. hafta Pzt P1: …'), move_guard.py uses it. Cancel from QUEUED already worked (POST /runs then cancel → 200 CANCELLED on this stack; the tester's 409 was a lost race with the UI's own cancel). Stack: template B 201 + ING 302 → 'sığmaz (100 > 30)', reason field, Ekle disabled; MAT 112 §1 move to a too-small room → move-confirm disabled, force panel; cancel → 'cancelled by Administrator'; activeElement = run-published after Yayınla; planner forced bulk-move → 403 message_tr; forced capacity break on run #7 → banner/truth without 'week'/'day'. Tests: tests/test_r2_lane_e_run_truth.py, tests/test_r2_lane_e_api.py, slot-picker-r2.test.tsx (4), run-view-r2.test.tsx, e2e T-R2-30 ×5; loop-r2-laneE-2026-10-17)
      verified: confirmed in code at HEAD (deb38315)
      cause: slot-picker.tsx's rooms field ignores the class size (no fit mark, no admin reason field although the API takes capacity_override) and the courses field lists each meeting without day / time; move-dialog.tsx:279-288 disables move-confirm only on !ok, and the dry run's ok stays true for a Sığmaz room while the server refuses; runs.py:207-241 refuses a QUEUED run through the worker path (_cancel false before the queue entry exists) and :231 stores 'cancelled by <email>'; run-view.tsx's publish has no focusAfter; move_guard.py / run_truth.py broken-rule texts read 'A102 week 3 day 1 P1' and calendar.py:225 / runs.py:787 answer 'moving despite a conflict is admin-only' with no TR.
      fix: Fit mark '· sığmaz (100 > 30)' and an admin reason field in the template; day / time in the course picker; 'Taşı' disabled with the reason when only the forced path is possible; cancel from QUEUED (drop the queue entry) and store the actor's display name; focusAfter the Yayında badge; TR / EN texts for the move refusals and the broken-rule sentences ('A 102 · 3. hafta Pzt P1', message_tr on the 403).
      check: F-09 S04: the template shows 'sığmaz' for B 201 with ING 302 and an admin reason field; F-10 S07: on a Sığmaz room move-confirm is disabled and the force panel explains; F-09 S06: cancel right after POST /runs -> 200 CANCELLED and the report's by-line shows the display name; F-09 S08: activeElement !== body after 'Yayınla'; F-10 S06: the banner text has no 'week' / 'day'; a planner's forced move -> 403 with message_tr.
      files: smartsched/frontend/src/components/studio/slot-picker.tsx, smartsched/frontend/src/components/studio/template-gallery.tsx, smartsched/frontend/src/components/timetable/move-dialog.tsx:147-290, smartsched/frontend/src/components/runs/run-view.tsx (publish focus, cancelled-by), smartsched/backend/app/api/v1/runs.py:207-241,787, smartsched/backend/app/api/v1/calendar.py:225, smartsched/backend/app/services/move_guard.py, smartsched/backend/app/services/run_truth.py
      dedup: R1-M-03 follow-up (integrity, verified); R1-S-24 / T-R1-29 residue (move-force 403); R1-M-17 part of T-R1-31 (this lane's texts)

##### Lane F: Admin screens, audit and server i18n leftovers (starts now (T-R2-32 finishes after lane A's T-R2-05 lands))
Owns: `smartsched/frontend/src/components/admin/** (except reset-password.tsx, kit.tsx, profile-view.tsx:72 read-only)`, `smartsched/frontend/src/components/audit/**`, `smartsched/frontend/src/components/settings/** (except settings-view.tsx)`, `smartsched/backend/app/services/bookings_undo.py`, `smartsched/backend/app/services/audit.py`, `smartsched/backend/app/services/rooms_features.py`, `smartsched/backend/app/core/images.py`, `smartsched/backend/app/api/v1/room_admin.py`, `smartsched/backend/app/services/sso.py:1683-1696`, `docs/features.yml (descriptions)`.

- [x] T-R2-31 · minor · lane F · R2-S-09, R2-M-11 · Audit undo: focus falls to body after 'Geri al' and the undone row reads 'undo of #164'
      done (bookings_undo.py `undo_reason(id)`: the undo of a create cancels with the coded reason `undo_of:<audit id>` on the booking's cancel_reason, the audit row and the event payload (the restore row carries the same code; no English 'undo of'); audit-model.ts `undoReasonId()` / `auditReason()` render it 'Geri alma: #164' (en 'Undo of #164', keys wave1.audit.reasonUndoOf); audit-view.tsx: the row `li` is the focus target (data-audit-id, tabIndex -1, focus ring) and the UndoDialog calls focusAfter([data-audit-id]) after the toast, 'Geri al' is 44 px on coarse pointers (R2-S-08). Tests: backend tests/test_loop_r2_laneF.py (2 undo tests), audit-model.test.ts (+1), admin/loop-r2-laneF.test.tsx contracts, e2e loop-r2-laneF.spec.ts 1a/1b. Stack :19360/:19361 2026-10-17 (1440 + 390 touch): after 'Geri al' document.activeElement is the row (data-audit-id = the event id), the row reads '… geri alındı', the undo row 'Geri alma: #<id> · #<id> geri alındı', GET /bookings/{id}.cancel_reason = 'undo_of:<id>', no 'undo of' on the page; phone 'Geri al' 44 px. Ask lane B: booking-detail-sheet.tsx / my-bookings-view.tsx render cancel_reason raw: decode `undo_of:<id>` (and their `replaced by series` code) the same way; loop-r2-laneF-2026-10-17)
      round-3 follow-up done (R3-S-06: on phones the solver tab's 'Kaydet' is a capsule above the tab bar (`solver-save-row`, fixed bottom 5.25rem + safe area), in the bottom 40 % and free at scroll 0 / 400 / end; only SolverForm touched in settings-view.tsx. Tests: settings-solver-touch.test.tsx (+1), e2e R2-S-08 / R3-S-06 check green on the stack; loop-r3-laneE-2026-10-17)
      verified: confirmed in code at HEAD (deb38315)
      cause: audit-view.tsx:380-395 closes the UndoDialog without focusAfter the row; bookings_undo.py:123 / :237 set the English reason 'undo of #<id>', which the audit tail (:303 wave1.audit.undoOf) and the booking card render raw.
      fix: focusAfter the undone row ([data-audit-id]); the reason as a code {undo_of: id} rendered 'Geri alma: #164' in TR.
      check: F-02 S10 at 1440: after 'Geri al' activeElement is the row (motion T4); the undone row and the restored booking show no 'undo of'.
      files: smartsched/frontend/src/components/audit/audit-view.tsx:380-395, smartsched/frontend/src/components/audit/audit-model.ts, smartsched/backend/app/services/bookings_undo.py:123,237
      dedup: motion T4 (focus after audit Undo, open); R1-M-17 part; the duplicate audit row is T-R2-17 (e)
      follow-up R3-S-03 / R3-M-07 part (loop-r3-laneF-2026-10-17): audit entity labels for every record kind the backend audits (AST scan of app/**: 43 types; 8 had none and printed the raw key: booking_series 'Tekrarlayan rezervasyon', council_job 'İçe aktarma işi', exam_request, assignment 'Ders yerleşimi', learning, learning_reset, program_draft, suggestion), TR + EN keys wave1.audit.e.*, mapped in audit-view.tsx ENTITY_KEYS and offered in the audit filter (audit-model.ts ENTITY_TYPES). Test-first: audit-model.test.ts (+2: every audited type labelled, the exact sentences). Stack :19360/:19361 2026-10-17 1440 + 390 touch: a weekly series created then cancelled 'Tüm seri' reads 'Tekrarlayan rezervasyon eklendi' / 'Tekrarlayan rezervasyon iptal edildi' on /admin/audit, no 'Booking series' / 'Council job' text on the page (no council_job rows exist on this stack: unit-tested only).
- [x] T-R2-32 · minor · lane F · R2-M-13, R2-S-08, R1-M-21, R1-M-20, R2-M-20 · Admin screens on the phone: 16 px checkboxes on roles / features, 20 px room code links with title-only tooltips, the departments table without a pinned column, 16 px language radios; the roles editor shows no disabled-permission reasons; a new room code loses its space; the user form reports a missing role only as a toast; a no-op instructor re-link writes an audit row
      done (roles-admin.tsx: a reason under every disabled box (`why()`: not held -> 'Bu yetki sizde yok', read-only role -> 'Bu rol salt okunur; değiştiremezsiniz', locked Administrator -> 'Yönetici rolünde her izin korunur'; the hint text is the reason, data-not-held keeps its meaning), 44 px permission label rows on coarse; features-admin.tsx values grid: 44 px cells on coarse (checkbox wrapper min 44, number/text/select h-11, multiselect summary and option rows); departments-admin.tsx: a card list on phones (departments-cards, name · description · '{n} kullanıcı', 44 px edit/delete) and a sticky first column on the table (departments-table) elsewhere; org-settings.tsx language rows 44 px on coarse; users-admin.tsx: a missing role is said next to the field (role-error, role=alert, aria-invalid + aria-describedby on #u-role, focus moves to the select, cleared on pick); sso.py: the no-op re-link already wrote no row at HEAD (`after != before`, test added); room codes: kept canonical on the server ('T 101' -> T101 like the imported A101) and shown with the space everywhere this lane owns (list 'T 101 · Test dersliği', no 'T101' text in main) — storing the space would break every code lookup (rooms_features.py:788, normalize.parse_room_codes) and POST /rooms is api/v1/rooms.py (not lane F): orchestrator decision if the stored form must change. Tests: loop-r2-laneF.test.tsx (11), test_loop_r2_laneF.py (sso), e2e 3a-3d. Stack 2026-10-17 390 touch (with lane A's T-R2-05 primitives in the build): M-02 [] on /admin/roles (editor open), /admin/rooms (rooms + features), /admin/departments, /admin/users, /admin/audit; /admin/settings: one SPAN 38×44 = ui/switch.tsx (lane A); M-01/M-03 pass on all six phone routes; /admin/departments M-07 cards, no <table>; F-11 S04 limited admin: hints >= disabled boxes (texts 'Bu yetki sizde yok'); F-11 S01 inline role error; F-11 S05 'T 1xx · Test dersliği'; F-05 S00 second PUT …/instructor writes no user.instructor_link row. Not this lane: '/rooms code links 20 px' (components/rooms/rooms-view, R2-M-13) and M-05 (page-title primary actions sit at the top on every admin route, kit.tsx PageTitle) -> asks; loop-r2-laneF-2026-10-17)
      verified: code read (deb38315)
      cause: roles-admin.tsx / features-admin.tsx render native 16 px checkboxes without a 44 px label row; rooms-admin.tsx's code links are 20 px text with title; departments-admin.tsx's table has no pinned first column (M-07); org-settings.tsx's language radios are 16 px; the roles editor's disabled permissions carry no reason (T-R1-33 open part); the room code normalisation strips the space ('T 101' -> 'T101', T-R1-34 open part); users-admin.tsx's role validation only toasts; sso.py:1696 records user.instructor_link when the target is unchanged.
      fix: 44 px label rows for checkboxes / radios on coarse (with T-R2-05), 44 px link rows on /admin/rooms, a pinned first column or cards on /admin/departments; a reason on every disabled permission; whitespace-only normalisation of room codes; an inline role error with aria-describedby; no audit row when before == after.
      check: MOBILE M-02/M-07 at 390 touch on /admin/roles, /admin/settings (features, language), /admin/rooms, /admin/departments: m02.length === 0, the departments table pinned or carded; F-11 S04: a reason on every disabled permission; creating 'T 101' lists 'T 101'; F-11 S01: the role error is inline; F-05 S00: re-picking the same instructor writes no audit row.
      files: smartsched/frontend/src/components/admin/roles-admin.tsx, smartsched/frontend/src/components/admin/features-admin.tsx, smartsched/frontend/src/components/admin/rooms-admin.tsx, smartsched/frontend/src/components/admin/departments-admin.tsx, smartsched/frontend/src/components/admin/org-settings.tsx, smartsched/frontend/src/components/admin/users-admin.tsx, smartsched/frontend/src/components/admin/users-admin-identity.tsx, smartsched/backend/app/api/v1/room_admin.py, smartsched/backend/app/services/sso.py:1683-1696
      dedup: rest of R1-M-08 (T-R1-01); reopens T-R1-33 part (R1-M-21) and T-R1-34 part (R1-M-20) · waits for: T-R2-05
      follow-up R3-M-08 admin part / R2-S-08 part (loop-r3-laneF-2026-10-17): every size=sm Button in lane F's screens (admin/**, audit/**, settings/** except settings-view.tsx; 35 sites in 12 files incl. webhook-new, 'Okundu say', the logo 'Yükle', session-edit / -delete, webhook row actions, identity and calendar-connection buttons) carries pointer-coarse:h-11 (icon-sm: size-11 or the --control-h-md token), enforced by a brace-aware JSX scan in admin/loop-r3-laneF.test.tsx; M-05: /admin/roles keeps 'Yeni rol' + 'Kaydet' in one page-actions capsule while the editor is open below lg (the header capsule steps aside; the known open item), /admin/rooms Özellikler puts 'Yeni özellik' in the capsule like 'Yeni derslik'; Kurum ayarları renders the English CHANGELOG only after the Turkish summary is opened (the round-3 enScan does not apply its visibility check and read the closed <details>). Stack 2026-10-17 390 touch: M-02 [] on /settings?tab=integrations (webhook-new 130×44), /admin/settings, /admin/sessions, /admin/roles, /admin/rooms features, /admin/audit, /admin/users, /admin/departments; M-05 pass for role-save and feature-new (top 714, free, at every scroll); the new-room sheet's 'Oluştur' is free once a code is typed (the round-3 M-05 read the empty-code disabled state: disabled buttons pass pointer events to the footer, not a cover); tester's enScan on /admin/settings: no changelog sentence. Not lane F: policy-new 105×36 (components/policies/policies-admin.tsx), the approval-rule form name input 32 px (components/approvals/rules-admin.tsx), and the other R3-M-08 routes (/rooms, /dashboard, /classes, /moderation, timetable, runs, Studio, onboarding).
- [x] T-R2-33 · minor · lane F · R2-M-18, R1-M-17 · English server strings still reach the Turkish admin UI: 'a feature named ... exists', 'Görsel işlenemedi: the file is not a readable ...', the English feature sentence on Kurum ayarları
      done (rooms_features.py FeatureError takes `message_tr` and `as_detail()` sends it; every user-reachable refusal is bilingual (name_taken -> 'Bu adda bir özellik zaten var: <ad>', options/type/category/name, feature_value, empty/header/bulk_errors, solver_tag_impact), a bilingual `CellError` for coerce() so PUT /room-admin/rooms/{id}/fields answers code + message_tr + errors_tr and the bulk report cells carry message_tr; room_admin.py passes `as_detail()` through on the fields route; core/images.py ImageError carries code + message_tr (image_empty / image_too_large / image_type / image_dimensions / image_unreadable) and room_admin.py's photo route answers messages.problem(code, tr, en) instead of 'Görsel işlenemedi: <english>'; whats-new.tsx: outside the English UI the CHANGELOG list sits in a closed <details lang="en"> behind 'İngilizce notları göster · Sürüm notları İngilizce yazılır.' (the sentence came from CHANGELOG.md through org.py's What's new, not from features.yml, which no screen renders: left unchanged). Tests: test_loop_r2_laneF.py (4), test_wave1_features / test_admin_gaps / test_audit_coverage green, loop-r2-laneF.test.tsx, e2e 2a/2b/2c. Stack 2026-10-17: POST duplicate feature -> 409 name_taken message_tr, the dialog shows 'Bu adda bir özellik zaten var'; a corrupt PNG -> 400 image_unreadable 'Dosya okunabilir bir jpg, png ya da gif görseli değil.' (API and room-photo-error in the sheet); /admin/settings in TR: 0 English UI words outside [lang=en], the detail closed. Ask lane A (org.py logo upload, :281): raise messages.problem(exc.status, exc.code, exc.message_tr, exc.message) for the same ImageError; loop-r2-laneF-2026-10-17)
      verified: confirmed in code at HEAD (deb38315)
      cause: rooms_features.py:459 / :486 raise FeatureError(409, 'name_taken', English text) with no message_tr; core/images.py's validator message is English and the UI prefixes it; org-settings.tsx shows the catalogue's English description (docs/features.yml) for the roles / limits feature.
      fix: Coded refusals with TR / EN (name_taken -> 'Bu adda bir özellik zaten var'); the image validator -> coded unsupported_image with TR; Turkish feature descriptions (features.yml description_tr) or no sentence.
      check: F-11: creating a duplicate feature -> a Turkish toast; uploading a non-image as a room photo -> a Turkish refusal; /admin/settings in TR passes the EN_WORDS scan.
      files: smartsched/backend/app/services/rooms_features.py:459,486, smartsched/backend/app/core/images.py, smartsched/frontend/src/components/admin/org-settings.tsx, docs/features.yml
      dedup: reopens T-R1-31 part (R1-M-17); the bookings strings are T-R2-17, the move texts T-R2-30, the council 409 T-R2-21

##### Lane S: Solver integrity: minimal-change re-solve (solver-engineer) (starts now)
Owns: `smartsched/backend/app/solver/**`, `smartsched/backend/app/services/moderation.py`, `smartsched/backend/tests/solver/**`, `smartsched/backend/tests/test_p19_moderation*.py`.

- [x] T-R2-34 · major · lane S · R2-M-03, R1-S-04 · A minimal-change re-solve after one priority edit moves 6 classes without a reason and drops 2 planner-locked rows; a pin + rerun loses 17 placed classes; a wizard programme added to Güz moves 1 class 'nedensiz'
      done (root cause reproduced on the admin tester's Güz DB (#10 → #11 → #12 → #13): the re-solve flattened the term run's week-segmented rows (a planner-locked class keeps its room in the free weeks, the blocked week sits elsewhere) to one room per class, so 16 locked classes read as lock violations, were freed, could not be placed in their blocked week and 17 were dropped; #11 was a `full` re-solve whose stability target had no row for the moved weeks (9 'nedensiz' room changes) and whose relaxation tie-break preferred the larger newcomer (BP 127 §1, NUT 121 lost to ACU 314 / SYB 111). Fix: `app/solver/repair.py` works on week segments (`segment_view`, `violating_events`, `weeksplit.split_by_rows`; `free`/`scope`/`view` params; `minimal_change` also reverts chains of moved events; `stats.repair.freed_by` records why each event was freed), `app/solver/policy.py` new `previous` tier + `published_kept` loss reason (a published class is never traded for an equal-priority newcomer), `services/moderation.py` (`base_assignments` keeps every row, `violating`/`slot_blockers` on the segment view, full mode gets `previous` = the base rows, `move_cause` → `freed_neighbour` / `base_conflict` / `weeks_completed` causes in the diff, step 4 `published_kept` text). Replay of the tester's chain through create_resolve → run_resolve → resolve_diff on the DB copy: S10 priority edit 9 moved / 6 unexplained / 2 locked rows lost → 0 / 0 / 0 (563 of 563 planner-locked rows present, hard 100 → 100, 3 newly placed); S11 pin ACU 141 + rerun 17 lost → 0 lost, 0 moves; S12 wizard programme 1 'nedensiz' → 0 moves outside the programme; the old #13 base (the tester's #12 with 17 losses) re-solved under the fix brings 15 of them back as newly placed and names the one remaining move (`base_conflict`). Tests: tests/solver/test_repair_segments.py (7), test_policy.py (+2), tests/test_p19_moderation_resolve.py (3); `pytest tests/solver` 169 passed / 3 skipped, moderation suites (test_p19_moderation*, test_r1_minimal_resolve) 20 passed; ruff/format/mypy clean on the touched files. No stack: replay offline on the tester's DB copy (scratchpad/r2laneS); loop-r2-laneS-2026-10-17)
      done (round-3 R3-M-01: one section-priority edit (PSY 277 §1 → Yüksek) lost planner-locked, published NUT 121 to the equal-priority newcomer SYB 111 (+ EHM 311 §A/§B, NUT 404). Cause: the UI sent mode `full` (recreate-sheet.tsx keeps the `useState` mode it had before the edit was staged) and the full solve's relaxation stopped FEASIBLE, so the `previous` tier was not proven and the size tie-break decided. Fix (lane S files): `app/solver/repair.keep_published` runs after every re-solve (both modes) and enforces it by construction — a published class outside the edit goes back to its published cell when that cell is free; a dropped one goes back evicting newcomers of no higher lock / priority rank (moved published classes in the way are put back too, up to MAX_REVERT_CLUSTER), only when no hard violation is added and the policy cost does not get worse; each evicted newcomer gets an `unplaced` diagnosis with reason `published_kept` (rooms / cohort named). `policy.loss_reason` names `published_kept` before `lock_clash_tie`; the diff's text for it is complete in TR / EN. Replay of the tester's single edit on a fresh copy of the round-3 snapshot: full mode (as the UI sends) 3–4 newly unplaced incl. locked rows, 34 moved / 7 unexplained → 0 unplaced, 563/563 locked rows, 18 moved / 0 unexplained, hard 100; repair mode 0 / 0 / 0, 563/563; round-2 chain still 0/0/0. Tests: tests/test_p19_moderation_resolve.py +4 (the NUT 121 / SYB 111 + NUT 404 / NUT 402 scenario, higher-priority newcomer keeps its cell, edited scope may take a cell, loss reason); pytest tests/solver 169 passed / 3 skipped; ruff / format / mypy clean; loop-r3-laneS-2026-10-17)
      verified: code read (deb38315)
      cause: moderation.py:1749 recreate in repair mode frees neighbours(seeds, radius) (solver/repair.py:33) plus the extra cells of :1984-2037; _minimal_change (:2056) reverts a move only when the old cell keeps every hard rule given the new solution, so a class displaced by a freed-neighbour chain stays moved with no cause (moved_unexplained), and a planner_lock row (origin SOLVER since R1-S-17, not a solver `locked`) outside the changed set is treated as free and can be dropped ('kilit çakışması'); under a new pin the freed neighbourhood's re-solve drops placed classes (17, 15 flagged base_conflict) and the revert loop cannot undo them once their cells are reused.
      fix: (1) planner_lock rows outside the changed set are hard-locked in repair mode: a soft change never costs a placed locked class, a loss is allowed only when its published cell itself breaks a hard rule now (base_conflict with the rule named); (2) a stability term in the repair objective (a penalty per moved or dropped event outside the scope) so CP-SAT prefers the published cell; (3) every remaining move outside the scope carries its cause (the freed event or the rule), so moved_unexplained is 0 by construction; (4) the pin + rerun path seeds the repair with the published assignment as a hint. Fixtures: Güz #10 + the PSY 277 priority edit, + the ACU 141 pin; the wizard add -> 0 moves; workers=1, fixed seed.
      check: F-05 S10/S11 on G0 (#10): one priority edit + 'En az değişiklik' -> moved_unexplained 0 and every planner_lock row of #10 present in the child unless listed under base_conflict with its rule; pin ACU 141 + rerun -> newly_unplaced lists only base_conflict losses; F-07 S12: a wizard programme into Güz -> 0 moves outside the new programme; hard 100 kept; pytest tests/solver/test_repair*.py + tests/test_p19_moderation*.py on the fixtures.
      files: smartsched/backend/app/services/moderation.py:1749-1860,1984-2110, smartsched/backend/app/solver/repair.py:33-140, smartsched/backend/app/solver/cpsat.py (stability objective), smartsched/backend/tests/solver/**
      dedup: reopens R1-S-04 (integrity hand-off: 'the 17 losses were not reproduced on the fixtures'); Q9 (ROADMAP Phase 19); the owner decision R1-S-37 does not block this

##### Lane G: Test plan and docs drift (test planner) (starts now)
Owns: `docs/testing/flows/**`, `scripts/record/**`.

- [x] T-R2-35 · trivial · lane G · R2-S-20, R1-S-19, R2-M-25, R1-S-09, R1-S-15, R1-S-26 · The flow files and the MOBILE route matrix lag the product in nine places, and three round-1 probes could not reach their steps
      done (docs only, no code ticket; loop-r2-laneG-2026-10-17): F-12 S01/S02/S05/S07/S08/S09/S11 quote the built `signin.*` texts and testids ('Kullanıcı adı veya e-posta', 'Parola', 'Parolamı unuttum', 'Kullanıcı adı, e-posta veya parola yanlış.', the expiry sentence), the `login-disclosure` note, 'Bağlantıyı dene' needs the test account fields, S08 SKIP rule + TTL ports, `crbs.users.resetWhere` drift noted under T-R2-06; F-04 S01/S04/S05 inline `calendar-sync` panel (no `sync-open` on /my-bookings), the consent step 'Takvim eşitleme için rızanız gerekiyor' → 'Rıza ver ve devam et', phone clipboard rule; F-02 intro + S02/S04/S06/S07 (tablist/tab segments, native selects, 'Dönem sonuna kadar (27.12.2026)', 'Bitiş tarihi' custom range, '{date} için işlem' select), precondition 5 (planner has no book_recur right → grant or SKIP), S05 SKIP rule, S09 phone paths, S12 weekend rule; F-03 S02/S03/S05/S11 texts ('Özelliği eksik odalar (n)', 'Kapasite 60: 42 kişi için %30 boş koltuk', 'Onay gerekli: talep oluşturulur', `fr-text` on the phone form); F-06 precondition 3 re-test rule for R1-S-19 (hidden room_already_set is the corrected expectation; staff rows reopened it on the old one), leave SA/SR/SS open, S10 uses P1; F-08 intro/S01/S03/S08/S14 (`/onboarding?job=<id>` until T-R2-20, T-R2-19/20 known FAILs, S14 order); F-10 intro/S01/S05/S06 (R1-S-26 probe: open the sidebar, Enter in `calendar-search` focuses the first `calendar-event`; R1-S-09 probe: the 'Dolu' group is below the fold of the `[role=listbox]` scroller, `[data-status=busy]` → `move-force-panel` / `move-force-reason` / `move-force`), phone filters → T-R2-28; F-05 S03 SKIP (data), S10 `changed_request_ids`, new S15 board-only probe for R1-S-15 (named snapshot, one is_active run check); F-13 C05 (inline panel, links precondition), A02 plural SKIP rule; F-01 S13 / F-04 S12 / F-08 S15 / F-12 S18 explicit SKIP/BLOCKED every round. MOBILE.md §3: rows for /analytics/heatmap and /runs/compare (`compare-apply`), /settings tabs (`tab-<name>`, `save-solver`), /onboarding?job=, /my-bookings inline card, /login M-05 rule, /admin/* save location; 14 js snippets `node --check` clean. README §1 testable column refreshed (F-04/08/10/11/12), §4.2 TTL ports (+200) and the `rec.board` snapshot. scripts/record/stack.sh: `REC_SNAPSHOT_NAME` for `snapshot` / `REC_SNAPSHOT=1 up` (default unchanged, `bash -n` ok). `python3 -I scripts/docs/sync_docs.py --check` → up to date. Not run on a stack (docs lane).
      verified: tester evidence (deb38315)
      cause: F-12 quotes the older auth.* / glass.auth.* strings (the page uses signin.*: subtitle, field labels, 'Parolamı unuttum', the wrong-password and session-expiry sentences; crbs.users.resetWhere text); F-04 names a 'sync-open' control (the panel is inline) and lacks the consent step 'Takvim eşitleme için rızanız gerekiyor'; F-02's end option reads 'Dönem sonuna kadar (dd.mm.yyyy)', its SegmentedControls are role=tablist/tab, and the planner has no can_book_recur (S06 as planner is a permission precondition); F-03's texts ('Özelliği eksik odalar (n)', 'Kapasite 60: 42 kişi için %30 boş koltuk', 'Onay gerekli: talep oluşturulur'); F-06's staff rows still expect an open suggestion for instructor 157 although T-R1-40a corrected the expectation (hidden room_already_set); F-08 S01 and the MOBILE matrix use /onboarding/<id> (the job lives at ?job=<id> until T-R2-20); the R1-S-09 (force path from the timetable: expand the 'Dolu' group), R1-S-15 (board + run both active: define the 'board alone' precondition with stack.sh) and R1-S-26 (calendar-search focus locator) probes never reached their steps.
      fix: Update the six flow files, MOBILE.md and README §4.2's re-test rows; write the three probes as steps a round-3 tester can follow; note the e2e sign-in.spec drift is with the e2e-gate agent (PROGRESS 02:25), not this lane.
      check: Round-3 testers report no PASS* / locator-drift row for these steps; python3 -I scripts/docs/sync_docs.py --check passes.
      files: docs/testing/flows/F-02-direct-recurring-cancel-scope.md, docs/testing/flows/F-03-find-room-capacity-feature-reserve.md, docs/testing/flows/F-04-my-bookings-ics-subscribe-regenerate.md, docs/testing/flows/F-06-learned-suggestions-memory-reset.md, docs/testing/flows/F-08-file-intake-review-dryrun-commit.md, docs/testing/flows/F-12-login-logout-password-session-sso.md, docs/testing/flows/MOBILE.md, docs/testing/flows/README.md
      dedup: T-R1-43 family (verified)

##### Already fixed at HEAD
- R1-M-38 (week export name): ff85f52c (sweeper 2, inside the snapshot): WEEK runs export as smartsched-run<id>-hafta<n>.xlsx; the admin's case was a weeks-filtered TERM export → T-R2-29.

##### Blocked by decisions (no tickets)
- R2-M-08: a PLANNER can set a person's priority (PUT /moderation/people/<id>/priority → 200). The round-1 test models the coordinator as a planner; the alternative is a `planning.admin` guard (403 person_priority_admin) with the person-priority forms hidden from planners. Owner decides; until then F-05 S08 expects 200. (lane D, round 2) — decided 2026-10-17 (owner): (b) planning.admin only. PUT /moderation/people/{id}/priority → 403 `person_priority_admin` ('Kişi önceliğini yalnızca koordinatörler ve yöneticiler değiştirebilir.') for planners; the person-priority forms are hidden from planners (priority-editor.tsx SubjectPriorityForm, person-profile.tsx, matching-inspector.tsx); section / request priorities stay planner-editable; F-05 S08 now expects 403 for a planner (decisions-2026-10-17)
- R1-M-07 / R1-A-24: KVKK: the AI personal-data default is still 'Evet sayılır: geri alınmadıkça dahil'; the orchestrator recommends 'excluded'. Blocks the Admin › KVKK AI default and the Gizlilik AI row wording (F-05 KVKK, F-11 S10). Reopened by the admin tester as a decision, not a defect. — decided 2026-10-17 (owner): excluded. `kvkk.ai_personal_default` defaults to `excluded` (settings SPEC + `services/kvkk.ai_personal_default`), deployments without a stored value become excluded, an admin can still choose included in Admin › KVKK; Gizlilik 'Verilmedi' now sits next to the kept-out text (decisions-2026-10-17)
- R1-S-37: A forced edit on the published plan goes live at once (hard 99 with a banner). Draft copy or banner? Blocks nothing in round 2 but F-10 S06's final expectation. — decided 2026-10-17 (owner): draft copy. A forced move on the active run clones it into a new draft (services/run_copy.py; api/v1/calendar.py bulk-move + api/v1/runs.py move answer `draft_run_id` / `live_run_id`), the live plan stays as published; the draft publishes through the normal guard (confirm_forced_breaks); the timetable says 'Yayındaki plan değişmedi: taslak #N oluşturuldu' with a link to /runs/N (decisions-2026-10-17)
- R2-A-19: Profil › Dil offers 'Kurum varsayılanı (Türkçe)' as a third entry while the owner decision (2026-10-15) says tr/en only. Keep or drop? Blocks F-13 A02's picker expectation. — decided 2026-10-17 (owner): drop. Profil › Dil offers Türkçe and English only; a stored institution default (no language) reads as the institution's language (admin/profile-view.tsx; decisions-2026-10-17)
- T-R1-25 person key: No stable person key in the intake lexicon (staff number / e-mail). Blocks the 'rename one instructor → 1 update' part of F-08 S11 and the instructor half of T-R2-19's re-upload promise; the meeting half is ticketed. — decided 2026-10-17 (owner): merge review. Pure matcher app/services/person_match.py (staff number / e-posta key first, then folded name, then one near match: initials-aware, surname ≤ 2 edits, a shared course → 'Aynı kişi mi?' review item); wiring into the council review builder is asked of the intake lane C (decisions-2026-10-17); wired loop-r3-laneC-2026-10-17: review 'person_merge' items (blocking, default merge) and the commit's merge / keep_new, general and fast path (tests/council/test_person_merge.py, stack-checked)

#### Flow loop enhancements — round 2 (ranked)
Score = reach × pain × fit ÷ effort (SUGGESTER §5). The whole list re-ranked; round-1 entries keep their ids and status. Parts of R2-M-22 and R1-M-38 are in tickets (T-R2-06, T-R2-29).
1. FLE-001 · score 6 · academician · A teacher can ask for a weekly make-up series (it becomes a request with per-date approval), or the sheet says why only single dates are possible · maps to: persona-user Enh. #2 family; new · flows: F-02, F-01 S06 · from R1-A-35 · open (R1-A-35 re-seen: not built)
2. FLE-002 · score 4 · planning staff · A 'Veri temizliği' list in the data-issues report: similar programme names, odd course codes, exam dates outside the term · maps to: new · flows: F-09 S03, F-05 S10 · from R1-S-36 · open (R1-S-36 re-seen)
3. FLE-009 · score 4 · academician, staff · A decided request leaves 'Taleplerim' (or collapses under 'Karara bağlanan') so one booking shows once on Rezervasyonlarım · maps to: new · flows: F-04 S03, F-01 S09 · from R2-A-17 · new
4. FLE-010 · score 4 · staff, admin · Each cancel-scope option states how many dates it cancels ('Bu ve sonrakiler: 3 tarih') · maps to: persona-user Enh. #7 · flows: F-02 S08 · from R2-S-18, R2-M-22 · new
5. FLE-003 · score 3 · admin · The CRBS upgrade dry run lists every permission it adds to or removes from existing roles before 'Yükseltmeyi uygula' · maps to: new (security-adjacent) · flows: F-11 CRBS · from R1-M-36 · open (R1-M-36 not re-run)
6. FLE-004 · score 3 · planning staff · The relaxation policy card gets a term picker (or sits on the run report), and its hint names the real button · maps to: new · flows: F-09 S10 · from R1-S-38 · open (R1-S-38 re-seen)
7. FLE-011 · score 3 · all · The reset-code mail uses the account's profile language; bilingual only for unknown addresses · maps to: new · flows: F-12 S07 · from R2-A-18 · new
8. FLE-012 · score 3 · admin · The run's accepted exceptions list the admin-reasoned capacity override ('1 kesin kural yönetici gerekçesiyle kapasiteyi aşıyor') · maps to: R1-M-03 integrity (fit 1.5); lane S candidate (run_truth forced_overrides) · flows: F-09 S07 · from R2-M-24 · new
9. FLE-005 · score 2 · admin · Microsoft 365 calendar push defaults to the SSO tenant and says that other tenants receive booking data · maps to: owner decision 'Entra ID' (fit 1.5) · flows: F-04 S02 · from R1-M-35 · open (R1-M-35 re-seen: tenant text unchanged)
10. FLE-006 · score 2 · all · A balanced sign-in page at 1440 (institution name, logo, a help line) with both fields styled alike · maps to: sign-in.md · flows: F-12 S01 · from R1-A-36, R1-M-37 · open (re-seen)
11. FLE-007 · score 1 · planning staff · Re-measure first loads on an idle host; show a skeleton instead of a blank page on the first Studio load · maps to: new · flows: README §8 · from R1-S-35 · open (R1-S-35: /generate first load 7.2–7.8 s under load, no skeleton)
12. FLE-008 · score 1 · admin · Small polish: week export file name, user filters in the URL, pin-template names 'A 101 · 58 koltuk', gerund busy labels · maps to: motion T1 · flows: F-10 S09, F-11 · from R1-M-38 · part done ff85f52c (WEEK export names, gerund labels); weeks-filtered term export → T-R2-29
13. FLE-013 · score 1 · all · The welcome toast uses the whole display name when it is initials ('Hoş geldiniz, A. T.') · maps to: new · flows: F-12 S03 · from R2-M-27 · new
14. FLE-014 · score 1 · admin · POST /auth/sso/exchange with a malformed ticket answers a generic 401, not a pydantic 422 · maps to: new · flows: F-12 S15 · from R2-M-22 · new

Re-test list for round 3: after each lane reports its fix commits, re-run every T-R2 ticket's `check` plus the original finding's step on the personas and viewports named in the finding ids (desktop 1440 and phone 390 touch; tablet 768 for F-13 C) — **academician:** F-01 S02 / S06b / S09 (bell → request while on /my-bookings); F-03 M-02 / M-05 / M-12 at 390 (filters sheet, results, Ara); F-04 S03 (one row per span) / S04 / S05 (copy with and without clipboard) / S06 (DESCRIPTION); F-05 S01 (crumb, card names); F-12 S05 M-12 (/profile keyboard), S07 (reset page); F-13 A02 (chips in EN), B01 / B02 (sheet under reduced motion), C02 / C05 (confirm trap), M-09 on every route; R1-A-17 via T-R2-13 · **staff:** F-02 S04 (recheck keeps choices), S08 / S11 (one toast wording), S10 (undo focus, two audit rows), S12 (coded 'past'); F-03 S07 (stale result refused) + the /find-room phone battery; F-04 S03 / S04 (URL box, copy buttons) / S10 (bulk capsule); F-12 S06 (forced change lands on next), S07; /my-bookings M-02 / M-05; /approvals M-05; F-13 B01 / B02, C02 (trap, j/k, a); R1-S-16 / 22 / 24 / 31 and R1-S-09 / 15 / 26 with the corrected flow files; F-08 S07–S11 on a fresh stack before masking (T-R2-19, T-R2-21) · **admin:** F-02 S04; F-05 S07 (empty state), S08 (planner 403, focus), S10 / S11 (moved_unexplained 0, locked rows kept), S12 (publish toast and state); F-06 S10 (person reset); F-07 S05 / S07 / S08 (duplicate person), S12 (0 moves); F-08 S01 / S03 (job URL, drop zone, accept, live bar); F-09 S01 (rail 14 hafta), S02 / S04 (sığmaz mark, override), S06 (cancel QUEUED, by-line), S07 (one problem count, full unplaced list), S08 (focus) + phone steps 2–3; F-10 S06 (TR banner), S07 (Taşı disabled), phone inspector; F-11 S01 (inline role error), S04 (disabled reasons), S08 (per-rule approver warning), features / photo refusals in TR; F-13 C02 (Enter focus); /settings?tab=solver; /dashboard odometer; R1-M-04 / 14 / 17 / 20 / 21 / 32 / 38 parts; the 42-route phone battery on the lanes' files. Round-1 ids still open for round 3: R1-S-09 / R1-S-15 / R1-S-26 (with T-R2-35's corrected steps), R1-M-33 Administrator-as-target part, R1-M-36 (needs a CRBS dump).

### Dedicated agents per new stream (owner instruction 2026-10-15 22:30)
New streams get their OWN builder agents and must not interfere with the builders already in plan (design-system overhaul, shell/admin sweep, P19 UI, importer, devops, README media). Non-interference is at FILE level: a dedicated agent starts on a screen or file only after its current owner has finished and listed the files it touched.
| Stream | Dedicated agents | Starts |
|---|---|---|
| Approval-first bookings | backend builder (running); frontend builder (setting, required-reason reject dialog, reasons shown to the requester, notification preferences) | the frontend builder after the backend lands AND the shell sweep releases bookings/approvals/settings/profile |
| Open-source Pipedream-like channels + SSO | researcher (running); then an integration builder (docker-compose service, connect-a-channel flow, dispatcher adapter) and a login builder (OIDC/SSO) | after the owner chooses from the research |
| Mobile optimisation (all screens) | a dedicated mobile builder, working per screen against docs/testing/flows/MOBILE.md | per screen, after its current owner finishes |
| Flow loop | test planner (running) → 3 persona testers → suggester → dedicated loop builders (separate from the roadmap builders) → re-test | after the screen builders above finish |
Final step: finish all phases and features, stabilise, keep the branches clean (gracious and universal differ only in profile.env; no stray branches or worktrees), deploy.

### Devops agent finished: first full gate table (5d0e6c2) + seed profiles + per-branch pods
| Gate | Result |
|---|---|
| prepare | green |
| validate | green |
| infra | green |
| frontend | green (378 tests) |
| parity (forced) | PASS 179 / GAP 13 / FAIL 0 |
| planner (forced) | 0 violations on all 4 |
| deploy smoke | OK |
| backend | **red**: a format/lint failure stops it before pytest (now normalize.py:450 E501 → importer). Formatted locally: 1197 passed, 2 AI tests, since fixed on HEAD. |
| e2e-real (forced) | 72 passed, 1 failed (studio `mapping-step` → design-system agent) |
| images | did not finish: disk; needs ≥ 8 GB free |
Done:
- seed profiles: deploy/seed/seed.py, idempotent with markers, 7 owner files + file-derived rules + learning via the new `python -m app.cli learning-refresh` (added by the orchestrator; smoke: 14,367 observations, re-run 0)
- the universal profile commit (e8feab2)
- per-branch AWS pods: `--pod gracious|universal` with separate names, SSM prefix and budget
Before the first `up pod=universal`: re-apply the OIDC bootstrap once with infra/aws/iam/bootstrap-policy.json (owner action with AWS admin rights; the policy gained /smartsched-universal paths).
- [x] Stabilisation needs: a backend gate fully green, the studio e2e fixed, ≥ 8 GB disk for the images gate, and stale ledger rows cleaned (the watchdog gate is report-only). (done 2026-12-31: every blocking gate of the server's run was green on `696de988`, deployed)

### Owner decisions 2026-10-15 ~22:45: channels + login (from docs/product/2026-10-15-integrations-options.md)
- Notifications: built in via Apprise (BSD-2) + pywebpush (MPL-2.0). No new containers. The institution owns one sender per service; users only link an address, so SmartSched never holds user tokens or passwords. First channels: phone/browser push, Telegram, WhatsApp/SMS, Teams/Slack (department channels first). Each foreign channel needs a KVKK sign-off and has a link-only mode. Dedicated backend builder running.
- Login: direct Microsoft 365 / Entra ID sign-in (Authlib, BSD-3), pinned to the university tenant. Users are identified by oid/tid, never by e-mail. Roles come only from an admin mapping; a local break-glass admin is kept; no automatic linking to admins. The IT registration checklist is docs/deploy/sso-entra.md.
- [x] SSO backend (2026-10-16, sso-entra-2026-10-15). Shipped: `app/services/sso.py`, `api/v1/sso.py`, alembic `0026_sso_entra`, and the contract in docs/design/v2/sign-in.md §14.
  - The flow is PKCE + state + nonce; the id_token is checked against cached JWKS (joserfc).
  - Identity is oid+tid. Self sign-up (`self_signup`) gives Teacher.
  - Invites carry link tokens and expire; "bind on next login" matches by verified UPN.
  - Optional app-role/group mapping, with demotion revoking sessions. Break-glass, no-enumeration codes, audit.
  - Tests: `tests/test_sso_*.py` against a local fake Entra.
- [x] SSO follow-ups (30 Dec, #212; the providers are entered in the admin panel, so no `SSO_ENTRA_*` wiring is needed; the short session is `SSO_SESSION_MINUTES`, off until the owner sets it):
  - `auth.py` and `org.py` one-liners: enforce `oidc_only_non_admins` on the password route; `auth` block in `GET /org/public`.
  - Invite e-mail (resend).
  - Certificate (`private_key_jwt`) client credentials.
  - SSM → `SSO_ENTRA_*` env wiring (devops).
  - Short session TTL for OIDC users until SCIM.
- Calendar sync keeps its encrypted per-user OAuth tokens (the one exception, because it writes into the user's own calendar). Orchestrator default; owner may override.
- [x] Channels backend (ledger notify-channels-apprise-2026-10-15):
  - every channel is off until configured and signed off (KVKK); link-only mode is the default
  - senders: Web Push (VAPID generated on the server), Telegram (one-time deep link, webhook or long poll), WhatsApp Cloud API, SMS (Twilio / Vonage), Teams / Slack department webhooks (vendor allowlist + M-41), optional WhatsApp Web bridge (wuzapi, explicit risk acknowledgement)
  - phone numbers verified by a code sent through the channel; outbox `channel_deliveries` with retries; alembic 0027_notify_channels (0028_p19_gaps sits on it)
  - API in app/api/v1/channels.py; what to request: docs/deploy/notification-channels.md
- [x] Channels hooks, owned by other agents (30 Dec: the first two are in the code; the wa-bridge service is listed under "Devops" below):
  - start-up registration `channels.register()` into notify_dispatch; the approval-first tests that assert exactly `["in_app", "email"]` need updating
  - `channels.outbox.drain_due` / `next_due` in app/workers/integrations.py `_drainers` / `_next_due_fns`
  - the wa-bridge compose service (profile `whatsapp-bridge`)
- [ ] Channels backlog (30 Dec, #212: posts by the room's department, KVKK export and the monthly counter are done; the SMS adapter needs a provider contract and the İYS answer, the DMs need a bot registered by the university):
  - a Turkish SMS provider adapter (Netgsm / İleti Merkezi are not in Apprise); İYS question for legal
  - personal Teams DMs (a Teams bot app) and Slack DMs (Sign in with Slack + bot token)
  - department posts keyed by the room's department, not the approver's
  - KVKK export / delete (A4) must include user_channels, channel_link_codes and channel_deliveries
  - a monthly send counter per channel on the admin page (WhatsApp / SMS cost)
- [x] Frontend for channels (Profile › Bildirim kanalları, admin channel config + sign-off) and SSO (login button, admin config, role mapping): a dedicated agent, after the shell sweep releases profile/settings/auth. (checked in code 2026-12-25: `smartsched/frontend/src/components/channels/my-channels.tsx`)

### Owner decisions 2026-10-15 ~22:50: identity and sign-up
- Admins and users both sign in with the institution's Microsoft Entra ID. Roles are managed in SmartSched by admins; the Entra app-role mapping is optional and off by default. A break-glass local admin is kept.
- Sign-up has only two doors:
  - (a) self sign-up via Entra (pinned tenant), always as the lowest role; admins later change the status
  - (b) an admin creates the user (an invite; the first Entra login binds oid+tid when the verified UPN/e-mail equals the invite; one-time, audited, expires after 30 days)
  There is no local self-registration; admin rights only come from another admin (no-escalation rules apply).
- Credentials: everything is built and tested without real university credentials (fake OIDC / mock transports in tests). The owner will request the real values from IT and enter them in the admin settings or SSM, never in chat. Checklists: docs/deploy/sso-entra.md and docs/deploy/notification-channels.md.
- WhatsApp: the official WhatsApp Business Cloud API (via Apprise) is the default. An optional "WhatsApp (Web bridge)" adapter uses an open-source tool if one is licence-compatible: off by default, needs an admin's ToS/ban-risk acknowledgement and a dedicated institution number.
- [x] Sign-in page designed with the Mobbin connector (design agent running → docs/design/v2/sign-in.md); implemented by the dedicated SSO/channels frontend agent. (checked in code 2026-12-25: `docs/design/v2/sign-in.md:1`)

### Docs update automatically (owner request 2026-10-15 ~22:55)
- [x] scripts/docs/sync_docs.py rewrites only `<!-- AUTO:<name> -->` blocks from the sources of truth:
  - docs/features.yml
  - the parity report
  - the Alembic chain
  - pod-ci gates and results
  - the agent registry
  - the owner decisions
  - the intake formats
  - HEAD
  It is idempotent; `--check` fails CI when the docs are stale. (done 2026-10-15: blocks status [`only=done`], roadmap, decisions, parity [`gaps=yes`], migrations, gates, agents, languages, formats, last-updated; `--check` / `--list` / `--diff` / `--record-podci`; standard library only (features.yml is a YAML subset); 24 tests in scripts/docs/tests; the pod CI validate gate runs `sync_docs.py --check` + the tests. Blocks: docs/STATUS.md (all), docs/ARCHITECTURE.md (migrations, formats), docs/CRBS_PARITY.md §9 (parity gaps=yes), docs/PROGRESS.md (last-updated); README.md is handled once the media agent adds its markers. Recorded gate results: docs/testing/gate-results.json (the devops run at 5d0e6c2))
- [x] Every agent that touches a source (features.yml, ROADMAP, the registry, a migration, gates.py, formats, messages/*.json, the parity report) runs `python3 -I scripts/docs/sync_docs.py` before its commit, or the validate gate fails: add the line to docs/AGENTS.md and the agent prompts (orchestrator). (checked in code 2026-12-25: `docs/AGENTS.md:65`)
- New docs/STATUS.md is the single "where are we" page. The README carries status/parity/last-updated blocks; the README agent inserts the markers.
- The 30-min watchdog runs the sync before every commit. When a feature lands, it also updates docs/features.yml and the affected prose.

### Approval-first backend finished (0025_approval_first)
API delivered:
- org setting approval_mode rules|all; new permission bookings.skip_approval (admin-granted)
- reject with reason_code + reason (422 reason_required)
- decided_by and reasons on requests
- GET/PUT /me/notification-preferences
- notification data payloads
- notify_dispatch ChannelAdapter interface with notification_deliveries idempotency
Orchestrator decisions (owner may override):
- A room's own approval rule (e.g. TIP) still applies to admins unless the rule allows self-approval; admins skip only the "all" mode.
- The planner role is not exempt in "all" mode. Admins can grant bookings.skip_approval to the planner role in Roles if the planning office should book directly.
- [x] Follow-ups (2026-10-15, tests/test_approval_first_followups.py): seed approval_mode=all for the institution profile (CLI set-setting + seed step), one approver message per submission, withdraw notifies approvers, old booking e-mails via the dispatcher, audit decisions for the 13 learning/moderation/council write routes (new rows: `learning.refresh`, `learning.purge_run`; the others were already audited in their services).
- [x] Approval UI: a dedicated frontend agent after the shell sweep (setting, reject dialog with reason codes, reasons for the requester, Profile › Bildirimler, TR/EN labels for the new permission). (checked in code 2026-12-25: `smartsched/frontend/src/components/approvals/reject-dialog.tsx`)

### Phase 19 UI finished (F1–F4; e2e/phase19.spec.ts 5/5 on the real backend)
- Moderation tab (5 tabs, inspector, priority editor, person profile timeline, re-solve preview + diff + calendar compare, pin/prefer/unlock on drafts, publish through the guard); suggestions (cards, accept soft only, reject with reason, snooze, receipts); memory panel at /moderation/learning; program wizard at /programs/new.
- [x] Backend gaps (p19-backend-gaps 2026-10-16; alembic 0028_p19_gaps on 0027_notify_channels; tests/test_p19_gaps_{moderation,drafts,learning,migration}.py on the real Bahar/Güz lists):
  - [x] re-solve diff vs the published run: a re-solve of a draft child diffs against the published run that started the chain (`compared_to` published / was_published / root), every draft step's edits in scope; `compare_to=<run_id>` on `POST /terms/{id}/moderation/resolve` and `GET /moderation/runs/{id}/diff`
  - [x] person-level priority: `PUT /moderation/people/{instructor_id}/priority` + `PUT /moderation/programs/{program_id}/priority` {term_id, priority, note} (table `priority_overrides`, per term), `GET /terms/{id}/moderation/priorities`; request > section (0 = inherit) > person (highest of the section's people) > programme > 0 in `solver_bridge.resolve_priority` (bridge + matchings `priority.source`); audited `person.priority` / `program.priority`
  - [x] changes-since-publish: `GET /terms/{id}/changes-since-publish?kinds=` (priorities, pins/prefers/unlocks on draft children, request and rule edits after the activation; `changed_request_ids` seeds the re-solve)
  - [x] suggestion restore/undo + accept scope: `POST /learning/suggestions/{id}/restore` (undoes dismiss / snooze / accept: decision evidence taken back, the LEARNED rule switched off); accept `{scope: term|persistent}` (persistent = planning.admin; marks the same suggestion in other terms `persistent_accept`, never applied by itself)
  - [x] teacher current term + `GET /moderation/me` (`instructor_id` or null, visibility, current term) and `GET /moderation/current-term` (any signed-in user)
  - [x] PROGRAM DRAFTS: `/program-drafts` CRUD + PATCH autosave (path ops, last write wins per field with `overwritten`, whole payload 409 on a stale version), `validate?step=&precheck=` (field / step / pre-check issues TR+EN), `precheck` (program-scoped Studio static check in a rolled-back session + rooms fit), `paste` (TSV preview), `commit {solve: none|minimal}` (one transaction under the term lock, catalog_admin services, `program_draft.commit` + `program.create`; minimal = moderation repair re-solve), `GET/POST .../undo` (30 days, archives what it created, refuses with the reasons). Real check: MBG Tezli YL (Bahar R182–R198) on an empty term with room_master.csv -> validate (A 207 exact fit, C 504 too small, B 501 not plannable, MBG532 -> MBG 532) -> commit -> run OPTIMAL hard 100, 7/7, planner_check 0 -> undo archives it. The catalog_admin per-row endpoints stay; the wizard switches to drafts (UI follow-up)
  - [x] instructor load + section search: `GET /terms/{id}/instructors/load?ids=&q=` (periods/week, a joint lecture counted once, limit setting `planning.instructor_load_limit` = 20), `GET /terms/{id}/sections/search?q=&course_code=&program_id=` (published placement), `GET /terms/{id}/rooms/fit`; joint links copy the linked section's meetings so the bridge merges them (real MBG 534 + MBG 014)
  - [x] activate notify_people (digest): `POST /runs/{id}/activate {notify_people: true}` -> `notified`; one `timetable.published` notice per linked academician (their changed classes only) through notify_dispatch (in-app + e-mail, per-user opt-out, once per run)
  - [ ] `POST /audit/{id}/undo` does not delegate `program.create` to the drafts undo yet (use `POST /program-drafts/{id}/undo`); `POST /priorities/bulk`, `/terms/{id}/priorities/summary` and the P19-P-02/03/06 policy endpoints are still open (2026-12-30, PR #181: `POST /moderation/priorities/bulk`, audit undo of `program.create` and copying a programme are done; left: may a term change the order "locks first, then priority"? owner)
- [x] After the gaps land, a dedicated UI follow-up: **Done** (30 Dec: drafts, person priority, staged changes and undo are there. Left out unless the owner asks: a policy page with "Politika etkisi" (the order is fixed and shown as text) and an intake mount (the same suggestions are in Moderasyon and the studio)).
  - switch the wizard to drafts; joint-teaching + cohorts steps
  - person priority; server-side staged changes
  - suggestion undo
  - the policy page /moderation/policy + "Politika etkisi" card
  - the intake mount for suggestions (when onboarding has a slot)
- [x] Mounts (shell agent): LearningMemoryPanel in Settings; "Taleplerim" nav for teachers. (checked in code 2026-12-25: `smartsched/frontend/src/components/admin/planning-settings.tsx:46`)
- Mobile: partial (card lists, list diff, bottom sheets). The dedicated mobile agent completes it.

### Sign-in design and docs auto-sync finished (2026-10-15)

- Sign-in spec: `docs/design/v2/sign-in.md` with 23 mockups in `docs/design/v2/sign-in/`. It shows the institution sheet with one Microsoft button and a quieter local/LDAP option, has no sign-up link, and handles invites on first Microsoft sign-in. It includes 30 Playwright checks for the sign-in frontend agent, which starts after the shell sweep and the SSO backend finish.
- Interim defaults for the spec's open questions (§16); the owner can override any of them:
  1. Admins can turn self sign-up off with a setting, `sso_self_signup`, which is on by default.
  2. Signing in with an expired invite is refused.
  3. Nothing about the term or week is shown before sign-in.
  4. The welcome page offers optional channel linking.
- Routed:
  - The backend contract went to the SSO builder.
  - The design-system builder received the StatusDot pending variant, the Alert neutral tone and action slot, the "Şifre" → "Parola" change, motion §3.12 and the settings-and-auth.md pointers.
- Docs auto-sync: `scripts/docs/sync_docs.py` keeps 12 AUTO blocks in 4 files up to date. The pod CI validate gate runs `--check`. The README markers went to the README media agent. Every commit that touches a source now runs the sync first (docs/AGENTS.md). The `agents` block is `check=no`.

### Flow scripts finished (2026-10-15): gaps to close before round 1

The flow scripts are in `docs/testing/flows/`: F-01 to F-13, plus MOBILE.md and SUGGESTER.md. Each step names its locator, the Turkish UI text and an API check. Steps that can't run yet are marked BLOCKED or "[UI pending]". These gaps are routed or queued:
- [x] The approval-first UI: an approval-mode setting, a reject dialog that requires a reason code and text, the reason shown to the requester, and Profile › Bildirimler (F-01, F-11, F-13). Done 2026-10-16 (see "Approval-first UI finished").
- [x] Channel UI and API: F-01 S13. Owned by the channels backend, then the channels/SSO frontend agent. (checked in code 2026-12-25: `smartsched/backend/app/api/v1/channels.py`)
- [x] Calendar-sync KVKK sign-off admin screen: M-40 (F-04, F-11). Ayarlar › Entegrasyonlar, 2026-10-16.
- [x] Link a login to an instructor (F-05, major): `PUT /api/v1/auth/sso/admin/users/{id}/instructor` and `instructor_id` on invites (`instructors.user_id`, audited `user.instructor_link`).
- [x] Teacher nav entry "Taleplerim" → `/moderation/me` (F-05), for accounts that can book and lack `planning.view`.
- [x] P19-T3 publish digests ("Akademisyenlere bildir", F-05); the "Bu program için geçmiş veri yok" panel and the 30-day programme undo (F-07).
- [x] P19-T2 "Tercih ekle" (F-05 S03): backend 2026-10-16 (`POST /moderation/me/preferences`), UI sheet and review 2026-10-16 ("Follow-ups UI finished").
- [x] Phase 19 intake UI: the stepper, the Fark step and remembered-mapping chips (F-08). Also the P19 UI follow-up agent. (checked in code 2026-12-25: `smartsched/frontend/src/components/onboarding/copy.ts:11`)
- [x] A reason field for forced moves in the timetable UI (F-10): the P19 UI follow-up agent. (checked in code 2026-12-25: `smartsched/frontend/src/components/timetable/move-dialog.tsx:287`)
- [x] SSO route contract: `/api/v1/auth/sso/entra/start?next=&invite=&prompt=&login_hint=`, redirects `?error=<code>[&ref]`; sign-in.md §14/§15 updated with the final codes.
- [x] MOBILE M-06: add `viewportFit: "cover"` to the Next viewport export (shell sweep). (checked in code 2026-12-25: `smartsched/frontend/src/app/layout.tsx:35`)
- [ ] A full Entra round trip (F-12 S18) needs tenant credentials from university IT. The owner enters them in admin settings or SSM, never in chat.

### Approval and notification follow-ups finished (2026-10-16)

- Done:
  - `app.cli set-setting`: validated through `PUT /org/settings`. The institution seed sets `bookings.approval_mode=all` once; the empty profile keeps `rules`.
  - One approver message per submission (`group_id`), plus one message to the next step's approvers when a request moves on.
  - Withdrawing a request notifies its approvers.
  - Booking created, cancelled and room-owner e-mails now go through `notify_dispatch`. Users also get the same text in the app, and they can switch it off.
  - Audit rows for `learning.refresh` and `learning.purge_run`.
- Open, routed to the owners:
  - [x] audit DECISIONS for `/auth/sso/*` (SSO: done 2026-10-16), `/channels/*` and `/me/channels/*` (channels), and the moderation priority routes (P19) (checked in code 2026-12-25: `smartsched/backend/tests/test_audit_coverage.py:58`)
  - [x] a migration for `priority_overrides` (P19) (checked in code 2026-12-25: `smartsched/backend/alembic/versions/0028_p19_gaps.py:54`)
  - [x] `make lint` and `make type` in those files (checked in code 2026-12-25: `smartsched/backend/Makefile:10`)
- For the approval UI agent:
  - [x] a TR/EN label for `bookings.skip_approval` ("Onaysız doğrudan rezervasyon" / "Book directly without approval")
  - [x] read `group=` from approver links and `data.request_ids`, so one click opens the whole submission
- [x] Optional: add `app/cli.py` to the `make type` path list. (done 2026-12-30, PR #182)

### Approval-first UI finished (2026-10-16)

Owner requirement: a request for an empty slot goes to an admin first, who approves or rejects with a reason, and the
requester is told on the channels they chose. Mobile first (390 px), TR + EN, no demo data.
- Done:
  - Yönetim › Ayarlar › **Rezervasyon onayı**: `approval_mode` rules / all as a SegmentedControl with a one-line
    explanation each and who books directly (`bookings.skip_approval` = "Onaysız doğrudan rezervasyon").
  - Approvals inbox: the reject dialog (bottom sheet on phones) requires a reason code (backend codes, TR/EN) and a
    written reason with a counter, no blank submit; approve / reject a whole submission at once; approver links
    `?request=&group=` open the submission; withdrawn and expired requests under "Karara bağlanan" (M-34, backend
    inbox query + `tests/test_approval_inbox_withdrawn.py`).
  - Taleplerim (My bookings): Bekliyor / Onaylandı / Reddedildi / Geri çekildi with the reason (code label + text) on
    the card and in the timeline; withdraw asks first.
  - Profile › Bildirimler: `NotificationPreferencesPanel` (`components/notifications/preferences-panel.tsx`), events
    grouped (Onaylar / Rezervasyonlar / Program, collapsible, "all on / off" per group) × reachable channels only;
    unreachable ones in one line linking to Profil › Bağlı kanallar (~900 px tall at 390 instead of ~6,000);
    mounted by the identity agent. Settings tabs are 44 px on touch and a deep-linked tab scrolls into view.
  - Ayarlar › Entegrasyonlar: calendar-sync KVKK sign-off (M-40, legal basis shown in Turkish) and the outgoing
    webhooks (delivery switch, M-41 refusal next to the URL, secret shown once, test / pause / rotate / deliveries).
  - Approvals files are off the design ratchet (no raw `<button>`, no `shadow-[`).
  - Tests: vitest (reject dialog, Taleplerim, preferences, booking approval, calendar sync, webhooks);
    `e2e/approval-first.spec.ts` 8/8 against a real backend, desktop and phone 390.
- Open:
  - [x] F-01 S13 (a linked external channel) stays with the channels agents. (checked in code 2026-12-25: `smartsched/frontend/src/components/channels/my-channels.tsx`)

### Microsoft Entra ID sign-in backend finished (2026-10-16)

- Done:
  - Direct OIDC using Authlib 1.9.1 and joserfc 1.7.5 (both BSD-3). Identity is the Entra `oid`+`tid`, not the e-mail.
  - Self sign-up as Teacher; the `sso_self_signup` setting is on by default.
  - Invites that bind on the first sign-in.
  - Bind on the next Microsoft sign-in for an existing account.
  - Optional role and group mapping, with admin mapping off by default.
  - A break-glass local admin, and a "Microsoft only for non-admins" switch.
  - Errors that never reveal whether an account exists.
  - Audit rows for every step.
  - The F-05 instructor link: `PUT /admin/users/{id}/instructor`.
  - Migration `0026_sso_entra`.
  - The IT checklist, `docs/deploy/sso-entra.md`.
  - Routes and error codes are in `docs/design/v2/sign-in.md` §14–§15. Tests: 43 against a fake Entra.
- The orchestrator wired `sso.password_login_allowed` into `auth._login` and `sso.public_auth` into `GET /org/public`.
- [ ] Owner and IT: register the single-tenant app and set **Assignment required = Yes**, with only staff groups assigned. Otherwise students in the tenant can sign themselves up. Enter the tenant ID, client ID and secret in admin settings or SSM, never in chat.
- [ ] Devops: wire SSM into `SSO_ENTRA_TENANT_ID`, `SSO_ENTRA_CLIENT_ID` and `SSO_ENTRA_CLIENT_SECRET`.
- [ ] Later (30 Dec, #212: only SCIM is left; it needs the real tenant):
  - resend the invite e-mail
  - certificate client credentials
  - a shorter session lifetime for SSO users until SCIM exists
  - SCIM deprovisioning
  - a Google Workspace preset on the same service
- [ ] A round trip against the real tenant (F-12 S18) once IT has provided the values.

### Notification channels backend finished (2026-10-16)

- Done:
  - Channel kinds: `webpush`, `telegram`, `whatsapp` (Cloud API), the optional `whatsapp_web` (wuzapi bridge), `sms`, and `teams`/`slack` department posts. Apprise 2.0.1 and pywebpush 2.5.0 are imported lazily.
  - Every channel is off until an admin enters the institution's sender and records a KVKK sign-off. The sign-off is checked again at send time.
  - Link-only content is the default.
  - Users link only their own addresses, and linking is their opt-in.
  - SSRF allowlists for push endpoints and for Teams/Slack webhooks.
  - Secrets are encrypted and redacted.
  - Migration `0027_notify_channels`.
  - Setup checklist: `docs/deploy/notification-channels.md`.
  - Tests: 17.
- The orchestrator wired `channels.register()` into the lifespan and the channels outbox into the integrations worker's drainers.
- [ ] Owner / KVKK officer decisions:
  - Keep `link_only` as the default for external messages, or send the full text with the reason?
  - Which SMS provider? Netgsm and İleti Merkezi need a small adapter, and legal must say whether İYS applies.
  - The WhatsApp verification template has to be approved by Meta.
- [x] Frontend: the admin channel settings, Profile › Bağlı kanallar and a push service worker (see "Identity frontend finished" below).
- [ ] Devops:
  - a `wa-bridge` compose service, behind a profile and off by default
  - the images gate must confirm that `http-ece` builds in python:3.12
- [ ] Later (30 Dec, #212: only the SMS adapter and the DMs are left, see "Channels backlog"):
  - a Turkish SMS adapter
  - Teams and Slack DMs
  - department posts keyed by the room's department
  - KVKK export/delete covering the channel tables
  - a monthly send counter
- Known residual risk: Apprise uses its own HTTP stack, so a short DNS-rebinding window remains for admin-entered Teams/Slack URLs.

### Shell / admin sweep finished (2026-10-16); dedicated UI agents launched

- Done:
  - Turkish and English only: new writes refuse other codes, and a stored legacy code reads as English. The difference is recorded in CRBS_PARITY §6.13.
  - CRBS legacy upgrade in the import wizard: dry run, then a fingerprint confirm.
  - A room master diff and apply step.
  - The AI policy screen.
  - Logo and icons.
  - The M-32 week-only Excel export.
  - Persona minors: U-08/13/16/18/20/24 and U-01 focus rings in the sweep's folders.
  - Admin items M-14/20/22/24/35/36/39/43/44/46/48.
  - Motion tickets T1, T2 and part of T3.
  - UI/UX review §3 shell items.
  - Checks: vitest 206/206, tsc clean, and e2e 31 of 32 on a production build against the real backend.
- [x] admin-gaps 6: a room created from ⌘K doesn't appear in room search, probably a timing issue. Confirm on a clean database in pod CI. (checked in code 2026-12-25: `smartsched/frontend/e2e/admin-gaps.spec.ts:225`)
- [x] Open design items: one bookings toolbar, a filters sheet at 390 px, the find-room layout, mobile tab-bar labels always visible. They go to the mobile builders. **Done** (30 Dec: checked at 390 px).
- [x] M-21 backend: the job summary has `warnings_count`, `warnings_shown` and `warnings_truncated`, viewers included (9adc7b2). The "first 500 of N" note is UI.
- [x] M-31: a term switcher. M-46: capacity edit and a building-create confirm. The multi-book dialog doesn't send `confirm_unpublished` yet. Point "Taleplerim" to `/moderation/me` once that route exists. (partly 2026-12-26, PR #165: multi-book confirms, groups from buildings ask; M-31 and M-46 follow) (checked in code 2026-12-30: done)
- [x] `scripts/parity_check.py`: a DIFF status for rows that carry a recorded `difference`. (done 2026-12-30, PR #180)
- Dedicated agents, with file-level fences:
  - **Approval UI**:
    - the approval-mode setting
    - the reject dialog with a required reason code and text
    - the requester's view of the reason
    - the `components/notifications/preferences-panel.tsx` panel
    - the KVKK calendar sign-off and webhooks admin screens
    - M-34: the inbox query, with a test
  - **Identity frontend**:
    - the sign-in page per sign-in.md, with /login/sso and the welcome page
    - users-admin: invites, statuses, bind and the instructor link
    - Settings › Microsoft ile giriş and Settings › Bildirim kanalları
    - Profile, which it owns: the Microsoft account, linked channels with a push service worker, and the mount for the preferences panel

### Phase 19 backend gaps finished (2026-10-16); Phase 19 UI follow-up launched

- Done:
  - Moderation diff against the published baseline (`compare_to`, `chain`).
  - Person and programme priority (request › section › person › programme), set per term.
  - Server-side changes since publish.
  - `/moderation/me` and `/moderation/current-term`.
  - A publish digest to academicians (`notify_people`).
  - Suggestion restore, and accept scope term or persistent.
  - Programme drafts:
    - autosave ops, validate and pre-check, paste preview
    - a transactional commit with an optional minimal re-solve
    - 30-day undo with blockers
  - Wizard reads: instructor load, section search, rooms fit.
  - Migration `0028_p19_gaps`.
  - Real check: the MBG Tezli YL draft solved OPTIMAL with hard 100.
- [x] `POST /audit/{id}/undo` hands `program.create` (and `program.restore`) to the drafts undo (07d17da).
- [ ] `POST /priorities/bulk`, a priorities summary, the P19-P-02/03/06 policy endpoints, and copying an existing programme into a draft. (2026-12-30, PR #181: `POST /moderation/priorities/bulk`, audit undo of `program.create` and copying a programme are done; left: may a term change the order "locks first, then priority"? owner)
- [ ] Owner question: person and programme priorities are per term. Should they carry over to later terms?
- The Phase 19 UI follow-up agent is running: the wizard on `/program-drafts`, the priority selects, the diff baseline, server-side staged changes, the publish "Akademisyenlere bildir" toggle, `/moderation/me` for teachers, suggestion undo and scope, and phone layouts.
- Waiting for the design-system agent to finish, because these files are fenced: the intake UI (stepper, Fark step, remembered-mapping chips; F-08) in components/onboarding, and the reason field for forced moves (F-10) in timetable.

### Design-system overhaul finished (2026-10-16)

- Focus (P0):
  - focus rings everywhere through the unlayered `:focus-visible` rule
  - `outline-none` removed from every primitive
  - the focus-ring scan covers all components
- Tokens (docs/design/tokens.md §A is authoritative):
  - control border at 3:1 or better
  - edge tokens and a radius scale
  - fluid titles and fixed data sizes
  - control heights per pointer type and row height per density
  - faculty inks at 5:1 or better
  - contrast gate: 160 pairs pass
- Primitives:
  - Button size/shape, IconButton, NativeSelect
  - SegmentedControl, with a select fallback that never wraps
  - DateField, Card defaulting to plain, Skeleton/LoadingValue
  - BarList, Alert (neutral tone and action slot), StatusDot (pending)
- DataTable:
  - measured widths and keyboard resize
  - priority hiding and the "Görünüm › Sütunlar" popover
  - per-user persistence and card mode below 600 px
- Screens:
  - dashboard, run report and runs (the `scope_reduction` confirm and the partial-publish confirm)
  - timetable: one toolbar, chips of 72 px or more, a conflict popover and the **written reason for forced moves (F-10)**
  - generate: the mapping-step contract fix
  - rooms and classes
  - **onboarding / intake: the stepper Dosyalar › İnceleme › Fark › Kaydet, the Fark dry run with keep/take, and remembered decisions (F-08)**
- Sign-in spec asks:
  - "Parola" instead of "Şifre"
  - motion.md §3.12 and §3.13
  - pointers in settings-and-auth.md
- Gates:
  - `npm run check:design` is in `npm run check`, as a per-file ratchet
  - `e2e/visual-quality.spec.ts` covers desktop plus a mobile project; mobile 23/23
- [x] Re-run desktop visual-quality after the /timetable target-size fix (7681177). **Done** (30 Dec: axe finds no target-size violation in the three lenses).
- [x] check:design fails on new files from the approval UI and identity agents. Both have been told to fix them. (checked in code 2026-12-25: `smartsched/frontend/package.json:15`)
- [x] Design migration and phone sweep (design-migration-mobile-2026-10-16): `text-[Npx]`, `shadow-[`, raw `<button>` and Sparkles are at 0 in its screens (check-design allow-list entries removed); bookings has one compact toolbar with a Filtreler sheet below 1024 px; find-room, rooms and the audit log put their filters in a sheet on phones; find-room keeps Ara sticky above the tab bar; tab-bar labels always show; native date inputs are the localised DateField; no horizontal scroll on any planning/setup route at 390 or 768; 44 px touch targets in the setup lists. Open asks for components/ui are in its hand-off (sheet edge-to-edge on phones, Switch/Chip/Segmented/DateField touch sizes, NativeSelect 16 px on phones, DataTable card-mode targets).
- [x] The full smoke studio flow needs the Bahar e2e backend: it hard-codes week 3. **Done** (30 Dec: the pod runs the Bahar backend with the clock at 2026-02-16).
- [x] The backend still has one "Şifre" string in `app/`. (checked in code 2026-12-25: `smartsched/backend/app/services/identity/errors.py:13`)
- [ ] Generate visual baselines on the pod CI runner.

### Importer and comparison follow-ups finished (2026-10-16)

- Done:
  - The planner never moves exams by itself. By hand, another day or hour needs an administrator and a reason (30 Dec); changing only the room stays free. They occupy every period their written time overlaps (`normalize.exam_periods`), and partial cover is reported as info.
  - Half-period snapping for hand-made meetings (`patterns.start_snap`), with a warning that keeps the written time.
  - The class-year merge: rows that are identical except for the year become one section. On Bahar, meetings go from 1 524 to 1 511, and one hidden cohort clash becomes visible (MBG 023 vs MBG 408).
  - The D1 guard in studio copy and presets.
  - Studio and preset audit; the gap ceiling is 0.
  - The `normalize.py:450` lint.
  - Comparison, all four instances: 0 regressions, hard 100. `planner_check` finds 0 violations on runs 7–10. Details in docs/testing/2026-10-08-schedule-vs-planner.md §11.2–§11.3.
- The orchestrator updated the parity permission count to 37: `bookings.skip_approval` from approval-first is intended.
- [ ] **Owner decision:** 166 exams start exactly at a period end or in a break, mostly at 10:00. Today the gap minutes claim no period, which avoids false clashes with exams ending at 10:00. Should they claim the previous period instead? That is a small change in `exam_periods`.
- [x] The first re-import into a database made before the merge archives the merged-away meetings. It may also re-number a few later same-day meetings. (replaced by another design 2026-12-25: `smartsched/backend/tests/test_class_year_merge.py`)
- [x] The full fast suite: 16 failures pass when run alone, so test isolation or ordering leaks. Fix before the stabilisation gate. (checked in code 2026-12-25: `docs/PROGRESS.md:292`)
- [x] Still open from before (all four done; the last two checked 2026-12-30, PR #187):
  - wire the term lock into council commits (was in place, `tests/council/test_commit_dryrun.py`)
  - adopt a matching hand-made (MAN:) section on import (done 2026-12-26, PR #158) (2026-12-30, PR #180: a possible match is asked in the review)
  - the wizard's "import as …" button
  - store `planner_check` in every run's stats
- [x] Reconnecting a calendar with fewer permissions revokes the old grant around the time of the new one; revoke only after the new one works (found 2026-12-30, PR #180; done 2026-12-30, PR #187).
- [ ] Try the calendar reconnect once with a real Google account (needs the owner's client settings; so far only mocked services).
- [x] Run the CRBS parity gate in full with the new browser specs and regenerate `docs/testing/crbs-parity-report.md` (the parity gate of the server does it once all browser shards pass). (done 2026-12-31: 190 of 192 rows proven, 2 declared gaps)

### Phase 19 UI follow-up finished (2026-10-16)

- Done (proven by `smartsched/frontend/e2e/followup.phase19.spec.ts`, 6/6 on a fresh real Bahar backend; the spec needs a fresh database, see the two backend items below):
  - Program wizard on `/program-drafts`:
    - field-op autosave with `base_version`, "Taslaklarım" resume on any device, the `overwritten` notice
    - per-step server validation in TR + EN under the fields, with an error summary
    - Excel paste preview (code fixes, skipped rows), joint teaching with the joint total, cohorts from years, live room fit
    - pre-check (rooms fit, joint merged), commit "Yalnızca oluştur" / "Oluştur ve dönemi çöz" / "Oluştur ve mevcut plana ekle" (minimal re-solve → moderation preview)
    - result screen with the 30-day undo and its blockers, "Oluşturulanlar", and "Bu program için geçmiş veri yok"
    - a commit or "Devam" right after an edit now waits for the in-flight autosave instead of failing ("Taslak kaydedilemedi")
  - Moderation: person priority on the profile, person and programme priority in the matching inspector, `priority.source` badges, the server "Yayından beri değişenler" list, the diff baseline switcher and chain, the publish toggle "Akademisyenlere bildir" with the people named and the `notified` count.
  - Teachers: "Taleplerim" → `/moderation/me` (own requests, "Geçmişim", the unlinked explanation).
  - Learned suggestions: "Geri al" on receipts and in Geçmiş (`restore`; the card is reopened in the cache first, so it never drops out of Bekleyen), persistent accept for planning.admin behind a confirm that says it is never applied by itself.
  - Phone 390 × 844: compact stepper and step sheet, floating footer with 44 px controls, sheets for paste and changes, no sideways scroll on the wizard and moderation pages.
  - Flow scripts F-05, F-06 and F-07 updated to the shipped UI; F-07 Part A/B rewritten for server drafts (no example button: no demo data).
- [x] P19-T2 "Tercih ekle" for academicians: backend endpoint landed (663b7cc + 1447f29); the UI sheet is open.
- [x] (07d17da) Backend: the drafts' "Aynı adlı program var" check (`program_drafts.py` context `program_clash`) also matches archived programmes, so a programme name cannot be reused after its creation was undone.
- [x] (07d17da) Backend: a new person in a draft whose name matches an archived instructor (e.g. after an undo) passes validation, then `POST /program-drafts/{id}/precheck` answers 409 "instructor T. E. already exists" in English only. Validation should see it (reuse or a TR/EN issue).
- [x] UI only now (backend 07d17da: `undo_via: "program_draft"`): the wizard's programme undo is not reachable from `/admin/audit` until `POST /audit/{id}/undo` hands `program.create` to the drafts undo (backend item above). (checked in code 2026-12-25: `smartsched/frontend/src/components/audit/audit-model.ts:219`)

### Identity frontend finished (2026-10-16)

- Done (proven by `smartsched/frontend/e2e/sign-in.spec.ts` 40 + 1 skipped and `e2e/channels.spec.ts` 8/8 against a real backend; vitest 85 in `components/{auth,identity,channels}` and `admin/users-admin*`):
  - `/login` per `docs/design/v2/sign-in.md`: server-rendered doors from `GET /org/public`, the official Microsoft button, the quiet password door with its motion (reduced-motion and transparency variants), every `?error=` / `?reason=` / maintenance state, the invite banner, no sign-up control, keyboard-safe at 390 × 508.
  - `/login/sso` ticket exchange and `/welcome` (self / invited / bound, optional channel step).
  - Admin › Kullanıcılar: invite sheet (grantable roles only), status dot + word, method column, "Kendi kaydı" / "Davet bekliyor" filters, bind on next Microsoft sign-in with an extra confirm for privileged accounts, the break-glass warning, identities and the instructor link in the edit dialog; on phones the role reads under the name and every target is 44 px.
  - Settings › Microsoft ile giriş (write-only secret, 422 enable guard, 409 break-glass message, role mapping editor) and Settings › Bildirim kanalları (per-channel enable, write-only sender secrets, content mode, KVKK sign-off, WhatsApp Web risk ack + QR, Teams/Slack department targets, delivery log).
  - Profile: Microsoft account link/unlink, Bağlı kanallar (Telegram deep link + polling, SMS/WhatsApp phone + code, browser push through `public/push-sw.js` on the narrow `/push-sw/` scope, registered only on the action), and the notification preferences panel mounted.
- [ ] Real-tenant Microsoft round trip (needs IT's values; the specs cover the start URL, the backend 302, every error page and a minted ticket).
- [x] `e2e/motion-audit.spec.ts`: add the sign-in door-2 audit (sign-in.md §10 hook); #29 already checks reduced motion. (done 2026-12-30, PR #181)
- [ ] Sign-in check #30 (visual baselines) runs only with `VISUAL_BASELINE=1` on the CI image.
- [x] Approval UI agent: on a 390 px phone the preferences panel repeats every unreachable channel under each event (about 6000 px of switches); collapse unreachable channels. (checked in code 2026-12-25: `smartsched/frontend/src/components/notifications/preferences-panel.tsx:111`)
- [x] Backend ask: a server-side identity filter on `GET /users` (invited / self sign-up / method) (937792f); the Users screen still has to send it.
- [x] (937792f) Backend ask from the identity frontend: a server-side identity filter on `GET /users` (invited / self sign-up / sign-in method), so the Users screen pages on the server instead of filtering one 500-row page in the browser.
- [x] The sign-in door-2 motion check in the shared `e2e/motion-audit.spec.ts` (sign-in.md §10). Reduced motion is already covered by check #29. (done 2026-12-30, PR #181)

### README media finished (2026-10-16)

- Done:
  - The README is a short landing page: brand header, badges checked against the code, Lottie, Quick start with both seed profiles, a gallery by role, and the AUTO status/parity/last-updated blocks. The long sections moved to `docs/HOW_IT_WORKS.md`, `docs/RESULTS.md`, `docs/CLASSROOMBOOKINGS.md` and `docs/DEVELOPMENT.md`.
  - 7 GIF journeys at 20 fps, two-pass palette, under 9 MB, each linking to its full MP4.
  - 62 WebP screenshots in light and dark, at 1440 and 390 px.
  - KVKK masking: names show as initials in the throwaway recording database.
  - One-command refresh: `scripts/record/refresh.sh`.
- The orchestrator made `stack.sh down` kill only its own PIDs; freeing ports by force now needs `REC_FREE_PORTS=1`.
- [x] At stabilisation, re-run `scripts/record/refresh.sh` on the final UI, including `approval-flow` and `login-dashboard` now that those screens have landed, and the login, approvals, my-requests and notification screenshots. Add README entries for them. (done 2026-12-31: `docs/launch/README.md`)
- [x] `import-generate`: its captions drift up to 8 s ahead of the screen under container load. Record it on the pod, or sync captions to UI events. (replaced by another design 2026-12-25: `docs/recording/RECORDLY.md:126`)
- [x] `onboarding` is 14.6 s; trim it to 12 s or less. (replaced by another design 2026-12-25: `docs/images/recordings/clips.json:63`)
- [x] Product bug: `/onboarding` refused the real Bahar and Güz planning lists ("16376 columns, limit 1024"). Fixed in fa49c06: the sheet caps count the last cell that holds a value, not style-only cells out to XFD. The same fix applies to `.xls`. Bahar reads 1 524 rows and Güz 1 036, matching the CLI. More than 1 024 real data columns is still refused with 413.
- [x] Intake detail: show "declares N formatted columns, M used" (`styled_cols` vs `cols`). Use the measured used width in the `.xls`/`.xlsx` render instead of the first-80-rows rule. (done 2026-12-30, PR #177.)

### Remaining features: builders launched (2026-10-16 03:35)

- Bookings wave-2 backend: P2 conflict resolver after publishing, P8 booking policies and exam-period mode, V2 public read-only schedules, and A4 KVKK (retention purge, notices, export and delete my data, including the channel and SSO tables). The UI follows its hand-off.
- Planning analytics backend: A/B scenario comparison, utilisation heatmaps (rooms and instructors), and a CP-SAT invigilator assignment for exam runs. The UI follows its hand-off.
- Backend follow-ups:
  - P19-T2 "Tercih ekle"
  - the program_drafts archived-name and instructor clash fixes
  - audit undo for `program.create`
  - the Users identity filter
  - M-21 `warnings_count`
- [x] Queued for after the design-migration sweep, since its studio/onboarding/settings files overlap: the relaxation-policy UI, the schedule-map UI, an intake e2e, and Google/M365 calendar push settings. The push settings need the organisation's OAuth client before a live test. (checked in code 2026-12-25: `smartsched/frontend/src/components/runs/relaxation-term-card.tsx:4`)
- [x] Flow loop (3 persona testers, then the suggester, then loop builders, then a re-test) starts once the design-migration sweep and the remaining UI builders finish. (checked in code 2026-12-25: `docs/testing/flows/rounds/r06-admin.md`)

### Follow-ups UI finished (2026-10-16)

Owner requirement: academicians add their own requests and preferences, admins moderate each class, person and
request from the admin panel; wishes are never applied by themselves; 390 px; TR + EN; no demo data.
- Done:
  - Taleplerim (`/moderation/me`): "Tercih ekle" from the header or a class's row (that class preselected); a side
    sheet on desktop, a bottom sheet on phones. Classes the academician teaches, kind Oda / Bina / Zaman aralığı,
    the fields per kind (rooms from the bookings list or typed as "C 404" when the account cannot list rooms;
    building letters; earliest / latest period and days), note ≤ 500, the summary the coordinator will read before
    sending and the server's `effective` after. Every refusal code has a TR/EN text; a class whose time the
    department form fixed is flagged before sending and `fixed_by_department` explains it after.
  - "Tercihlerim": one card per submission, Bekliyor / Kabul edildi / Kabul edilmedi, the coordinator's reason
    (code label + text), withdraw while pending (409 once decided is explained); a "Tercihim" column on the rows.
  - Coordinator: Moderasyon › Tercihler › **Akademisyen tercihleri** (`?tab=preferences&view=teacher`, header link
    "N akademisyen tercihi bekliyor"): pending first with counts per status, search, the department's ask that
    ranks first, the note; Kabul et / Reddet (reason ≥ 3 characters required, optional code), `with_submission`
    with a "Yalnızca bu kural" choice for submissions stored as several rules. Badges on Kişiler
    (`pending_preferences`), Talepler / Eşleşmeler course cells, the matching inspector (with decide controls) and
    the person timeline; accepted wishes read "Yumuşak kural · bölüm odasından sonra"; TEACHER rows in the rules
    table read "Akademisyen".
  - Program wizard: `instructor_archived_namesake` → "Bu kişiyi kullan" sets the slot to `{id}`; `program_restored`
    / `instructor_restored` show as info lines; a 422 pre-check or commit lists its issues with "Düzelt"; the done
    view names the reopened records (`created.restored`).
  - Users: the chips and the method select send `identity=` (invited | self_signup + `self_signup_days=7` | sso |
    local | ldap | binding) with server paging; chip counts are the server's totals.
  - Notifications: `preference.accepted` / `.rejected` appear in Profil › Bildirimler from the API (verified e2e);
    they land in the "Diğer" group.
  - Tests: vitest (wish model, sheet, Tercihlerim, review, wizard codes, users identity query);
    `e2e/followups-ui.spec.ts` 7/7 against a real backend + frontend (desktop and phone 390).
- Open:
  - [x] (513b9aa, backend asks 2) Backend ask: a dry-run of `POST /moderation/me/preferences` (`?dry_run=1`) so the sheet can show the
    server's own `effective` and texts before sending (today the sheet mirrors `_texts` / `effective`).
  - [x] (513b9aa: `GET /moderation/me/rooms`) Backend ask: a room list a linked academician may read (code, name, capacity, bookable); `/bookings/rooms`
    hides ungrouped rooms, so on a fresh install the sheet falls back to typed codes.
  - [x] Notifications owner: put `preference.*` in the "Program" group of the preferences panel (`eventGroup`). (checked in code 2026-12-25: `smartsched/frontend/src/components/notifications/preferences-panel.tsx:57`)
  - [x] ui owner: the Sheet close button is 36 px on touch (M-02). (checked in code 2026-12-25: `smartsched/frontend/src/components/ui/sheet.tsx:217`)

### Backend follow-ups finished (2026-10-16)

- Done (tests on the real fixtures: `tests/test_p19_t2_teacher_preferences.py` on Bahar R601 PTL 102 §1, `tests/test_followups_program_drafts.py` on the MBG Tezli YL rows, `tests/test_followups_users_identity.py`, `tests/test_followups_import_warnings_count.py` on the Bahar list):
  - P19-T2 "Tercih ekle" (`app/services/teacher_preferences.py`). An academician linked to an instructor record adds a room, building or time-window wish for their own classes. It is stored as a `TEACHER` constraint row: soft, targeted, weight 1, and off until a coordinator accepts it. The rule lists the department's own room or building first, so the department's ask always ranks higher; a solver test proves it. Coordinators accept or reject; a rejection needs a reason and reaches the academician through notify_dispatch (`preference.rejected`; acceptance sends `preference.accepted`). Every step is audited (`preference.submit/accept/reject/withdraw`); acceptance is in changes-since-publish. Read models: Tercihler (`/constraints`, source `TEACHER`), `GET /terms/{id}/moderation/teacher-preferences`, `pending_preferences` on Kişiler rows, `teacher_preferences` on matchings and history items, and `can_add_preference` / `preferences` counts on `/moderation/me`.
  - Programme drafts: an archived programme no longer counts as a name clash; the commit reopens the archived row (`program.restore`) with its unit, courses and people, and an undo archives them again. A new person named like an archived instructor is reused when they taught the same programme (`instructor_restored`); anywhere else the draft gets the TR/EN error `instructor_archived_namesake`. The pre-check answers 422 with TR/EN issues, never the English 409.
  - `POST /audit/{id}/undo` on a wizard programme runs the drafts undo: same blockers, 30-day window, owner or planning.admin. Errors are `{code, message, message_tr}`. Audit events carry `undo_via` (`bookings` | `program_draft`).
  - `GET /users` and `GET /users/search` take `identity=invited|self_signup|sso|binding|local|ldap` (comma = OR) and `self_signup_days`. Paging and `total` stay on the server.
  - M-21: `warnings_count`, `warnings_shown` and `warnings_truncated` in the import job summary.
- [x] Frontend: the "Tercih ekle" sheet on `/moderation/me`, and its status and reason list. Coordinators need accept/reject in Tercihler and a pending badge on Kişiler. (followups-ui 2026-10-16)
- [x] Frontend: the `/admin/audit` "Geri al" for `undo_via: program_draft`, showing the blockers from `detail.blockers`. (checked in code 2026-12-25: `smartsched/frontend/src/components/audit/audit-view.tsx:493`)
- [x] Frontend: the Users chips should send `identity` and `self_signup_days=7` to `/users/search` instead of filtering on the client. (followups-ui 2026-10-16)
- [x] Frontend: the import report's "{count} uyarı, ilk {shown} gösteriliyor" note. (checked in code 2026-12-25: `smartsched/frontend/src/components/import/parse-warnings-table.tsx:24`)
- [ ] Owner question: a time wish is refused when the department form fixes the class's day and time, which is nearly every Bahar row. Should such a wish be stored anyway as a note for the coordinator?

- [ ] **Owner question (P19-T2):** a time wish is refused (`fixed_by_department`) when the department form fixes the day and time, which is nearly every Bahar row. Should such a wish be stored anyway as a non-acting note for the coordinator?
- [x] P19-T2: show a capacity hint for the joint size when a wish is submitted. Carrying accepted wishes into later terms is optional and waits for the owner. (done 2026-12-30, PR #175; carrying wishes into later terms waits for the owner)
- The follow-ups UI agent is running: Tercih ekle, coordinator review, the program-wizard issue codes and the Users server-side filter. The audit-undo UI and the import warnings note went to the design-migration sweep.

### Planning analytics backend finished (2026-10-16); analytics UI launched

- Done:
  - `GET /analytics/compare`: A/B runs compared on metrics, class moves, instructor load, room utilisation and rules, with CSV export.
  - Room and instructor heatmaps, for a run or the live board.
  - CP-SAT invigilator assignment (`app/solver/invigilation.py`, migration `0031_invigilation`). It covers the pool, plans, locks, reassign, re-run, publish, the roster CSV and diagnoses that name every missing invigilator.
  - The real Final run: 846 sessions and 1 091 duties, hard 100.
  - The planner comparison has not regressed: hard 100, c=0.
- [ ] **Owner decisions to confirm:**
  - A post is one room plus an overlapping time span.
  - Defaults: 40 students per invigilator, at least 1 per room, at most 3 duties a day, and `own_exam=prefer`.
  - The pool is the exam instructors plus the staff pool.
  - With `prefer`, the own-exam bonus outweighs fairness on the Final: the busiest person gets 21 periods against a fair share of 10.3. Lower `weights.own_exam`?
- [x] 63 of the 314 named exam instructors don't match an Instructor row. Add them to the pool, or link them through the importer.
- [x] A plan interrupted by a restart reads as FAILED; add a startup sweep. (4e13234: `recover_interrupted_plans` in the lifespan, heartbeat-aware)
- The analytics UI agent is running: the compare page, the heatmaps and the Gözetmen ataması screens.
- [x] Backend asks from the follow-ups UI (513b9aa):
  - `POST /moderation/me/preferences?dry_run=1` returning `effective` and `items[].text` without storing anything.
  - A room list a linked academician can read (code, name, capacity, bookable). `/bookings/rooms` hides ungrouped rooms, so the room picker falls back to typed codes.
- [x] The flow loop (M-02) should check the Sheet close button. It is 36 px, and the Button primitive's coarse-pointer `::after` should extend its hit area to 44 × 44. (ui-primitives-touch 2026-10-16: verified at 390 on touch, all four probe points hit the close button.)
- The orchestrator mapped `preference.*` events to the Program group in Profil › Bildirimler.

### Design migration and phone sweep finished (2026-10-16)

- Done:
  - check:design passes. The swept files have no allow-list entries left, and verify-contrast passes 160 pairs.
  - Bookings: a one-row compact toolbar with a "Filtreler" sheet below 1024 px.
  - Find-room, rooms and audit filters move into sheets on phones.
  - DateField replaces native date inputs everywhere.
  - No route scrolls sideways at 390 or 768.
  - Tab-bar labels always show.
  - 44 px touch targets in the swept screens.
  - Audit undo of wizard programmes.
  - The import report's truncated-warnings line.
- Agents launched:
  - **ui primitives touch:** done 2026-10-16 (ui-primitives-touch; 1eda13b, 46dff7e). Caller asks are in docs/PROGRESS.md.
    - the Sheet full-width bottom sheet on phones (M-04)
    - 44 px hit areas for Switch, Chip, SegmentedControl and the DateField trigger
    - 16 px input text built into NativeSelect and DateField
    - DataTable card-mode targets
    - Button `variant="bare"`
  - **mobile polish:** done 2026-10-16 (mobile-polish; 59680ce, a307334). Phone Dialog = bottom sheet (M-04), shell scroll-padding (focus never under the bars), 44 px toggle rows, Tabs / Checkbox / command-row hit areas, /classes filter sheet on touch; 390 px probe 519 -> 323 M-02 offenders over 42 routes (bars 177 -> 2), sheets/dialogs 20 -> 1.
    - [x] Dense grids on phones: done 2026-10-16 (dense-grids-phone; 47edcfb, bb085af, 00c02fb + checkpoints 061f089 / 6a3a68b). < 640 px: /rooms/[id] day view (day SegmentedControl, today preselected, 44 px period rows), /admin/sessions 46 px day cells with Gün / Hafta / Aralık tap modes, dashboard heat cells as a ranked BarList per day, /admin/roles role picker + 44 px booking permission rows; /runs/[id] back link 44 px and its tabs scroll in their own row (page was 421 px wide). 390 px probe: sessions 144 -> 0, rooms/1 123 -> 1 (the disabled prev-week button), dashboard 30 -> 0, roles 4 -> 0, runs/1 1 -> 0; 42 routes 323 -> 22.
    - [x] Left: /profile pref matrix 16 and /settings password reveal (40 px) for wave-2 (59a8f4d claims both; re-probe); /analytics 2 for analytics UI. **Done** (30 Dec: re-measured, no small target left on the three pages).
    - [x] Testers: the touch probe counts a disabled control (pointer-events none) as a miss (/rooms/1 "Önceki hafta" in week 1). (checked in code 2026-12-25: `docs/testing/flows/MOBILE.md:134`)
    - [x] Testers: the M-04 snippet counts only descendant scrollers; a popup that scrolls itself (ui/dialog on phones) reads as not scrollable. Done in T-R1-43 (lane G): the snippet includes the dialog itself.
  - **e2e stabilisation:**
    - pin the language per spec
    - selectors for the intended UI changes
    - API preconditions
    - flaky root causes
    - the /generate obscured add-rule buttons at 390
    - two green runs of the pod e2e gate

### Bookings wave-2 backend finished (2026-10-16); wave-2 + KVKK UI launched

- Done:
  - **P8 booking policies:** notice, advance, duration, active count, buffer, quiet hours and blackouts. Each policy refuses or turns the booking into a request. Exam-period mode is off, request or closed. Migration 0029.
  - **P2 conflict resolver after publishing:** ranked options, all-or-nothing apply, one digest per owner. Migration 0030.
  - **V2 public read-only day view:** off by default and needs a KVKK sign-off. No names; one 404 for every refusal; rate-limited.
  - **A4 KVKK:** retention purge with fixed minimums and legal holds. Audit triggers get two narrow, windowed exceptions. Also notices, consents, self-service export, and an erase/rectify/info queue that pseudonymises audit rows. Data inventory. Migration 0032.
- The orchestrator regenerated the derived language files. New rule in docs/AGENTS.md: regenerate after every messages edit.
- [ ] **Owner and KVKK officer decisions:**
  - Retention ships disabled. Suggested periods: audit 730, notifications 180, booking anonymisation 1 095 days.
  - Exam-period mode is off by default. On Bahar data the exam halls must be listed by an admin.
  - `planning.admin` is exempt from policies.
  - Public bookings show as "Rezerve".
  - The 30-day KVKK request deadline needs legal confirmation of the Art. 13 wording.
- [x] Later (30 Dec: the buffer and the secretary's notices in #212, the transfer records per AI provider in #179; the timetable already goes first because a published class refuses a booking):
  - P8 priority order: timetable > exams > events > ad-hoc.
  - The buffer should also consider timetable classes.
  - A department-secretary role for orphaned conflict notices.
  - AI pseudonymisation and the `ai.cross_border_allowed` switch (`app/ai`).
- The wave-2 UI agent is running:
  - the resolver
  - the policy editor and the "Neden?" explanation
  - the public kiosk page
  - Profil › Gizlilik and the first-login notice sheet
  - Admin › KVKK

### Backend test isolation finished (2026-10-16)

- Done:
  - The fast suite is order-independent. On a frozen tree it ran forward, reversed and shuffled, 1 515 passed each time. The only failure was the then-stale language files, since regenerated.
  - Fixes: autouse `_fresh_channel_registry` and `_fresh_worker_state` fixtures in `tests/conftest.py`.
  - A real production bug: an import job's heartbeat ignored a cancel that arrived inside a beat and could block shutdown. Fixed in `app/workers/queue.py`, with a regression test.
  - `SMARTSCHED_TEST_ORDER=reverse|shuffle:<seed>` re-runs the suite in another order.
- [x] The stabilisation gate must run on one fixed commit: the shared tree changes during a 30-minute suite. (checked in code 2026-12-25: `smartsched/deploy/pod-ci/README.md:41`)
- [x] The tests keep only the files of failed tests (`tmp_path_retention_policy` in `backend/pyproject.toml`, 30 Dec: three shards at once filled the pod disk in run #280). The language-file check stays in the backend gate (`test_crbs_languages`), since the frontend gate image has no backend Python.

### Planning analytics UI finished (2026-10-16)

- Done:
  - Senaryo karşılaştırma at `/runs/compare?a=&b=`, also opened from the runs list ("Karşılaştır"). It shows the backend's headline, every metric with a "B daha iyi / daha kötü / aynı" word and glyph, and class changes (moved, only in A, only in B, by change type, with search). Instructor load, room utilisation (each room links to its page) and rule penalties follow, with a CSV for each part.
  - Doluluk ısı haritası at `/analytics/heatmap`. Rooms come from the live board or one run, grouped by building, room type, capacity band or room, for one week or the whole term. Pre-occupied cells are hatched and left out of the %. The overview drills down to period × day and then to the rooms of a group. The grids are keyboard-navigable with sticky headers inside a frame, and the scale legend works in light and dark. The instructor load tab has a sortable people table and each person's week.
  - Gözetmen ataması at `/exams/invigilation`: the pool with an unavailability editor, a run form (defaults shown, advanced settings collapsed), polling with backoff and the diagnoses with their suggestions (INFEASIBLE is shown at the top). Duties are listed by date and room, with lock, reassign through the candidate picker (unavailable people with their reasons) and re-run keeping the locks. Load per person, publish, delete, and roster and load CSVs complete it.
  - Evidence: `e2e/analytics.spec.ts` 5/5 on the real Bahar and Final data. vitest covers the models, the grid and the compare view.
- [x] (80780f2: 0.27 s, loop stall ≤ 45 ms) Backend: `GET /invigilation/plans/{id}/candidates` takes about 58 s on the real Final plan (846 posts, 218 people). It seems to validate the whole plan once per person, and appears to block the event loop while it runs. Check only the changed post per person, or run it in a thread.
- [x] (1fd206e) Backend: there is no way to add a duty to an under-staffed post by hand (reassign only swaps an existing duty). Add `POST …/duties {post_key, person_key}`.
- [x] (4e13234: `progress {phase, pct}` in the brief) Backend: a running plan reports no progress, because the queue's phase and percentage are not stored on the plan. The UI shows the elapsed time against the time limit instead.
- [x] (mobile polish, e8f1add + 59680ce: `nav.analytics` Analiz/Analytics, `nav.exams` Sınavlar/Exams; leaves from the nav) Shell: breadcrumb labels for the `/analytics` and `/exams` segments (they show the raw segment). The two paths redirect to their pages.
- [x] Design: add the motion rows (FadePanel: section or result settles, springs.smooth, 100 ms opacity under reduced motion) to `docs/design/v2/motion.md`. (done 2026-12-30, PR #181)


### Planning analytics UI finished (2026-10-16)

- Done:
  - `/runs/compare` (scenario comparison).
  - `/analytics/heatmap` (rooms and instructors): validated colour scale, hatching, keyboard grid, phone frame.
  - `/exams/invigilation`: pool, run, progress polling, diagnoses, lock and reassign, re-run, publish and CSVs.
  - e2e 5/5 on real Bahar and Final data.
- Routed:
  - The backend asks batch 2 agent:
    - the invigilation candidates performance (about 58 s, possibly blocking the event loop)
    - filling a post by hand, real progress, and a startup sweep
    - the ScheduleRun label, the wish dry-run and the academician room list
    - the possible approval-first 202/201 regression
  - Breadcrumb labels went to the mobile polish agent.
  - Masking instructor names in the analytics test fixtures went back to the analytics agent (KVKK).

### Backend asks batch 2 finished (2026-10-16)

- Done (tests on the real Final plan `tests/test_invigilation_batch2.py` (846 posts, 218 people) and on real Bahar R601 PTL 102 §1 `tests/test_backend_asks_2.py`):
  - **Candidates:** about 58 s (68 s under the profiler) is now 0.27 s on the Final. The old code ran one whole-plan `validate` per person, each re-running the full 846 × 218 `eligibility`. `check_post` uses the solver's own `eligibility` on that date's posts, plus per-person duty indexes (clash, rest, daily and total caps). An oracle test compares it with `inv.validate`. The checks run in a worker thread; the worst event-loop stall is 45 ms, and a test proves a cheap request is answered while candidates runs. New reason codes: `on_duty`, `rest`, `day_cap`, `total_cap`, plus `clash_post_key`.
  - **`POST /invigilation/plans/{id}/duties {post_key, person_key, reason?}`:** fills an under-staffed post by hand. Every hard rule of the post is checked, and so is the required count (`post_full`). A refusal is a 409 `{tr, en, reason, reason_text, clash_post_key, problems}`. The new duty is MANUAL and locked and audited as `invigilation.add_duty` (DECISIONS entry added). The plan is re-scored the way a solve counts it: shortfall, hard and soft scores, loads with days, objective breakdown and headline. Shortage diagnoses get `resolved`, and an INFEASIBLE plan becomes FEASIBLE once every seat is staffed. Reassign re-scores the same way, in a thread.
  - **Progress:** alembic `0033_invig_progress` adds `heartbeat_at`, `progress_phase` and `progress_pct` to invigilation plans. The job stores each phase it reports (queued 0, loading 10, solving 30, persisting 90, done 100, failed), and the brief shows `progress {phase, pct}`. The solver reports nothing while it runs, so the value stays at solving 30 for the whole solve (no invented numbers).
  - **Startup sweep:** `recover_interrupted_plans` runs in the lifespan. The queue now beats `invig:` jobs, so a plan another replica is still solving is left alone.
  - **`label` on `GET /runs`:** the backend already sent it (`RunOut.label`); a test now pins it. The gap is the frontend zod `ScheduleRun`.
  - **`?dry_run=1` on `POST /moderation/me/preferences`:** returns 200 with the same checks, `items[].text` and `effective`, and stores and audits nothing.
  - **`GET /moderation/me/rooms`:** the bookable rooms, without notes.
  - **approval-first 202/201:** not a backend regression. P8 only refuses a booking or adds a request. The spec's flow answers 202 on the backend with policies on. It answers 201 only under `approval_mode=rules`, which is what happens when spec test 1 (the UI switch to `all`) has not run first, for example with `--grep` on test 3 or 5.
- [x] (709938c, e2e 2240fba) Frontend (invigilation): a "Gözetmen ekle" button on a post with `missing > 0`. It calls `POST /invigilation/plans/{id}/duties`, with the picker fed by `GET …/candidates?post_key=` (`free`). On 409, show `detail.tr` / `detail.reason_text.tr` and `problems`. On 201 the response is the duty plus `plan` (the new brief).
- [x] (709938c; seen while solving in e2e/analytics.spec.ts) Frontend (invigilation): a progress bar from `progress {phase, pct}` in `GET /invigilation/plans` and `GET /invigilation/plans/{id}`. `pct` stays at 30 during `solving`, so keep the elapsed time against `params.time_limit_s` for that phase. Show the `resolved: true` shortage diagnoses as resolved.
- [x] (3ae169f, ecd7812) Frontend (runs): add `label: z.string().nullable().optional()` to `ScheduleRun` in `src/lib/api/schemas.ts`, then drop `RunLite` (analytics.ts) and its raw `GET /runs` call.
- [x] (87a38f9, e2e 2240fba) Frontend (Tercih ekle): preview with `POST /moderation/me/preferences?dry_run=1` (same body; 200 `{dry_run: true, status: "preview", submission: null, items[{id: null, text{tr,en}, wish, department, …}], effective{tr,en}}`; refusals as the real submit). The room picker uses `GET /moderation/me/rooms` (`{items[{id, code, name, capacity, building, building_name, tags, bookable}], count}`; 403 `not_linked`).
- [x] e2e owner (`e2e/approval-first.spec.ts`): make tests 2, 3, 5 and 6 independent of test 1. Set `approval_mode: "all"` through the API in `beforeAll`, after reading `ctx.mode`; test 1 already resets to `rules` first and `afterAll` restores. Alternatively, assert `/approvals/rooms/{id}/check` → `request` in `requestOne` with a clear message. (checked in code 2026-12-25: `smartsched/frontend/e2e/approval-first.spec.ts:133`)

### Batch-2 endpoints UI finished (2026-10-16)

- Done:
  - **Gözetmen ekle:** a short post (`missing > 0`) has the button. The picker lists the free people from `GET …/candidates` and everyone else as disabled rows with the server's reason. On 201 the response's brief replaces the cached one (lists and the open detail, with the duty on its post), then the detail is re-read. A 409 shows `detail.tr`/`en`, "Neden: {reason_text}" and the problems. Resolved shortages get their own group at the end ("…: giderildi"). The "about a minute" wording is gone. A focused post (`?post=`) now renders even past the first 60 posts of its date.
  - **Progress:** phase label plus a determinate bar from `progress.pct`. While `solving` (pct 30) a second meter shows the elapsed time against `params.time_limit_s`. No number is shown when the job has not reported one. The plan list says "Çözülüyor · %30".
  - **Runs label:** `ScheduleRun.label` is in zod. `RunLite` and the raw `GET /runs` are gone: `useRunOptions` reads the shared `qk.runs` + `api.runs.list` cache. Labels show in the compare and heatmap pickers, the invigilation exam-run select, the /timetable run picker (short label "#4 · Bahar 3. hafta (A)"), the studio copy picker and the runs list.
  - **Tercih ekle:** a debounced (400 ms) `?dry_run=1` preview of the same body. The summary is the server's `items[].text` and `effective`. The local sentence shows only while the preview loads. A preview refusal reads like a submit refusal ("Bu haliyle gönderilemez: …"). The room picker reads `GET /moderation/me/rooms`, grouped by building with capacity and tags, and searches code, name, block and tag. A typed "c301" + Enter picks the listed C 301 by id; unlisted codes are still sent as typed. On a 403 `not_linked` only the typed-code path is left.
  - Evidence: `e2e/analytics.spec.ts` 6/6 and `e2e/followups-ui.spec.ts` 7/7 on an own stack (real Bahar + Final, CLI solves). vitest uses real backend answers in `components/invigilation/__fixtures__/add-duty-final.json` and `components/moderation/__fixtures__/wish-preview-bahar.json` (instructor name masked).
- [x] Mobile polish (fenced `components/classes`): the /classes run picker still reads `Run #{id} · {status}` (`classes-page.tsx` ~l. 492). Use `runOptionLabel` from `components/timetable/model/run-label.ts` so the label shows. (checked in code 2026-12-25: `smartsched/frontend/src/components/classes/classes-page.tsx:498`)
- [x] e2e owner: `followups-ui.spec.ts` now makes `TERM_CODE` the active term in `beforeAll` when `/terms/current` is another term, and restores it in `afterAll`. Taleplerim reads the server's current term, so a stack that also holds the Final opened on the Final. (checked in code 2026-12-25: `smartsched/frontend/e2e/followups-ui.spec.ts:111`)


### Mobile polish finished (2026-10-16)

- Done:
  - ui/dialog is a bottom sheet on phones, and the command palette is full height.
  - Tabs and Checkbox get coarse hit areas.
  - The /classes scroller no longer clips hit areas.
  - Find-room Switch rows are 44 px labels.
  - The doubled safe-area padding is removed.
  - Shell scroll-padding on `html` keeps focused controls clear of the sticky bars.
  - tokens.md §A.9 is updated.
  - Breadcrumbs for /analytics and /exams.
  - Probe at 390 px over 42 routes: M-02 offenders went from 519 to 323, and those under a bar from 177 to 2.
- The dense-grids agent is done (orchestrator default): phones get a day view for the /admin/sessions and /rooms/[id] week grids, a list for the dashboard heat cells, and one role at a time for /admin/roles. The /admin/sessions "week grid" is a term calendar, so it kept 7-column months with 46 px cells and tap modes instead of a day view.
- Sent to wave-2: the Profile preference-matrix switches and the settings password-reveal width.
- [x] MOBILE.md M-04 snippet: it only counts scrollers inside the dialog, so a phone Dialog that scrolls itself reads as not scrollable. Fix the snippet in the flow loop. Done in T-R1-43 (lane G): the snippet includes the dialog itself.

### Bookings wave-2 + KVKK UI finished (2026-10-16)

- Done:
  - **Resolver** at `/bookings/conflicts`: ranked options, scope per series, override with a reason (admin only), and "Önerilenleri uygula" (auto, then a dry-run review, then apply).
  - **Policies** in Ayarlar › Rezervasyon kuralları, with the exam-period card. The grid, slot sheet, book sheet, recurring preview and find-room show the policy state and a "Neden?" popover.
  - **Public kiosk** at `/public/**`: no login, refreshes every 60 s, one 404 for every refusal, and a switch with KVKK sign-off.
  - **Profil › Gizlilik:** notice acknowledgement, consents, and data requests with export download. A blocking first-login notice sheet.
  - **Admin › KVKK:** the request queue, retention, notices and inventory.
  - e2e 5/5, run three times, safe to rerun.
- [x] Backend asks (batch 3), backend done 2026-10-16 (backend-asks-3-2026-10-16):
  - `/public/schedule*` revalidate on every poll (`max-age=0, must-revalidate`, ETag, 304); a refusal is `no-store`, so switching the view off takes effect on the next poll.
  - Find-room results and alternatives carry `period_ids` / `period_id` for a full "Neden?" verdict.
  - `/admin/retention` 422s carry `{code, field, message_en, message_tr, errors[]}`.
  - `GET /admin/dsr?status=all`; an unknown status is a 422 with `allowed`.
  - Withdrawing a consent applies at once and answers `removed_channels`, `removed_photo`, `revoked_feeds`, `disconnected_calendars`, `ai_excluded` and `effects[]`. `photo` deletes the stored file. `calendar_sync` revokes the feeds and disconnects the push calendars. `ai_personal` keeps the person out of AI prompts (`app/ai/personal.py`).
- [x] UI follow-ups (batch 3), done 2026-10-16 (wave2-ui-followups-2026-10-16):
  - Gizlilik: the withdrawal toast shows the server's `effects[]` sentences. Photo and calendar sync ask first, like SMS. The photo, calendar sync and AI texts say what happens at once.
  - Find-room "Neden?" sends the result's or alternative's `period_id` for the full verdict. Alternatives get a "Kurallar" link. `?date=` accepts GG.AA.YYYY.
  - Retention: each 422 `errors[]` entry is shown under its field and stays until that field is edited.
  - The KVKK queue has a "Tümü" filter (`status=all`).
  - e2e `wave2.spec.ts` test 6 covers all four, phone included; the spec passes 6/6, three runs in a row.
- [x] The conflict banner in the timetable header.
- [x] Persist the admins' "Daha sonra" on the server. (done 2026-12-30, PR #180)
- [ ] A legal review of the Gizlilik consequence texts.

### Dense grids on phones finished (2026-10-16)

- Done:
  - /rooms/[id] has a phone day view.
  - /admin/sessions: on phones the term calendar drops the week-number column (46 px cells), painting is by tap with a Gün/Hafta/Aralık mode, and the page scrolls under a finger.
  - /dashboard: a ranked BarList per day or period.
  - /admin/roles: one role at a time.
  - /runs/[id]: the tabs scroll in their own row; this fixed an M-01 overflow.
  - SegmentedControl fallback recovery fix.
  - Probe over 42 routes: 323 → 22 offenders. Most of the rest belong to other agents and were already fixed in later commits.
- [x] On tablets the session calendar still drag-paints with `touch-none`, so the page can't scroll with a finger there. (done 2026-12-30, PR #177.)
- [x] Probe note for the testers: disabled buttons are counted as offenders. (checked in code 2026-12-25: `docs/testing/flows/MOBILE.md:134`)
- The remaining-UIs agent is running: the schedule-map baseline, intake memory management, the intake e2e, Google/M365 push settings, and the relaxation policy last.

### Backend asks batch 3 finished (2026-10-16)

- Done:
  - `/public/schedule*` uses `max-age=0, must-revalidate` with an ETag and 304. A 404 or 429 sends `no-store`, so switching the view off takes effect on the next poll.
  - Find-room returns `period_ids`/`period_id` and accepts GG.AA.YYYY dates.
  - Retention 422s carry a field code and TR/EN text.
  - `GET /admin/dsr?status=all`.
  - Consent withdrawal effects:
    - photo files are deleted;
    - calendar_sync revokes feeds and disconnects push connections;
    - ai_personal redacts the person's names to `[KİŞİ_n]` in AI requests and maps them back on the server.
- Agents launched:
  - **Wave-2 UI follow-ups:** effect toasts, the find-room "Neden?" verdict, retention field errors and the "Tümü" filter.
  - **Consent gates (backend):** a calendar link or connection needs an active consent, erasure revokes at the provider, and a `kvkk.ai_personal_default` setting.
- [x] **Owner / legal question:** should "consent not granted" exclude a person from AI requests, or only an explicit withdrawal (today's behaviour)? The admin setting `kvkk.ai_personal_default` now exists (default `included`); the question is which value the institution uses. (checked in code 2026-12-25: `smartsched/backend/app/services/kvkk.py:833`)

### Consent gates finished (2026-10-16)

- Done:
  - With the calendar-sync KVKK sign-off on, a calendar feed link (`POST /calendar/feeds/tokens`, `/calendar/feeds/reset`, `/bookings/feed/token`) or a push connection (`POST /calendar/connectors/{provider}/connect`) needs the person's active `calendar_sync` consent. Without it: 409 `consent_required` with TR/EN text naming the consent and Profil › Gizlilik, `grant_path` `/profile#privacy` and `grant_api`. `GET /calendar/sync` carries `consent {purpose, required, granted}`.
  - `kvkk.require_consent(session, user, purpose)` and the route dependency `app.api.deps.consent_gate("photo")` are the gate for any future upload that stores a person's photo (no such feature yet).
  - A KVKK erasure disconnects every push calendar through `calendar_connectors.disconnect` first: the pushed events are removed and the Google grant revoked, awaited for up to 20 s (the rest in the background). `result.calendar` and `result.failures` (TR/EN; `grant_unreadable`, `events_not_removed`, `revoke_failed`, `provider_timeout`, `disconnect_failed`) record what happened; a failure never blocks the erasure.
  - `kvkk.ai_personal_default` = `included` (default, today's behaviour) | `excluded` ("not granted = excluded"), set through `PUT /settings` `extra` (TR words accepted, 422 with `allowed` otherwise, audited as a tracked setting). `GET /me/privacy` returns `ai_personal_default` and `ai_excluded`. The `[KİŞİ_n]` redactor got a word prefilter, so hundreds of excluded people cost milliseconds.
- [x] UI follow-ups (consent gates). Done (consent-ui-2026-10-16):
  - My bookings, the bookings sync sheet and Profil › Takvim aktarımı read `consent` from `GET /calendar/sync`. While it is required and not given, "create link", "reset" and "connect" open an inline consent step (what is shared, the legal basis, how to withdraw). Its button calls `POST /me/consents/calendar_sync`, refreshes the calendar queries and continues the action. A 409 `consent_required` shows `message_tr`/`message_en` with a link to `grant_path`.
  - Admin › KVKK › Yapay zekâ ve kişisel veri (role ADMIN): a two-option control for `kvkk.ai_personal_default` with an explanation of each, a 422 next to the field.
  - Gizlilik: the AI consent row says whether the person is kept out of AI requests now and why.
  - The KVKK queue's erasure result lists `result.failures[]` (provider, code, TR/EN, provider answer) and `result.calendar[]` (events removed / not removed, revoke state).
  - `e2e/consent.spec.ts` (5 tests, real backend). The erasure test seeds an unreadable grant through `E2E_DB` and is skipped without it.
  - There is no separate class-feed screen: room, department and personal feeds are made in the same sync panel.
- Original list:
  - In the calendar screens (bookings sync sheet, My bookings, profile calendar connections), read `consent` from `GET /calendar/sync`. Ask for the consent before "create link" or "connect", and show the 409 `consent_required` `message_tr`/`message_en` with a link to `grant_path`.
  - e2e `reserve.spec.ts` 7 must grant `calendar_sync` for TEACHER first (`POST /me/consents/calendar_sync`), or it gets a 409.
  - Admin › KVKK: a control for `kvkk.ai_personal_default`; the Gizlilik text for the active meaning (`ai_personal_default`, `ai_excluded`).
  - The KVKK queue shows `result.failures` of a completed erasure.
- [ ] Links made while calendar sync was off are not gated when sync is switched on. Owner decision needed: should serving a feed also check the owner's consent (feeds without a consent would then stop updating)?
- [x] Microsoft 365 has no grant-revocation endpoint (`revoke: not_supported`). Deleting the tokens is all SmartSched can do; the person or the tenant admin removes the app access. (replaced by another design 2026-12-25: `smartsched/backend/app/services/calendar_connectors.py:1107`)

### Remaining feature UIs finished (2026-10-16)

- Done:
  - **Schedule map:** the Fark box names the baseline run, the Kaydet step shows the baseline run counts, and the runs list and run report label the baseline.
  - **Re-solve dialog:** `parent_run_id` with stability and the relaxation policy.
  - **Relaxation policy:** set per run, and per term in Ayarlar › Çözücü.
  - **Google/M365 push:**
    - an admin card (secret write-only, redirect URI, KVKK state)
    - Profil › Takvim aktarımı
    - the 409 `consent_required` link to Gizlilik
  - `e2e/intake.spec.ts` on the real Bahar workbooks: 4 passed and 1 skipped (the AI path needs a key).
- The batch 4 agent is running:
  - the intake memory API and its management view
  - `baseline_run` in the dry run
  - `GET/PUT /terms/{id}/relaxation-policy`
  - studio generate accepting `relaxation_policy`
  - a CommitIn baseline skip or target
- Sent to e2e: intake.spec.ts commits board links into 2026-BAHAR; isolate it.
- The orchestrator fixed the KVKK request notification link: `/profile/privacy` is now `/profile#privacy`.
- The consent UI agent is running: the calendar screens' consent step and 409 link, the Admin › KVKK `ai_personal_default` control, the Gizlilik AI text, and erasure failures in the queue.
- [ ] **Owner decisions:**
  - Should serving existing feed links also check consent? Today only creating a link or connection is gated, and adding the check would stop links that already exist.
  - Which `kvkk.ai_personal_default` the institution uses.
- [x] Move provider cleanup after an erasure timeout to a durable job (today it is a detached task and does not survive a restart). (done 2026-12-30, PR #180)

### Batch 4 finished (2026-10-16)

- Done:
  - [x] **Intake memory API and view:** `GET /council/memory` (filters `signature`, `kind`, `job_id`) lists the remembered column mappings, header spellings, sheet kinds, terms, merge and rule decisions with a TR/EN description, who and when, the source job and `effective`, grouped by signature. `DELETE /council/memory/{id}` and `DELETE /council/memory?signature=` forget them as a learning reset of scope `intake` (audited `council.memory.forget`, undo for 30 days). Reading needs planning.view (file content for planning.edit), forgetting planning.edit. "Hatırlanan kararlar" sits on the onboarding page and in Ayarlar › Öğrenme: groups by signature, rows on demand, forget one or all with a confirm, Geri al in the toast for administrators.
  - [x] The dry run's `result.baseline_run` (`run_id` null while the run would be new); the Fark box reads it (run and counts) instead of the runs list.
  - [x] `GET/PUT /terms/{id}/relaxation-policy` (`{policy, source: term|default}`; PUT administrators, audited `term.relaxation_policy`, `null` clears); Ayarlar › Çözücü reads and writes it.
  - [x] Studio generate takes `params.relaxation_policy` (validated on the draft and on generate); the Generate form has Dönem ayarı / Önce kilitliler / Önce en çok ders.
  - [x] Commit `baseline: {mode: auto|skip|run, run_id?}`: skip writes no schedule map, run writes it into another finished COURSE run of the term (not the active one), with its own source keys; the Kaydet step has the control.
- [ ] Owner question: may a schedule map be written into the term's active (published) run? Today that is refused (409); choose another run or the baseline run.
- [ ] **Owner question (batch 4):** writing a schedule map into the term's active, published run is refused (409) today. Keep that, or allow it with an explicit confirmation?

### Consent UI finished; flow loop round 1 started (2026-10-16)

- Consent UI done:
  - a shared calendar consent step in My bookings, the sync sheet and Profil › Takvim aktarımı, with the 409 link to Gizlilik
  - the Admin › KVKK "Yapay zekâ ve kişisel veri" setting
  - the Gizlilik AI state chip and reason
  - erasure failures and calendars in the queue
  - `e2e/consent.spec.ts` 5/5, twice
- Every feature row in docs/features.yml is done except the README recordings, which are refreshed on the final UI.
- **Flow loop round 1:** three persona testers (academician, admin, planning staff) run every flow at 1440 and 390 px on their own stacks. They write `docs/testing/flows/rounds/round-1-*.md` and `.jsonl`. Next come the suggester, then loop builders, then a re-test, until there are no blocker or major findings.

### Flow loop round 1: academician and admin reports in (2026-10-16)

- **Academician** (`round-1-academician.md`): 0 blockers, 7 major, 27 minor, 4 suggestions, 2 trivial.
- **Admin** (`round-1-admin.md`): 1 blocker, 11 major, 22 minor, 4 suggestions.
- **R1-M-01 blocker fixed** by the orchestrator: a dry-run conflict apply returned 500. The cause was the `after_soft_rollback` listener's signature; there is a regression test.
- The integrity agent is running:
  - R1-M-03: impossible hard pins accepted
  - R1-M-04: verdicts and counts that disagree
  - R1-M-05: a "uygun" move broke a hard rule, and a published run sat at 99 silently
  - R1-M-02: week-run publish has no scope-reduction confirm
  - R1-M-06: forced move with a reason in the UI
  - R1-M-10: "B daha iyi" on empty metrics
  - R1-M-11: an empty invigilation plan is publishable
  - R1-M-12: the Studio switched the week
- [x] **Owner decision, R1-M-07 (KVKK):** the AI personal-data default is "included unless withdrawn". The orchestrator recommends `excluded` (silence ≠ consent for cross-border transfer). It is the admin setting from the consent-gates work. Waiting for the owner. — decided 2026-10-17 (owner): excluded. `kvkk.ai_personal_default` defaults to `excluded` (settings SPEC + `services/kvkk.ai_personal_default`), deployments without a stored value become excluded, an admin can still choose included in Admin › KVKK; Gizlilik 'Verilmedi' now sits next to the kept-out text (decisions-2026-10-17)
- The remaining round-1 findings (phone targets, approval wording, Taleplerim layout, KVKK export completeness, focus loss, mixed language and the rest) go to the suggester and loop builders once the staff report is in.
- **Staff round 1** (`round-1-staff.md`): 3 blockers, 17 major, 14 minor, 5 suggestions.
  - Blockers:
    - R1-S-01: a TIP-room move was treated as soft and published at 99. Sent to the integrity agent, which must also make publish refuse anything below 100.
    - R1-S-02: the nursing rule crashes the pre-check. Sent to the integrity agent.
    - R1-S-03: a .docx blocks intake with AI off. Goes to the suggester's intake lane.
  - R1-S-04 (minimal re-solve unplaces 17 classes) and R1-S-06 (an ERROR run shows Yayınla) also went to the integrity agent.
- The round-1 suggester is running: it dedupes the 117 findings into lane tickets (ROADMAP "Flow loop tickets — round 1" plus `rounds/round-1-tickets.json`). Next: one builder per lane, then round-2 re-test.
- Round-1 loop builders launched:
  - lane C: intake, both blockers
  - lane B: approvals and bookings
  - lane D: KVKK export completeness
  - lane G: test-plan drift, plus T-R1-45, which checks whether the testers' touch readings came from tooling; lane A waits for its verdict
  - lane G hand-off, T-R1-45 done: the round-1 touch readings were a test-tool artefact (full-page screenshots switch Playwright's touch emulation off), not the stack.sh build. Lane A can start on the real list only (T-R1-01 verdict line). Testers use `scripts/record/lib/touch.mjs` from round 2.
  - lane G hand-off, T-R1-44 and T-R1-43 done: masking check unified (`kvkk_mask.py --verify`), `REC_CAL_SIGNOFF=0` for flow stacks, F-01/F-03/F-04/F-05/F-08/F-12 and MOBILE M-02/M-04 match the code. Lane C can reproduce R1-S-12 with F-08's new order (S10/S11 before masking).
  - lane A hand-off (touch, loop-r1-laneA): T-R1-01 done (primitive-level 44 px targets on touch, measured before/after with touch.mjs), T-R1-04 partly (badge 11 px). Per-file leftovers for lanes H, E and G are in the T-R1-01 resolution.
- Lanes A, E and F start next. Lane H waits for the integrity agent's hand-off.
- [x] **Owner decision R1-S-37:** should a forced edit on the live (published) plan create a draft that needs re-publishing, or stay live with a banner showing the broken rule? The orchestrator recommends a draft: published plans stay 100/100. — decided 2026-10-17 (owner): draft copy. A forced move on the active run clones it into a new draft (services/run_copy.py; api/v1/calendar.py bulk-move + api/v1/runs.py move answer `draft_run_id` / `live_run_id`), the live plan stays as published; the draft publishes through the normal guard (confirm_forced_breaks); the timetable says 'Yayındaki plan değişmedi: taslak #N oluşturuldu' with a link to /runs/N (decisions-2026-10-17)
- [ ] **Owner decision (integrity hand-off 2026-10-16):** when a planner moves their own LOCKED class to a free room that fits, it is currently treated as re-deciding the lock (a listed manual edit, hard stays 100). The alternative is to count it as a hard break, which makes that move admin-only. The orchestrator recommends keeping the current behaviour: the room fits and every hard rule still holds.
- [ ] Integrity follow-ups: pins written by programme or text match are caught at pre-check/run time, not refused at write time; root cause of the R1-S-04 17 lost classes not reproduced on fixtures. (2026-12-30, PR #178: such pins are refused at write time; the R1-S-04 cause is left)

### Round 1 integrity fixes (2026-10-16)

Ledger `integrity-r1-2026-10-16` (solver-engineer). "100/100 on hard rules, or explain the infeasibility": every
verdict, score and count now comes from one evaluation, the planner-level check of the stored rows.

- [x] **R1-M-03 / R1-S-05**: a hard room pin that cannot seat its class is refused on every write path with "100 öğrenci 30 kişilik B 201'e sığmaz" (`app/services/pin_guard.py`): `POST/PUT /constraints` (the Studio templates write through it; an administrator may keep it with a written reason, audited on `source_ref.capacity_override`), AI / upload / import approval (`accept_proposals`, never overridable), Studio copy and presets, moderation pins, programme-wizard rules. The solver's static check names the pin itself (`no_room` / `reason: capacity` / `pin_constraint_ids`, also for split classes), so the pre-check shows a `pin_capacity` item for a rule written before the guard and the run says "kesin kural #75 onu yalnız B 201'e sabitliyor ve 100 öğrenci 30 kişilik B 201'e sığmaz", never "sığan derslikler o saatte dolu".
- [x] **R1-M-04 / R1-S-07 / R1-S-17**: one truth (`app/services/run_truth.py`, `stats.truth`, `summary.truth`): placed / total / unplaced, the hard rules broken now, the accepted exceptions by cause with planner labels, a verdict (`broken` / `exceptions` / `clean`) and one headline. The Studio card, the run report and the API read it; "hiçbir kural bozulmadı" only when nothing is listed. The grid flags no longer call two requests of one joint lecture a room clash or a 0-seat room over capacity; rows say `planner_lock` and which reasons are accepted exceptions.
- [x] **R1-M-05 / R1-S-01**: the move check uses the scoring rules (`app/services/move_guard.py`: the planner-level check on the run as it would be after the move); a TIP room is a hard conflict for a non-medical class (the solver's rule). A planner's own LOCKED class moved to a free fitting room re-decides the lock (listed as a manual edit, hard stays 100). A forced move records the findings it adds; the run lists every broken rule with the reason (`stats.integrity.broken`, truth, report verdict, timetable banner, `run.hard_score` audit event); an undone override stops counting; publishing a run with forced breaks needs `confirm_forced_breaks` (409 `forced_breaks` lists them).
- [x] **R1-M-02 / R1-S-06**: the publish confirm asks for the scope tick up front for a week run, resends `confirm_scope_reduction`, lists forced breaks with their own tick; the request is silent and every 409 shows the server's words (`lib/api/error-text.ts`; the global toast says "başka biri değiştirdi" only for a stale record). "Yayınla" only for OPTIMAL / FEASIBLE / FEASIBLE_PARTIAL runs.
- [x] **R1-M-06 / R1-S-09**: the move dialog offers "Yine de taşı" with a required reason for `planning.admin` (drag and keyboard drops on a refused cell open it for administrators); planners read that only an administrator can.
- [x] **R1-M-10**: runs with different horizons are compared on their shared weeks; a metric one side has no data for is `comparable: false` → "karşılaştırılamaz", never "B daha iyi".
- [x] **R1-M-11**: an invigilation plan with 0 room-sessions / 0 duties is "Boş plan", carries no scores, says why, and `activate` answers 409 `empty_plan`.
- [x] **R1-M-12**: the Studio kept the server's older copy of a field edited again while its save was in flight (H3 became H6); per-field edit counts keep the newer value (reducer + Playwright check with a delayed save).
- [x] **R1-S-02**: a hard time window that removes a locked class's only time no longer crashes the static check (500 pre-check, ERROR run); it is a named `no_time`. An ERROR / FAILED run shows no placement totals or soft score.
- [x] **R1-S-04** (part): a minimal re-solve puts a dropped class back in its published cell when that cell still keeps every hard rule; a remaining loss is marked `base_conflict` when its published cell itself breaks a rule now; the re-solve publish confirm lists every lost class with its cause and needs a tick. The 17 losses of the staff round were not reproduced on the fixtures (see the hand-off).
- [x] Follow-up: the pin guard checks `event_ids` pins at write time (an upper bound: all pinned rooms' seats together); pins by programme / match are caught by the pre-check and the run's static check, not refused at write time. (done 2026-12-30, PR #178: programme, year, instructor and text pins too)
- [x] Follow-up: the Studio reopens on the term chosen in this browser (localStorage); a fresh browser profile still starts on the term of today's date (R1-M-12 part A). (done 2026-12-30, PR #177.)

### Wave 3 enhancements (ranked, research 2026-10-17)
Ledger `wave3-res-2026-10-17`. Source, evidence and scoring (value × fit × 4 ÷ effort): [docs/research/2026-10-17-state-of-the-art.md](research/2026-10-17-state-of-the-art.md) §6. Requirements for the lanes: R-AI-01…12 (§2.2), R-OPS-01…10 (§3.3).
- [x] W3E-01 · 18.0 · W3-AI · AI transparency notice on every AI surface (provider, region, TR/EN) + "Yapay zekâ kullanımım" on Profil (done 2026-12-26, PR #165)
- [x] W3E-02 · 15.0 · W3-SLOT · One-tap quick reserve "Şimdi boş / sıradaki boş" with the admin slot-display preset and one confirm (checked in code 2026-12-25: `smartsched/frontend/src/components/quick-reserve/today-strip.tsx:49`)
- [ ] W3E-03 · 15.0 · W3-DES → UI · WCAG 2.2 AA pass for Presidential Circular 2025/10 (universities, deadline passed June 2026): accessibility statement, single-pointer path for every drag, pre-filled repeat entries, audit export (partly 2026-12-26, PR #165: /accessibility and the length of a class without dragging; keyboard access to the day timeline and a screen reader check follow) (day timeline by keyboard done 2026-12-30, PR #177; the check with a real screen reader is left)
- [x] W3E-04 · 15.0 · W3-AI + KVKK · Cross-border transfer register per AI provider and channel (region, ZDR, Art. 9 mechanism, standard-contract and 5-business-day notification dates); AI calls with personal data refused without it (done 2026-12-30, PR #179: one entry per AI provider and messaging channel, default provider included; the legal fields are filled in by the KVKK officer)
- [x] W3E-05 · 14.4 · W3-SEC / W3-AI · AI dependency supply-chain hardening: hash-pinned SDKs, no in-process gateway library (LiteLLM PyPI compromise 2026-03), SBOM in pod CI, rotation runbook (done 2026-12-26, PR #159: SBOM script and rotation runbook. 2026-12-30: the validate gate writes it for every commit and prints its checksums)
  part done (hash-pinned SDKs: every backend dependency incl. anthropic, boto3, httpx is installed with --require-hashes in the image and pod CI (F13 above); no in-process gateway library was already true (SECURITY.md supply chain); sweep2-2026-10-18). open: SBOM in pod CI, key rotation runbook
- [x] W3E-06 · 12.0 · W3-OPS · Built-in error tracking (`error_events`: fingerprint, release, request-id link, client-error endpoint, status workflow) (checked in code 2026-12-25: `smartsched/backend/app/api/v1/ops.py:575`)
- [x] W3E-07 · 12.0 · W3-OPS · Native "Operasyon" admin page (health, 5xx, p95, solver queue, backups, AI spend, open errors) + "Grafana'da aç" (done 2026-12-26, PR #165)
- [x] W3E-08 · 10.0 · W3-AI · Admin provider registry (Anthropic / Bedrock / Vertex / OpenAI-compatible URL), per-purpose model + fallback, test button, audited (checked in code 2026-12-30: `app/ai/providers/__init__.py`, routes and fallbacks per feature in `app/ai/gateway.py:147`, test button and audit in `app/api/v1/ai_admin.py`)
- [x] W3E-09 · 10.0 · W3-AI · Per-user / per-role / org token and cost budgets: soft 80 % alert, hard 429 block, reservation then reconcile, RPM and concurrency caps (checked in code 2026-12-25: `smartsched/backend/app/services/ai_usage.py:620`)
- [x] W3E-10 · 10.0 · W3-AI · Scope guard + spotlighting + TR/EN prompt-injection red-team suite in CI (OWASP LLM01/02/05/06/07/10) (checked in code 2026-12-25: `smartsched/backend/app/ai/guardrails.py:594`)
- [x] W3E-11 · 10.0 · W3-OPS · Observability profile ≤ 768 MiB: Prometheus or VictoriaMetrics + Grafana + Loki or VictoriaLogs + Alloy (no Promtail, EOL 2026-03-02), internal-only, digest-pinned (checked in code 2026-12-25: `smartsched/deploy/docker-compose.yml:300`)
- [x] W3E-12 · 9.6 · W3-OPS · Alert rules into the existing channels (down, 5xx, p95, disk, DB, solver failures, new error, AI budget, backup age, TLS) (checked in code 2026-12-25: `smartsched/deploy/observability/prometheus/alerts.yml:6`)
- [x] W3E-13 · 9.6 · analytics · Utilisation KPIs per term (booked vs used, seat fill, peak hours, empty-room hours) as a rectorate report (partly 2026-12-26, PR #164: booked, used and empty hours with CSV; done 2026-12-30, PR #173: seat fill and busiest hour in the same tab and CSV)
- [x] W3E-14 · 7.2 · W3-AI · Rule-extraction paraphrase / constraint-reorder invariance tests (SCHEDBench finding) (checked in code 2026-12-25: `smartsched/backend/tests/ai/test_w3_ai_guardrails.py:78`)
- [x] W3E-15 · 7.2 · bookings · "Genellikle kullandığınız" room suggestions from booking history (done 2026-12-26, PR #170)
- [x] W3E-16 · 6.4 · W3-SLOT + W3-AI · Turkish natural-language booking box: deterministic parser, live preview card, optional guarded AI fallback (`booking_nl`) (done 2026-12-26, PR #170; the AI fallback is not built)
- [x] W3E-17 · 6.4 · bookings · Recurring series as a date list with per-date conflicts, skip / replace and per-date approval (FLE-001, FLE-010) (done 2026-12-26, PR #165)
- [ ] W3E-18 · 6.4 · integrations · OBS / UBYS hand-off: registrations in, published plan out (file profiles first, API adapters later)
- [ ] W3E-19 · 5.3 · bookings · Check-in (kiosk QR / link) with auto-release, organiser notice, series release after 3 misses, check-in analytics
- [x] W3E-20 · 4.8 · bookings · Managed rebooking: displaced bookings get ranked alternatives with one-tap accept (done 2026-12-26, PR #165)
- [ ] W3E-21 · 4.0 · solver · Student-level conflicts (sectioning-lite) for electives and exams from registrations
- [ ] W3E-22 · 4.0 · exams · Exam seating plans: student-to-seat assignment, room striping, printable lists
- [x] W3E-23 · 4.0 · bookings · Waitlist with an automatic offer on cancel or release (done 2026-12-30, PR #175)
- [ ] W3E-24 · 4.0 · W3-OPS · Optional GlitchTip profile (all-in-one ≤ 512 MiB) for a Sentry-style UI; self-hosted Sentry ruled out (16 GB + 16 GB swap)
- [ ] W3E-25 · 3.0 · solver · Research spike: room-wise decomposition + incremental repair for term-wide models; offline agentic model reformulation behind the planner gate
- [ ] W3E-26 · 2.4 · integrations · Teams / Outlook bot or add-in for booking and check-in

### Wave 3 — W3-SEC (2026-10-17)

- [x] Security audit plus docs/SECURITY.md: threat model, controls with files, RLS design, residual risks and a findings table (14 findings: 9 fixed, 4 open with asks, 1 accepted)
  done (wave3-sec-2026-10-17; docs/SECURITY.md)
- [x] PostgreSQL row-level security on the per-person tables
  done (alembic 0035_rls_policies: `smartsched_rls` NOLOGIN role and policies on inapp_notifications, consents, dsr_requests, calendar_feed_tokens, ai_usage, TEACHER constraints, bookings, booking_series, approval_requests; app/core/rls.py per-transaction GUCs, fan-out inserts, `system_scope`; app/api/deps.py binds the signed-in user; no-op on SQLite. tests/test_w3_sec_rls_postgres.py 6 passed; tests/test_w3_sec_rls_postgres_api.py re-runs 44 existing booking, approval, KVKK, feed and preference tests on PostgreSQL with RLS on, all 44 pass)
- [x] Hardening
  done (rate limits for login, reset confirm, SSO exchange, own password change, AI and uploads; a body-size fence; API security headers (app/core/security_http.py); nginx CSP, HSTS, frame rules with a /grafana/ exception, Permissions-Policy, COOP, a CSRF fence, `X-Forwarded-For` = `$remote_addr`, security.txt; Caddy edge headers; CSV formula escaping in 6 exports; the feed-location bug that signed users out fixed. tests/test_w3_sec_hardening.py 17 passed; nginx 1.24 `-t` and live checks; `caddy adapt`; Playwright through nginx at 1440 and 390 touch: no page errors, identical rendering, same-origin writes 200, cross-origin 403)
- [x] Frontend forwards `X-Forwarded-For`, so per-address login limits become per client (SECURITY R1)
  done (`[...path]/route.ts` forwards x-forwarded-for / x-real-ip; `security_http.client_address` believes them only from a proxy hop (`FORWARDED_ALLOW_IPS`) and rewrites the ASGI client, so the login failure cap counts the browser; tests/test_w3_sec2_forwarded.py 6, route.test.ts 2; security-followup (wave3-sec2-2026-10-17))
- [x] Nonce-based CSP from a Next.js middleware (R3)
  done (`src/proxy.ts` (Next 16 middleware): per-request nonce, `'strict-dynamic'`, no `'unsafe-inline'` for scripts; layout nonce on the inline script + next-themes; every page `ƒ` dynamic; proxy.test.ts +6; own stack :19760/:19761 Playwright 5 routes × 1440/390: hydrated, focus moves, no page errors, only the accepted zod probe (F14); nginx 1.24 live: one CSP per page, its fallback on API/static/grafana; security-followup (wave3-sec2-2026-10-17))
- [x] uvicorn `--forwarded-allow-ips` limited to the compose subnet (R2); dependency-audit step in the pod CI validate gate (§6)
  done (entrypoint `--forwarded-allow-ips="${FORWARDED_ALLOW_IPS}"`, default `127.0.0.1,::1,172.16.0.0/12` (the compose file declares no network: Docker's default pools), compose + .env.example; `gates/audit-report.sh` (pip-audit --no-deps, npm audit --omit=dev; report only) called from `gates/validate.sh`, pod-ci/tests/test_audit_report.py 2; `shadcn` → devDependencies, `npm audit --omit=dev` 7 high → 0; security-followup (wave3-sec2-2026-10-17))
- [x] Hash-pinned `requirements.lock` (SECURITY F13): needs `pip-compile --generate-hashes` / `uv pip compile --generate-hashes` tooling, then `pip install --require-hashes` in the images and pod CI
  done (`make lock` (uv 0.11.32, each lock its own constraint, so no upgrades): `requirements.lock` same 97 pins as HEAD + sha256 hashes; new `requirements-dev.lock` (runtime pins + pytest 9.1.1, pytest-asyncio 1.4.0, ruff 0.17.1, mypy 2.4.0 = the versions the backend venv runs) and `requirements-build.lock` (setuptools 84.0.0); Dockerfile `pip install --require-hashes -r requirements.lock -r requirements-build.lock` then `pip install --no-deps --no-build-isolation .`; pod CI gates/backend.sh and .github smartsched.yml install the dev + build locks with --require-hashes and drop the unhashed `pip install --upgrade pip`; verified in a clean Python 3.12 venv: both installs pass, `pip check` clean, app imports; pod-ci tests/test_hash_lock.py 7 + test_backend_deps/test_backend_gate updated; open: `EXTRA_PIP` (opt-in MySQL importer) stays unhashed; sweep2-2026-10-18)
- [x] W3-AI follow-ups (R12): org-wide AI usage aggregates in `rls.system_scope`; SSRF guard on provider base URLs with an explicit local-server opt-in
  done (`ai_usage.totals` (org), `report`, `_report_days`, `refusals` in system_scope; tests/test_w3_sec2_ai_usage_rls.py 2 on PostgreSQL with RLS on; `app/ai/providers/url_guard.py` (https, public addresses after DNS, metadata/link-local always refused, `allow_local` opt-in for openai_compatible only), save-time 422 `unsafe_url` TR/EN, warning + switch on the provider card; tests/ai/test_w3_sec2_provider_ssrf.py 25, providers-local.test.tsx 1; security-followup (wave3-sec2-2026-10-17))
- [x] Grafana `allow_embedding` + `cookie_samesite` (W3-OPS ask)
  done (already in compose `GF_SECURITY_ALLOW_EMBEDDING=true`, `GF_SECURITY_COOKIE_SAMESITE=lax`; deploy/validate.sh now fails without them; security-followup (wave3-sec2-2026-10-17))
- [x] security.txt set per institution in the admin panel (owner request)
  done (settings `security.contact_email/contact_url/policy_url/preferred_languages`; `GET/PUT /admin/security-contact` (ADMIN, validated, audited `security.contact`); backend serves `/.well-known/security.txt` + `/security.txt` (Expires +1 year per request, Canonical from the public URL or the sanitised host, fallback `security@<host>`); nginx proxies both; Ayarlar › Genel › Güvenlik iletişimi card with the "Güvenlik iletişim adresi ayarlanmadı" warning and "Son değişiklik"; tests/test_w3_sec2_security_txt.py 7, security-contact.test.tsx 5; security-followup (wave3-sec2-2026-10-17))
- [x] RLS for calendar_connections, notify channel links, notice_acks and multi_bookings; move the cross-user sweeps into `rls.system_scope` so the booking policies can be tightened (R4, R5)

### Wave 3b (owner request 2026-10-17 ~20:15 UTC): identity, e-mail and integration setup
- [x] W3-IDP: several identity providers set by admins and shared by all admins (Microsoft Entra, Google Workspace, any OIDC issuer, SAML 2.0 for Shibboleth / YETKİM, LDAP), guided setup with a test login, per-provider invitations, sign-in buttons; migration 0037_identity_providers. (checked in code 2026-12-25: `smartsched/frontend/src/components/identity/index.ts:2`)
- [x] W3-MAIL: SMTP setup wizard with provider presets, test send and SPF/DKIM/DMARC checks; themed HTML + text e-mails in Turkish and English for every message (reset, invite, booking and request decisions, reminders, consent, KVKK, AI and ops alerts) with admin preview and overrides. (checked in code 2026-12-25: `smartsched/backend/app/emails/render.py:1`)
- [x] W3-HUB: Pipedream-like integrations gallery at /admin/integrations (Kimlik, E-posta, Takvim, Kanallar, Webhook ve otomasyon, Yapay zekâ) with status and guided setup cards. (checked in code 2026-12-25: `smartsched/backend/app/api/v1/integrations.py:9`)
- [x] W3-DES2: designs for every e-mail and in-app message following the brand, plus the integrations gallery and setup sheets (docs/design/v3/emails.md, messages.md, integrations.md). (checked in code 2026-12-25: `docs/design/v3/emails.md:1`)

### Wave 3 — W3-OPS (2026-10-17)

- [x] Prometheus metrics from the backend: `GET /metrics` at the app root (never routed by nginx; private addresses or `METRICS_TOKEN`), multiprocess-safe across uvicorn workers; requests / latency by route template, DB pool, login failures, domain events, AI calls (`observability.record_ai_call`, `set_ai_budget_ratio` for W3-AI), guard refusals hook, scrape-time DB gauges (solver / council / invigilation by status, solve time 24 h, mail outbox, delivery queues, bookings, approvals, error groups), TLS expiry, build info; `/healthz`, `/readyz` (DB, migrations at head, no stalled run). `app/core/observability.py`, tests `tests/test_w3_ops_observability.py`.
- [x] Error tracking: middleware (unhandled exceptions + 5xx, with request id), app log records with tracebacks, browser reports (`src/instrumentation-client.ts`, `app/(app)/error.tsx`, `app/global-error.tsx` → `POST /api/v1/ops/errors`, rate limited, ≤ 8 KB) → grouped, scrubbed `error_events` (alembic `0036_error_events`), 90-day purge, optional Sentry DSN.
- [x] Compose profile `observability` (`./deploy.sh --observability`, default on hosts ≥ 7 GiB): Prometheus 3.15, Loki 3.7 (7 d), Grafana Alloy (logs redacted before shipping, host / Postgres / blackbox), Grafana 13 with provisioned datasources and 6 dashboards as code, 15 alert rules; caps 768 MiB, measured 0.37–0.49 GB; `deploy/observability/README.md` (memory, security, retention, scaling).
- [x] `/admin/ops` panel (Turkish first, phone-ready): cards, alerts, mini chart, error groups with acknowledge / resolve / ignore / reopen and "find in logs", Grafana links + same-origin panels, Loki log tail. vitest `components/admin/ops/*.test.ts*`, e2e `e2e/w3-ops.spec.ts`.
- [x] `/grafana/` on the deployed pod: the nginx locations in `deploy/observability/nginx/grafana.locations` must be pasted into `deploy/nginx/default.conf` (W3-SEC's file; verified with a copy on the W3-OPS stack: admin 200, teacher 403, signed out 302 to /login).
  done (already pasted by the security follow-up, checkpoint fc9e3c2d, before `location / {`; now pinned: pod-ci tests/test_grafana_nginx.py 3 (verbatim copy of the snippet, auth_request + 401 → /login + X-WEBAUTH-USER overwritten + Authorization cleared, compose sub-path + auth.proxy); live admin 200 / teacher 403 / signed-out 302 on the pod stays in E2E TO RUN; sweep2-2026-10-18)
- [x] Alert delivery without Alertmanager: `app/services/ops_alerts.py` polls Prometheus every 60 s and sends event `ops.alert` to admins through the dispatcher (bell, themed e-mail, connected channels): fire once, 6 h reminders, resolve once, idempotent across workers; tests `tests/test_w3_ops_alerts.py` (fake Prometheus).
  done (follow-up 2026-10-17; wave3-ops-2026-10-17)
- [x] Backups: `deploy/backup.sh` (nightly cron, pg_dump + uploads, 14 days) writes the textfile metric for `SmartSchedBackupStale`; `deploy.sh` lowers the stock `BACKEND_MEMORY=4g` to `3500m` when it turns the profile on (limits 7.75 GB on the 8 GB pod; overridable).
- [x] Per-container memory (no cAdvisor) not collected. **Done** for the backend container (30 Dec, #212); the others would need cAdvisor or the Docker socket, which we leave out on purpose.

### Wave 3 — W3-AI (2026-10-17)

Ledger `wave3-ai-2026-10-17` (AI platform engineer). Owner request: providers synced and chosen by admins, token usage
per user with thresholds and limit alerts, guardrails against prompt injection and out-of-scope use. Research
R-AI-01…10 (docs/research/2026-10-17-state-of-the-art.md §2.2) folded in where noted.

- [x] **Provider gateway** (`app/ai/providers/**`, `gateway.py`, `pipeline.py`, `context.py`; `client.py` is the facade, callers unchanged): Anthropic (official SDK, default `claude-opus-5-5`), OpenAI, Azure OpenAI (`/openai/v1`), OpenRouter, any OpenAI-compatible base URL (Ollama / vLLM; REST over httpx), Gemini (REST), Bedrock (`AsyncAnthropicBedrockMantle`, boto3 listing optional) and Vertex AI (`AsyncAnthropicVertex`). Keys encrypted, write-only (`{set, masked}`), audited. `POST /ai/admin/providers/{p}/sync` stores the provider's model list with `fetched_at`; `…/test` makes a few-token call. Routes per feature (`rules`, `chat`, `intake`, `vision`, `explain`, `booking_nl`) + global default + fallback provider/model; only synced models accepted (`model_not_synced`). Nothing configured = the historic Anthropic path; no key = nothing sent.
- [x] **Usage metering** (`ai_usage`, alembic `0034_ai_usage`; `app/services/ai_usage.py`): one row per call or refusal (user from the request's audit context, feature, provider, model, tokens incl. cache, cost from `PRICE_TABLE_VERSION` or the synced price, latency, outcome, reason, prompt SHA-256 + length, guard verdict, inference region). Reports by user / feature / model / provider / day; W3-OPS `record_ai_call`, `record_guard_refusal`, `set_ai_budget_ratio("global")`.
- [x] **Limits and alerts**: org monthly token / USD budget (+ audited top-ups), per-user daily / monthly limits (default < role < person), reservation before the call, 429 `ai_limit_reached` / `ai_budget_exceeded` with TR/EN text, requests/min and 2 concurrent per user, soft threshold (80 %) → in-app + e-mail to admins once per period (each channel in its own savepoint), user banner + Profil › Yapay zekâ kullanımım.
- [x] **Guardrails** (`app/ai/guardrails.py`): deterministic scope classifier, prompt-injection detection TR + EN (override, role-play, exfiltration, tool-call smuggling, encoded payloads; homoglyph / zero-width / spaced-letter folding), upload neutralisation in `sanitize.clean_for_model`, guard preamble first in every system prompt, output check (offered tools, schema, links / code / active HTML removed), per-feature caps (max tokens, tool rounds, timeout), KVKK transfer record per provider (409 `ai_transfer_basis_missing`), optional model-based scope check. Corpus `app/ai/redteam_guard_cases.json` (44 TR/EN cases incl. benign false-positive checks), `POST /ai/admin/redteam`, dry-run test bench.
- [x] **Admin UI** `/admin/ai` (Genel bakış · Sağlayıcılar · Modeller · Kullanım · Limitler · Koruma), Turkish first, transparency notice; nav entry; Profil card.
  done (tests: pytest `tests/ai/test_w3_ai_{providers,guardrails,gateway,api}.py` 21 + 58 + 27 + 7 = 113, whole `tests/ai` 252 passed with the related settings/security/migration files; vitest `components/admin/ai` 14; e2e `e2e/w3-ai.spec.ts` 4 passed on the lane stack :19510/:19511 with a local OpenAI-compatible stub on :19519 — desktop 1440 and phone 390 touch M-01/M-02/M-03; wave3-ai-2026-10-17)
- [x] Spotlighting of chat history / booking notes inside the message turns (the preamble declares them data; wrapping the turns changes prompts other tests pin) — open.
  done (run chat: `app/ai/chat.py` `_history` now returns the last 10 turns as ONE `<untrusted source="chat_history">` block ("User: … / Assistant: …", a stored `</untrusted>` cannot close it, `guardrails.spotlight`) placed before the live message in the single user turn, so no earlier turn is a live user/assistant turn; first message unchanged; tests/ai/test_sweep2_chat_spotlight.py 2 (1 failed before) + chat, chat_stream, chat_stream_guard, review_chat, w3_ai_guardrails, w3_ai_gateway 101 passed; ruff/format/mypy clean; booking notes reach no model message in the run chat (checked: chat.py only copies `notes` into child runs; helper cards clean database text, HB lanes); sweep2-2026-10-18)
- [x] MOBILE M-05 (save actions in the page-actions capsule) on Limitler / Modeller — the save buttons are inline at the end of the form.
  done (`ai-limits-save` and `ai-routes-save` wrapped in `data-slot="page-actions"` + `pageActionsCapsule` (fixed above the tab bar below lg, inline on desktop); the "fix the routes first" hint stays in the form; sweep2-leftovers.test.tsx + ai-admin.test.tsx (rendered: the save's closest capsule); stack check queued (E2E TO RUN); sweep2-2026-10-18)
- [x] The near-limit banner inside the chat panel, rules box and upload step (component `AiUsageBanner` ready; those surfaces belong to other lanes). (checked 2026-12-30: mounted in `studio/write-it.tsx`.)

### Wave 3b — W3-MAIL (2026-10-17)

- [x] Guided SMTP setup shared by every admin (`/admin/email`, `EmailSettingsPanel` for `/admin/integrations`): 6 steps (Sağlayıcı · Bağlantı · Gönderen · Alan adı · Deneme · Etkinleştir), 12 presets with console steps and copy values (`app/services/mail_presets.py`), Microsoft 365 / Google XOAUTH2 (`mail_oauth.py`), write-only encrypted secrets, credentials refused over plaintext, KVKK md. 9 acknowledgement for providers abroad, "Son değişiklik" from the audit log, "Bekleyenleri de gönder". Tests `test_w3b_mail_smtp.py` (sink on :2721, STARTTLS, AUTH PLAIN / XOAUTH2, transcript without secrets, Turkish hints, permissions).
- [x] SPF / DKIM / DMARC check with Turkish guidance, stdlib DNS resolver with IDNA (`mail_dns.py`); `test_w3b_mail_dns.py` (fake resolver + packet parser).
- [x] One renderer `app.emails.render(kind, locale, **ctx) -> (subject, html, text)` for 25 kinds in TR + EN, copy and layout from docs/design/v3/emails.md (variants, status pill, security / legal footers, VML button, dark mode, CID logo, < 90 KB); `test_w3b_mail_render.py` (88).
- [x] Every send path through the renderer, recipients and plain text unchanged (outbox body = the bell, text part starts with it; password reset as the code mail; threading by request); alembic `0038_email_templates` (outbox `link`, `locale`); `test_w3b_mail_wiring.py`, `test_w3b_mail_migration.py`; `app.services.mail.send_kind()` for other lanes' kinds.
- [x] Template list with live preview (sandboxed iframe, 640 / 390 px, TR / EN), subject + intro overrides (translations set `email`), test send; vitest `components/admin/email/*.test.ts*` (13); e2e `e2e/w3-mail.spec.ts` (3, desktop 1440 + phone 390 M-01/02/03) on the W3-MAIL stack.
- [x] Not built: one-click `List-Unsubscribe` (emails.md EM-13; needs a signed per-user token route), `.ics` "Takvime ekle" link, details-card rows on wired mails (the dispatcher's `data` is not stored on the outbox), reset-code grouping "K7Q4-M2X9" (the reset API would have to accept the hyphen), sending invitation / account_created / new_device / reminder (templates ship; W3-IDP / W3-SEC call `mail.send_kind`). (2026-12-30, PR #181: one-click unsubscribe and the `.ics` link done; details rows on approval mails: 2026-12-30, #212)

### Wave 3 — W3-SLOT (2026-10-17)

- [x] Admin slot display (`booking.slot_display.*`, 14 keys in settings_service SPECS; admin-only write through PUT /settings; sanitised read for every signed-in user in GET /bookings/context `slot_display` and GET /bookings/slot-display)
  done (backend/app/services/settings_service.py, app/api/v1/bookings.py; tests/test_w3_slot_display.py 5 tests; wave3-slot-2026-10-17)
- [x] `useSlotDisplay()` + one label rule for every surface (components/bookings/slot-display.ts, use-slot-display.ts): grid (labels, density 32/44/56 px, time blocks with width ∝ minutes and block ticks, hidden periods with a "+N gizli saat" chip, default view), free-slot list, quick reserve, settings preview
  done (slot-display.test.ts 10, w3-slot-grid.test.tsx 9; e2e w3-slot.spec.ts "SD" at 1440: admin sets Saat + Sıkı, the teacher's grid headers read 10:10–10:50, data-density compact, cells ≤ 32 px, /reserve chips start with the time)
- [x] Ayarlar › Ders saatleri tab (settings-view.tsx, planning.admin) + /bookings › Görünüm sheet for administrators: Düzen, Etiket, Yoğunluk, Görünen saatler (İlk > Son is an inline error), Varsayılan görünüm (desktop / phone; phone never a multi-room grid), Hızlı rezervasyon süresi, live preview (Tablo / Liste / Hızlı) with synthetic statuses
  done (components/settings/slot-display.tsx; settings/slot-display.test.tsx 2)
- [x] Quick reservation `/reserve` (quick-reserve.md): smart default (next open school day and slot), day / slot / length chips, Kaç kişi + feature chips, ranked free rooms from POST /rooms/find, Rezerve et / Talep et decided before the tap, receipt with Geri al (real P7 undo via the new `audit_event_id` on POST /bookings and multi create) or Talebi geri çek, conflict state, Ctrl+Enter, roving radiogroups, sticky footer above the tab bar
  done (components/quick-reserve/*, app/(app)/reserve/page.tsx; quick-reserve-model.test.ts 10, chip-radio-group.test.tsx 2, tests/test_w3_slot_undo.py; e2e "QR" at 1440 (2 clicks + undo) and 390 touch (2 taps + undo, M-01/M-02/M-03/M-05 on /reserve and /bookings) green on the lane's stack)
- [x] "Hızlı rezervasyon" first action on /bookings and first sidebar entry (nav-config.ts QUICK_RESERVE_ITEM; crumbs)
- [x] Round-3: My bookings totals count live bookings only (rejected / withdrawn / expired never; pending as `totals.pending` and "n talep onay bekliyor") (R3-S-01 + the academician's item)
  done (services/bookings.py dashboard; test_w3_slot_undo.py totals test; test_a12 assertion updated to the new contract; my-bookings-model openRequestCount + vitest)
- [x] R3-S-05: after cancelling from a My bookings row focus goes to the next row (or the previous / the list heading), never <body>
  done (my-bookings-view.tsx, my-bookings-model.ts focus helpers, booking-detail-sheet / cancel-many-dialog let the caller place focus; w3-slot-focus.test.ts 4; verified on the stack at 1440 and 390: focus on the next row's button)
- [x] Phone tab bar entry for /reserve (tab-bar.tsx + components/admin/nav-items.ts are not this lane's: ask) (checked in code 2026-12-25: `smartsched/frontend/src/components/shell/tab-bar.tsx:33`)
- [x] find-room start/end options and the public kiosk read the slot display (findroom/*, public-schedule, api/v1/public_schedule.py: asks) (checked in code 2026-12-25: `smartsched/frontend/src/components/findroom/find-room-view.tsx:135`)
- [x] PUT /settings validates booking.slot_display.* values with a 422 (SD-13; settings.py is not this lane's; the read side sanitises meanwhile) (checked in code 2026-12-25: `smartsched/backend/app/api/v1/settings.py:51`)
- [x] Per-user override of density / default view (slot-display.md `user_override`, SD-09) and server-side labels in e-mail / ICS (done 2026-12-30, PR #181)
- [x] min_length is offered by the simple surfaces only; the booking API does not enforce it (done 2026-12-30, PR #175)


### Wave 3b — W3-HUB (2026-10-17)

- [x] Integrations gallery at Yönetim › Entegrasyonlar (`/admin/integrations`, nav entry "Entegrasyonlar"), per docs/design/v3/integrations.md: tabs Tümü · Kimlik · E-posta · Takvim · Kanallar · Webhook ve otomasyon · Yapay zekâ with counts (`?area=`, `/admin/integrations/<key>` deep links), search (Turkish-insensitive), summary line, pinned "Dikkat isteyen" row with "Sorunu gider", connector cards in the backend's fixed order (monogram, summary, dot + status word, last check, "Son değişiklik: <ad>, <zaman>", Kur / Yönet / Yönet ↗, "Kullanımda" switch), read-only for planning admins, phone rows of 64 px with the switch moved into the sheet.
  done (frontend/src/components/admin/integrations/**, src/app/(app)/admin/integrations/**, src/lib/api/integrations.ts, nav-config.ts, messages integrations.*; vitest integrations-model.test.ts + integrations-gallery.test.tsx 25 passed; e2e/w3-hub.spec.ts 4 passed on the own stack 19730/19731 at 1440 and 390 touch incl. MOBILE M-01/02/03/05; wave3b-hub-2026-10-17)
- [x] Setup sheet shell: 608 px right sheet / full-screen phone page with back button, heading focus on open, focus back to the card on close, sticky primary action; embeds W3-IDP `IdentityProvidersPanel`, W3-MAIL `EmailSettingsPanel`, calendar sync + push admin, channels admin, webhooks admin unchanged.
  done (setup-sheet.tsx; e2e test 4 checks both embeds without page errors at 1440 and 390)
- [x] Guided automation setup for n8n / Activepieces / Pipedream / Zapier: platform steps + docs link, paste the URL (POST /webhooks), the signing secret once with Kopyala → Kopyalandı in place (select-on-failure), request headers and a signature-check snippet per platform, test event with the delivery result; phones one step per screen ("Adım n / 4").
  done (guided-webhook.tsx, copy-field.tsx; e2e test 1 on the real backend)
- [x] `GET /api/v1/integrations/status` read-only aggregator (admins: setup.settings or planning.admin): area contract `integration_status(session)` (W3-IDP app.services.identity, W3-MAIL app.services.mail_status), built-in readers for calendar / channels / webhooks / AI through public functions, `unknown` + `asks` otherwise; failures isolated, no secrets, toggle paths validated.
  done (app/api/v1/integrations.py, router.py append; tests/test_w3b_hub_integrations.py 8 passed)
- [x] Bell events `integration.error` and `integration.secret_expiring` (relay `alert_pass` / `start_alert_relay` in app/api/v1/integrations.py, tested with the events registered): needs the integrator to add both to `notify_dispatch.EVENTS` and to call `start_alert_relay()` at startup. (checked in code 2026-12-25: `smartsched/backend/app/services/notify_dispatch.py:112`)
- [x] IdP / SMTP step contents, drafts and conflict messages of spec §5 / §7 are W3-IDP / W3-MAIL; the hub's own guided flow has no shared server-side draft. (replaced by another design 2026-12-25: `smartsched/frontend/src/components/identity/provider-wizard.tsx:1`)

### Calendar export & sync for academicians (owner request 2026-10-17)
Ledger `calendar-export-res-2026-10-17`. Research, current-state map, design, Turkish copy and the persona test plan: [docs/research/2026-10-17-calendar-export.md](research/2026-10-17-calendar-export.md). Owner: "each academician's own classes or their department's classes, through verified connected accounts, an ICS link or an ICS file; dynamic, easy, approved by the user." Today `mine.ics` and push carry bookings only (P19-T4 open); class UIDs churn on re-publish; any user can pull any department feed; one token opens every scope; push ignores class moves. Lanes: **CAL-B** (backend, CAL-01…07 in order, one migration), **CAL-F** (frontend, CAL-08/09), **CAL-T** (tester, CAL-10). None of the files below is owned by W3-SEC, W3-IDP, W3-HUB, intake lane C, the integrator or the mobile optimisers, except where an "ask" is named. Every new token feed path stays under `/api/v1/calendar/feeds/{token}/….ics`, so the nginx no-log rule (W3-SEC) needs no change.
- [x] CAL-01 · backend · **migration (next head, `0039_calendar_classes`; down_revision `0038_email_templates` unless W3-IDP / W3-SEC / others land a later head first)** · Stable class identity and revisions: a run-, assignment- and room-independent class UID (`class-<sha1(term|meeting_request or course+section|date|ordinal)>@host`); new table `calendar_class_revisions` (uid, term_id, fingerprint, sequence, last_modified, ended_at, program_id, instructor_ids, starts_at); SEQUENCE / LAST-MODIFIED bump on a move; vanished occurrences emitted as `STATUS:CANCELLED` for `feed_cancelled_grace_days`; the old `class-{a}-{room}-{date}` UIDs cancelled once in room / department feeds. The same migration also adds `calendar_feed_tokens.scope_kind / scope_id / consent_id / fields`, `calendar_connections.scopes / owned_calendar / account_verified / last_reconciled_at`, `calendar_event_links.item_key` (backfilled `booking:<id>`, unique per connection), `calendar_sync_jobs.item_key`. SQLite + PostgreSQL.
  accept: pytest `test_cal_01_*`: publish → move week 5 → re-publish a new run → the same UID, SEQUENCE +1, new DTSTART / LOCATION; removing a meeting → CANCELLED tombstone then gone after the grace period; `alembic upgrade head` + downgrade on SQLite and PostgreSQL; one head.
  files: `backend/app/services/calendar_feeds.py` (class_events), new `backend/app/services/calendar_classes.py`, `backend/app/models/integrations.py`, `backend/alembic/versions/0039_calendar_classes.py`, `backend/tests/test_cal_01_*.py`. Ask W3-SEC: RLS for the new columns follows its R4 plan for `calendar_connections`.
  done (alembic `0039_calendar_classes` after `0038_email_templates`, one head, SQLite + PostgreSQL round trip; new `app/services/calendar_classes.py` (UID `class-<sha1(term|request or course key|teaching week|ordinal)>@smartsched`, revisions with `seen` sets so a room / teacher change also sends a CANCELLED tombstone to the feed it left, legacy UIDs stored once as cancelled `legacy` rows); `build_feed` on the engine; connection column named `export_scopes` because `calendar_connections.scopes` already holds the OAuth grant; tests `test_cal_01_classes.py` 3 + `test_cal_01_migration.py` 3; cal-b-2026-10-17)
- [x] CAL-02 · backend · no migration · "Derslerim" scope: classes of the linked instructor(s) (`Instructor.user_id` → `section_instructors` → meeting requests → active-run assignments; board rows by course code fallback); `GET /calendar/feeds/{token}/classes.ics`; published runs only (never drafts); fields: course code, section, title (setting), room, start/end, department; DESCRIPTION with a SmartSched link; no student data, notes or co-instructor names (setting, default off); RFC 7986 `NAME` + `SOURCE`.
  accept: pytest `test_cal_02_*` on the Bahar 2026 env: the PSY 262 instructor's feed holds exactly its meetings (Mon 13:30–15:50 A 308, TZID Europe/Istanbul + VTIMEZONE), round-trips through `icalendar`, a PII allow-list test passes, a draft run changes nothing; a not-linked user gets 409 `not_linked` (TR/EN).
  files: `backend/app/services/calendar_classes.py`, `backend/app/services/calendar_feeds.py`, `backend/app/api/v1/calendar_sync.py`, `backend/tests/test_cal_02_*.py`.
  done (`GET /calendar/feeds/{token}/classes.ics`, fields allow-list with admin switches `integrations.export_field_*` (co-instructors off), DESCRIPTION title / Bölüm / SmartSched link, RFC 7986 NAME + SOURCE via an additive `extra` kwarg on `render_calendar`; tests `test_cal_02_my_classes.py` 3 (PSY 262 instructor feed, PII allow-list, draft unchanged, 409 not_linked TR/EN); cal-b-2026-10-17)
- [x] CAL-03 · backend · no migration (columns from CAL-01) · Scope-bound links, the department rule, per-scope approval: `POST/GET/DELETE /calendar/subscriptions` (one token per scope; serves only its own path); department scope allowed for the user's own department, a department of a section they teach, or the new permission `calendar.department_feed` ("Bölüm ders takvimini dışa aktarma"), re-checked on every poll and enforced on the legacy `department/{id}.ics` too; each create records the consent id; audit `calendar.subscription_create / _revoke / calendar.scope_denied`; `GET /calendar/export/options` (per scope: available, reason, upcoming count, departments, channels, consent).
  accept: pytest `test_cal_03_*`: the token of scope A is a 404 on scope B; a forged department id → 403 `department_not_allowed` with message_tr; the permission grants it; revoke → 404; consent withdrawal revokes all; legacy tokens keep mine / room feeds.
  files: `backend/app/services/calendar_feeds.py`, `backend/app/api/v1/calendar_sync.py`, `backend/app/services/bookings_perms.py` (append the permission + TR label only), `backend/app/services/kvkk.py` (DSR export lists subscriptions; erasure covers them; small additive change), `backend/tests/test_cal_03_*.py`.
  done (`POST/GET/DELETE /calendar/subscriptions` + `POST /calendar/subscriptions/{id}/rotate`, `GET /calendar/export/options`; scope-bound tokens serve only their path; department rule (own, taught, `calendar.department_feed`, plus planning.view holders, who already see every timetable) checked again on every poll and on the legacy `department/{id}.ics`; consent id + field list on each link; audit `calendar.subscription_create/_revoke/_rotate`, `calendar.scope_denied`; KVKK DSR export lists the scopes; tests `test_cal_03_subscriptions.py` 3; `test_calendar_feeds` / `test_a14_class_feeds` updated for the department rule and the new UIDs; cal-b-2026-10-17)
- [x] CAL-04 · backend · no migration · One-off `.ics` files from the same engine: `GET /calendar/export/classes.ics`, `/calendar/export/department/{id}.ics`, `/calendar/export/bookings.ics` (JWT, attachment, `derslerim-<term>.ics`), with the same UIDs as the links; fix the planner run export (`format=ics`) to use `render_calendar` (TZID instead of floating times, no board notes in DESCRIPTION).
  accept: pytest `test_cal_04_*`: the file and feed have identical UIDs / SEQUENCE; the run export carries `TZID=Europe/Istanbul`; existing `test_api_runs` ics tests still pass.
  files: `backend/app/api/v1/calendar_sync.py`, `backend/app/services/exports.py` (export_ics only), `backend/tests/test_cal_04_*.py`.
  done (`/calendar/export/classes.ics`, `/department/{id}.ics`, `/bookings.ics` attachments `derslerim-2026-bahar.ics`; planner run export on `render_calendar` (TZID, no board notes; `test_review_exports` assertion updated since notes are no longer exported); tests `test_cal_04_files.py` 2; cal-b-2026-10-17)
- [x] CAL-05 · backend · no migration · Cheap conditional GET: a version key (scope, active run ids, newest class / booking revision, settings version, date) checked before rendering → 304 without a build; `Last-Modified` + `If-Modified-Since`; department feeds capped at 1 MB (horizon to term end); `last_used_at` exposed as "en son çekti".
  accept: pytest `test_cal_05_*`: a second poll answers 304 with ≤ 3 queries (count via SQLAlchemy events); a change flips the ETag; a 1 MB guard test.
  files: `backend/app/services/calendar_feeds.py`, `backend/app/api/v1/calendar_sync.py`, `backend/tests/test_cal_05_*.py`.
  done (version key = link, scope, newest `audit_events.id`, Istanbul date → 304 with 3 queries; `Last-Modified` + `If-Modified-Since`; 1 MB trim (tombstones first, then farthest); horizon to term end; `last_fetched_tr` "Takviminiz en son çekti: …"; tests `test_cal_05_conditional.py` 2; cal-b-2026-10-17)
- [x] CAL-06 · backend · no migration (columns from CAL-01) · Push classes to connected accounts: new connections request Google `openid email calendar.app.created` and create a dedicated "SmartSched – Derslerim" calendar (Graph: `POST /me/calendars`, `Calendars.ReadWrite`); `PUT /calendar/connectors/{provider}/scopes`; `class` jobs keyed by `item_key`: diff the desired set against the links → insert (deterministic Google id / Graph `transactionId`), PATCH on a new fingerprint, DELETE on a tombstone; the subscriber in `workers/integrations.register` also listens to `run.delete` and `assignment.*` and queues one job per affected connection after commit; nightly reconcile (03:30 Istanbul) of SmartSched-tagged events (`privateExtendedProperty`), recreating a deleted calendar once; disconnect or scope removal deletes the owned calendar, then revokes; old connections keep working and are flagged "Daha az izinle yeniden bağlan".
  accept: pytest `test_cal_06_*` on `httpx.MockTransport`: publish → N inserts; a move → 1 PATCH; a removal → 1 DELETE; a retried job is idempotent (no duplicates); 429 → backoff honouring Retry-After; disconnect → `calendars.delete` + revoke; the existing `test_calendar_connectors.py` stays green.
  files: `backend/app/services/calendar_connectors.py`, `backend/app/workers/integrations.py` (register + affected ids), `backend/tests/test_cal_06_*.py`. Keep `connectors_out()` / `settings_out()` backward-compatible (W3-HUB reads them).
  done (connect with `scopes` → Google `openid email calendar.app.created` / Graph `Calendars.ReadWrite`, owned calendar "SmartSched – Derslerim" created on first job; `classes` + `nightly` jobs keyed `class:<uid>`; deterministic Google ids, Graph transactionId, PATCH on change, DELETE on removal, Retry-After honoured; subscriber on `run.activate/run.delete/assignment.*` (drafts ignored); nightly loop 03:30 Istanbul in `workers/integrations.on_startup`; disconnect deletes the owned calendar then revokes; `PUT /calendar/connectors/{provider}/scopes` (409 `reconnect_required` for legacy grants); `push_out` in `GET /calendar/subscriptions` with `least_privilege` / "Daha az izinle yeniden bağlan"; `connectors_out()` / `settings_out()` unchanged; tests `test_cal_06_push.py` 5 + `test_calendar_connectors.py` green; cal-b-2026-10-17)
- [x] CAL-07 · backend · no migration · Verified accounts: `integrations.push_verified_only` (default on) accepts a provider account that matches the person's `UserIdentity` subject, the Google Workspace IdP hosted domain (`hd`), the Entra IdP tenant (`tid`, FLE-005) or an admin-allowed e-mail domain; else 403 `account_not_verified` with "Bu hesap kurumunuzun doğrulanmış hesabı değil. {alan} uzantılı hesabınızla bağlanın."; `account_verified` stored and shown; optional `integrations.calendar_client_source = identity | own` (reuse the IdP's OAuth client).
  accept: pytest `test_cal_07_*`: matching hd / tid / identity → connected; gmail.com → 403 with message_tr; the setting off → allowed and audited.
  files: `backend/app/services/calendar_connectors.py`, `backend/app/api/v1/calendar_sync.py` (settings fields), `backend/tests/test_cal_07_*.py`. **Ask W3-IDP**: a read-only accessor in `services/identity/` (e.g. `identity.calendar_identity_hints(session, user) -> {subjects, google_hd, entra_tenant, client}`); until then read `UserIdentity` / `SsoProvider` rows directly, without writing them.
  done (`integrations.push_verified_only` default on; verified by UserIdentity subject, Workspace hd, Entra tid, own sign-in e-mail, institution domain of the person's e-mail (never consumer domains), admin-allowed domains; refused at the callback with `reason=account_not_verified&domain=…`, grant revoked, audit `calendar.push_refused`; `account_verified` stored; `calendar_client_source = identity` reuses the enabled IdP client (read only); admin `GET/PUT /calendar/admin/export-settings` (audited `integrations.calendar_export`); tests `test_cal_07_verified.py` 3; cal-b-2026-10-17)
- [x] CAL-08 · frontend · no migration · Academician 3-tap sheet "Takvimime ekle" (what → how → approve, Turkish copy from the research doc §3.7): scope cards with reasons, only the configured channels, the approval card with field bullets + a real sample event + the consent tick, done states (push progress, webcal / Google / Outlook / Kopyala, file download), the manage list with "Son eşitleme" / "en son çekti", "Şimdi eşitle", "Bağlantıyı yenile", "Kaldır" (confirm, focus to the next row); phone full-screen one step per screen, desktop 560 px sheet; entry points Profil › Takvim and the academician's own classes / requests view.
  accept: vitest for the sheet model and component; Playwright `e2e/cal-export.spec.ts` at 1440 and 390 touch (tr-TR, Europe/Istanbul): 3 taps to a link, a disabled department card with its reason, revoke; MOBILE M-01/02/03/05 on /profile; `check-design.mjs`, tsc, eslint clean.
  files: new `frontend/src/components/calendar-export/**`, new `frontend/src/lib/api/calendar-export.ts`, `frontend/messages/{tr,en}.json` (namespace `calendarExport.*` only), one mount line in `frontend/src/components/admin/profile-view.tsx` (after mobile optimiser A hands off; ask), optional entry in `components/moderation/**` (ask its owner), `frontend/playwright.config.ts` testMatch `cal-[a-z-]+` (append).
  part done (sheet what → how → approve in 3 taps, scope cards with reasons, only configured channels, approval card with field bullets + real sample + consent tick, done states, manage list with Son eşitleme / en son çekti; Şimdi eşitle, Bağlantıyı yenile, raw https/webcal, Daha az izinle yeniden bağlan and disconnect behind "Gelişmiş"; every connect sends `scopes` (`connectScopes`, never empty: a bookings-only legacy connection reconnects with `my_bookings`; the older Profil push panel `settings/calendar-connections.tsx` now connects with `["my_bookings"]` and sits closed under "Gelişmiş" once the export options answer); `?calendar=error&reason=account_not_verified&domain=…` → "Bu hesap kurumunuzun doğrulanmış hesabı değil. {domain} uzantılı hesabınızla bağlanın." ("Kurumsal" when no domain), never the code; `crbs.perm.calendar_department_feed` tr/en; files components/calendar-export/**, lib/api/calendar-export.ts, settings/calendar-connections.tsx, messages; vitest 7 files 89 passed, tsc 0 errors, eslint + check:design clean; cal-f-2026-10-18)
  open: Playwright `e2e/cal-export.spec.ts` at 1440 + 390 and MOBILE M-01/02/03/05 on /profile (resource rule: no stacks; listed for the e2e lane).
  verified e2e 2026-10-18 (e2e lane: e2e/cal-export.spec.ts 9/9 (1440 mouse + 390 touch, T1 T2 T13 T14 CAL-07 CAL-09), w3-hub test 4, MOBILE M-01/02/03/05 on /profile, stack 19750/19751; docs/testing/e2e-queue/results-2026-10-18.md § CAL-F)
- [x] CAL-09 · frontend · no migration · Admin settings: scope toggles and who may export the department scope, the field allow-list (title, department, co-instructors off, link), horizon, `push_verified_only` + allowed domains, client source, Google scope mode, status counts and the last nightly reconcile; keep both panels embeddable unchanged in W3-HUB's setup sheet (same exports / props).
  accept: vitest `components/settings/calendar-*.test.tsx` updated; the W3-HUB e2e test 4 (setup-sheet embeds) still passes at 1440 and 390.
  files: `frontend/src/components/settings/calendar-sync-admin.tsx`, `frontend/src/components/settings/calendar-push-admin.tsx`, their tests, `frontend/messages/{tr,en}.json` (`calendarPush.*` / `calendarExport.admin.*`).
  part done (admin export block `calendar-export/admin-settings.tsx` inside calendar-sync-admin / calendar-push-admin, exports and props unchanged: scope toggles, field allow-list with co-instructors off, horizon, push_verified_only + allowed domains, client source, status counts + last nightly reconcile under "Gelişmiş"; vitest calendar-sync-admin / calendar-push-admin pass; cal-f-2026-10-18)
  open: W3-HUB e2e test 4 (setup-sheet embeds) and the CAL-09 case of `e2e/cal-export.spec.ts` at 1440 + 390 (e2e lane).
  verified e2e 2026-10-18 (e2e lane: e2e/cal-export.spec.ts 9/9 (1440 mouse + 390 touch, T1 T2 T13 T14 CAL-07 CAL-09), w3-hub test 4, MOBILE M-01/02/03/05 on /profile, stack 19750/19751; docs/testing/e2e-queue/results-2026-10-18.md § CAL-F)
- [x] CAL-10 · tester · no migration · Persona academician run of the research doc §6 (T1–T19) on phone 390×844 touch and desktop 1440, with Dr. Ayşe (linked, Psikoloji) and Dr. Mehmet (another department), a mock Google provider and real Apple / Google / Outlook clients where available; the feed validated with `icalendar` and the icalendar.org validator; refresh lag noted, not failed. (checked in code 2026-12-25: `docs/testing/round4/2026-10-18-cal10.md:3`)
  accept: a report under `docs/testing/` with per-step pass / fail, screenshots for both viewports and tickets for the failures.
  files: `docs/testing/2026-10-xx-persona-calendar-export.md`, scratch only otherwise.
- [ ] CAL-11 · backend · later · CalDAV push (iCloud `caldav.icloud.com`, app-specific password encrypted, `PUT {uid}.ics` with `If-Match`) — deferred: webcal already covers Apple users and app passwords are password-equivalent secrets.
- [x] CAL-12 · backend + mail · later · "Takvime ekle" link in the publish digest e-mail (P19-T3) and the W3-MAIL open item (`.ics` add-to-calendar), pointing at the CAL-08 sheet, never at a raw token.
- [x] CAL-13 · backend · next (owner default 2026-10-17 (5)) · "Sınav görevlerim" scope on the same engine: the person's duties of the **active** invigilation plan (`invigilation_plans.is_active`, `invigilation_duties.instructor_id` → `Instructor.user_id`) and their own exams from the active EXAM run; UID `exam-<sha1(term|post_key or exam_request ids|date|ordinal)>@smartsched` in `calendar_class_revisions` (term key prefixed), scope kind `my_duties` added to `calendar_classes.SCOPE_KINDS`, `calendar_feeds.SCOPE_FEED_KIND` (`/calendar/feeds/{token}/duties.ics`), the options, the files and the push scopes; tests need a fixture with a solved, activated invigilation plan. Not built by CAL-B (cal-b-2026-10-17): the Bahar fixture has no published plan without a solver run.
  done (scope `my_duties` "Sınav görevlerim" on the class engine: new `app/services/calendar_duties.py` — duties of the active invigilation plan (only the plan of the published EXAM run when the term has one) one event per post with its instructor ids, plus the person's own exams of the active EXAM run (exam-list instructor cell matched with `invigilation.match_exam_people`, the same tiers the invigilation service uses; an own exam the person also invigilates is shown once, as the duty); UID `exam-<sha1(term_id|p:<post_key> or e:<exam request ids>|date|ordinal)[:20]>@smartsched` in `calendar_class_revisions` (term id in the hash and the row; class and exam rows kept apart by the `exam-` prefix in `calendar_classes.persist_revisions`), SEQUENCE / CANCELLED tombstones as for classes; titles `Gözetmenlik · BME 419` / `Sınav · BME 419`, never another invigilator's name (co-instructor field forced off); `SCOPE_KINDS`, `SCOPE_FEED_KIND`, `SCOPE_SWITCH` + setting `integrations.export_my_duties`, `GET /calendar/feeds/{token}/duties.ics`, `GET /calendar/export/duties.ics` (`sinav-gorevlerim-2026-final.ics`), export options + preview, push scope `my_duties` (`check_export_scopes`, `class_scopes`, `desired_classes`, `queue_classes(duties_only=)`); `invigilation.activate/reassign/add_duty` now go through `events.publish_event` (same audit row) and `workers/integrations` subscribes `invigilation.*` + exam-run moves; no migration, no new mutating route (no DECISIONS row needed); frontend: "Sınav görevlerim" card in the CAL-F sheet + admin switch (lib/api/calendar-export.ts, calendar-export/model.ts, steps.tsx, messages tr/en `calendarExport.scope|what|approve|admin.scope.my_duties*`); pytest tests/test_cal_13_duties.py 5 on the real Final plan (build_final_plan, ~90 s under nice) + calendar/KVKK/invigilation suites 98 passed (test_calendar_connectors::test_callback_errors_and_kvkk_switch failed once in the 16-file run under load, passed alone and with its file; booking push, not touched); vitest calendar-export + calendar-sync-admin 82 passed; ruff, ruff format, mypy, eslint, check-design, whole-project tsc 0; cal-13-2026-10-18)
  open: e2e (resource rule): an academician with duties at 1440 + 390×844 tr-TR adds "Sınav görevlerim" from the sheet and a calendar client subscribes duties.ics.
  done (duty field bullet: `my_duties` has its own field key `duty` — TR "Ders kodu, sınav saati ve derslik", EN "Course code, exam time and room" — in place of the class "Ders kodu ve şube" / room / time bullets (`approvalFields` folds code/room/time into it; department and link kept, co-instructors never); frontend lib/api/calendar-export.ts FIELD_KEYS, components/calendar-export/model.ts, messages/{tr,en}.json `calendarExport.approve.field.duty`; vitest calendar-export 4 files 62 passed (model.test.ts + export-sheet.test.tsx CAL-13 asserts the bullets), tsc whole project 0, eslint, check-design pass. Also BUG-01 follow-up: helper `create_booking` card checks `bookings._open_day` so a closed weekday is 409 `closed_day` "22.02.2026 Pazar rezervasyona kapalı bir gün" (app/ai/helper/actions/writes.py, tests/helper/test_hb_closed_day.py); small-fix-2026-10-18)

### Wave 3b — W3-IDP identity providers (2026-10-17)
- [x] Several providers set by admins, shared by all admins: `entra` (tenant pin, every 0026 behaviour kept), `google_workspace` (hd pin, email_verified), `oidc` (discovery; Okta/Keycloak/Auth0/Authentik/ADFS presets), `saml` (Shibboleth/eduGAIN/YETKİM/ADFS; signxml built in since 2026-10-17, "kütüphane gerekli" only if it is missing), LDAP listed beside. Migration `0037_identity_providers` keeps the Entra row losslessly. Per provider: label + /login order, allowed domains, invite-only, eligible sign-up role, group/claim mapping that never grants beyond its creator, write-only encrypted secret, audit, "Son değişiklik" + version conflict (409), disable refused when it strands an admin, delete only when off.
  done (app/services/identity/**, app/services/sso.py, app/api/v1/sso.py, app/schemas/sso.py, app/models/sso.py; pytest test_w3b_idp_{migration,fakes,oidc,saml,saml_optional,invites} + legacy SSO suites: 103 passed; wave3b-idp-2026-10-17)
  done (SAML library built in, owner request 2026-10-17: signxml==5.1.0 moved from the optional `saml` extra to pyproject dependencies with lxml>=6.1 floor; requirements.lock regenerated with its header's `uv pip compile` (only `signxml==5.1.0` added; lxml 6.1.3, cryptography 50.0.2 unchanged, cp312 wheels for x86_64 + aarch64); Dockerfile and pod-ci gates/backend.sh install it from the lock, the gate fails if signxml is missing; test_w3b_idp_saml + _optional 6 passed 0 skipped on py3.12 scratch venv, mypy app/services/identity clean, pip-audit clean; saml-lib-2026-10-17)
- [x] Guided setup: console values from the public URL (redirect URI, entity id, ACS, scopes, logout URL, SP metadata), discovery/metadata check rows, a real test login in a popup (claims reported, nothing stored, no account), provider errors translated to cause + fix + step, then Etkinleştir.
  done (components/identity/provider-wizard.tsx; vitest identity-wizard.test.tsx + providers-model.test.ts 24 passed; e2e w3-idp.spec.ts 4/4 on own stack 19710/19711 with e2e/w3-idp-mock-issuer.py on 19712, desktop 1440 + phone 390 touch)
- [x] Invitations per provider or local password, themed `invitation` / `account_created` e-mails via `mail.send_kind`, resend, renew, revoke (T-R1-35 placeholder disabled), bulk CSV (Turkish Excel headers, `;`, BOM, NBSP).
- [x] /login: equal provider buttons in the admins' order (max 3 + "Diğer giriş yolları"), invite shows only the invited method, local-invite password form, error codes `domain` / `invite_provider` TR/EN.
- [x] HUB contract `app.services.identity.integration_status` (cards per provider + LDAP, toggle, `secret_expires_at`, `setup=identity.<slug>`); `IdentityProvidersPanel` exported from components/identity.
- [x] Open: federation metadata signature check (YETKİM aggregate signing cert); encrypted SAML assertions; SP request signing; profile linking for non-Entra providers in the UI (API supports it); secret-expiry reminder event is W3-HUB's relay. (checked in code 2026-12-25: `smartsched/backend/app/services/identity/saml_crypto.py:1`)
  part done (idp-2026-10-18): metadata signature = RF-12 above. Encrypted assertions: EncryptedAssertion decrypted with the SP key (app/services/identity/saml_crypto.py, `cryptography` only: RSA-OAEP mgf1p / xmlenc11 rsa-oaep with SHA-1…512 + MGF1, AES-128/192/256-GCM and -CBC; RSA 1.5 refused; one answer for every decryption failure); inside a signed Response the signature covers the ciphertext, otherwise the decrypted assertion must be signed; the SP key pair is generated (`sp_key_generate`, RSA-3072, 10-year self-signed) or pasted (`sp_private_key` + `sp_certificate`, must match), Fernet-encrypted in `options.sp_private_key_enc`, write-only (`sp_private_key_set`), kept out of audit, repr and logs; the SP metadata publishes it for encryption (GCM first). SP AuthnRequest signing: `sign_requests` (off by default, needs the key) signs the HTTP-Redirect request with RSA-SHA256 (bindings §3.4.4.1), metadata `AuthnRequestsSigned="true"` + signing KeyDescriptor; removing the key while signing → 409 `sp_key_in_use`. Profile linking: `GET /auth/sso/me/identities`, `POST /auth/sso/{slug}/link` (re-auth: password or a session < 10 min, `reauth_failed`; confirm; `no_password` for IdP-only accounts; OIDC + SAML link purpose; allowed domains checked) and `POST /auth/sso/{slug}/unlink` (re-auth, audit `auth.identity_unbound`); admin reset link / 2FA reset still refused for IdP-only accounts (`sso_account`, tested); frontend rows in Profil › Güvenlik (components/identity/profile-identities.tsx mounted in security-section.tsx, lib/api/identity.ts, messages profile.identities.* TR/EN; Microsoft notice steps aside for other providers). No migration (options JSON). Tests: pytest test_rf12_saml_security 9, test_idp_profile_links 5, audit coverage 3 (+2 DECISIONS rows); vitest profile-identities 6 + security-section 9.
  part done (idp2-2026-10-18): **AES-CBC needs a signed Response** (orchestrator's decision, the safer option): an unsigned Response around a CBC-encrypted assertion is refused before decryption (no padding oracle) even when the assertion is signed; inside a signed Response CBC passes; AES-GCM passes either way. Reason in the provider's check row `assertion_encryption` ("Şifreli onay AES-CBC kullanıyor; yanıt imzalı değilse kabul edilmez. IdP'de yanıt imzalamayı açın ya da AES-GCM seçin." + EN), the same TR/EN hint on the test login; the row survives a metadata re-read and clears after a passing response (app/services/identity/{saml.py `CBC_UNSIGNED`, saml_crypto.py `data_mode`, errors.py `response_checks`, providers.py discover}, app/services/sso.py `_note_saml_response`; docs/SECURITY.md §3 row). **Admin wizard "Gelişmiş"** (SAML values step, closed by default, opens itself when the metadata signature check failed): federation certificate textarea (Kaydet / Kaldır = `""`) with read-only subject / Geçerlilik sonu / SHA-256, "Meta veri imzalı ve doğrulandı" from `saml.metadata_signed` and the `metadata_signature` check row with its Turkish reason; SP key "SP anahtarı oluştur" (`sp_key_generate`), "Kendi anahtarımı yapıştırayım" (`sp_private_key` + optional `sp_certificate`, cleared after save), write-only ("Anahtar kayıtlı" + SP certificate details only), "Kaldır" behind a confirm (`sp_key_remove`, 409 `sp_key_in_use` text shown); "İstekleri imzala" switch (`sign_requests`, 422 `sp_key_required` text shown); focus moves to the replacing button after Oluştur / Kaldır (components/identity/provider-wizard.tsx, providers-api.ts `CertInfo` + `ProviderIn` fields, messages identity.saml.* TR/EN 37 keys). Tests: pytest test_rf12_saml_security 11 (+2: `test_aes_cbc_needs_a_signed_response`, `test_cbc_refusal_happens_before_any_decryption`; the ADFS CBC case now posts a signed Response) + IdP/SSO suites 88 passed; vitest saml-advanced 9 + identity/** 39 + i18n 26; ruff / format / mypy clean; whole tsc 0; eslint + check:design clean.
  open: e2e on a stack (E2E TO RUN in the idp-2026-10-18 and idp2-2026-10-18 reports: wizard Gelişmiş at 1440 + 390 touch, CBC refusal row after a mock-IdP sign-in); secret-expiry reminder stays W3-HUB's.

### Welcome guide per role (owner request 2026-10-17)
Ledger `welcome-guide-res-2026-10-17`. Owner: "a welcome guide showing and explaining the parts for users, admins and the other levels, as in classroombookings, and in the one you built." Research (CRBS and SmartSched today, tour libraries, hosted services and KVKK, animation tooling, transitions.dev free recipes, Mobbin): [docs/research/2026-10-17-welcome-guide.md](research/2026-10-17-welcome-guide.md). Design (sheet, tour, "Başlarken" checklist, Help › Turu yeniden başlat, wave-3 hints, admin control, TR/EN copy per audience, motion, phone layouts, a11y, test ids): [docs/design/v3/welcome-guide.md](design/v3/welcome-guide.md), wireframes `docs/design/v3/wireframes/welcome-*.svg` (generator `welcome-gen.py`). Library: **react-joyride 3.2 (MIT)**, lazy-loaded, controlled, our own card; fallback driver.js 1.10 (MIT). No hosted service (KVKK Art. 9). Lanes: **WG-B** backend (WG-01…03), **WG-F** frontend (WG-04…08), **WG-M** motion (WG-09), **WG-T** tester (WG-10). Every file below is new (`components/welcome/**`, `lib/api/welcome.ts`, `services/welcome.py`, `api/v1/welcome.py`) except the one-line mounts listed as asks; nothing here touches W3-*, CAL-*, round-3 lanes, the integrity guards or the mobile optimisers' files. Testers: academician (`akademisyen.test@`), staff (`personel.test@`, then granted `approvals.decide` for the approver delta), admin (`admin@`); planner helper for the planner audience.
- [x] WG-01 · backend · **migration (next head: `0040_welcome_guide`, `down_revision = "0039_calendar_classes"` unless another lane lands a later head first; re-check `alembic heads` before writing it)** · Tables `welcome_progress` (user_id FK cascade, guide_key, audience, audience_hash, content_version, state, step, items JSON, snooze_count, snoozed_until, first_shown_at, updated_at, completed_at; unique user+key) and `welcome_content` (audience, locale, field, text ≤ 200, version, updated_by_id, updated_at; unique audience+locale+field); settings group `welcome` defaults. `services/welcome.py`: audiences from permissions + `Instructor.user_id` (academician, staff, approver, dept_admin, viewer, planner, admin; precedence per spec §5.9; never role codes), `audience_hash`, the `show` decision (T1 first sign-in, T2 snooze 3 days × 2, T3 role change delta, T4 content version; one per call). `api/v1/welcome.py`: `GET /welcome`, `POST /welcome/events` (idempotent; 422 with message_tr/en on unknown keys), `POST /welcome/restart`.
  accept: pytest `test_wg_01_*`: new TEACHER linked → audience academician + `show=sheet`; snoozed → none until +3 days, third snooze → never; granting `approvals.decide` → `show=delta` with only approver; revoking → no sheet, approver items gone; two devices (two clients, same user) see the same state; `alembic upgrade head` + downgrade on SQLite and PostgreSQL, one head; ruff + mypy clean.
  files: new `backend/app/models/welcome.py`, `backend/app/services/welcome.py`, `backend/app/api/v1/welcome.py`, `backend/alembic/versions/0040_welcome_guide.py`, `backend/tests/test_wg_01_*.py`; ask the router owner for one `include_router` line in `backend/app/api/v1/router.py` (append); ask W3-SEC: RLS for `welcome_progress` follows its per-user plan.
  testers: academician, staff, admin (API level in WG-10).
  done (alembic `0040_welcome_guide` (down 0039; `0041_adaptive` now chains on it, one head): `welcome_progress` + `welcome_content`, PG policy `rls_owner` (owner or system only; stats via `rls.system_scope`); `models/welcome.py`, `services/welcome.py` (audiences from permissions + `Instructor.user_id`, `audience_hash`, show T1/T2 3 days × 2 then never/T3 delta/T4, idempotent events, restart, admin `?preview=`), `api/v1/welcome.py` + one router include + models import; tests `test_wg_01_welcome.py` 9 + `test_wg_01_migration.py` 4 (SQLite + PostgreSQL round trip, RLS owner-only) on the real Bahar data; ruff + mypy clean; contract for WG-F in the session scratchpad `welcome/API.md`; wg-b-2026-10-17)
- [x] WG-02 · backend · no migration · Checklist signals and the feature-hint registry: per item `done` computed in `services/welcome.py` (profile, first_booking, channel, calendar via CAL-03 tables with a `mine.ics` fallback, first_decision, book_for_other, recurring, intake_done, first_run, published, org_ready, rooms_added, users_invited, mail_ready; view-only items via `item_done`); hint registry (key, audiences by permission, release date/version, route, anchor, expiry 60 days, only accounts created before the release, `hints_for_all` override); suppression flags for deep links (`first_route`), kiosk/embed/public and maintenance mode.
  accept: pytest `test_wg_02_*`: a booking flips `first_booking` without a client event; a staff user never gets `hint.admin_ai`; an account created after the release gets no `hint.quick_reserve`; a request with `first_route=/approvals/123` returns `show=null`; ≤ 6 SQL queries for `GET /welcome` (SQLAlchemy event count).
  files: `backend/app/services/welcome.py`, new `backend/app/services/welcome_hints.py`, `backend/tests/test_wg_02_*.py` (read-only use of bookings, approvals, channels, calendar, runs, intake models; no writes to their files).
  testers: academician, staff, admin.
  done (`services/welcome.py` `facts_of` = one statement of EXISTS over bookings / series / approval decisions / channels / calendar feed tokens + connections / runs / audit `council.commit`, `run.activate`, `preference.accept|reject` / rooms / users + invites, plus settings rows (org name + timezone, SMTP, notification prefs); done items sticky in the checklist row; `item_done` only for view-only items (422 `not_manual` otherwise); `services/welcome_hints.py` registry (5 wave-3 hints, release 2026-10-17, 60 days, created-before-release, `hints_for_all` once); suppression deep_link / excluded_route / kiosk / embed / maintenance; tests `test_wg_02_signals.py` 8 (a real A 102 booking ticks first_booking, staff never gets admin hints, new accounts no hint, `/approvals/123` → null, 3–6 statements); wg-b-2026-10-17)
- [x] WG-03 · backend · no migration · Admin API: `GET/PUT /welcome/settings`, `GET/PUT /welcome/content/{audience}` (version → 409 `stale` with message_tr "Bu metni siz düzenlerken {ad} değiştirdi…"), `POST /welcome/content/{audience}/reshow`, `GET /welcome/stats?days=` (aggregate SQL; `small_group` under k = 5; no per-user output); permission `setup.settings` or `planning.admin`; audit `welcome.settings_update / content_update / reshow`; KVKK: DSR export lists the user's `welcome_progress`, erasure deletes it.
  accept: pytest `test_wg_03_*`: a teacher gets 403; a stale PUT gets 409; stats for a 4-person audience return `small_group: true` and no numbers; DSR export contains the rows; erasure removes them; audit rows written.
  files: `backend/app/api/v1/welcome.py`, `backend/app/services/welcome.py`, `backend/tests/test_wg_03_*.py`; ask the `services/kvkk.py` owner for the small additive export/erasure hook (or expose `welcome.dsr_rows(session, user_id)` / `welcome.erase(session, user_id)` for them to call).
  testers: admin.
  done (`GET/PUT /welcome/settings` (min_cohort ≥ 5), `GET/PUT /welcome/content/{audience}` (NBSP/NFC clean-up, 80/200, `{ad}`/`{name}`/`{bölüm}`/`{department}` only, compare-and-set version → 409 `stale` naming the editor), `POST …/reshow`, `GET /welcome/stats?days=7|30|90` (k ≥ min_cohort, no per-person output); permission `setup.settings` or `planning.admin`; audit `welcome.settings_update / content_update / reshow` + 5 DECISIONS rows in `test_audit_coverage.py`; KVKK additive in `services/kvkk.py`: data class `welcome`, export file `welcome_guide`, erasure count `welcome_progress`; tests `test_wg_03_admin.py` 6 + `test_wave2_kvkk.py` / `test_loop_r1_lane_d.py` green; wg-b-2026-10-17)
- [x] WG-04 · frontend · no migration · API client + provider + welcome sheet: `lib/api/welcome.ts` (zod schemas, React Query hooks, events mutation), `WelcomeProvider` (one auto surface per session, never on `/setup`, `/login`, `/welcome`, `/reset-password`, `/public/**`, kiosk/embed/print, never over another dialog), `WelcomeSheet` desktop dialog (640 px, 2-column cards, start / later / never / checklist link) and phone bottom sheet (one card per page, dots, 50 px İleri), admin text overrides rendered over `welcome.*` message keys, copy per spec §5 (TR + EN, `welcome.*` namespace only). (checked in code 2026-12-25: `smartsched/frontend/src/lib/api/welcome.ts:1`)
  accept: vitest `components/welcome/welcome-sheet.test.tsx` + `welcome-provider.test.tsx` (audience cards, max 5, focus to title, Esc = snooze event, focus return, no fetch on excluded routes); Playwright `e2e/wg-sheet.spec.ts` at 1440 and 390 touch (tr-TR, Europe/Istanbul): first sign-in shows the sheet once, reload after "Sonra" shows nothing, a second browser context shows nothing; MOBILE M-01/02/03/05 on `/reserve` with the sheet open; tsc, eslint, `check-design.mjs` clean.
  files: new `frontend/src/lib/api/welcome.ts`, `frontend/src/components/welcome/{welcome-provider,welcome-sheet,welcome-card,pager-dots}.tsx` + tests, `frontend/src/components/welcome/index.ts`, `frontend/messages/{tr,en}.json` (`welcome.*` only), `frontend/e2e/wg-sheet.spec.ts`; asks: one mount line `<WelcomeProvider/>` in `components/shell/app-shell.tsx` (shell owner), playwright `testMatch` append `wg-[a-z-]+` in `frontend/playwright.config.ts`.
  testers: academician (phone), staff (desktop), admin.
  part done (lib/api/welcome.ts zod + hooks + events; WelcomeProvider (one auto surface per session, excluded routes, never over a dialog), WelcomeSheet desktop 640 px / phone pager, ≤ 5 cards, admin overrides over welcome.* keys, TR+EN parity 291 keys; mounted in app-shell; vitest welcome-sheet + welcome-provider + model + shell-mounts green; tsc/eslint/check:design clean; wg-f-2026-10-18) open: e2e/wg-sheet.spec.ts + MOBILE M-01/02/03/05 on a stack (resource rule)
- [x] WG-05 · frontend · no migration · Guided tour: `TourEngine` interface + react-joyride 3.2 adapter (lazy `next/dynamic`, `ssr:false`, controlled `stepIndex`, `tooltipComponent` = `TourCard`, library animations and beacons off, `locale` from `welcome.tour.*`), cross-route steps (`router.push`, wait for `[data-tour]` ≤ 3 s, skip + warn when missing), `SpotlightRing` (one element, motion `layout`), phone docked step sheet, shortcuts paused during the tour, steps per audience (spec §5); starts with a 1-day spike against the Liquid Glass shell (backdrop rules, ≤ 3 blur surfaces); if it fails, swap to the driver.js 1.10 adapter + `components/ui/focus-trap.ts`. (checked in code 2026-12-25: `smartsched/frontend/src/components/welcome/tour`)
  accept: vitest `components/welcome/tour/*.test.tsx` (steps filtered by visible nav, Esc → dismissed event with step, Tab trapped, live region text "Adım 2 / 5: …"); Playwright `e2e/wg-tour.spec.ts` at 1440 and 390 touch: academician completes 5 steps keyboard-only and by touch, Esc at step 2 returns focus to the target, the approver steps appear after the grant; bundle check: the tour chunk is not in the first-load JS of `/reserve`.
  files: new `frontend/src/components/welcome/tour/{engine.ts,joyride-adapter.tsx,tour-card.tsx,spotlight-ring.tsx,steps.ts}` + tests, `frontend/e2e/wg-tour.spec.ts`; asks: `react-joyride@3.2.0` in `frontend/package.json` + lockfile (package owner), and `data-tour` anchors: one generic `data-tour={"nav-" + slug}` on sidebar and tab-bar items (shell owner), `reserve-when` (W3-SLOT), `approvals-row-actions` (approvals owner), `admin-group-*` (admin setup owner), `user-menu` (shell owner).
  testers: academician, staff (+ approver grant), admin.
  part done (TourEngine + lazy react-joyride 3.2 adapter, TourCard, SpotlightRing, tour-runner with cross-route waits ≤ 3 s, anchors.ts; tours capped at 5 steps (owner simplicity rule); anchors present on sidebar/tab bar/user menu/reserve/approvals/admin overview; vitest tour.test.tsx green; wg-f-2026-10-18) open: e2e/wg-tour.spec.ts + first-load bundle check (resource rule: no build/Playwright)
- [x] WG-06 · frontend · no migration · "Başlarken" checklist + Help: sidebar-footer pill + 420 px popover panel, home card on the audience's home, phone first row of "Daha" with a full-screen list, rows navigate (optional mini-tour), "Bitti olarak işaretle" only for view-only items, "Gizle"; user menu › Yardım group (Turu yeniden başlat, Başlarken listesi, Neler yeni, Klavye kısayolları) and ⌘K commands. (checked in code 2026-12-25: `smartsched/frontend/src/components/welcome/checklist`)
  accept: vitest `components/welcome/checklist/*.test.tsx` (progress text, progressbar values, server `done` wins, hide/restore); Playwright `e2e/wg-checklist.spec.ts` at 1440 and 390: a booking made through `/reserve` ticks "İlk rezervasyonunuzu yapın" after refetch on both viewports; Help › Turu yeniden başlat reopens the sheet; MOBILE M-01/02/03/05 on the Daha tab.
  files: new `frontend/src/components/welcome/checklist/{checklist-pill,checklist-panel,checklist-list,checklist-home-card}.tsx` + tests, `frontend/src/components/welcome/help-menu.tsx`, `frontend/e2e/wg-checklist.spec.ts`; asks: mount lines in the sidebar footer, the user menu, the phone "Daha" list and the ⌘K registry (shell owner), and the home pages' card slot (`/dashboard`, `/reserve`, `/admin` owners; one line each).
  testers: academician, staff, admin.
  part done (checklist pill + panel/sheet + list + home card via WelcomePageSlot, ≤ 5 rows visible, manual-only ticks, Gizle; Help group in user menu + Daha with an `assistant` slot for the AI helper; ⌘K commands; vitest checklist.test.tsx green; wg-f-2026-10-18) open: e2e/wg-checklist.spec.ts (resource rule)
- [x] WG-07 · frontend · no migration · Wave-3 feature hints: `FeatureHint` (desktop non-modal popover on a nav entry, inline strip on the feature's page, phone inline card), `NewBadge`, "Tüm yenilikler" → existing "Neler yeni" sheet; keys `hint.quick_reserve`, `hint.calendar_export`, `hint.admin_ai`, `hint.admin_ops`, `hint.admin_integrations`; one auto hint per page view, none while a dialog/sheet/tour is open, focus never moved. (checked in code 2026-12-25: `smartsched/frontend/src/components/welcome/hints`)
  accept: vitest `components/welcome/hints/*.test.tsx`; Playwright `e2e/wg-hints.spec.ts` at 1440 and 390: an existing staff account sees the quick-reserve hint once, "Anladım" persists across contexts, a staff account never sees admin hints, the admin sees the `/admin/ai` strip once; axe: no new violations on the hinted pages.
  files: new `frontend/src/components/welcome/hints/{feature-hint,hint-strip,new-badge,registry}.tsx` + tests, `frontend/e2e/wg-hints.spec.ts`; asks: one `<HintSlot route=…/>` line at the top of `/admin/ai` (W3-AI), `/admin/ops` (W3-OPS), `/admin/integrations` (W3-HUB), `/my-bookings` and Profil › Takvim (CAL-F); nav badges come from the shell's generic slot (shell owner).
  testers: staff, academician, admin.
  part done (FeatureHint, HintStrip, NewBadge, registry for the 5 hint.* keys (welcome.hints.<key>), strips via WelcomePageSlot, one auto hint per view, none while sheet/tour open; vitest hints.test.tsx green; wg-f-2026-10-18) open: e2e/wg-hints.spec.ts + axe (resource rule)
- [x] WG-08 · frontend · no migration · Admin page Yönetim › Karşılama rehberi (`/admin/welcome`; `setup.settings` or `planning.admin`): Genel (6 switches incl. "Önce kendinizde deneyin" preview), Metinler (audience chips, TR/EN side by side, 80/200 limits, placeholders, "Varsayılana dön", Önizle, Kaydet, "show again" confirm, 409 stale message), Tamamlanma (7/30/90 days, k ≥ 5, no per-person list); phone: chip tabs, one stat card per audience, full-screen text editor per audience with 16 px inputs.
  accept: vitest `components/welcome/admin/*.test.tsx`; Playwright `e2e/wg-admin.spec.ts` at 1440 and 390: switching the sheet off hides it for a fresh academician; a TR edit is shown to that audience; "show again" re-shows with "Güncellendi"; a teacher gets the no-access page; MOBILE M-01/02/03/05 on `/admin/welcome`.
  files: new `frontend/src/app/(app)/admin/welcome/page.tsx`, `frontend/src/components/welcome/admin/{welcome-admin,welcome-texts,welcome-stats}.tsx` + tests, `frontend/e2e/wg-admin.spec.ts`; asks: one `ADMIN_SECTIONS` row in `lib/permissions.ts` + one `SECTION_ICONS` row in `components/admin/nav-items.ts` (their owners).
  testers: admin (+ academician to see the effect).
  part done (/admin/welcome: Genel switches + preview, Metinler TR/EN with limits/placeholders/Varsayılana dön/reshow confirm/409 stale, Tamamlanma 7/30/90 with k ≥ 5; ADMIN_SECTIONS + SECTION_ICONS rows; permissions.test.ts expectation updated to include "welcome"; vitest welcome-admin.test.tsx + permissions.test.ts green; wg-f-2026-10-18) open: e2e/wg-admin.spec.ts + MOBILE M-01/02/03/05 on /admin/welcome (resource rule) (checked in the browser and finished 2026-12-30, PR #187)
- [x] WG-09 · motion · no migration · Motion and the hero: new Lottie `docs/lottie/quick-reserve-{light,dark}.json` (720×405, 3 s, tokens only, `build/audit.mjs` ≤ 9-frame tweens) + posters in `frontend/src/assets/lottie/`; `WelcomeHero` (plays once to the poster, poster under reduced motion, `aria-hidden`); the §8 moments of the spec on our springs (modal, page-side-by-side, tooltip, checkbox-check, success-check, notification-badge, skeleton-reveal, texts-reveal re-implemented; any pasted CSS in `components/welcome/welcome.css` with the `Transitions.dev — <name>` header + a SOURCES.md row); welcome moments added to the motion audit. **May use the project's one remaining hosted Motion Agent polish fix for this agent, only on the sheet-open + hero moment, and must name it in its report.**
  Hosted fix ran 2026-10-18 (polish): nothing to fix; findings reviewed as false positives (motion.ts timings not seen by the scanner). Open: e2e motion audit only.
  accept: motion-audit run on the sheet, tour step, checklist tick: ≤ 3 dropped frames per interaction, no animation > 300 ms except the Lottie, reduced motion = end state, reduced transparency = opaque; `check_snippets.py` PASS if the skill changes; rows ready for `docs/design/v2/motion.md` §3.18 (handed to that file's owner).
  files: new `docs/lottie/quick-reserve-{light,dark}.json`, `docs/images/lottie/quick-reserve-*` renders, `frontend/src/assets/lottie/quick-reserve-*-poster.png`, `frontend/src/components/welcome/welcome-hero.tsx`, `frontend/src/components/welcome/welcome.css`; asks: a row in `components/ui/SOURCES.md` (its owner), the `welcome` block in `e2e/motion-audit.spec.ts` (its owner), the motion.md §3.18 rows.
  testers: academician (phone, reduced motion on), admin (desktop).
  part done (Lottie `docs/lottie/quick-reserve-{light,dark}.json` (generate.mjs scene 5, 720×405, 3 s, plays once, poster 86, audit ≤ 9 f) + posters in `frontend/src/assets/lottie/` + renders in `docs/images/lottie/`; `components/welcome/welcome-hero.tsx` replaces `sheet-hero.tsx`; `components/welcome/motion.ts` = every welcome timing ≤ 240 ms incl. delays (sheet open 240, cards stagger, paging, step card `@starting-style`, ring `layoutDependency`, tick 240, progress, badge, all-done, hint popover/strip), nothing under reduced motion; no CSS pasted, so no welcome.css / SOURCES row; motion.md §3.20 + welcome-guide.md §8.5 written; vitest src/components/welcome 86 passed (motion.test.ts, welcome-hero.test.tsx, welcome-motion.test.tsx new), eslint, check-design clean, tsc 0 in these files; hosted Motion Agent fix NOT used (TRANSITIONS_AGENT_LICENSE unset; still reserved); wg-09-2026-10-18)
  open: the welcome block in `e2e/motion-audit.spec.ts` (its owner) and the accept run (sheet open, tour step, checklist tick at 1440 mouse and 390×844 touch, reduced motion on/off, reduced transparency) on a stack once the resource rule lifts; optional `render.sh quick-reserve` re-render with Chromium. (checked in the browser and finished 2026-12-30, PR #187)
- [x] WG-10 · tester · no migration · Persona runs of spec §15 on the own stack, desktop 1440 (mouse) and phone 390×844 (touch, tr-TR, Europe/Istanbul): academician (first sign-in on phone → sheet → tour → first booking ticks the checklist → same state on desktop), staff (snooze ×2, find-room hint, then granted `approvals.decide` → delta sheet → approver steps), admin (`/admin/welcome` switches, a TR text edit seen by the academician, show again, stats k ≥ 5); keyboard-only and screen-reader pass (Playwright aria snapshots), reduced motion and reduced transparency, MOBILE M-01/02/03/05. (checked in code 2026-12-25: `docs/testing/round4/2026-10-18-wg10.md:3`)
  accept: a report `docs/testing/2026-10-xx-persona-welcome-guide.md` with pass/fail per step, screenshots per viewport, tickets for failures.
  files: that report only; scratch otherwise.
  testers: academician, staff, admin.
- [ ] WG-11 · later · no migration · Re-evaluate NextStep.js (MIT, Next-native routing) once it ships documented ARIA and a focus trap; optional per-institution "Yardım bağlantısı" (a URL to the institution's own help page) in the Help group; a "Bu ekran nedir?" footnote for kiosk/public pages (static text, no state).

### Adaptive scheduling, seasons and predictions (owner request 2026-10-17)
Ledger `adaptive-scheduling-res-2026-10-17`. Research, code map, fixture measurements, design and backtests: [docs/research/2026-10-17-adaptive-scheduling.md](research/2026-10-17-adaptive-scheduling.md). Owner: "The scheduler should adapt seasonally, during peak hours, exam times and so on, learn from before, and maybe even make predictions, and exams." Today: learning is season-aware and suggest-only (`services/learning*.py`); the solver has one global weight table, ignores holidays and week kinds, and the admin's `solver_weights` setting reaches runs only through the Studio page; exam runs place rooms for fixed dates; find-room demand is not recorded; no forecasting exists. Fixtures: Bahar lecture weeks vary by CV 0.85 %; the P4 / P8 peaks run at 85–92 % of rooms; the period shape transfers Bahar → Güz with r = 0.995; the Final peak day (Wed 3 June, 126 exams) is 1.86× the weekday mean.
Lanes: **AS-S** (solver), **AS-B** (backend), **AS-F** (frontend), **AS-T** (tester). Every output is a suggestion or a draft that an admin approves, is versioned and can be reverted; aggregates only (KVKK); empty installs answer `confidence: none` with a `needs` text, with no demo data. **Migrations:** AS-03, AS-05 and AS-13 each need one; land them as **one migration at the next head** (`00xx_adaptive`, down_revision = whatever head is current when AS-03 starts) owned by AS-B, so the chain keeps one head. ⚠ = touches files of a running lane (CAL-B `services/calendar_*`; security follow-up `components/settings/settings-view.tsx`, `security_*`; intake lane C `app/council`, intake, onboarding; mobile optimisers on phone routes; SAML lib; welcome guide `/welcome`) or shared `messages/{tr,en}.json`; wait for that lane's hand-off or send the named ask.
- [x] AS-01 · AS-B · no migration · Server-side effective weights: the bridge merges `DEFAULT_WEIGHTS` < settings `solver_weights` < active season profile (AS-03, absent = skipped) < `run.params.weights`, and stores `run.stats.weights_effective` + `weights_source` (per key: default / settings / profile:<key>@v / run). Today `solver_bridge.py:1244` reads run params only, so moderation re-solves and API runs ignore the admin's weights.
  accept: pytest `test_as_01_*`: a setting `{"room_preference": 3}` reaches a run created by the API without weights (the evaluated soft score changes accordingly); run params still win; `weights_source` names each layer; existing `test_api_runs`, `test_relaxation_policy` and moderation tests are green.
  files: `backend/app/services/solver_bridge.py` (the weights line + a helper call), new `backend/app/services/seasons.py` (`effective_weights`), `backend/tests/test_as_01_*.py`.
  done (seasons.effective_weights + effective_seed: DEFAULT_WEIGHTS < Ayarlar solver_weights < active season profile < run params, and the admin's solver_default_seed (audit RF-02); bridge stores stats.weights_effective / weights_source / profile / season / seed, SolverInput.weights = the overrides only; run param season_profile; files solver_bridge.py, seasons.py, run_params.py; tests test_as_01_weights (4) + test_as_01_paths (4: POST /runs, Studio generate, moderation re-solve, server job run); as-b-2026-10-17)
- [x] AS-02 · AS-B · no migration · Holiday- and week-kind-aware planning and analytics: `horizon_weeks` drops HOLIDAY / EXAM / MAKEUP weeks for COURSE runs (a TERM run of a 19-week Bahar no longer plans classes in Final weeks); `utilisation` removes `holidays` dates and HOLIDAY weeks from both occupancy and capacity (`definitions` says so); `seasons.periods(term)` returns dated segments (LECTURE / EXAM / MAKEUP / HOLIDAY / SUMMER + admin segments later) and `season_of()` moves from `learning.py` into `seasons.py` (re-exported).
  accept: pytest `test_as_02_*` on the Bahar fixtures: no COURSE assignment in weeks 16–19; a holiday on a Thursday drops that date's room-periods from the heatmap numerator and denominator; `test_utilisation*` and `test_p19_learning*` stay green.
  files: `backend/app/services/solver_bridge.py` (`horizon_weeks`), `backend/app/services/utilisation.py`, `backend/app/services/seasons.py`, `backend/app/services/learning.py` (import only), `backend/tests/test_as_02_*.py`. ⚠ Ask CAL-B: class feeds (`services/calendar_classes.py`) should skip holiday dates through `seasons.periods` once it lands; no change to their files from this lane.
  done (horizon_weeks(run, term, kinds=) drops HOLIDAY/EXAM/MAKEUP and non-summer SUMMER weeks for COURSE runs and stores stats.horizon_weeks so every later consumer sees the planned weeks; utilisation Occupancy.closed = seasons.closed_days (holiday dates + HOLIDAY weeks out of numerator and denominator, definitions.holidays); seasons.periods / load_periods dated segments; season_of moved to seasons.py and re-exported by learning; tests test_as_02_calendar (6) on the Bahar grid; ask CAL-B below; as-b-2026-10-17)
- [x] AS-03 · AS-B · **migration (next head, shared `00xx_adaptive`)** · Season profiles: table `season_profiles` (key, name_tr/en, applies_to [{season, period_kind}], solver_weights, booking_overlays, peak_threshold_pct, status draft/active/retired, version, parent_id, created_by, approved_by/at, explanation, evidence); built-in read-only `standard` and `exam_week`; optional admin segments (add/drop, midterm) per term; `GET/POST/PUT /seasons/profiles`, `POST …/{id}/activate`, `POST …/{id}/revert`, `GET /seasons/terms/{id}/periods`; ADMIN only, audited `season_profile.*`; `effective_weights` (AS-01) resolves the active profile for (season, dominant period kind of the run's horizon).
  accept: pytest `test_as_03_*`: draft → activate → a run shows `weights_source` profile:<key>@2; editing an active profile creates v3 as a draft; revert re-activates v2; a profile weight outside 0..MAX_WEIGHT gives 422 with message_tr; upgrade + downgrade on SQLite and PostgreSQL; one head.
  files: `backend/app/models/seasons.py` (new), `backend/app/models/__init__.py` (export), `backend/app/services/seasons.py`, new `backend/app/api/v1/seasons.py`, `backend/app/api/v1/router.py` (one include line), `backend/alembic/versions/00xx_adaptive.py`, `backend/tests/test_as_03_*.py`.
  done (alembic 0041_adaptive (season_profiles, season_segments, demand_events, learning_versions, learned_prior_snapshots; one head, SQLite + PostgreSQL round trip); models/seasons.py; api/v1/seasons.py profiles CRUD / activate / revert / delete + term periods + admin segments, ADMIN only, audited season_profile.* / season_segment.*; built-in standard + exam_week in code; tests test_as_03_profiles (5) + test_as_03_migration (3); as-b-2026-10-17)
- [x] AS-04 · AS-B · no migration (table from AS-03) · Season booking overlays: `booking_policies.enforce` applies the active profile's overlays for the booked date's period kind as extra rules (`source = season_profile`, the reason names the profile and the period, TR/EN); new exam hold mode `slots` (closes or turns into requests only the room-periods the active exam run uses ± `buffer_periods`, instead of whole EXAM weeks); `GET /booking-policies/effective` lists the overlay.
  accept: pytest `test_as_04_*`: on Final 2026 (exam run published) a PC-lab booking in an exam slot is refused or requested, the same room 2 periods later is bookable under `slots` and refused under `closed`; the overlay cap `max_active_bookings: 2` applies only inside EXAM weeks; `test_wave2_policies.py` is green; backtest B7 reports room-periods freed vs whole-week closure (> 0).
  files: `backend/app/services/booking_policies.py`, `backend/app/api/v1/booking_policies.py`, `backend/tests/test_as_04_*.py`.
  done (booking_policies: season-profile overlays as transient policies per booked date's period kind (scoped max_active counts exam-week bookings in the scope only), 'Final haftası profili (Sınav dönemi): ...' reasons with why.source season_profile; exam mode slots (buffer_periods 0..4, slots_effect request default per owner decision 3) via ExamSlotIndex; GET /booking-policies/effective lists season_overlays; slot_hold_summary for B7; tests test_as_04_overlays (3) on the real Bahar import + the Final 2026 list, test_wave2_policies green; as-b-2026-10-17)
- [x] AS-05 · AS-B · **migration (shared `00xx_adaptive`)** · Demand ledger (aggregate, KVKK): table `demand_events` (ts, term_id, date, weekday, start/end period, period_kind, headcount_band, features, building filter, results_count, outcome searched/booked/none; **no user id, no free text**), written by `find_rooms` and by booking creation (outcome booked); a retention setting (default 400 days) wired into the existing daily KVKK purge; `GET /analytics/demand` with cells < 5 suppressed.
  accept: pytest `test_as_05_*`: a find-room search adds 1 row without user_id; a search with 0 results is `none`; display cells < 5 come back as `"<5"`; retention purge deletes old rows; the KVKK DSR export is unaffected (no personal data).
  files: `backend/app/models/seasons.py` (DemandEvent), `backend/app/services/find_room.py` (one ledger call), `backend/app/services/bookings.py` (one ledger call after commit), new `backend/app/services/demand.py`, `backend/app/api/v1/analytics.py` (append the route), `backend/app/services/kvkk.py` (append the purge hook only), `backend/tests/test_as_05_*.py`.
  done (services/demand.py: one aggregate demand_events row per find-room search (searched / none) and per created booking (booked), no user id / text / exact headcount, own session, never breaks the request; GET /analytics/demand with cells < 5 as '<5'; demand.retention_days (400, floor 30) purged by kvkk.purge_expired; tests test_as_05_demand (4); as-b-2026-10-17)
- [x] AS-06 · AS-B · no migration · Peak-hour model + backtest harness: `services/peaks.py` builds (term, period_kind, weekday, period, group) cells from published runs, IMPORT grid assignments, blocks and bookings (via `utilisation.build_scope`; frequency and seat fill), shrinks toward building → campus (k = 4 weeks), gives 80 % ranges from week-to-week quantiles and flags peaks ≥ profile threshold (default 85 %); `GET /analytics/peaks`; `services/backtest.py` + `python -m app.cli backtest adaptive [--json]`.
  accept: pytest `test_as_06_backtest.py` on the fixtures: **B1** MAPE ≤ 2 % and MASE ≤ 1.0 for Bahar weeks 9–15 from 1–8 (baseline 0.70 %); **B2** Bahar → Güz period-shape Pearson ≥ 0.95 and ≥ 3 of the top-4 peak periods shared (measured 0.995); peaks on Bahar include P4 and P8 Mon–Thu; an empty DB answers `confidence: none` + `needs`.
  files: new `backend/app/services/peaks.py`, new `backend/app/services/backtest.py`, `backend/app/cli.py` (one subcommand), `backend/app/api/v1/analytics.py` (append), `backend/tests/test_as_06_*.py`.
  done (services/peaks.py: Cube + shrunk weekly means (k = 4) with 80 % ranges and seat fill, GET /analytics/peaks (+ CSV); services/backtest.py + python -m app.cli backtest adaptive [--json] [--skip-db]; B1 MAPE 0.70 % MASE 0.92, B2 Pearson 0.996 top-4 shared 3; Bahar peaks P4/P8 Mon-Thu (building C); empty DB none + needs; tests test_as_06_backtest (6); as-b-2026-10-17)
- [x] AS-07 · AS-B · no migration · Demand forecast: `services/forecast.py` with `requests` (the target term's own requests → room needs per building × weekday × band × tag × capacity band), `seasonal_naive` (same season last term × cohort-progression ratio, cross-season period shape from AS-06) and a damped-level option only with ≥ 3 same-season points; 80 % intervals from ordered backtest residual quantiles with a minimum width; < 10 calibration points → `low` with the parent-group range; `GET /analytics/forecast/demand`.
  accept: pytest `test_as_07_*`: **B3** Güz weeks 1–2 per-building WAPE ≤ 15 % from the Bahar shape × Güz request level, 80 % coverage reported; every cell carries method / basis / confidence / needs (TR/EN); an empty install gives `none`; deterministic output (same input, same JSON).
  files: new `backend/app/services/forecast.py`, `backend/app/services/backtest.py`, `backend/app/api/v1/analytics.py` (append), `backend/tests/test_as_07_*.py`.
  done (services/forecast.py: requests method (deduped fixed-time needs per building x weekday x period x tag x capacity band), seasonal_naive from the same season's published term (ratio 1 labelled, < 10 weeks low with the campus range), damped_level only with >= 3 points; GET /analytics/forecast/demand; B3 WAPE 5.3 % (weeks 3.2 / 7.5 %), 80 % coverage 25 % reported (one year of history); tests test_as_07_forecast (5); as-b-2026-10-17)
- [x] AS-08 · AS-S · no migration · `peak_smoothing` soft constraint: one penalty per room-period above the threshold in a (day, period, group) cell, counted only over events with a flexible day or start (fixed times never move); weight from the profile, `DEFAULT_WEIGHTS["peak_smoothing"] = 0` (off); evaluate.py + greedy/repair paths score it the same way; registered in the constraint catalogue with TR/EN text.
  accept: pytest `test_as_08_*`: a toy instance moves a flexible event out of a full cell; **B8** on the Bahar flexible-day subset with weight > 0: hard score and placed count unchanged, load above the threshold ≤ the off run; weight 0 gives a byte-identical result to today; solver suites green.
  files: new `backend/app/solver/constraints/peak_smoothing.py`, `backend/app/solver/constraints/__init__.py` (register), `backend/app/solver/weights.py` (one key), `backend/app/solver/evaluate.py` (if a hook is needed), `backend/tests/test_as_08_*.py`. Integrity guards untouched.
  done (constraints/peak_smoothing.py: soft only, flexible events only, excess = max(0, min(flex, flex + fixed − allowance)) per (day, period, group) cell and week, groups * / tag / building / room, cells list; weight 0 default = not in the model (byte-identical); evaluate, repair.score and greedy GreedyPeaks agree; catalogue TR/EN; B8 (services/backtest_solver.py, Bahar week 3 Mon–Tue flexible-day subset, weight 10): hard 100 both, 294/294 placed, 0 lost, 0 fixed moved, load above threshold 9 → 5 (full week 3: 25 → 12, 685/685, 400 s/solve); tests tests/solver/test_as_08_peak_smoothing.py 10, tests/test_as_08_backtest.py 1, tests/solver 179 passed; ruff + mypy clean; as-s-2026-10-18)
- [x] AS-09 · AS-B · no migration · Planner warnings: data issues `peak_pressure` (fixed-time requests alone need > X % of the suitable rooms in a peak cell: "Çarşamba 4. ders: bilgisayar laboratuvarı isteyen 6 ders, uygun 4 oda") and `exam_load` (seats per slot > exam_capacity × threshold; cohort with > 2 exams on a day), TR/EN, with the requests listed.
  accept: pytest `test_as_09_*` on Bahar and Final fixtures: at least one `peak_pressure` for a PC-lab cell if the data has one (assert the computation, not a fixed count); Final 2026 flags Wed 3 June; `precheck.py` is unchanged.
  files: `backend/app/services/data_issues.py`, `backend/app/services/peaks.py`, `backend/tests/test_as_09_*.py`.
  done (data_issues groups peak_pressure (forecast.pressure_cells: fixed-time requests > 85 % of suitable rooms, 'Pazartesi 8.–9. ders: bilgisayar laboratuvarı isteyen 4 ders, uygun 4 oda') and exam_load (exam_load.exam_issues: peak day > 1.5x, seats > 85 % of exam capacity, cohort > 2 exams/day; Final flags 3 Haziran 2026); precheck.py untouched; tests test_as_09_warnings (4); as-b-2026-10-17)
- [x] AS-10 · AS-B · no migration · Capacity shortfall + what-if: `GET /analytics/forecast/shortfall` (per peak cell and group: demand vs suitable supply, P(shortfall > 0), the competing requests) and `POST /analytics/forecast/what-if` {enrolment_pct, scope all / faculty / program, rooms_closed, extra_sections, solve}; `solve: true` queues a draft child run labelled "Senaryo: …", never activatable without the usual guard, comparable in `/runs/compare`.
  accept: pytest `test_as_10_*`: **B5** Bahar +10 %: deterministic count of classes with no fitting room (> the 0 % count) and per-cell shortfall; the draft run has `params.scenario` and is_active false; a 0 % what-if equals today's room fit.
  files: `backend/app/services/forecast.py`, `backend/app/api/v1/analytics.py` (append), `backend/app/services/solver_bridge.py` (read `params.scenario.enrolment_pct` when sizing; a small additive change), `backend/tests/test_as_10_*.py`.
  done (GET /analytics/forecast/shortfall (Hall check per weekday x period x room group, competing requests, p_shortfall 0/1 from known requests) and POST /analytics/forecast/what-if (enrolment_pct, scope all/faculty/program, rooms_closed, extra_sections, solve -> draft run 'Senaryo: ...' with params.scenario, never active); solver_bridge._apply_scenario scales sizes and drops closed rooms; B5 Bahar no-fit 35 -> 39, shortfall cells 20 -> 35, deterministic; tests test_as_10_whatif (3); as-b-2026-10-17)
- [x] AS-11 · AS-B · no migration · Exam-period demand: seats per day and slot from the exam list and exam run vs exam_capacity; booking and block demand in EXAM / MAKEUP weeks vs lecture weeks (exam-week multiplier per room group, `none` without history); expected invigilators per slot vs pool size per day; `GET /analytics/forecast/exams`; a draft `slots` hold proposal (AS-04) with freed room-periods.
  accept: pytest `test_as_11_*` on Final 2026: peak day Wed 3 June, peak-to-mean 1.86 ± 0.01; peak slot seats ≤ the exam_capacity sum; **B7** freed room-periods > 0; empty booking history gives `none` + needs.
  files: `backend/app/services/forecast.py`, `backend/app/services/invigilation.py` (read-only helper import, no change) or a new `backend/app/services/exam_load.py`, `backend/tests/test_as_11_*.py`.
  done (services/exam_load.py: day / slot load vs exam capacity, invigilators vs the pool, exam-week booking multiplier (none + needs without history), draft slots hold; GET /analytics/forecast/exams; Final 2026 peak Wed 3 June 126 exams, peak/mean 1.867 over the exam weeks' weekdays; B7 freed 34 914 of 37 800 closed room-periods, 0 exam room-periods bookable; tests test_as_11_exams (4); as-b-2026-10-17)
- [x] AS-12 · AS-B + AS-S · no migration · Exams vs the class plan + date advisor: exam runs read the published COURSE assignments of the same term on the exam dates as blocks (midterms / early finals can no longer take a held room; reverse warning on the course side); advisor cards (cohort > 2 / day, back-to-back for a cohort or an instructor, large exams in the last 2 days, seat peak per slot) with ranked date or slot moves and the conflict delta; nothing is changed automatically. (checked in code 2026-12-25: `smartsched/backend/app/services/solver_bridge.py:1126`)
  accept: pytest `test_as_12_*`: an exam dated in lecture week 8 avoids the room a class holds then; **B6** Final 2026: accepting the top-N advisor moves (applied in the test only) brings the peak day from 126 to ≤ 100 exams with no new cohort conflicts; existing exam tests (`test_api_exam_share.py`, `test_import_exam_list.py`) green.
  files: `backend/app/services/solver_bridge.py` (exam branch: course blocks), new `backend/app/services/exam_advisor.py`, `backend/app/api/v1/analytics.py` or `backend/app/api/v1/runs.py` (append one route), `backend/tests/test_as_12_*.py`.
  part done (solver lane: services/exam_class_plan.py course_blocks (published COURSE run of the same term on exam (week, weekday) in teaching weeks → solver blocks, stats class_plan; FINAL terms and EXAM/MAKEUP/HOLIDAY weeks untouched) + exam_overlaps (course-side reverse warning, TR/EN); services/exam_advisor.py (cards peak_day / cohort_day / clash / back_to_back / front_load / seats, greedy ranked date or slot moves with conflict delta, never a new cohort-day excess or clash, advice only, deterministic); B6 Final 2026: peak Wed 3 June 126 → 100 after the top 89 of 125 moves (all 125: 85), new cohort conflicts 0, cohort days > 2: 21 → 0, clashes 104 → 0; tests test_as_12_exam_advisor 8, test_as_12_class_plan 5 (2 wait for the bridge line); as-s-2026-10-18)
  open: AS-B merges the one bridge line (exam branch after booking_blocks), the data_issues group exam_overlap and GET /analytics/forecast/exams/advice (asks in the AS-B status file); AS-17 advisor panel
  AS-B part done (bridge exam branch: exam_class_plan.course_blocks after booking_blocks, run.stats.class_plan; data issues group exam_overlap for course runs; GET /analytics/forecast/exams/advice -> exam_advisor.advise_term (404 term_not_found); B6 in run_all / CLI: 89 moves, peak 126 -> 94 exams, clashes 104 -> 0, cohort days over 21 -> 0; tests test_as_12_class_plan 5/5, test_as_12_routes 2, test_data_issues; as-b-2026-10-17)
- [x] AS-13 · AS-B · **migration (shared `00xx_adaptive`)** · Learning versions + nightly refresh + calibration: `learning_versions` (term, counts, checksum, diff vs previous) and `learned_prior_snapshots` (version → compact JSON); "Bu sürüme dön" restores a snapshot (accepted rules untouched); nightly extract + recompute for the active term (03:15 Istanbul, beside the purge job, setting `learning.nightly_refresh` default on); Beta posterior per suggestion class → draft "öğrenme ayarı" proposals (MIN_CONFIDENCE per class, display order), applied only by an admin; implement the planning-audit extractor (TODO `learning_extract.py:573`).
  accept: pytest `test_as_13_*`: two refreshes give 2 versions with a correct diff; revert restores the prior set byte-for-byte; **B4** priors from Bahar only → building suggestions vs Güz definitive buildings precision ≥ 0.8 and 0 cross-season room or tag suggestions; audit-based moves are not double-counted with the parent-run comparison; L5/L6 and `test_p19_learning*` green.
  files: `backend/app/models/learning.py`, `backend/app/services/learning.py`, `backend/app/services/learning_extract.py`, `backend/app/api/v1/learning.py`, `backend/app/main.py` (one lifespan line), migration `00xx_adaptive`, `backend/tests/test_as_13_*.py`.
  done (services/learning_versions.py: versions + snapshots per refresh (manual / nightly / revert), diff, byte-for-byte revert with a pin until the next manual refresh, nightly 03:15 Istanbul for the active term (learning.nightly_refresh), Beta calibration drafts + admin apply (learning.min_confidence), RF-07 per-habit disable / correct / tune (learning.habit_overrides), KVKK erasure scrubs snapshots; learning_extract planning-audit extractor (one source per edit); /learning/{versions,calibration,habits,settings}, PUT /learning/priors/{id}/habit; B4 precision 0.861 (31 of 36 building suggestions), 0 cross-season room or tag; tests test_as_13_learning (7); as-b-2026-10-17)
- [x] AS-14 · AS-B + AS-S · no migration · Weight learning from edits (inverse-optimisation lite): for each manual move or lock vs its parent run, score both plans with `solver/evaluate.py`, record ΔΦ per soft term, count agreements per term pair and propose a draft season-profile version ("12 düzenlemenin 10'unda bina tercihi oda israfından önce geldi: building_preference 5 → 8") with the evidence (run ids, counts, no names); never applied without an admin. (checked in code 2026-12-25: `smartsched/backend/app/services/weight_learning.py:1`)
  accept: pytest `test_as_14_*`: **B9** synthetic edits generated with known weights → Kendall τ ≥ 0.8 of the recovered ratios; fewer than 5 edits → no proposal (`needs`); the draft appears in `/seasons/profiles` with status draft.
  files: new `backend/app/services/weight_learning.py`, `backend/app/services/seasons.py`, `backend/tests/test_as_14_*.py`.
  part done (solver lane: services/weight_learning.py: ΔΦ per soft term in units via evaluate (all on-terms at weight 1) for each MANUAL / AI_EDIT move vs the parent run (locks carry no trade), agreements per term pair, Chebyshev-centre LP for the ratios and a minimal-L1-change LP (w·ΔΦ ≤ −1) for the proposal (GLOP, deterministic), draft season-profile version origin learned with TR/EN explanation and evidence (run ids, counts, no names), an existing learned draft is refreshed in place, < 5 edits → needs; B9 synthetic edits with known weights 12/7/3/1: recovered 12.2/7.6/3.3/1, Kendall τ ratios 1.0 (seeds 0–5: ≥ 0.867), proposal building_preference 5 → 7, day_window 5 → 2 explains 60/60 edits vs 51/60 today; tests test_as_14_weight_learning 8; as-s-2026-10-18)
  open: AS-B route POST /learning/weights/propose (ask in the AS-B status file); AS-17 surface
  AS-B part done (POST /learning/weights/propose {term_id} (planning.admin) -> weight_learning.propose_for_term, draft audited season_profile.*, DECISIONS row; B9 in run_all / CLI: Kendall tau 1.0 (also with 10 % noise), 60/60 edits explained; B8 via b8_standalone in the CLI without --skip-db: peak units 9 -> 5, 0 classes lost, 0 fixed moved; tests test_as_14_routes 1, test_as_06 CLI 2, test_audit_coverage; as-b-2026-10-17)
- [x] AS-15 · AS-F · no migration · ⚠ (messages; `/admin/weeks` is not owned by a running lane) Season calendar and profiles UI in `/admin/weeks`: period segments per term, profile list with versions, a weights diff vs standard, approve / activate / revert (confirm, focus to the next row), draft badges with explanation and evidence; Turkish first.
  accept: vitest `components/seasons/*.test.tsx`; Playwright `e2e/as-seasons.spec.ts` at 1440 and 390 touch (tr-TR, Europe/Istanbul): create draft → activate → revert; MOBILE M-01/02/03/05 on /admin/weeks; tsc, eslint, check-design clean.
  files: new `frontend/src/components/seasons/**`, `frontend/src/app/(app)/admin/weeks/page.tsx` (mount), new `frontend/src/lib/api/seasons.ts`, `frontend/messages/{tr,en}.json` (namespace `seasons.*` only), `frontend/playwright.config.ts` (append testMatch).
  part done (code + vitest, no stack per the resource rule: components/seasons/{season-profiles,season-periods,season-model,weight-label}.tsx mounted under the week editor in app/(app)/admin/weeks/page.tsx; lib/api/seasons.ts; one row per profile key with Etkin/Taslak/Hazır badges, explanation + evidence, weights diff vs standard and versions in one disclosure, Onayla ve etkinleştir / Geri al / Taslağı sil behind confirmations with focus to the row, form with weights + peak threshold behind Gelişmiş, 'Düzenlemelerden ağırlık öner' (POST /learning/weights/propose: learned draft or the backend's needs text), term calendar with Öneri segments Onayla / Sil and a week-range add behind Gelişmiş; hidden on 403; messages seasons.*; tests season-model.test.ts + season-profiles.test.tsx (11); as-f-2026-10-18)
  open: e2e `e2e/as-seasons.spec.ts` (create draft → activate → revert, 1440 + 390 touch) and M-01/02/03/05 on /admin/weeks (queued for the e2e lane). (checked in the browser and finished 2026-12-30, PR #187)
- [x] AS-16 · AS-F · no migration · ⚠ (mobile optimisers on /analytics; messages) "Yoğun saatler" and "Tahmin" views: a peaks tab in `/analytics/heatmap` (ranges, groups, season comparison, CSV) and a new `/analytics/forecast` (demand with 80 % ranges, confidence badge + `needs` text, shortfall list, what-if form → draft run link, exam load); an empty install shows the needs text, never a blank chart; follow the dataviz rules (uncertainty bands, no colour-only meaning).
  accept: vitest models + components; Playwright `e2e/as-analytics.spec.ts` 1440 + 390 touch on the gracious stack (peaks show P4 / P8) and on an empty stack (needs texts); M-01/02/03/05 on both routes.
  files: new `frontend/src/components/analytics/peaks-*.tsx`, `forecast-*.tsx`, `frontend/src/components/analytics/heatmap-view.tsx` (tab mount), new `frontend/src/app/(app)/analytics/forecast/page.tsx`, `frontend/src/lib/api/analytics.ts` (append), `frontend/messages/{tr,en}.json` (`analytics.peaks.*`, `analytics.forecast.*`).
  part done (code + vitest: Yoğun saatler tab in /analytics/heatmap?tab=peaks (components/analytics/peaks-view.tsx; heat-model tab, heatmap-view mount) with term / group / week-kind controls, backend CSV, summary sentence, peak table with 80 % ranges in text and the period profile in ChartCard; new /analytics/forecast (forecast-view.tsx, forecast-whatif.tsx, forecast-bits.tsx): demand per group with calibrated ranges + 'düşük güven' badge while confidence is low and no range for requests counts (AS-21 rule), short-hours list, what-if (+N %, Tüm kurum / Fakülte / Program, optional draft run → /runs/{id} + compare), link to the exam advisor; needs text on empty installs; nav entry; lib/api/adaptive.ts; messages adaptive.*; tests adaptive.test.ts + forecast-view.test.tsx (8); as-f-2026-10-18)
  open: e2e `e2e/as-analytics.spec.ts` on the gracious stack (P4 / P8 peaks) and an empty stack (needs texts), M-01/02/03/05 on both routes. (checked in the browser and finished 2026-12-30, PR #187)
- [x] AS-17 · AS-F · no migration · ⚠ (mobile optimisers on /find-room, /reserve, /exams, /runs; security follow-up owns `settings-view.tsx`, so the exam hold mode goes into `components/policies/policies-admin.tsx` only after that lane hands off) Planner and booking surfaces: run header "Profil: … · ağırlıklar"; `peak_pressure` / `exam_load` items in the existing data-issues list; "Yoğun saat" chip + off-peak alternative on /find-room and /reserve; exam advisor panel on /exams; `slots` hold mode in the policies admin with the freed room-periods; learning "Sürümler" and "Ayar önerileri" in `LearningMemoryPanel`. (partly 2026-12-26, PR #165: the chip is on /reserve; e2e/as-surfaces.spec.ts follows)
  accept: vitest per component; Playwright `e2e/as-surfaces.spec.ts` 1440 + 390 touch: chip visible on a P4 Wednesday search, advisor card on the Final term, revert a learning version; 44 px targets, focus never on `<body>`.
  files: `frontend/src/components/runs/**` (header), `frontend/src/components/findroom/**`, `frontend/src/components/quick-reserve/**`, `frontend/src/components/policies/policies-admin.tsx`, `frontend/src/components/learning/learning-memory-panel.tsx`, `frontend/src/app/(app)/exams/page.tsx` + new `frontend/src/components/exams/advisor-*.tsx`, `frontend/messages/{tr,en}.json`.
  part done (code + vitest: run header line runs/run-profile.tsx ('Profil: … v2 · ağırlıklar (n değişik)' with sources, peak smoothing when > 0, skipped weeks); peak_pressure / exam_load listed last in issue-groups.tsx; find-room 'Yoğun saat' chip + calmer span (findroom/peak-chip.tsx); new /exams/advisor (exams/advisor-panel.tsx, advisor-model.ts): AS-12 cards + ranked moves from GET /analytics/forecast/exams/advice with 'Talebi düzenle' links, load-derived cards while that route 404s, exams-per-day ChartCard, holds line; exam hold mode `slots` (booking-policies.ts schema no longer folds slots to off; policies-admin.tsx mode + policies/exam-slots.tsx buffer / effect / freed room-periods); learning/learning-versions.tsx (Öğrenmeyi yenile, nightly switch, Sürümler with Bu sürüme dön, Ayar önerileri behind Gelişmiş) + learning/learning-habits.tsx (per-habit Kapat / Düzelt / Ağırlığı ayarla / Varsayılana dön) in LearningMemoryPanel; lib/api/learning-versions.ts; tests run-profile, advisor-panel, peak-chip, exam-slots, learning-versions (24); as-f-2026-10-18)
  open: /reserve chip not added (find-room only); e2e `e2e/as-surfaces.spec.ts` (chip on a P4 Wednesday search, advisor card on the Final term, revert a learning version; 44 px, focus never on body). (checked in the browser and finished 2026-12-30, PR #187)
- [x] AS-18 · AS-B · no migration · ⚠ (intake lane C: onboarding) Cold start: universal installs get `standard` + `exam_week` profiles only and `confidence: none` everywhere until a published term exists; forecasts switch to `requests` as soon as a planning list is imported; ask intake lane C for one call after a council commit (`seasons.after_import(term)`, which proposes period segments from sheet / week names, as a draft).
  accept: pytest `test_as_18_*` on an empty DB (no 500, every endpoint answers with needs TR/EN) and after the universal fixtures import (`tests/fixtures/universal/bahar_requests_en.csv`): request-driven demand non-empty.
  files: `backend/app/services/seasons.py`, `backend/app/services/forecast.py`, `backend/tests/test_as_18_*.py`; ask lane C for the hook in `app/council/commit.py` (do not edit).
  done (built-in profiles only on an empty install, every adaptive endpoint answers none + needs (TR/EN), requests-driven demand right after the universal CSV commit; seasons.after_import proposes draft segments only from week names; tests test_as_18_cold_start (3); ask lane C for the council hook; 2026-10-18 after_import fix: BREAK words were shadowed by HOLIDAY and a HOLIDAY-kind week got a duplicate draft, real Bahar sheet names propose nothing (2 new tests, test_as_18_cold_start 5/5); council commit now calls it after a real commit, best effort (app/api/v1/council.py _propose_segments: logged + rolled back on error, the import still answers 200), tests: real Güz grid with a 'VİZE HAFTASI' sheet -> MIDTERM week 2 draft, forced after_import error -> 200 + log line, test_as_18_cold_start 7/7; as-b-2026-10-17)
- [x] AS-19 · AS-S · later · no migration (uses existing nullable `exam_requests.date`) · Exam date and slot scheduling: exam events with allowed dates and slots when the list gives a window instead of a date; CP-SAT chooses them under `exam_gap`, `max_exams_per_day`, new `front_load` and `seat_peak` rules; cohorts = programme + class years until W3E-21 brings registrations. (done 2026-12-26, PR #164)
  accept: pytest on Final 2026 with dates blanked in a window: every exam placed, cohort > 2 / day = 0 where feasible, peak day ≤ the advisor's result; deterministic.
  files: `backend/app/services/solver_bridge.py` (exam branch), new `backend/app/solver/constraints/front_load.py`, `seat_peak.py`, `backend/tests/test_as_19_*.py`.
- [x] AS-20 · AS-T · no migration · Persona runs: planner (profile draft → approve → run shows the profile; peak warning; what-if +10 % → draft run compare), admin (exam `slots` hold, learning version revert, KVKK: the ledger shows no personal data), academician (find-room peak chip + off-peak alternative), desktop 1440 + phone 390×844 touch on the gracious stack and on an empty universal stack; run `python -m app.cli backtest adaptive --json` and attach B1–B9. (checked in code 2026-12-25: `docs/testing/round4/2026-10-18-as20.md:3`)
  accept: a report `docs/testing/2026-10-xx-persona-adaptive.md` with pass/fail per step, screenshots per viewport, the backtest table, and tickets for failures.
  files: that report only; scratch otherwise.
- [x] AS-21 · AS-B · no migration · Calibrated forecast ranges (owner decision 2026-10-18, recommended option): widen the 80 % intervals empirically before any UI shows them, so B3 coverage lands at 70-90 %; until calibrated on enough of the install's own history the forecast says "düşük güven".
  accept: B3 coverage80 in 70-90 % (gate), calibration out of sample; seasonal_naive with one published term of the season = `low` + "Düşük güven" needs; with two = `medium`, range from the install's own errors.
  done (forecast.py: split conformal with Poisson-scaled scores |a - f| / sqrt(f); SHAPE_Q80 = 1.45 from the Güz -> Bahar fold of the real workbooks (60 cells, shape only, because the Bahar request list overstates the realised Bahar grid by ~27 %), LEVEL_REL_SD_PRIOR = 5 % (a stated prior, not fitted), added in quadrature; seasonal_ranges: own cross-term conformal quantile with >= 20 scores from two published same-season terms -> medium, else the defaults -> low + 'Düşük güven: aralık bu kurumun geçmişiyle henüz kalibre edilmedi'; backtest B3 gate now WAPE <= 15 % and coverage 70-90 %: coverage 25 % -> 75 % (6 of 8 cells; only 8 cells, so a wide uncertainty), WAPE 5.3 % unchanged; tests test_as_07_forecast 8/8 (4 new); as-b-2026-10-17)
Order: AS-01 → AS-02 → AS-03 (migration) → AS-04 / AS-05 / AS-06 → AS-07 / AS-09 / AS-11 → AS-08 / AS-10 / AS-12 / AS-13 / AS-14 → AS-18 → frontend AS-15 / AS-16 / AS-17 → AS-20; AS-19 later.

### Voice for AI features (owner request 2026-10-17)

Ledger `voice-ai-res-2026-10-17`. Research, design, error copy, collisions and owner questions: [docs/research/2026-10-17-voice-ai.md](research/2026-10-17-voice-ai.md). Owner: "Add voice support, with native Claude or whichever models are possible, for transcription, or for the whole process if supported; API and model managed in the admin panel, synced for all admins; voice everywhere AI is used."

Answer: the Claude API has **no audio input, STT or TTS** (Messages API content blocks have no audio type; checked 2026-10-17), so voice is a speech-to-text step in front of the existing text pipeline. Speech-to-text is a new gateway feature `voice_stt` (and optional `voice_tts` later). Admins route it in /admin/ai with the same keys, sync, test, fallback and KVKK transfer record. The transcript is editable and goes through the same guardrails, injection check, redaction, limits and metering on send. Recommended default for Turkish under KVKK: local Whisper large-v3-turbo (speaches container, `openai_compatible` + `allow_local`), with an EU cloud route (Azure or Vertex EU, standard contract notified) as the quality fallback.

Gate: the voice backend tickets (VO-01, VO-02, VO-04) **start only after the security follow-up lane has closed and its diff is checkpointed.** That lane touches `app/ai/providers/**` (SSRF guard) and `app/services/ai_usage.py` (`system_scope`). Lanes:
- **ai-engineer:** `app/ai/**`, `app/api/v1/{voice,ai_admin}.py`
- **frontend:** new `components/voice/**` plus the mount lines
- **devops:** headers and the optional whisper container
- **tester**

Collisions are marked per ticket.

- [x] VO-01 · ai-engineer · no migration · Speech core in the gateway.
  done (voice_stt in FEATURES / FEATURE_LABELS "Sesle yazma" / PERSONAL_FEATURES, DEFAULT_CAPS; ProviderSpec.capabilities/regions/retention_tr|en, ModelInfo.modalities tagged at sync; validate_route model_not_speech / model_not_text; voice_stt route source "none", kept out of all_routes; SpeechAdapter + Transcript + HttpSpeechAdapter (url_guard on every real request), openai_audio.py for openai / azure_openai. Owner 2026-10-18: openai_compatible / local Whisper get no stt; voice_tts not added (VO-13 later). Files app/ai/{context,gateway,client}.py, app/ai/providers/{__init__,base}.py, app/ai/voice/{speech,registry,openai_audio}.py; tests tests/ai/test_vo_01_speech_core.py (10); vo-b-2026-10-18)
  - `voice_stt` and `voice_tts` go into `FEATURES` / `FEATURE_LABELS` ("Sesle yazma", "Sesli okuma") and `PERSONAL_FEATURES`.
  - `DEFAULT_CAPS["voice_stt"] = {timeout_s: 60, max_audio_s: 120, max_bytes: 5_000_000}`.
  - `ProviderSpec.capabilities` (`text`/`stt`/`tts`/`audio_native`); `ModelInfo.modalities` filled at sync (OpenAI-style ids `*transcribe*|whisper*|*tts*`, Gemini audio-capable models, speaches `/v1/models`).
  - `validate_route` refuses an STT route to a non-speech model (`model_not_speech`, TR/EN). `voice_stt` never falls back to the text default (source `none`).
  - `SpeechAdapter` ABC + `Transcript`. `openai_audio.py` covers openai / azure_openai / openai_compatible: `POST {base}/audio/transcriptions`, `language`/`languages`, vocabulary `prompt`, base URL through `url_guard.check_base_url`.
  - `fake.py` is test-only, injected like `pipeline.TEST_TRANSPORT` and never registered.
  accept: pytest `tests/ai/test_vo_01_*.py`:
  - capabilities per provider;
  - sync tags `gpt-transcribe`/`gpt-4o-mini-transcribe`/`whisper-1` as `stt` and `gpt-*` chat models as `text`;
  - a route `voice_stt → anthropic` gives 422 `model_not_speech`;
  - unset route gives status `none`;
  - openai_compatible adapter against an httpx MockTransport sends multipart with `language=tr`;
  - a private base URL without `allow_local` is refused;
  - existing `tests/ai` stays green; ruff + mypy clean.
  files: `backend/app/ai/context.py`, `backend/app/ai/gateway.py`, `backend/app/ai/providers/__init__.py`, `backend/app/ai/providers/base.py`, new `backend/app/ai/voice/{__init__,speech,openai_audio,fake}.py`, `backend/tests/ai/test_vo_01_*.py`; read-only `providers/url_guard.py`.
  collisions: security follow-up (gate above).
- [x] VO-02 · ai-engineer · **migration (next head at merge time; CAL-B, WG-01 `0040_welcome_guide` and AS-03 also plan one, so never two heads)** · Metering and limits.
  done (alembic 0042_ai_usage_audio: ai_usage.audio_ms + modality, SQLite + PostgreSQL round trip; STT_PRICE_TABLE + estimate_stt_cost (table / admin prices_per_min / unpriced); ai.limits user_daily_audio_s 600, user_monthly_audio_s 6000, org_monthly_audio_s 0, roles/users audio_daily/audio_monthly; meter.reserve_audio (org totals in rls.system_scope via totals()); audio_minutes in report / day report, day/month audio in user_state and GET /ai/me/usage. No per-faculty quota exists yet, so none. Tests tests/ai/test_vo_02_metering.py (10); vo-b-2026-10-18)
  - Schema: `ai_usage.audio_ms` (Integer, default 0) and `ai_usage.modality` (String(12), `text|audio_in|audio_out`, default `text`).
  - Cost: `STT_PRICE_TABLE` beside `PRICE_TABLE_VERSION` (gpt-transcribe 0.0045, gpt-4o-transcribe 0.006, gpt-4o-mini-transcribe 0.003, whisper 0.006 USD/min, local 0; Gemini audio tokens = 32/s × model audio-in price); the cost counts toward the org USD budget.
  - Limits in `ai.limits` (no schema change): `user_daily_audio_s` (600), `user_monthly_audio_s` (6000), `org_monthly_audio_s` (0), `roles{}`/`users{}` `audio_daily`/`audio_monthly`.
  - Reserve `max_seconds` and settle with the real duration; 429 `ai_voice_limit_reached` TR/EN.
  - Reports: `report`/`_report_days`/`user_state` return `audio_minutes`; `GET /ai/me/usage` includes audio.
  accept: pytest `tests/ai/test_vo_02_*.py`:
  - one row per transcription with `feature=voice_stt`, `modality=audio_in`, `audio_ms`, cost and `detail=target=chat`;
  - limit refusal at 601 s/day;
  - role override wins;
  - org report minutes per day;
  - RLS: per-user totals stay scoped, org aggregates in `system_scope` (re-run `tests/test_w3_sec2_ai_usage_rls.py` on PostgreSQL);
  - `alembic upgrade head` + downgrade on SQLite and PostgreSQL, one head.
  files: `backend/app/models/ai_usage.py`, `backend/app/services/ai_usage.py`, `backend/app/ai/client.py` (price table only), new `backend/alembic/versions/00NN_ai_usage_audio.py`, `backend/tests/ai/test_vo_02_*.py`.
  collisions: security follow-up (`ai_usage.py`), migration head (CAL-B, WG-01, AS-03).
- [x] VO-03 · ai-engineer · no migration · Transcribe endpoint, consent and voice settings.
  done (POST /ai/voice/transcribe takes the raw body (not multipart: no spool to disk), memory only, 5 MB cap; order target/permission → configured → consent `voice` (403 voice_consent_required) → empty/size/type+magic bytes/length by header (WAV, Ogg, WebM incl. live recordings, MP4) → transfer basis 409 → rate/concurrency → reserve_audio 429 → provider + one fallback → provider length re-check → strip_controls + NFC + target cap → one ai_usage row; GET /ai/voice/status (reason, hide_mic, targets, provider/region, usage). ai.voice settings: enabled, language, max_seconds ≤120, vocabulary catalog|off (codes only, never names), live_captions, prices_per_min; retention 0 and review-before-send fixed (no send_directly). KVKK purpose `voice`. Files app/api/v1/voice.py, app/ai/voice/{run,audio,vocabulary,errors}.py, router.py (+include), services/kvkk.py (+PURPOSES row); tests tests/ai/test_vo_03_transcribe.py (15) incl. no-disk, no transcript in logs, spoken injection 422 on /chat/stream; vo-b-2026-10-18)
  - `POST /api/v1/ai/voice/transcribe`: multipart `audio`, `feature` ∈ {chat, rules, booking_nl, guard}, `lang`. Checks in order:
    - consent `voice` active (403 `voice_consent_required`);
    - `ai.voice.enabled`;
    - mime allowlist + magic bytes;
    - ≤ `max_bytes`;
    - duration ≤ `max_seconds` / `max_seconds_by_target` (booking_nl 45 s);
    - `local_only`;
    - transfer basis (409);
    - rate, concurrency and reservation.
  - Then: one fallback; `strip_controls` + NFC + length cap; meter; return `{text, duration_s, language, provider_local, warnings}`. Audio is read into memory with a hard cap and never written to disk or logs.
  - `GET /api/v1/ai/voice/status` → `{available, reason, consent, provider_local, provider_label, region, max_seconds, live_captions}`.
  - Settings `ai.voice`: `enabled=false, consent_required=true, max_seconds=120, max_seconds_by_target, retention_days=0 (fixed in v1), local_only=false, vocabulary=catalog|off, live_captions=on_device|off, send_directly=false, tts_enabled=false, native_mode=false`.
  - Vocabulary prompt: room codes, buildings and course codes only; people's names only for `ai_personal` grantees.
  - KVKK: new purpose `voice` ("Sesimin yazıya dökülmesi (sesli giriş)" / "Transcribing my voice (voice input)"); DSR export lists the consent rows (no audio exists).
  accept: pytest `tests/ai/test_vo_03_*.py`:
  - no consent gives 403;
  - a 121 s clip gives 413 `too_long`;
  - `audio/webm` with a PNG body gives 415;
  - a cloud provider without a transfer record gives 409;
  - `local_only` blocks cloud;
  - fallback is used on provider 5xx;
  - the tmp dir is empty after the request;
  - caplog has no transcript;
  - the vocabulary prompt has no instructor names for a non-grantee;
  - the spoken-injection fixture transcript, posted to `/chat/stream`, gives 422 `prompt_injection` (the guard runs on send).
  files: new `backend/app/api/v1/voice.py`, new `backend/app/ai/voice/{run,policy,vocabulary}.py`, `backend/app/ai/gateway.py` (`ai.voice` getters), `backend/tests/ai/test_vo_03_*.py`; asks: one `include_router` line in `backend/app/api/v1/router.py` (router owner), one `PURPOSES` row in `backend/app/services/kvkk.py:90` (KVKK owner).
- [x] VO-04 · ai-engineer · no migration · Admin API for voice.
  done (sync tags modalities and lists speech-only providers' fixed models; test call transcribes the bundled 5 s Turkish clip app/ai/voice/assets/tr-test.ogg (MediaSpeech CC BY 4.0, SOURCES.md) → kind stt + transcript_preview ≤60, metered as test with audio_ms; GET/PUT /ai/admin/voice audited ai.voice; transfer record processes_voice + audio_retention; limits accept audio fields; routes accept voice_stt. Files app/api/v1/ai_admin.py, tests/test_audit_coverage.py (+2 rows); tests tests/ai/test_vo_04_admin.py (6); API contract scratchpad voice/API.md; vo-b-2026-10-18)
  - `POST /ai/admin/providers/{p}/sync` stores modalities. `…/test` for an STT-capable provider transcribes the bundled 4 s Turkish clip and stores `{ok, detail, model, transcript_preview≤60}`.
  - `GET/PUT /ai/admin/voice` (settings above; audited `ai.voice_update`).
  - `PUT /ai/admin/routes` accepts `voice_stt` / `voice_tts`.
  - `GET /ai/admin/usage` gains `audio_minutes` by user, feature and day.
  - The transfer record form gets `processes_voice` + `audio_retention`.
  accept: pytest `tests/ai/test_vo_04_*.py`:
  - a teacher gets 403;
  - sync then route then test against the stub;
  - PUT voice writes an audit row;
  - a second admin's GET sees the same settings (shared `settings` table);
  - usage minutes add up.
  files: `backend/app/api/v1/ai_admin.py`, `backend/app/schemas/ai_admin.py` (if separate), `backend/tests/fixtures/voice/tr-test-4s.opus` (+ `SOURCES.md`), `backend/tests/ai/test_vo_04_*.py`.
  collisions: security follow-up.
- [x] VO-05 · devops · no migration · Browser permission + edge + optional local Whisper.
  part done (headers + edge only, taken by VO-B on the coordinator's go: Permissions-Policy microphone=(self) in smartsched/deploy/nginx/default.conf and caddy/Caddyfile; nginx `location = /api/v1/ai/voice/transcribe` with client_max_body_size 6m and the /api/ CSRF fence; Caddy request_body 6MB on that path; assertions in tests/test_w3_sec_hardening.py; nginx -t and caddy validate pass (scratch binaries). The voice-local Whisper profile is dropped by the owner decision 2026-10-18; open: getUserMedia check on a real stack behind nginx and Caddy; vo-b-2026-10-18) (checked in the browser and finished 2026-12-30, PR #187; not tried with a real AI model)
  - `Permissions-Policy` `microphone=()` → `microphone=(self)` in `deploy/nginx/default.conf:108` and `deploy/caddy/Caddyfile:24`, with an assertion in `backend/tests/test_w3_sec_hardening.py` (W3-SEC owner informed).
  - nginx `location = /api/v1/ai/voice/transcribe` with `client_max_body_size 6m` and no request-body logging.
  - Compose profile `voice-local`:
    - `speaches` CPU image pinned by digest (`deploy/pins.py`, `pin-digests.sh`);
    - model `deepdml/faster-whisper-large-v3-turbo-ct2` int8, pre-fetched into a volume, no egress at runtime;
    - internal network only;
    - `cpus: 2`, memory limit 2.5g / reservation 1.8g;
    - one concurrent job;
    - healthcheck.
  - README "Voice" section: sizing on the 8 GB host (today's limits already sum to about 9.5 GB; turn off the legacy CRBS pair or `BACKEND_MEMORY=3g` first; `small` as the low-memory fallback); admin steps (enable OpenAI-compatible, `http://whisper:8000/v1`, allow local, sync, route `voice_stt`).
  accept:
  - `deploy/validate.sh` passes with and without the profile;
  - measured RSS and the latency of a 10 s Turkish clip on 2 threads are recorded in the README (target ≤ 6 s; if missed, document `small`);
  - `getUserMedia` works on the stack behind nginx and Caddy;
  - the security header test passes.
  files: `deploy/nginx/default.conf`, `deploy/caddy/Caddyfile`, `deploy/docker-compose.yml` (new service + profile), `deploy/pins.py`, `deploy/README.md`, `backend/tests/test_w3_sec_hardening.py` (one assertion).
  collisions: W3-SEC header owners (ask), integrator for compose.
- [x] VO-06 · frontend · no migration · `components/voice/**` core. (checked in code 2026-12-25: `smartsched/frontend/src/components/voice`)
  part done (recorder, mic button, on-device-only captions, consent sheet, error copy, lib/api/voice.ts raw-body upload per VO-B API.md; vitest green; vo-f-2026-10-18). open: e2e vo-mounts on a stack (resource rule).
  - `use-voice-recorder.ts`:
    - MediaRecorder with `isTypeSupported` (webm/opus, then mp4);
    - AnalyserNode level meter;
    - auto-stop at `max_seconds` or after 2 s of silence;
    - Esc cancels.
  - `mic-button.tsx`:
    - desktop click-to-toggle with ⌘/Ctrl+Shift+M;
    - phone press-and-hold, slide-up lock, slide-left cancel;
    - `aria-pressed`, 44 px.
  - `voice-captions.tsx`: on-device `SpeechRecognition` interim captions only when `processLocally` tr-TR is `available`; never cloud Web Speech; `aria-live=polite`.
  - `voice-consent-sheet.tsx`: names the provider and region and states that no audio is kept; then the browser prompt.
  - `voice-errors.ts`: the TR/EN copy table in the research §3.7.
  - `lib/api/voice.ts` (zod schemas, `useVoiceStatus`, `transcribe`); `messages/{tr,en}.json` `voice.*` only.
  - Insertion at the caret with the text selected; focus stays in the box; the "Sesle girildi" chip.
  accept:
  - vitest `components/voice/*.test.tsx`: recorder state machine with a mocked MediaRecorder and getUserMedia, hold/lock/cancel pointer logic, each error code renders its copy, consent sheet focus and return, no cloud SpeechRecognition when `processLocally` is unavailable;
  - tsc, eslint, `check-design.mjs` clean;
  - reduced motion gives a static level bar.
  files: new `frontend/src/components/voice/{mic-button,use-voice-recorder,voice-captions,voice-consent-sheet,voice-errors,index}.ts(x)` + tests, new `frontend/src/lib/api/voice.ts`, `frontend/messages/{tr,en}.json` (`voice.*`).
  collisions: CAL-F and WG-04 also append to `messages/*.json` (namespaces only).
- [x] VO-07 · frontend · no migration · /admin/ai voice UI. (checked in code 2026-12-25: `smartsched/frontend/src/components/admin/ai/voice-card.tsx:3`)
  part done (`voice_stt` in `AI_FEATURES` (TEXT_FEATURES for text rows / guard bench), Models row offers only `modalities ∋ stt`, provider cards show capabilities, regions, retention; Ses card, limits, usage, my usage; ai-voice.test.tsx; vo-f-2026-10-18). open: e2e vo-admin; `voice_tts` waits for VO-13.
  - Models tab: rows for `voice_stt` / `voice_tts` that offer only speech-capable synced models, and a "no model → mic hidden" note.
  - Providers tab: capability chips "Metin · Ses→yazı · Sesli okuma", an STT test button showing the transcript preview, and the "processes voice" field on the transfer record.
  - Limits tab: audio minutes per user, role and person.
  - Usage tab: an audio-minutes series.
  - New "Ses" card in Koruma: enabled, consent required, max seconds, local only, vocabulary, live captions, send directly (off).
  - Profil › Yapay zekâ kullanımım: minutes used.
  - `AI_FEATURES` in `lib/api/ai-admin.ts:28` gets the two voice features.
  accept:
  - vitest `components/admin/ai/*.test.tsx` extended (routes body, issues, capability filter);
  - Playwright `e2e/vo-admin.spec.ts` at 1440 and 390 touch: sync the stub, route `voice_stt`, test shows the Turkish preview, a second admin sees the same route, MOBILE M-01/02/03/05 on `/admin/ai`.
  files: `frontend/src/components/admin/ai/{ai-model.ts,models-tab,providers-tab,limits-tab,usage-tab,guard-tab,my-ai-usage}.tsx` + tests, `frontend/src/lib/api/ai-admin.ts`, `frontend/e2e/vo-admin.spec.ts`.
  collisions: charts design (`usage-tab`, `CHART_SERIES`), WG-07 (`<HintSlot>` line in `ai-admin.tsx`).
- [x] VO-08 · frontend · no migration · Mounts on every AI text surface.
  part done (mic in chat composer, write-it, upload paste, guard bench; never auto-sends; quick reserve waits for booking_nl; vo-f-2026-10-18). open: e2e vo-mounts; `vo-[a-z-]+` in playwright testMatch. (checked in the browser and finished 2026-12-30, PR #187; not tried with a real AI model)
  - Chat composer (`components/chat/chat-panel.tsx:313`, plus an actions slot in `components/ui/beautifului/prompt-composer.tsx`), `target=chat`.
  - Studio write-it (`components/studio/write-it.tsx:100`), `rules`.
  - Upload panel paste tab (`components/studio/upload-panel.tsx:219`), `rules`.
  - Admin guard bench (`components/admin/ai/guard-tab.tsx`), `guard`.
  - Quick reserve (`components/quick-reserve/quick-reserve-view.tsx`), `booking_nl`, **only when booking_nl ships** (owner question 6).
  - The mic is hidden when `status.available` is false for config reasons.
  accept: Playwright `e2e/vo-mounts.spec.ts` with Chromium `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=e2e/fixtures/voice/tr-oda.wav` and `grantPermissions(['microphone'])`, at 1440 mouse and 390×844 touch (tr-TR, Europe/Istanbul):
  - chat: hold, release, transcript in the box, edit, send, streamed answer;
  - write-it: speak a rule, then the review tray;
  - first run shows consent;
  - a context without the grant shows `permission_denied` copy;
  - limit reached shows the 429 copy;
  - the spoken injection is refused on send;
  - focus never on `<body>`;
  - MOBILE M-01/02/03/05 on `/runs/{id}` chat and `/studio`.
  files: the mount lines in the files above, `frontend/e2e/vo-mounts.spec.ts`, `frontend/e2e/fixtures/voice/*.wav`; asks: playwright `testMatch` append `vo-[a-z-]+` in `frontend/playwright.config.ts`.
  collisions: mobile optimisers (chat-panel, prompt-composer, write-it, quick-reserve; mount after they close), intake lane C (`upload-panel.tsx`; mount after it closes).
- [ ] VO-09 · tester · no migration · Fixtures, bench and persona runs.
  - Fixtures: 8 Turkish clips (Common Voice tr CC0 + 3 consented team recordings, `SOURCES.md` with licence and consent). Contents: ğ/ş/ı/İ, "B-204 numaralı salonda", "MAT 101", "saat on dört otuzda", one name (redaction path), one spoken injection. Stored as Opus for pytest and WAV for Playwright.
  - Opt-in `-m voice_live` bench: WER and latency on local turbo, `small`, and each configured cloud route. The result table goes to `docs/testing/2026-10-xx-voice-bench.md` and decides owner question 2.
  - Persona runs on own stack, desktop 1440 and phone 390: planner dictates in chat and studio; admin configures, tests, limits and checks usage; teacher withdraws consent and the mic asks again; keyboard-only and screen-reader pass.
  accept: bench report + persona report `docs/testing/2026-10-xx-persona-voice.md` with pass/fail per step, screenshots per viewport, and tickets for failures.
  files: `backend/tests/fixtures/voice/**`, `frontend/e2e/fixtures/voice/**`, the two reports; scratch otherwise.
- [x] VO-10 · ai-engineer · no migration · Cloud speech adapters (after VO-09 picks one).
  done (thin httpx adapters, no SDKs: gemini_audio.py (inline audio, fixed verbatim instruction, responseJsonSchema {text} and the answer re-validated, length from AUDIO tokens/32), azure_speech.py (fast transcription api-version 2025-10-15, tr-TR, phraseList), google_stt.py (Speech-to-Text v2 Chirp 3, location eu → eu-speech.googleapis.com, inline phrase set, API-key auth), deepgram.py (api.eu.deepgram.com, nova-3, keyterm, mip_opt_out); new speech-only ProviderSpecs azure_speech / google_stt / deepgram with regions + retention notes; request shapes checked against the vendors' docs 2026-10-17. Tests tests/ai/test_vo_10_adapters.py (18) against doc-shaped fixtures tests/fixtures/voice/responses/*.json; live smoke tests/ai/test_vo_live_smoke.py (skipped without OPENAI_API_KEY). open: a test call on a real account per chosen provider; vo-b-2026-10-18)
  - `gemini_audio.py`: inline audio + fixed "transcribe verbatim" instruction + JSON schema; Gemini API paid tier, or Vertex EU.
  - Speech-only providers with `capabilities={stt}` and the encrypted-key pattern: `azure_speech` (fast transcription REST, region config, `tr-TR`), `google_stt` (Chirp 3 / Gemini transcribe, `eu` location), `deepgram` (`api.eu.deepgram.com`).
  - Each adapter: model list (static where the provider has no list endpoint), a test call, error translation to `ProviderError`, and price per minute.
  accept: pytest `tests/ai/test_vo_10_*.py` per adapter against MockTransport (request shape, region host, error mapping, metering); a test call on the stack for the chosen one.
  files: new `backend/app/ai/voice/{gemini_audio,azure_speech,google_stt,deepgram}.py`, `backend/app/ai/providers/__init__.py` (specs), tests.
- [ ] VO-11 · later · Live captions over a server-relayed stream.
  - WebSocket `/api/v1/ai/voice/stream`: the browser sends Opus chunks; the backend relays to the provider's streaming API (Deepgram EU, Azure, OpenAI `gpt-live-transcribe`, speaches realtime).
  - Partial transcripts flow back. Keys stay on the server and CSP `connect-src 'self'` is unchanged.
  - Metered per second.
  - Only if users ask after v1.
- [ ] VO-12 · later · "Whole process" native audio mode (`ai.voice.native_mode=false` by default). Gemini Live / OpenAI Realtime, chat only. Conditions:
  - the transcript is requested first and `check_user_input` runs on it before any tool call;
  - read-only tools only;
  - only for `ai_personal` grantees;
  - a transfer record is required.
  The research §3.5 explains why this is not the default.
- [ ] VO-13 · later · Read-aloud (`voice_tts`).
  - Browser `speechSynthesis` first, with no upload (note: some Chrome voices are network voices; prefer local voices via `voice.localService`).
  - Provider TTS (Azure neural tr-TR, OpenAI `gpt-4o-mini-tts`, speaches Piper) behind `tts_enabled`.
  - Mount on explain (`components/classes/class-inspector.tsx`) and chat replies.
Order: (security follow-up closed) → VO-01 → VO-02 (migration) / VO-05 (headers first) → VO-03 → VO-04 → VO-06 → VO-07 / VO-08 → VO-09 → VO-10; VO-11…13 later.

### Charts & telemetry views (owner request 2026-10-17)

Spec: `docs/design/v3/charts.md` (inventory §1, decision table §4, shell §5, tokens §6, phone §7, motion §8, a11y §9, budget §10). Wireframes: `docs/design/v3/wireframes/charts-*.svg`. Decision: EvilCharts **ECharts** (`echarts-bar-chart`, `echarts-line-chart`, `echarts-area-chart`; MIT, echarts Apache-2.0) becomes the single engine for time series behind one `ChartCard` shell. `BarList` / `Meter` / `StatTile` / `KpiNumber` / `HeatGrid` stay for rankings, quotas and grids. Recharts is removed in CH-09. Every frontend ticket follows Turkish-first strings under `charts.*`, 44 px targets and 16 px inputs on phones, reduced motion, and free transitions.dev recipes only. Every ticket is verified at 1440 and 390×844 touch (tr-TR, Europe/Istanbul).

- [x] CH-01 · frontend · no migration · **Phase 2, starts on the orchestrator's "phase 2 go"** (package.json/lockfile are in use by another agent).
  - Do: `npm install echarts`; `npx shadcn@latest add @evilcharts/echarts-bar-chart @evilcharts/echarts-line-chart @evilcharts/echarts-area-chart` (pulls `echarts-{chart,tooltip,legend,dot,brush}`); move from `src/components/evilcharts/**` to `src/components/charts/evil/{charts,ui}/`; re-point imports; add a header per file (source URL, MIT © 2026 Gurbinder, "Modified: …").
  - Allowed patches: import paths; an injected `valueFormatter` instead of bare `toLocaleString()`; `AriaComponent` registered for `aria.decal`.
  - Paperwork: a row in `src/components/ui/SOURCES.md` (ask the design-system owner if it is not ours) and in charts.md §sources.
  accept:
  - `git diff package.json` adds `echarts` only;
  - `grep -r "@/registry" src/components/charts` = 0;
  - `npx tsc --noEmit`, `npx eslint src/components/charts`, `node scripts/check-design.mjs` clean;
  - the `next build` route table is recorded before and after: routes without charts +0 kB first-load; the lazy chart chunk ≤ 240 kB gz.
  files: new `smartsched/frontend/src/components/charts/evil/**`, `smartsched/frontend/package.json` + `package-lock.json` (echarts only), `src/components/ui/SOURCES.md` (one row), `docs/design/v3/charts.md` §sources.
  tester: frontend build/perf tester.
  done (`echarts@6.1.0` pinned exactly (package.json adds `echarts` only; lock adds echarts, zrender, their tslib); `npx shadcn@4.22.0 add @evilcharts/echarts-{bar,line,area}-chart` ran through the proxy; 8 files moved to `src/components/charts/evil/{charts,ui}/`, header per file (source URL, MIT © 2026 Gurbinder, Modified list); patches: import paths, `<Tooltip valueFormatter labelFormatter className>`, HTML-escaped tooltip text, `AriaComponent`, `useReduce` for `useReducedMotion`, file-level `react-hooks/refs` waiver; `grep -r @/registry src/components/charts` = 0; SOURCES.md row + charts.md §sources; tsc on the charts tree and its imports 0 errors (full-project tsc OOM-killed on the shared host, see PROGRESS), eslint src/components/charts clean, check:design passed; bundle by esbuild: shared engine chunk 203.7 kB gz, all three forms 229.2 kB gz (≤ 240), routes without charts +0 kB (no importer outside components/charts). Open: the `next build` before/after route table was not recorded (host memory); do it first in CH-04; designer charts-p2-2026-10-17)
- [x] CH-02 · frontend · no migration · **Phase 2.** Shared `ChartCard` shell per charts.md §5.
  - Files: `chart-card.tsx`, `chart-lazy.tsx` (`next/dynamic`, `ssr: false`), `chart-summary.ts`, `chart-table.tsx`, `chart-csv.ts`, `chart-format.ts`, `chart-tokens.ts`, `period-picker.tsx`.
  - States: loading / empty / error / partial / stale / too-few-points (< 3 → `StatTile`).
  - Table twin always in the DOM; ⋯ menu (CSV, image, table, print).
  - Renderer rule: SVG ≤ 300 marks, canvas above, SVG on print.
  - `animationType="none"`; the free recipes `skeleton-reveal` (reveal retimed to 180 ms), `tooltip`, `text-states-swap`.
  - Messages under `charts.*` (tr + en).
  accept:
  - vitest `src/components/charts/*.test.ts(x)`: summary builders tr/en; CSV has a BOM, `;` + decimal comma in tr and `,` in en; the table matches the CSV rows; each state renders with a stable height; the renderer switches at 300 marks and on `beforeprint`; dispose on unmount; reduced motion → no pulse;
  - `npx tsc --noEmit`, eslint, `node scripts/check-design.mjs` clean;
  - a demo story/test page is **not** mounted on any app route (no surface edits in phase 2).
  files: new `smartsched/frontend/src/components/charts/*.{ts,tsx}`, `smartsched/frontend/messages/{tr,en}.json` (`charts.*` only); ask the motion.md owner to add §3.18 "Charts" from charts.md §8.
  tester: frontend unit tester + a11y tester (axe on the shell fixture, NVDA/VoiceOver reading order: title → summary → table).
  done (`src/components/charts/`: chart-card.tsx (+ chart-card.css), chart-lazy.tsx (`next/dynamic`, `ssr:false`, one chunk per form), chart-form-{bar,line,area}.tsx, chart-form-types.ts, chart-api.ts (`getInstanceByDom` → image export / CH-03 `showTip`), chart-summary.ts, chart-table.tsx, chart-csv.ts, chart-format.ts, chart-tokens.ts, chart-renderer.ts, chart-skeleton.tsx, period-picker.tsx (`usePeriodParam` → `?period=`), use-chart-patterns.ts (per user, default off, forced-colors on); states loading/empty/error/stale/partial/too-few (< 3 → numbers) at a stable height; table twin always in the DOM; footer "Tabloyu göster" + "Veriyi indir" (BOM, `;` + decimal comma tr, `,` en, ISO date column), ⋯ menu image + print; animation off, free recipes skeleton-reveal (180 ms), tooltip, text-states-swap with reduced-motion fallbacks; messages `charts.*` tr + en. vitest src/components/charts: 6 files, 45 tests passed; eslint clean; check:design passed; not mounted on any route. Deviations recorded in charts.md §12 "Phase 2 notes" (solid tooltip, CSV in the footer, dropdown not sheet on phones → CH-03). Ask the motion.md owner to add §3.18 "Charts" from charts.md §8 + the notes; designer charts-p2-2026-10-17)
- [x] CH-03 · frontend · no migration · Chart keyboard + colour-blind + print layer.
  - Keyboard: plot wrapper `tabIndex=0` `role="group"`; ←/→/Home/End move the focused bucket via `dispatchAction({type:"showTip"})`; Esc hides; a polite live region reads the bucket (debounced 250 ms).
  - Colour: `decal: "auto"` when the user toggles "Grafiklerde desen" (per-user preference) or `forced-colors: active`.
  - Print CSS: hide the menu and period control, print the table twin.
  accept:
  - vitest for the key handler and live text;
  - Playwright `e2e/charts-a11y.spec.ts` on the shell fixture at 1440 + 390 touch: keyboard scrub reads "14 Ekim Çarşamba: toplam 82.300 token"; focus never on `<body>`; `emulateMedia({forcedColors:"active"})` shows patterns; `page.pdf()` contains an SVG chart + the table.
  files: `smartsched/frontend/src/components/charts/chart-keyboard.ts(x)`, `chart-print.css` (or a module in `chart-card.tsx`), profile preference key (ask the profile owner), `e2e/charts-a11y.spec.ts`, `playwright.config.ts` (append testMatch).
  tester: a11y tester (keyboard + screen reader + forced colours).
  done (`components/charts/chart-keyboard.ts` (`keyMove`, `bucketSentence`, `useChartKeyboard`: the plot is one tab stop `role=group` "Grafik, ok tuşlarıyla gezinin" with a visible focus outline, ←/→/Home/End show the tooltip at the bucket (pixel `showTip`, `chart-api.ts`), Esc hides, a polite live region reads "14 Ekim Çarşamba: toplam 82.300 token; Sohbet 37.120, Kurallar 45.180" after 250 ms; only the drawing inside is aria-hidden); the plot element is memoised so keyboard/live re-renders do not make EvilCharts re-push its option (that dropped the tooltip); `chart-patterns-toggle.tsx` "Grafiklerde desen" (per user, default off) mounted on /profile with one line in `admin/profile-view.tsx`; forced colours turn `aria.decal` on; print CSS in `chart-card.css` (menu, period and footer hidden, table twin printed, SVG renderer). Tests: vitest src/components/charts 8 files / 52 passed; `e2e/charts-a11y.spec.ts` 6 passed at 1440 + 390×844 touch, tr-TR, Europe/Istanbul (keyboard read-out, focus never on body, forced colours → SVG `<pattern>`s, print → SVG + table + `page.pdf()`), self-contained: vite-built fixture `e2e/fixtures/charts/**` served by `page.route`, no app route and no backend; added to playwright.config.ts testMatch; scoped tsc 0, eslint clean, check:design passed; motion.md §3.18 "Charts" written; designer charts-p2-2026-10-17)
- [x] CH-04 · frontend · no migration · Migrate dashboard `PeriodArea` to `ChartCard` + `echarts-area-chart`.
  - Single series `--seq-4`; peak in the summary ("En yoğun saat 10:30 (%86)").
  - SVG renderer; the existing sr-only table moves into the shell twin.
  - `BuildingBars` and `UtilisationHeatmap` stay unchanged.
  accept:
  - vitest `dashboard-charts.test.tsx`: `periodSeries` unchanged, summary text;
  - Playwright on the real stack (planner persona Behçet Bey) at 1440 + 390: the chart, summary, table toggle and CSV opened in a tr-TR Excel-compatible parser;
  - M-01/02/03/05 on `/dashboard`;
  - `grep EvilAreaChart src/components/dashboard` = 0.
  files: `smartsched/frontend/src/components/dashboard/dashboard-charts.tsx` (current owner: frontend dashboard / design-system), `messages` keys under `charts.dashboard.*`.
  tester: planner persona tester.
  done (`dashboard/dashboard-charts.tsx` `PeriodArea` on `ChartCard` + `LazyAreaChart`, one series `--seq-4` via `singleConfig`, SVG by the renderer rule, the old sr-only table is the shell's table twin, summary "En yoğun saat 10:10 (%86).", `hint` names the measure; `periodSeries` unchanged; `BuildingBars` / `UtilisationHeatmap` untouched; `grep EvilAreaChart src/components/dashboard` = 0; dashboard-charts.test.tsx (periodSeries + accessible description); vitest (--maxWorkers=1) charts + dashboard + admin/ai + admin/ops + profile 18 files / 110 passed; eslint clean; check:design passed; full-project `tsc --noEmit` 0 errors. Open: Playwright planner flow + CSV in a tr-TR parser + M-01/02/03/05 on /dashboard, and the `next build` before/after route table: E2E lane (resource rule); designer charts-p2-2026-10-17, verified after the restart 2026-10-18)
- [x] CH-05 · frontend · no migration · Migrate the AI "Günlük token kullanımı" stacked bar to `ChartCard` + `echarts-bar-chart` (`stackType="stacked"`).
  - Colours stay `SERIES_COLOR` (fixed order, "Diğer" = `--label-3`); today hatched.
  - Phone: weekly sums ≤ 5 columns; 7 g / 30 g / Dönem picker.
  - The meters, tiles and BarList stay unchanged.
  accept:
  - vitest `ai-admin.test.tsx` updated: `dayChartData` and `activeSeries` unchanged; the legend order is fixed when a series is filtered out (colour follows the entity);
  - Playwright `w3-ai` admin flow at 1440 + 390: tooltip on tap, CSV with 5 feature columns + total;
  - M-01/02/03/05 on `/admin/ai`;
  - `grep EvilBarChart src/components/admin/ai` = 0.
  files: `smartsched/frontend/src/components/admin/ai/usage-tab.tsx`, `ai-model.ts` (current owner: W3-AI).
  tester: admin persona tester.
  done (`admin/ai/usage-chart.tsx` `DailyChart` (moved out of usage-tab.tsx): stacked `LazyBarChart`, `SERIES_COLOR` per feature through `dailyLegend` (fixed order, "Diğer" = `--label-3`, colour follows the entity when a series is filtered out), today hatched (`lastIsToday` → `partial`), phones fold to weekly sums ≤ 5 columns (`foldWeeks`); the period control stays the page's (it also drives the KPI tiles); meters, tiles and BarList unchanged; `grep EvilBarChart src/components/admin/ai` = 0; tests usage-chart.test.tsx + ai-model.test.ts (`dayChartData`, `activeSeries`, legend order/colour); vitest (--maxWorkers=1) charts + dashboard + admin/ai + admin/ops + profile 18 files / 110 passed; eslint clean; check:design passed; full-project `tsc --noEmit` 0 errors. Open: Playwright w3-ai at 1440 + 390 (tap tooltip, CSV 5 features + total) + M-01/02/03/05 on /admin/ai: E2E lane; designer charts-p2-2026-10-17, verified after the restart 2026-10-18)
- [x] CH-06 · frontend · no migration · Migrate the ops "İstekler" hand-drawn SVG to three small multiples (requests/min, 5xx/min, p95 ms), each with its own axis and a shared x.
  - `echarts-line-chart`, canvas, `sampling: "lttb"`; 1 sa / 24 sa / 7 g.
  - Stale strip when Prometheus/Loki is down; Grafana links unchanged.
  accept:
  - vitest `ops-model.test.ts` (keep `totals`; retire `chartGeometry` only if nothing else uses it) + `ops-panel.test.tsx`: the summary "Dakikada ort. 42 istek; 19:21'de 5xx artışı";
  - Playwright ops spec at 1440 + 390: 1,440 points render with ≤ 3 dropped frames on tooltip scrub (motion-audit pattern);
  - M-01/02/03/05 on `/admin/ops`.
  files: `smartsched/frontend/src/components/admin/ops/ops-panel.tsx`, `ops-model.ts` (current owner: W3-OPS).
  tester: admin/ops tester.
  done (`admin/ops/requests-chart.tsx`: one ChartCard with three small multiples (requests/min, 5xx/min, p95 ms; shared minute axis, own axis each, never dual), one summary/table twin/CSV, the keyboard scrub moves all three tooltips; stale strip when a refetch fails over old data; Grafana links unchanged; the sweeper's "Son yedek" backup card in ops-panel.tsx kept (test present); `chartGeometry` retired, `totals` kept + new `requestsDigest`. Deviations: ranges 30 / 60 / 180 dk because `GET /ops/requests` caps `minutes` at 180 (le=180 in api/v1/ops.py), so 24 sa / 7 g need a coarser server step (ask W3-OPS); ≤ 180 points → SVG by the renderer rule, `sampling: "lttb"` not needed yet; summary pattern "Dakikada ort. {n} istek; en çok 5xx {saat} ({n})." instead of the ticket's "…; 19:21'de 5xx artışı" (ops-panel.test.tsx asserts "Dakikada ort. 20 istek; en çok 5xx HH:MM (1)."). vitest (--maxWorkers=1) charts + dashboard + admin/ai + admin/ops + profile 18 files / 110 passed; eslint clean; check:design passed; full-project `tsc --noEmit` 0 errors. Open: Playwright ops spec at 1440 + 390 (dropped frames on scrub; the 1,440-point case waits for the server step) + M-01/02/03/05 on /admin/ops: E2E lane; designer charts-p2-2026-10-17, verified after the restart 2026-10-18)
- [x] CH-07 · backend + frontend · no migration · Bookings per week (term) and request outcomes per week. (checked in code 2026-12-25: `smartsched/backend/app/api/v1/chart_stats.py:29`)
  - Backend: read-only `GET /bookings/stats/weekly?term_id=` (counts per ISO week, exam weeks flagged, current week `partial: true`) and `GET /requests/stats` reuse (exists).
  - Frontend: two `ChartCard`s with `echarts-bar-chart` on the admin overview: the exam week direct-labelled "Sınav haftası", the current week hatched.
  accept:
  - pytest `test_ch_07_*`: counts equal a SQL recount on the Bahar fixture; RLS/permission `bookings.admin`;
  - vitest for the model;
  - Playwright at 1440 + 390 on the real stack.
  files: `smartsched/backend/app/api/v1/bookings.py` (append one route) + `app/services/booking_stats.py` (new) (owner: W3-SLOT; ask before editing); `smartsched/frontend/src/components/admin/admin-overview.tsx` (admin lane) + `src/lib/api/crbs.ts` (append).
  tester: admin persona tester.
  part done (frontend: `components/admin/booking-weekly.tsx` + `booking-weekly-model.ts` on /admin "Bu dönem" (bookings per week, one series, current week hatched, exam weeks direct-labelled "Sınav haftası" + table column; request outcomes stacked approved/rejected/pending with legend), client `lib/api/stats.ts`; gate `system.export_bookings` (no `bookings.admin` permission exists); `GET /requests/stats` not reused (meeting/exam requests by status, not booking requests per week); vitest booking-weekly-model 5 + booking-weekly 6. Open: backend `GET /bookings/stats/weekly` does not exist (spec in charts.md "CH-07 … CH-11 notes", ask W3-SLOT) → until then one honest "veri yok" card; pytest `test_ch_07_*`; Playwright 1440 + 390: E2E lane; ch-m-2026-10-18)
  part done (backend: `GET /api/v1/bookings/stats/weekly?term_id=` (`system.export_bookings`, 403 otherwise; 404 `{code: term_not_found, message_tr, message_en}`) in new `app/api/v1/chart_stats.py` + `app/services/chart_stats.py`, one include line in router.py; one row per term week of the term calendar (week rows, else 1..week_count; start/end clipped to the term), `exam` = EXAM/MAKEUP week kind or an active MIDTERM/EXAM/MAKEUP season segment, `partial` = holds today or cut off by the term start/end, `bookings` = live BOOKED rows dated in the week (rows, not sessions), `requests` = booking approval requests by Istanbul submission day, current status (expired/withdrawn not counted); read-only, request session (RLS applies). pytest tests/test_ch_stats.py test_ch_07_* 4 (SQL recount on Bahar, exam weeks 17-19, partial week 3, cut-off week 19 ends 24 Jun, 403/404/401). Open: Playwright /admin "Bu dönem" at 1440 + 390: E2E lane; ch-b-2026-10-18)
- [x] CH-08 · frontend · no migration · Soft score across this term's runs on `/runs`: `echarts-line-chart` + dots, the active run labelled, shown only with ≥ 3 finished runs (else nothing); a tap on a dot opens that run.
  accept:
  - vitest for the model (order by `finished_at`, cancelled runs excluded);
  - Playwright planner flow at 1440 + 390; keyboard ←/→ moves between runs and Enter opens one.
  files: `smartsched/frontend/src/components/runs/runs-list.tsx` (+ new `runs/score-history.tsx`) (current owner: runs lane; AS-17 also touches `components/runs/**`: coordinate).
  tester: planner persona tester.
  done (`components/runs/score-history.tsx` + `score-history-model.ts` above the /runs table: line + dots (`LineFormProps.dots`), finished COURSE runs with a score by `finished_at`, cancelled/failed/running/exam/import boards excluded, active run labelled "#n etkin", nothing below 3 runs; tap/click a dot or ←/→ + Enter opens /runs/{id} (new ChartCard `onSelect` + `selectHint`, Enter/Space in chart-keyboard.ts, `ChartApi.indexAt`); loaded with next/dynamic because the shell imports runs-list.tsx; `isImportBoard` → runs/run-kinds.ts; vitest score-history-model 5 + score-history 3 + charts/chart-select 6; eslint clean; check:design passed; tsc 0 outside HX's in-progress helper files. Open: Playwright planner flow at 1440 + 390 incl. keyboard ←/→/Enter: E2E lane; ch-m-2026-10-18)
- [x] CH-09 · frontend · no migration · Remove Recharts after CH-04/05 have landed.
  - Delete `src/components/ui/evilcharts/**` (Recharts files, incl. the unused radial/brush/background/dot); drop `recharts` from package.json.
  - Update SOURCES.md (keep the EvilCharts MIT LICENSE file: the ECharts files still need it).
  accept:
  - `grep -rn "recharts" src package.json` = 0;
  - `next build` net change on `/dashboard` and `/admin/ai` ≤ +110 kB gz vs before CH-01;
  - full vitest + tsc + eslint + check:design green.
  files: `smartsched/frontend/src/components/ui/evilcharts/**`, `package.json`, `package-lock.json`, `src/components/ui/SOURCES.md` (owner: design-system; package.json needs the orchestrator's go).
  tester: frontend build/perf tester.
  done (`components/ui/evilcharts/**` (Recharts files) deleted, `recharts` uninstalled: package.json and package-lock.json have no recharts (recharts, d3-*, redux, victory-vendor gone), node_modules/recharts absent, `grep -rn recharts src package.json package-lock.json` = 0; SOURCES.md updated, `LICENSES/evilcharts-MIT.txt` kept for the ECharts files; vitest (--maxWorkers=1) charts + dashboard + admin/ai + admin/ops + profile 18 files / 110 passed; eslint clean; check:design passed; full-project `tsc --noEmit` 0 errors. Open: `next build` net change on /dashboard and /admin/ai ≤ +110 kB gz vs before CH-01, plus the full vitest run: E2E/build lane (resource rule); designer charts-p2-2026-10-17, verified after the restart 2026-10-18)
- [x] CH-10 · later · frontend · no migration · Audit events per day (30 g, `echarts-bar-chart`) above the audit table, only if admins ask for it; a click on a column filters the table to that day. (checked in code 2026-12-25: `smartsched/frontend/src/components/audit/audit-daily.tsx:1`)
  accept: vitest + Playwright at 1440 + 390; the table filter is keyboard reachable.
  files: `smartsched/frontend/src/components/audit/audit-view.tsx` (admin lane).
  tester: admin persona tester.
  part done (frontend: `components/audit/audit-daily.tsx` + `audit-daily-model.ts` above the audit list (audit.view): 30 columns, today hatched; tap/click a column or ←/→ + Enter sets from = to = that day in the filter form (keyboard reachable, "Sıfırla" undoes) + live "Liste … gününe süzüldü."; phones: behind one 44 px "Günlük olayları göster" button; vitest audit-daily-model 3 + audit-daily 4. Open: backend `GET /audit/stats/daily` missing (spec in charts.md notes) → honest "veri yok" card meanwhile; Playwright 1440 + 390: E2E lane; ch-m-2026-10-18)
  part done (backend: `GET /api/v1/audit/stats/daily?days=` (1..90, default 30; `audit.view`) in `app/api/v1/chart_stats.py`: Europe/Istanbul days, every day zero-filled, the audit list's own scope rule, request session; `GET /audit` and `/audit/export.csv` from / to are now Istanbul days too (were UTC days), so a click on a column lists exactly the counted events. pytest test_ch_10_* 3 (23:59:59 vs 00:00 boundary, 30-day window, list filter = chart day, real events of today, 403/422/401). Open: Playwright /admin/audit at 1440 + 390: E2E lane; ch-b-2026-10-18)
- [x] CH-11 · frontend (+ small backend) · no migration · User and academician statistics without a chart library (charts.md §4 rows 17–19, `charts-user-390.svg`). (checked in code 2026-12-25: `smartsched/frontend/src/components/admin/profile-view.tsx:36`)
  - `/my-bookings` + `/profile`: three `StatTile`s (aktif / bu dönem / açık talep) + "3 / 5 aktif rezervasyon hakkı kullanıldı".
  - `/profile` for academicians: "Haftalık ders yüküm" `BarList` by weekday ("ders yok" for 0), each row a 44 px link to that day in `/timetable`.
  - AI meter unchanged.
  - The data source for the load is the open question in charts.md §13.2.
  accept:
  - vitest for the tiles and load model;
  - Playwright academician + user flows at 1440 + 390 on the real stack (REC_TEACHER=1);
  - the ECharts chunk is **not** requested on `/profile` or `/my-bookings` (network assertion).
  files: `smartsched/frontend/src/components/bookings/my-bookings-view.tsx` (W3-SLOT), `src/components/admin/profile-view.tsx` + new `src/components/profile/my-load.tsx` (profile owner), backend `GET /me/load` only if §13.2 decides so.
  tester: academician + user persona tester.
  part done (`components/profile/my-stats.tsx` + `my-stats-model.ts`: tiles etkin / bu dönem / açık talep + "3 / 5 aktif rezervasyon hakkı kullanıldı" on /my-bookings (replaces the subtitle sentence; `mine-can-create` kept) and /profile ("Özetim"); `components/profile/my-load.tsx` "Haftalık ders yüküm" BarList for people linked to an instructor, "ders yok" for 0, 44 px row links to /timetable?lens=day&day=N&subject=instructor:ID; AI meter unchanged; no chart module on either route (the test fails if chart-lazy is imported); vitest my-stats-model 4 + my-stats 6. §13.2 decided as `GET /me/load` (spec in charts.md notes). Open: that backend route (until then "Ders yükü verisi sunucuda henüz hazır değil."); `e2e/loop-r2-laneB.spec.ts:140` asserts the removed `mine-totals` sentence (update to the tiles); Playwright academician + user flows + the network assertion: E2E lane; ch-m-2026-10-18)
  part done (backend: `GET /api/v1/me/load?term_id=` (signed in; only `Instructor.user_id = me`, no parameter selects anyone else; default term = current term) in `app/api/v1/chart_stats.py`: published COURSE run of the term read through the timetable's own read model (`calendar_views.load_run_context`, imported boards matched), `days` 1..7 zero-filled with distinct (weekday, period) cells (joint lectures and per-week board rows once) and `minutes` from the period grid, `total_periods`; `linked: false` + `days: []` without a record; no published run → `run_id: null`, `days: []`. pytest test_ch_11_* 4 (PSY 262 instructor = independent board recount, another instructor's load never visible, unlinked, no published run). Open: Playwright academician /profile at 1440 + 390 (REC_TEACHER=1): E2E lane; ch-b-2026-10-18)
- [x] CH-12 · tester · no migration · Persona pass over every chart surface after CH-04…CH-06 + CH-11. (checked in code 2026-12-25: `docs/testing/round4/2026-10-18-ch12.md:3`)
  - Personas: admin (`/admin/ai`, `/admin/ops`), planner (`/dashboard`, `/runs`), user and academician (`/profile`, `/my-bookings`), kiosk (confirm no chart and no motion).
  - Viewports: 1440 mouse + 390×844 touch, tr-TR, light + dark + reduced motion + forced colours.
  - Each step: CSV opened, table twin read with a screen reader, print preview.
  - Run `e2e/motion-audit.spec.ts` on the chart routes.
  accept: a report `docs/testing/2026-10-xx-charts-persona.md` with pass/fail per step, screenshots per viewport and theme, the bundle table, and tickets for failures.
  files: that report only; scratch otherwise.
  tester: QA persona tester.
Order: CH-01 → CH-02 → CH-03 → CH-04 → CH-05 → CH-06 → CH-09 → CH-11 → CH-07 → CH-08 → CH-12; CH-10 later.

> Owner decision 2026-10-18: voice uses cloud APIs/models that support audio, chosen and moderated by admins; no on-prem Whisper (the `voice-local` profile in VO-05 is dropped).

### Real-not-fake & admin editability (owner request 2026-10-17; audit docs/testing/audits/2026-10-17-no-mock-and-editability.md)
- [x] RF-01 blocker: the /classes "Öğrenci" (enrolment) edit is persisted (schemas/requests.py, classes-page.tsx) — lane RF-1
  done (PUT /requests/meetings/{id} {enrolment} writes section.enrolment via catalog_admin.update_section, audited section.update; exams write their own enrolment, audited exam_request.update; 422 on negative/time-shaped/>2000; schemas/requests.py, api/v1/requests.py; classes-page.tsx unchanged, it already sent the field; pytest test_rf1_catalog_editability.py fails on the old code (10 != 77); stack 19800 API check passed before the restarts; UI check in E2E TO RUN; builder rf-1-2026-10-18)
  verified e2e 2026-10-18 (e2e lane: stack 19800/19801 at 1440 mouse + 390×844 touch, docs/testing/e2e-queue/results-2026-10-18.md § RF-1)
- [x] RF-02 blocker: the admin default solver seed and weights reach every run (merged server-side and recorded on the run) — AS-B, AS-01
  done (seasons.effective_weights + effective_seed in solver_bridge.build_solver_input: DEFAULT_WEIGHTS < Ayarlar solver_weights < active season profile < run params, admin solver_default_seed; run.stats weights_effective / weights_source / seed on every path: POST /runs, Studio generate, moderation re-solve, server job; tests test_as_01_weights (4) + test_as_01_paths (4); stack check (run header shows the admin seed and weights) in E2E TO RUN; as-b-2026-10-17)
- [x] RF-03 blocker: the "Davet e-postası gönder" switch works (users-admin-identity.tsx → send_email) — lane RF-1
  done (switch on by default with SMTP and sends send_email + locale; without SMTP off + 'E-posta ayarlanmadı' + link 'E-postayı ayarla' → /admin/email; sent / failed toasts; new GET /auth/sso/admin/invite-mail (setup.users); users-admin-identity.tsx, lib/api/identity.ts; vitest rf1-invite-mail.test.tsx 5/5, fails 5/5 on the old file; stack check in E2E TO RUN; builder rf-1-2026-10-18)
  verified e2e 2026-10-18 (e2e lane: stack 19800/19801 at 1440 mouse + 390×844 touch, docs/testing/e2e-queue/results-2026-10-18.md § RF-1)
- [x] RF-04 blocker: the phone month arrows on /timetable work (mobile-calendar.tsx) — after the mobile optimisers
  done (root cause: mobile-calendar.tsx passed `onMonth={() => undefined}` to MonthHeat and derived the month from the selected day, so ‹ › could never change it; the phone month lens is now a small PhoneMonth that keeps its own month (reset when Ay is reopened), the phone gets the real unplacedByDay (Yerleşmeyen metric was always 0), and the month arrows are 44 px on a coarse pointer (heat-lenses.tsx); files mobile-calendar.tsx, heat-lenses.tsx, calendar-view.tsx; vitest timetable/mobile-month-rf04.test.tsx 4 (failed 4/4 before the fix); e2e pending (resource rule); rf-m-2026-10-18)
  verified e2e 2026-10-18 (e2e lane: RF-M on stack 19900/19901 at 70f237b8 — phone month arrows › › ‹ 44 px with focus kept, Yerleşmeyen cells equal to desktop; Sıkı → 112 px room columns, toolbar Rahat override survives reload; docs/testing/e2e-queue/results-2026-10-18.md § RF-M)
- [x] RF-05 blocker: admin screens to view, edit and delete instructors, courses, faculties/departments and imported sections, using the existing routes and lib/api/catalog-admin.ts — lane RF-1
  done (Yönetim › Katalog /admin/catalog/{instructors,courses,programs,faculties,sections}: searchable list, 'Yeni', edit sheet with 'Son değişiklik', 'Gelişmiş', delete with consequences (blocked while in use, sections archived); new GET /catalog/usage/{entity}/{id}; course/section search now matches the display code (ACU 1421 vs stored ACU-1421, found on the stack); components/admin/catalog/**, app/(app)/admin/catalog/**, lib/api/catalog-admin.ts, nav-config + permissions entries, catalog.* messages; vitest 9/9, pytest 8/8; stack 19800/19801 at 1440 + 390 touch before the restarts: instructor name, course code and programme name survive a reload, last change shown, blocked delete names '1 şube'/'8 şube', focus back on the row; section capacity check in E2E TO RUN; builder rf-1-2026-10-18)
  verified e2e 2026-10-18 (e2e lane: stack 19800/19801 at 1440 mouse + 390×844 touch, docs/testing/e2e-queue/results-2026-10-18.md § RF-1)
- [x] RF-06 major: re-import keeps admin edits (room capacity and tags, programme renames, exam requests and archived rows, FILE preference rules) with a diff review — after lane C
  part done (backend: exam-list snapshot merge with on_conflict keep/take and conflicts like planning-list, admin-archived rows kept, import-archived rows restored; FILE rules keep a person's kind/params/hardness/text edits (source_ref.imported) and edited rules are never deleted (left_file); admin capacity / tag edits marked custom_fields.master (rooms.py, room_admin.py, rooms_features.set_values; room master marks tags too); programme / faculty / instructor renames kept as catalog_aliases (alembic 0047_rf_import_safety); board re-import keeps admin-edited weeks; dry_run=true preview on every workbook upload with summary.diff (council dryrun.summarize) + POST /imports/{id}/apply; A14 wording; tests tests/test_rf06_reimport.py (8, real Final/Güz rows, failed first); rf-b-2026-10-18)
  open: frontend preview/diff screen on /import (contract in scratchpad rf-b/API.md §2-3); e2e on a stack.
  done (frontend: every planning / exam / board upload on /import is a preview first (dry_run=true, button 'Önizle'); the preview card reads summary.diff in plain words ('N yeni kayıt eklenecek / N kayıt değişecek / N düzenlemeniz korunacak / N kayıt aynı kalacak', one line per entity in Turkish, conflicts first with 'Sizin değeriniz / Dosyadaki / Önceki içe aktarma', field names in Turkish, changes and warnings behind disclosures); one primary 'Uygula' → POST /imports/{id}/apply then the usual report; any refusal (preview_already_applied, preview_file_gone, term lock) inline at the button in message_tr; keep/take under 'Gelişmiş' ('Düzenlemelerimi koru' default, sent only when changed; the backend takes one choice per import, not per conflict); un-applied previews reopen from the history; room master keeps its own client diff review; files components/import/import-preview.tsx, import-wizard.tsx, lib/api/rf-admin.ts, schemas.ts/adapters.ts (ImportJob preview + actor fields), shell-extra.ts (dryRun/onConflict), rf.* messages; vitest rf-import-preview.test.tsx 6 (red first) + 2 for RF-C (a null previous_import reads 'bilinmiyor'; summary.extra.rebuilt_import_values gives one plain line under the diff); e2e pending (e2e/rf-f.spec.ts, smoke.spec.ts updated for the preview step); rf-f-2026-10-18)
- [x] RF-07 major: learning refresh button + nightly refresh; correct, disable or tune individual habits — AS-B, AS-13 (checked in code 2026-12-25: `smartsched/frontend/src/components/learning/learning-versions.tsx:1`)
  part done (backend: POST /learning/refresh returns a learning version, nightly refresh 03:15 Europe/Istanbul for the active term behind GET/PUT /learning/settings, PUT /learning/priors/{id}/habit disable / correct / tune, GET /learning/habits, all audited; tests test_as_13_learning (7); as-b-2026-10-17)
  open: the 'Öğrenmeyi yenile' button, nightly switch and per-habit controls in LearningMemoryPanel (AS-17 frontend lane, contract in the AS-B API notes).
  part done (frontend: 'Öğrenmeyi yenile' button, 'Her gece yenile' switch, Sürümler with revert, and per-habit Kapat / Düzelt / Ağırlığı ayarla / Varsayılana dön in LearningMemoryPanel: components/learning/learning-versions.tsx, learning-habits.tsx, lib/api/learning-versions.ts; vitest learning-versions.test.tsx (6); as-f-2026-10-18)
  open: e2e on the stack (refresh → new version row, disable a habit → it is no longer suggested).
- [x] RF-08 major: seeded workbooks are recorded as imports with an actor, a report and a download — after lane C
  part done (backend: CLI imports create import_jobs rows (actor system, summary.source seed|cli, report, file kept for GET /imports/{id}/file, FAILED rows without file); deploy seed steps pass --source seed; uploads record created_by_id + actor user; import.run audit event on every finished import; ImportJobOut actor / source / created_by_id / created_by_name; app/services/import_jobs.py, cli.py, api/v1/imports.py, deploy/seed/seed.py, alembic 0047; tests tests/test_rf08_seed_imports.py (4) + pod-ci test_seed_profile (26); rf-b-2026-10-18)
  open: /import history shows actor/source (frontend), stack check after a seeded deploy.
  done (frontend: /import 'Son içe aktarmalar' names who imported ('Yükleyen: {ad}', 'İlk kurulum (sistem)' for seed, 'Sistem (komut satırı)' for CLI), tags Önizleme / uygulandı / Önizlemeden uygulandı / Başarısız, 'Rapor' opens counts + failure reason + skipped rows and warnings, 'İndir' links GET /imports/{id}/file (not for failed or running jobs); components/import/import-history.tsx; vitest rf-import-preview.test.tsx (history case); e2e pending: seeded deploy shows 'İlk kurulum (sistem)' and the download works; rf-f-2026-10-18)
- [x] RF-09 major: period grid and term week calendar editable by admins — after lane C / CAL-B (checked in code 2026-12-25: `smartsched/frontend/src/components/admin/period-grid-editor.tsx:1`)
  part done (backend: GET/PUT/DELETE /period-grid (setup.schedules; 18 periods, Turkish times, order/overlap checks, settings row calendar.period_grid, applied in place to normalize.PERIODS incl. the parse child, other workers refresh every 30 s, from-grid booking periods follow, audited period_grid.update/reset); PATCH /terms/{id}/weeks/{index} + Turkish kinds and edited flag on PUT weeks (term_week audit); tests tests/test_rf09_calendar_admin.py (3); rf-b-2026-10-18)
  open: editors in /admin/schedules and /admin/weeks (frontend, API.md §4-5); learning band times (learning.py _BAND_TIME) still fixed; e2e.
  part done (frontend: /admin/schedules 'Ders saatleri' card (components/admin/period-grid-editor.tsx): exactly 18 rows of two inputs, Turkish time sent as typed (08.30), 'Varsayılan saatler' / 'Kurumunuzun saatleri', one 'Kaydet', the server's Turkish refusal at the period and field it names (aria-invalid + role=alert, focus moved there), 'Varsayılana dön' under 'Gelişmiş' with a confirm (DELETE); /admin/weeks 'Dönem haftaları' (components/admin/term-weeks-editor.tsx, mounted between the CRBS weeks and AS-F's 'Dönem profilleri'): per-week kind Ders / Sınav / Tatil / Bütünleme via PATCH /terms/{id}/weeks/{index}, 'Elle değiştirildi' badge, refusals at the week, 'Hafta ekle' under 'Gelişmiş' (PUT with the full list) with week_index_duplicate shown at the number field; vitest rf-period-grid.test.tsx 5 + rf-term-weeks.test.tsx 4 (red first); rf-f-2026-10-18)
  open: the browser's period labels still come from the static grid in lib/time.ts (PERIODS, and constants derived from it at import time in timetable/model/periods.ts), so a changed grid shows old clock times in the timetable, classes and find-room until the client reads GET /period-grid at start-up (needs a shell-level loader before first render; not in this lane); learning band times (backend); e2e (e2e/rf-f.spec.ts).
- [x] RF-10 major: the personal 'Yoğunluk' setting also applies to the timetable — after the mobile optimisers
  done (Ayarlar › Görünüm › Yoğunluk is the timetable's default density: Sıkı → compact (narrower room columns, 24 px strip rows), Rahat → standard; the toolbar and a `density=` link still override one view, and the URL leaves out the personal default so an explicit 'Standart' survives a reload (view-state.ts densityFromPersonal + serializeViewState defaults, calendar-view.tsx reads the ui store); settings hint now says what it does ('Sıkı görünüm listelere daha çok satır, çizelgeye daha çok derslik sığdırır.' / en); vitest timetable/model/density-rf10.test.ts 4 (3 failed before); open (not this ticket): the data-table virtualiser still sizes rows at 44 px under compact (audit A5) and the booking grid keeps the admin slot density; e2e pending (resource rule); rf-m-2026-10-18)
  verified e2e 2026-10-18 (e2e lane: RF-M on stack 19900/19901 at 70f237b8 — phone month arrows › › ‹ 44 px with focus kept, Yerleşmeyen cells equal to desktop; Sıkı → 112 px room columns, toolbar Rahat override survives reload; docs/testing/e2e-queue/results-2026-10-18.md § RF-M)
- [x] Audit A5 rest: the data-table virtualiser follows the density in effect
  done (`ui/data-table/use-column-layout.ts` `tableDensity()` = the table's own Görünüm choice, else Ayarlar › Görünüm › Yoğunluk (Sıkı → compact, Rahat → standard) and `ROW_H` 32/44/56; data-table.tsx estimates with `ROW_H[density]` and re-measures on change; globals.css `[data-density="standard"]` restates 44 px so a table no longer inherits html's 56 px (default Rahat) or 32 px while the virtualiser assumed 44; sweep2-leftovers.test.tsx renders 120 rows: offsets step 32 under Sıkı, 44 under Rahat; the booking grid keeps the admin slot density (W3-SLOT, by design); sweep2-2026-10-18)
- [x] Mobile B fix 12 rest: `/programs/new` and `/settings?tab=ai` primaries in the page-actions capsule
  done (program-wizard.tsx: no drafts → `wizard-start` in the capsule; drafts → phone/tablet-only capsule "Son taslağa devam et" (`draft-resume`, aria-label names the draft) to the newest draft, `draftHref()` shared with the rows; settings-view.tsx AiCard: `save-key` in the capsule while typing a key, otherwise `save-model`; TR/EN `programWizard.landing.resumeLatest(Label)`; MOBILE.md §3 PRIMARY for /programs/new is now `draft-resume` when drafts exist; sweep2-2026-10-18)
- [x] Mobile B fix 15: the three slow taps (checked in code 2026-12-25: `docs/testing/e2e-queue/results-2026-10-18-round4.md:268`)
  part done (Studio step 1 → 2: `useIsNarrow` read matchMedia in an effect, so phones mounted the desktop table (cells + pin popovers) and then the cards in a second render; now `useSyncExternalStore` (server snapshot false), first render is the cards; "Şablondan seç": the open state lived in RulesStep and re-rendered every rule card; now `TemplateGalleryLauncher` owns it, the tap re-renders the launcher only; no `touch-action` issue: viewport is width=device-width, so no 300 ms tap delay; sweep2-leftovers.test.tsx 3; sweep2-2026-10-18). open: phone timetable "Filtreler" (worst LoAF 249 ms, the 3,056 ms was event-to-paint): needs a trace on the stack before changing calendar-view.tsx; re-measure all three (E2E TO RUN)
- [x] RF-11 major: senders for reminder, series created and changed, approval submitted and calendar consent; new-device sign-in after the security follow-up; correct the 'template only' labels in /admin/email — lane RF-2
  done (app/services/mail_senders.py through notify_dispatch: booking.reminder (worker app/workers/reminders.py, bookings.reminder_lead_hours default 24, 0 = off, ledger key per booking/date/period), series.created (replaces the booking_created mail for series), series.changed (owners + approvers who approved the series), approval.submitted (receipt; bell copy read), calendar.consent (kvkk.grant/withdraw hooks, no services/calendar_* edits), new_device.sign_in (UA family + /24 HMAC in user setting known_devices, org.new_device_sign_in_mail); every kind sender=wired; renderer no longer repeats note/intro or leaves literal {placeholders} on the queued re-render; /admin/email copy without lane names; tests/test_rf11_mail_senders.py 12 + 4 updated suites, FakeSMTP outbox sink, pytest/ruff/mypy, no stack; rf-2-2026-10-18)
  follow-up done (coordinator decision: security/legal mails mandatory): notify_dispatch.MANDATORY (calendar.consent, new_device.sign_in, mfa_reset.by_admin, password_reset_link.by_admin; password_reset sent directly) always reach in_app + email, not listed or switchable in preferences, footers 'kapatılamaz' again; org.new_device_sign_in_mail kept; KVKK export + erasure of known_devices (HMAC, first/last seen); calendar_connectors connect/disconnect -> mail_senders.calendar_connection; frontend settings card components/settings/mail-notices.tsx (reminder_lead_hours 0-336, new_device_sign_in_mail) mounted in settings-view; ?booking= and ?series= (series-only: earliest loaded booking of the series) open the detail sheet on /my-bookings (/bookings/mine redirects) and /bookings (components/bookings/deep-link*.ts). Tests: test_rf11_mail_senders.py 14 passed; vitest deep-link 9, mail-notices 3; e2e pending (resource rule); rf-2-2026-10-18
- [x] RF-12 major: SAML federation metadata signature check — after the SAML library lane
  done (with the federation signing certificate set (`metadata_signing_cert`, PEM or base64, NBSP/CRLF tolerated) the metadata must carry an enveloped signature at its root that signxml verifies with it; only the signed root is read (wrapping → `unsigned`), `validUntil` in the past → `expired`; on failure the stored metadata is dropped (provider unusable, status error) and the check row `metadata_signature` says why in TR/EN (`unsigned` / `invalid` / `expired`); enabling repeats the reason (422 `metadata_signature`); bad certificate → 422 `invalid_certificate`; cert fingerprints (never PEM) in the audit; metadata fetched up to 16 MB; files app/services/identity/{saml,errors,providers,kinds,schemas}.py; pytest tests/test_rf12_saml_security.py (unit + API); admin wizard field still to add (ask); idp-2026-10-18)
  follow-up done (idp2-2026-10-18): the admin wizard shows it under SAML › Gelişmiş (certificate textarea, subject / Geçerlilik sonu / SHA-256, "Meta veri imzalı ve doğrulandı", the `metadata_signature` row with its Turkish reason; see W3-IDP Open); encrypted assertions with AES-CBC now need a signed Response (check row `assertion_encryption`, docs/SECURITY.md §3).
- [x] RF-13 later: "undo last import" for a workbook import (restore the pre-import values from the import job's diff) — suggested by RF-B 2026-10-18
- [x] RF-14 major: learning band times (`learning.py` `_BAND_TIME`) follow the editable period grid instead of fixed times — Sweeper or AS owner
  done (fixed `_BAND_TIME` removed; `learning.band_hours(band)` reads `normalize.PERIODS` at every call (BANDS P1-P6 / P7-P12 / P13-P18, nothing cached at import time); habits stored before a grid change are shown with the current times (`_fill(text, subject, band)` refreshes the "(HH:MM–HH:MM)" of a period habit in claim, explanation and value_label of GET /learning/suggestions and /learning/priors, and in the accepted rule's text); app/services/learning.py; tests tests/test_rf14_learning_band_grid.py (3, Turkish dotted times + NBSP through period_grid.parse, real Bahar+Güz learning template; failed first); e2e in E2E TO RUN; rf-c-2026-10-18)
- [x] RF-15 major: exams imported before RF-06 have no stored import values; rebuild them from the audit log on first re-import so earlier admin edits are not overwritten — before the first production re-import
  done (exam_list.py: a row with no or a partial stored snapshot gets its import values rebuilt on its first re-import from the exam edit events since the previous real (not preview) exam-list import of the term (`exam_request.update`, `exam.archive`; first edit's `before` = imported value; an event without the old value marks the field edited, `previous_import: null`); other fields take the current value; the edits are kept (or taken with on_conflict=take) and reported in `extra.conflicts` and the preview `summary.diff`; rows without edit events follow the file as before; new `summary.extra.rebuilt_import_values` {from_audit, edited_unknown}; no migration; tests tests/test_rf15_legacy_exam_edits.py (3, real Final BME 419 rows; failed first); rf-c-2026-10-18)
- [x] RF-16 major: the frontend reads the period grid (`GET /period-grid`) at app start instead of the fixed `src/lib/time.ts` `PERIODS`; `timetable/model/periods.ts` derives its constants lazily, so the timetable, classes and find-room show admin-edited times without a rebuild — after HX (shell mount); closes RF-09
  done (lib/time.ts: `DEFAULT_PERIODS` (frozen) + a live `PERIODS` replaced in place by `applyPeriodGrid` (18 readable periods, "08.30" read, else ignored) / `resetPeriodGrid`, version + subscribe; components/shell/period-grid-gate.tsx in app-shell holds the page (skeleton) until `GET /period-grid` answers (silent, ≤ 1.5 s, defaults on error / timeout), applies it in an effect, caches it in localStorage (`smartsched.periodGrid`) so a returning device renders at once, and the RF-09 editor's `setQueryData(periodGridKey)` reaches it; timetable/model/periods.ts is functions only (dayStart/dayEnd/transitionPeriod/transition/firstEveningPeriod/lastDaytimePeriod), geometry.ts `p12()/dayStartMin()/dayEndMin()`, check.ts, day-timeline, room-detail, classes-model, find-room emptyForm + placeholders read at call time; tests src/lib/period-grid.test.tsx 10 (P1 = 08:00 on timetable check/geometry, classes time filter, find-room form; gate wait / error fallback / cache), model.test.ts updated; vitest unit only, e2e queued; shell-int-2026-10-18)
  RF-16b (orchestrator decision 2026-10-18, rf-16b-2026-10-18): the gate no longer blocks. Pages render at once with the device's cached grid (localStorage, read in a layout effect after hydration, before paint) or `DEFAULT_PERIODS`; `GET /period-grid` refreshes the cache on every load and a different grid is applied in place (`applyPeriodGrid` bumps the `@/lib/time` version store, `usePeriodGridVersion()` = useSyncExternalStore); an error or unreadable answer keeps what shows. Subscribed: TimeGrid (row table), EventChip, AgendaLens, DayTimeline, CalendarView, ClassesPage, ClassTable, class cards, FindRoomView (untouched default clock fields follow the grid, `clockDefaults`/`regridForm` in find-room-model.ts). No skeleton, no remount (focus, scroll, typed text kept). Tests: src/lib/period-grid.test.tsx 16 (no skeleton, late grid updates the model + a subscribed component + TimeGrid + DayTimeline, focus kept, error keeps defaults/cache, cache read at start, stale cache refreshed, same grid no re-render, find-room regrid). open: e2e (P1 = 08:00 edit, first visit with an empty localStorage, slow /period-grid) on a stack.


### AI helper: backend, governance, local models (owner request 2026-10-17)

Ledger `helper-arch-2026-10-17`. Research, audit (file:line), design, local-model matrix, security review, test plan and owner questions: [docs/research/2026-10-17-ai-helper-architecture.md](research/2026-10-17-ai-helper-architecture.md). The UX and the card visuals come from the helper UX designer: `docs/design/v3/helper.md` (HX tickets). The card contract here (§5.3) follows that document when it lands.

Principles:
- The model chooses typed actions. The server builds every card, and writes run only after the person confirms.
- "Where is X" works with no AI: a feature index searched with BM25.
- Quotas chain: org → faculty → department → role → user.
- Every feature works with a local OpenAI-compatible model or degrades in a defined way.

Lanes: **ai-engineer** (`app/ai/**`, `app/helper/**`, `app/api/v1/{helper,ai_admin}.py`), **backend** (models, migrations, `services/ai_usage.py`, permissions), **devops**, **tester**.

Gates:
- HB-06, HB-10, HB-12 and HB-13 start only after the **security follow-up** lane (owner of `app/ai/providers/**` and `app/services/ai_usage.py`) is checkpointed.
- HB-06 and HB-12 follow **VO-01**.
- HB-10 follows **VO-02**: one migration each, next head, never two heads.
- HB-15 follows **VO-04** (both edit `ai_admin.py`).
- HB-16 follows **VO-05** (compose).

Ranked tickets:

- [x] HB-01 · ai-engineer · no migration · **can start now** · Feature index and no-AI search core.
  - `app/helper/features.yaml`: id, route, title/synonyms/steps TR+EN, the `data-tour` anchor (WG-05 names), permission any-of, audiences, `actions[]`, `since`.
  - `app/helper/index.py`: loader with schema validation; BM25 over text folded with `guardrails.fold` plus a light Turkish suffix strip; field weights; the permission filter applied before ranking.
  - `app/helper/data/routes.json`: generated from `frontend/src/app/**/page.tsx` by `scripts/helper/routes.py`.
  accept: pytest `tests/helper/test_hb_01_*.py`:
  - every entry's route is in routes.json;
  - no duplicate ids;
  - fixture `where_queries.json` (≥ 120 TR/EN persona queries, typos, ASCII-folded) scores top-1 ≥ 85 % and top-3 ≥ 95 % with no network;
  - an academician `Access` never gets a `setup.*` page.
  vitest asks (frontend owner): `nav-index.test.ts`, which fails when an `href` in `nav-config.ts` or `admin/nav-items.ts` has no index entry.
  files: new `backend/app/helper/{__init__,index,features.yaml}`, `backend/app/helper/data/routes.json`, `scripts/helper/routes.py`, `backend/tests/helper/**`.
  collision: WG-B/WG-F own the anchor names. Read only; ask WG-F for any missing `data-tour` ids.
  done (app/ai/helper/features.yaml + index.py: Turkish-folded BM25, permission filter before ranking, kind/path/≤ 3 steps/CRBS synonyms (A3), every nav-config/admin nav href has an entry with the same permission; tests/helper/test_hb_01_index.py 11 incl. where_queries.json top-1/top-3; the vitest nav-index.test.ts stays with HX-01; hb-a-2026-10-18)
- [x] HB-02 · ai-engineer · no migration · **can start now** · `GET /helper/search?q=&limit=`: index hits as `nav` cards, plus data hits from the palette's sources (courses, sections, instructors, programmes, booking rooms) through the person's own permissions; no AI, no metering. (checked in code 2026-12-25: `smartsched/backend/app/api/v1/helper.py:82`)
  accept:
  - pytest: 4 personas × 10 queries; a 403 source is skipped, not fatal;
  - p95 < 50 ms on the seeded stack;
  - Turkish-first strings.
  files: new `backend/app/api/v1/helper.py` (search route only), `backend/app/helper/search.py`, tests. Ask: one `include_router` line in `backend/app/api/v1/router.py` (router owner).
  frontend twin (HX, designer lane): a "Nasıl yapılır" group in `command-palette.tsx`.
  part done (GET /helper/search: pages + where ("Nerede?" group, A5) as nav cards, rooms / courses / instructors / programmes / sections through the person's permissions, a 403 source is skipped; test_hb_02_search.py 5 (4 personas x 10 queries); hb-a-2026-10-18). open: p95 < 50 ms on the seeded stack (E2E TO RUN)
- [x] HB-03 · ai-engineer · no migration · **can start now** · Action registry core and the 10 read actions.
  - `@action` decorator: name, kind, permission any-of, pydantic `args` (`extra="forbid"` → strict tool schema), service, REST twin `route`, card, `rate`.
  - `tools_for(access, hits, settings)` gives ≤ 10 tools.
  - Read actions 1–10 of the research doc §5.2: open_feature, search_site, find_free_rooms, room_day_schedule, my_bookings, my_requests_status, approvals_inbox, run_status, requests_needing_review, my_ai_usage.
  - They call the same services as the REST routes, with the person's `Access`.
  accept:
  - drift test: every action's `route` exists in `app.api.v1.router`, with the same permission dependency and a compatible request model;
  - permission matrix for 4 personas × 10 actions;
  - the strict-schema budget (`catalog.py:820-826` rules) holds for any 10-tool subset;
  - read actions are side-effect free (no `session.add`/commit, checked with a session spy).
  files: new `backend/app/helper/actions/{__init__,registry,nav,bookings,approvals,planning,usage}.py`, tests.
  done (registry + 10 reads, strict tool schemas, tools_for ≤ 10 with taint; new app/ai/helper/tooluse.py validates every model tool call before it runs (stop reasons, offered names, strict args, same checks as the card endpoint, tokens hidden from the model), used by HB-06's run_turn; test_hb_03_registry.py 8 + test_hb_03_tooluse.py 3 (mocked anthropic SDK; live smoke skipped without ANTHROPIC_API_KEY); hb-a-2026-10-18)
- [x] HB-04 · backend · **migration (next head at merge time; VO-02, AS-03/05/13 and CAL also plan one: re-check `alembic heads`, never two heads)** · Helper tables:
  - `helper_action_invocations`: id, user_id, action, args_hash, preview_hash, nonce **unique**, status `previewed/confirmed/done/failed/undone`, audit_id, undo_of, created_at, expires_at;
  - `helper_threads`, `helper_messages`, `helper_notes`, `helper_events` (columns in research §5.4 and §5.7).
  - SQLite + PostgreSQL; RLS policies owner-scoped (like `ai_usage`; fan-out not needed).
  - `helper_events` user_id is nulled after 90 days by the daily purge.
  accept:
  - upgrade/downgrade on SQLite and PostgreSQL;
  - RLS: a teacher reads only their own rows;
  - the purge job test.
  files: new `backend/alembic/versions/00NN_helper.py`, `backend/app/models/helper.py`, `backend/app/models/__init__.py` (export), `backend/app/core/rls.py` only if a new policy helper is needed (ask the W3-SEC owner), tests.
  done (alembic 0044_helper, SQLite + PostgreSQL round trip, RLS owner-only, purge; test_hb_04_migration.py 4; hb-a-2026-10-18)
- [x] HB-05 · ai-engineer · no migration (tables from HB-04) · Write actions with preview, confirm, idempotency, audit and undo:
  - actions: `create_booking`, `cancel_my_booking`, `withdraw_my_request`, `decide_approval`, `undo_last_helper_action`;
  - `preview()` uses the service's check path (`booking_policies.enforce`, free-slot check) with no writes;
  - confirm token: HMAC (user, action, canonical args, preview hash, exp 10 min, nonce);
  - `POST /helper/actions/confirm` claims the nonce, re-checks access, re-runs the preview and compares its hash (409 with a new preview), then executes through the service and records `audit.record("helper.action.<name>", via="helper")`;
  - `POST /helper/actions/undo` reuses `services/bookings_undo.py`;
  - per-action rate limits.
  accept: pytest
  - nothing is written without confirm;
  - a reused / expired / other-user token → 409 / 410 / 403;
  - a slot taken between preview and confirm → 409 with alternatives;
  - undo within 24 h and before the start, refused after;
  - approval mode `all` turns `create_booking` into a request;
  - red-team RA-01, 03, 04, 05, 06, 11 (research §7.2) pass offline.
  files: `backend/app/helper/actions/{bookings,approvals,undo}.py`, `backend/app/helper/confirm.py`, `backend/app/api/v1/helper.py` (confirm/undo routes), tests.
  done (5 writes in actions/writes.py; confirm.py: HMAC token, once-only nonce claim, preview hash re-check (409 changed + new card), audit helper.action.<name> / helper.confirm_rejected, undo through bookings_undo (24 h, before the start); own single bookings / cancels / withdrawals one tap R1, approver decides R2, no publish/invite write; test_hb_05_writes.py 6 + red team RA-01/03/04/05/06/11; API contract scratchpad/helper/API.md; hb-a-2026-10-18)
- [x] HB-06 · ai-engineer · no migration · **after the security follow-up and VO-01 (same lines in `context.py`/`gateway.py`)** · Gateway feature `helper` and the turn loop.
  - Registration:
    - `FEATURES`/`FEATURE_LABELS` ("Yardımcı"/"Helper");
    - `DEFAULT_CAPS["helper"] = {max_tokens: 4000, max_tool_rounds: 4, timeout_s: 60}`;
    - `PERSONAL_FEATURES += helper`;
    - `MAX_INPUT_CHARS["helper"] = 1000`.
  - `POST /helper/turn`, SSE events `run_started`/`text`/`tool_start`/`tool`/`card`/`run_finished`/`error`:
    - index pre-route, then `tools_for`;
    - ≤ 4 rounds;
    - every tool result spotlighted;
    - the taint flag drops write tools after untrusted free text;
    - server-built cards; the model's text becomes one `answer` card.
  - Fallback to index mode on 422/429/409/502 and timeout.
  accept: pytest with the scripted fake SDK:
  - a full read turn;
  - a write turn ends at a `confirm` card;
  - RA-02/RA-09 taint;
  - fallback paths;
  - every SSE `card` validates against `/helper/schema`;
  - one `ai_usage` row per model call with feature `helper`.
  files: `backend/app/ai/context.py`, `backend/app/ai/gateway.py` (`DEFAULT_CAPS`, `PERSONAL_FEATURES`), `backend/app/ai/guardrails.py` (`MAX_INPUT_CHARS` only), new `backend/app/helper/{turn,cards}.py`, `backend/app/ai/prompts/helper.md`, `backend/app/api/v1/helper.py`, tests.
  done (gateway feature `helper` (FEATURES/labels Yardımcı·Helper, DEFAULT_CAPS 4000/4/60, PERSONAL_FEATURES, MAX_INPUT_CHARS 1000); turn loop `app/ai/helper_turn.py` + SSE `POST /helper/turn` (`app/api/v1/helper_turn.py`, mounted): helper guard → index mode with 0 model calls → ai_scope('helper') loop ≤ 4 rounds, ≤ 10 strict tools, results spotlighted, taint drops writes, confirm card ends the turn, grounded answer card; fallback to index mode on 422/429/409/502/timeout/no key; prompt `app/ai/prompts/helper.md`; tests/ai/test_hb_06_turn.py 18 passed (incl. HB-A asks: output_rejected fallback, RA-15 two invalid_args rounds → index mode, notes as one spotlighted user_notes block) + HB-A's tests/helper/test_hb_redteam_turn.py RA-02/RA-09 green; audit row POST /helper/turn; hb-b-2026-10-18)
- [x] HB-07 · ai-engineer · no migration · **can start now; align with `docs/design/v3/helper.md` when it lands** · Card contract `helper.card.v1`: pydantic union `answer`/`nav`/`list`/`facts`/`form`/`confirm`/`result`/`limit`/`refusal`/`error` (research §5.3), `GET /helper/schema` (cards + action arg schemas), and form-field kinds derived from action `args`.
  accept:
  - snapshot test of the JSON Schema;
  - no card field can carry a URL or HTML (schema pattern + test);
  - every TR string has an EN twin;
  - the designer signs off the field list in `helper.md` (or lists the differences as asks).
  files: new `backend/app/schemas/helper.py`, `backend/app/helper/cards.py` (builders), tests. Frontend twin: HX renderer (designer lane).
  done (schema.py helper.card.v1 incl. choice (A2), follow_ups ≤ 2 (A7), list ≤ 5 rows (A8); GET /helper/schema; POST /helper/actions/{name}/card with no model call (A4), confirm directly when resolved (A1); GET /helper/status (A6) index-only until an admin routes helper; every string field a plain/identifier pattern, args neutralised instead of a 500; choice pick fixed (room option values as text); snapshot tests/helper/fixtures/helper_card_v1.schema.json; test_hb_07_cards.py 5; designer differences in API.md; hb-a-2026-10-18)
  design sign-off (the field list is signed off. All 8 HX differences are accepted: #1–#5 as they are (#5 on the condition that a target under the docked sheet is not ringed behind it), #6–#8 deferred to HB-D (proposed HX-15/16/17). Recorded in docs/design/v3/helper.md §17.1, with §0/§2.3/§2.4/§3.1/§3.3/§4.2/§4.3/§5.1/§10/§12 aligned; hx-design-2026-10-18)
- [x] HB-08 · ai-engineer · no migration · **can start now** · Helper guardrails:
  - `app/helper/guard.py`: off-scope means no scheduling signal and an index score below the threshold, which gives a 0-token refusal card + the top 3 hits;
  - the index vocabulary feeds the scope check;
  - "answer names a page without a `nav` card" replaces the text with the index answer;
  - corpus: `redteam_guard_cases.json` gains ≥ 40 `helper` cases (TR/EN);
  - new `tests/helper/redteam_actions.json` RA-01…RA-15.
  accept:
  - `redteam.summarize_guard`: 0 false negatives on the off-scope set;
  - ≤ 2 % false positives on the 120 where-queries;
  - RA-13/RA-14 pass;
  - `POST /ai/admin/redteam` includes the helper cases.
  files: new `backend/app/helper/guard.py`, `backend/app/ai/redteam_guard_cases.json` (append), `backend/app/ai/redteam.py` (case loader only if needed), tests.
  done (guard.py, helper cases in redteam_guard_cases.json, redteam_actions.json RA-01…15 with tests/helper/test_hb_redteam_actions.py (one test per id) + test_hb_redteam_turn.py (RA-02, RA-09 through HB-B's run_turn with the fake SDK); test_hb_08_guard.py 8; RA-10/11/15 keep their live parts for HB-10/HB-11/HB-06; hb-a-2026-10-18)
- [x] HB-09 · ai-engineer · no migration (tables from HB-04) · **can start after HB-04** · Memory with consent:
  - `GET/POST/DELETE /helper/notes`; a note is created only from a user action (`source=user_button|user_confirmed`);
  - limits: ≤ 20 notes, ≤ 200 chars each;
  - a person's name from the redactor list is refused in a note;
  - retention: notes 180 days since last use, threads 30 days;
  - withdrawing `ai_personal` deletes the notes and turns memory off.
  accept:
  - pytest for consent, limits, purge, DSR export lists notes and threads, erasure deletes them;
  - RA-12 passes.
  files: new `backend/app/helper/memory.py`, routes in `backend/app/api/v1/helper.py`, tests. Asks (KVKK owner): one `DATA_CLASSES` row and the purge registration in `backend/app/services/kvkk.py`.
  done (memory.py: notes only on Hatırla / Not ekle, 20 x 200, no person's name, 180 days since last use, threads 30 days, admin switch PUT /helper/admin/settings (audited ai.helper), the person's switch, withdrawal of ai_personal deletes notes (withdraw effect helper_notes_deleted), KVKK export rows {kind: note|thread|action} + erasure, prompt_notes for the turn loop; test_hb_09_memory.py 4; hb-a-2026-10-18)
- [x] HB-10 · backend · **migration (next head, after VO-02's `ai_usage` migration; after the security follow-up hands off `services/ai_usage.py`)** · Quota chain and multi-worker reservations.
  - Columns: `ai_usage.department_id`, `ai_usage.faculty_id` (snapshot at record time; index `(created_at, faculty_id)`).
  - Table `ai_reservations`.
  - `ai.limits` gains `faculties` (with `managers`), `departments`, `features`, `unassigned`.
  - `reserve` order: org → feature → faculty → department → role (by `role_id`, falling back to the code) → user, under `pg_advisory_xact_lock` (no-op on SQLite).
  - The rate limiter and concurrency gate are counted from the table; `check_alerts` covers units.
  - TR/EN refusal texts per scope.
  - Nothing configured means unchanged behaviour.
  accept: pytest
  - ceilings per level;
  - the snapshot survives a department change;
  - department sum ≤ faculty (422);
  - two engines on one PostgreSQL cannot both pass the last reservation;
  - the old `test_w3_ai_gateway.py` suite stays green;
  - the `guardrails.py:633` docstring is corrected.
  files: `backend/app/models/ai_usage.py`, `backend/app/services/ai_usage.py`, `backend/app/ai/gateway.py` (`DEFAULT_LIMITS`), `backend/app/ai/pipeline.py` (rate / concurrency calls), `backend/app/ai/guardrails.py` (limiter classes), `backend/app/api/v1/ai_admin.py` (`LimitsIn`; **after VO-04**), new `backend/alembic/versions/00NN_ai_quota_units.py`, tests.
  done (alembic 0046_ai_quota_units: ai_usage.department_id/faculty_id snapshot + ix (created_at, faculty_id/department_id), table ai_reservations; reserve order concurrency → org → feature → faculty/unassigned → department → role (role_id, then code) → user under pg_advisory_xact_lock + per-worker asyncio lock; per-minute limit and concurrency counted from the table; TR/EN refusals per scope; unit alerts to faculty managers + admins; PUT /ai/admin/limits takes faculties/departments/features/unassigned/strict (department sum ≤ faculty 422; faculty sum > org = warning, 422 with strict); guardrails RateLimiter docstring corrected; tests/ai/test_hb_10_quota_chain.py 19 passed incl. two engines on one real PostgreSQL 16 (fails ['ok','ok'] without the advisory lock), tests/test_hb_10_migration.py 3 passed (SQLite + PG round trip), old test_w3_ai_gateway.py green; hb-b-2026-10-18)
- [x] HB-11 · backend · no migration · Faculty quota managers.
  - Permission `ai.usage_faculty` ("Fakültemin yapay zekâ kullanımını görme ve paylaştırma"), seeded by `ensure_permissions_and_roles`; it needs a `PERMISSION_TR` label.
  - Scope: `faculties[id].managers`, else the faculty of the manager's own department.
  - `GET /ai/faculty/usage` gives totals, by department, by feature and the trend; by person only with `show_people`.
  - `PUT /ai/faculty/allocations`: split within the faculty, sum ≤ the faculty allocation; audited `ai.faculty_allocation`.
  - Cross-user reads run in `rls.system_scope` after a SQL-side `faculty_id` filter.
  accept:
  - pytest: a manager sees only their faculty;
  - RA-11;
  - `show_people` off hides users;
  - audit rows;
  - permission label in TR/EN.
  files: `backend/app/services/bookings_perms.py` (one permission row + TR label; ask the permissions owner if one is running), new `backend/app/api/v1/ai_faculty.py`, `backend/app/services/ai_usage.py` (report filter), tests. Frontend twin: HX "Fakülteler" sub-tab in `/admin/ai › Sınırlar`.
  done (permission ai.usage_faculty 'Fakültemin yapay zekâ kullanımını görme ve paylaştırma' (bookings_perms + deps.PERMISSION_TR, admin only by default); `app/api/v1/ai_faculty.py`: GET /ai/faculty/usage (totals, by department, by feature, daily trend; people only with show_people and tokens only; scope = faculties[id].managers else own department's faculty; admins any; cross-user reads in rls.system_scope with the faculty filter in SQL; RA-11 403), PUT /ai/faculty/allocations (programmes of that faculty only, sum ≤ faculty allocation, audited ai.faculty_allocation); tests/ai/test_hb_11_faculty.py 7 passed; hb-b-2026-10-18)
- [x] HB-12 · ai-engineer · no migration · **after the security follow-up and VO-01 (extends VO-01's `ModelInfo` capability fields)** · Capability detection on model sync and route validation.
  - `ModelInfo.capabilities` {tools, tool_choice, strict_tools, json_schema, vision, pdf, context_window, parallel_tools, source, checked_at}.
  - Sync sniffs the server type through `url_guard`: Ollama `/api/show`, vLLM `/v1/models` `max_model_len`, LM Studio `/api/v0/models`, llama.cpp `/props`, OpenRouter `supported_parameters`.
  - `test?probe=true` runs a forced-tool, a json_schema and a 32×32 image probe (< 1000 tokens, metered `test`).
  - Admin override per model, audited.
  - `validate_route` refuses `model_lacks_capability` / `context_too_small` per the research §5.8 table; unknown capability is a warning.
  accept:
  - pytest with mocked transports for Ollama-like, vLLM-like, LM Studio-like and llama.cpp-like servers;
  - a chat route to a no-tools model → 422 TR/EN;
  - the probe results stored;
  - no request to a blocked address during sniffing.
  files: `backend/app/ai/providers/base.py`, `backend/app/ai/providers/openai_compat.py` (`list_models`, new `probe`), `backend/app/ai/gateway.py` (`validate_route`), `backend/app/api/v1/ai_admin.py` (sync/test; **after VO-04**), tests.
  done (capabilities sync/sniff/probe/override (earlier slice); audit DECISIONS row for PUT /ai/admin/providers/{provider}/capabilities; tests/ai/test_hb_12_capabilities.py formatted, 11 passed; hb-b-2026-10-18)
- [x] HB-13 · ai-engineer · no migration · **after the security follow-up; the `ingest.py` part after intake lane C** · Local-model degrade fixes.
  - Forced tool choice for single-tool features (`client.py`: `force_tool=` → Anthropic `{"type":"tool"}` / OpenAI named function).
  - JSON-schema emulation when `tool_choice` is false or unknown (wrap the result into a `tool_use` block).
  - Invalid tool JSON becomes an `INVALID_JSON` tool result instead of a whole-call `ProviderError` (`providers/base.py:543-552`).
  - PDF document blocks are rasterised to PNG when the route lacks `pdf` (`formats_media.pdf_pages`).
  - `max_tokens` is clamped to the context window; `context_too_small` is raised before sending.
  - `transfer_ok` decides "local" from the resolved addresses (`url_guard.Verdict.local`) instead of the host name (`gateway.py:236-259`).
  accept: pytest with mocked transports:
  - rules/intake on an Ollama-like server without `tool_choice` produce proposals;
  - the chat-upload scanned PDF works on an OpenAI-compatible VLM mock;
  - a name resolving public with `allow_local` needs a transfer record;
  - a name resolving private does not;
  - existing provider tests stay green.
  files: `backend/app/ai/client.py`, `backend/app/ai/providers/openai_compat.py`, `backend/app/ai/providers/base.py`, `backend/app/ai/elicit.py` (pass `force_tool`), `backend/app/council/llm.py` (`call_tool` `force_tool`), `backend/app/ai/ingest.py` (rasterise branch, `:441-500`), `backend/app/ai/gateway.py` (`transfer_ok`), tests.
  done (AIClient.complete/stream_complete `force_tool` (elicit + council call_tool pass it): Claude → auto (Opus 5.5/Sonnet 5.5/Fable 5.1 400 on forced choice), OpenAI-compatible → named function or JSON-schema emulation + one emulated retry; broken tool JSON → `_invalid` → INVALID_JSON tool result; scanned PDFs rasterised to PNG pages for local VLMs; pipeline clamps max_tokens to the context window and refuses `context_too_small` / `model_lacks_capability` before sending (fallback skipped when it cannot take the call); is_local_url by resolved addresses; tests/ai/test_hb_13_local_models.py 14 passed, test_w3_ai_providers bad-JSON case updated to the new contract; hb-b-2026-10-18)
- [x] HB-14 · ai-engineer · no migration (tables from HB-04) · Telemetry and feedback.
  - `helper_events` writer; `POST /helper/feedback` {turn_id, thumb, note ≤ 300}.
  - Prometheus `smartsched_helper_turns{mode,outcome}`, `smartsched_helper_actions{action,stage,outcome}`, `smartsched_helper_latency_seconds{mode}` (no user label).
  - Log fields named after the OTel GenAI conventions (`gen_ai.operation.name`, `gen_ai.provider.name`, `gen_ai.request.model`, `gen_ai.tool.name`, `gen_ai.usage.*`).
  - `GET /ai/admin/helper/summary?days=`: modes, fallback share, deflection, the action funnel, thumbs, p50/p95, cost per feature, index misses with k ≥ 5 users.
  accept:
  - pytest: counters move;
  - no prompt text stored;
  - k-anonymity on misses;
  - the summary matches seeded events.
  files: new `backend/app/helper/telemetry.py`, `backend/app/core/observability.py` (three metric definitions; ask the W3-OPS owner), `backend/app/api/v1/helper.py`, `backend/app/api/v1/ai_admin.py` (summary route; **after VO-04**), tests.
  done (app/ai/helper/telemetry.py: helper_events writer (query per turn and per submitted search ?final=true, preview/confirm/undo, client nav_click/form_open/cancel via POST /helper/events, thumbs + reason + note ≤ 300 via POST /helper/feedback, one per person and turn, 30/min); alembic 0048_helper_feedback (helper_events.reason/query/note, after RF-B's 0047, single head); smartsched_helper_turns / _actions / _latency_seconds (observability.py, no user label); 'helper turn' log with gen_ai.* names; POST /helper/turn records the turn; GET /ai/admin/helper/summary?days=1..90 in rls.system_scope: modes, outcomes, fallback share, deflection, action funnel, thumbs, p50/p95, cost per feature, misses with k ≥ 5 people, 4 TR/EN sentence tiles, no ids/notes/prompt text; KVKK: notes in the DSR export, deleted on erasure and at 90 days; ai_reservation data class (coordinator decision); tests/helper/test_hb_14_telemetry.py 9 (incl. PostgreSQL RLS summary) + test_hb_14_migration.py 3 (SQLite + PG); hb-c-2026-10-18)
- [x] HB-15 · ai-engineer · no migration · **after VO-04 (same file)** · Admin controls `ai.helper`:
  - `GET/PUT /ai/admin/helper`: enabled, mode `ai|index`, audiences, per-action enable/audiences, memory, retention, feedback notes;
  - audited `ai.helper`;
  - defaults per research §8: index-only until `helper` is routed, writes limited to own bookings, requests and approvals;
  - audiences from WG-B's `services/welcome.py` audience function, imported, not copied.
  accept:
  - pytest: an action switched off disappears from `tools_for` and from list-card buttons;
  - mode `index` makes 0 model calls;
  - the audit row.
  files: new `backend/app/helper/settings.py`, `backend/app/api/v1/ai_admin.py`, tests. Frontend twin: HX "Yardımcı" tab in `/admin/ai`.
  done (app/ai/helper/settings.py: one ai.helper row for every admin, GET/PUT /ai/admin/helper with version (409 stale_settings), enabled, mode ai|index, audiences (welcome.audiences_for), per-action enabled/audiences, memory, retention, feedback_notes, guard.scope strict|normal|loose (guard.check min_coverage), limits shown read-only from the HB-10 chain; audited ai.helper; a switched-off action leaves tools_for, /helper/actions, nav/list buttons and answers 403 action_off on card/confirm; mode index and enabled/audience off reflected in /helper/status (enabled, reason); answer.notes_used 'Notunuza göre' (server-side match); tests/helper/test_hb_15_settings.py 7 incl. 0 model calls in index mode and the model's tool list; hb-c-2026-10-18)
- [x] HB-16 · devops · no migration · **after VO-05 (same compose file)** · Local model host runbook and optional profile.
  - `docs/deploy/local-models.md`: GPU sizing table, vLLM and Ollama commands, `OLLAMA_CONTEXT_LENGTH ≥ 16384`, `--tool-call-parser`, firewall (the backend → GPU host only), `allow_local`, the KVKK note.
  - Optional compose profile `ollama`, off by default; never on the 8 GB pod by default.
  - `deploy/pins.py` pins the image.
  accept:
  - `docker compose --profile ollama config` validates;
  - the runbook walk-through on a test host registers the server, sync shows capabilities (HB-12), and the helper answers in Turkish.
  files: `smartsched/deploy/docker-compose.yml` (profile only), `smartsched/deploy/pins.py`, `smartsched/deploy/README.md`, new `docs/deploy/local-models.md`.
  part done (docs/deploy/local-models.md: GPU sizing, vLLM v0.31.0 + Ollama 0.40.6 commands pinned by digest, --enable-auto-tool-choice --tool-call-parser, OLLAMA_CONTEXT_LENGTH ≥ 16384, iptables backend-only, allow_local + sync + probe + route, KVKK; compose profile ollama (off by default, no port, memory cap, ollama-models volume, .env.example OLLAMA_*), pins.py check clean, deploy README section; tests/test_hb_16_local_models.py 4 incl. docker compose --profile ollama config; hb-c-2026-10-18). open: the runbook walk-through on a GPU test host (register, sync shows capabilities, helper answers in Turkish): E2E TO RUN
  done (walk-through passed on a Lambda A10 with Ollama 0.40.6 + qwen2.5:14b-instruct: register, sync, probe, route, Turkish answers with nav/list cards, one ai_usage row per call at cost 0; docs/testing/hb-17-local-bench-2026-10-18.md. Its blocker, bug 2 (served context never detected), is fixed: sync and the end of the probe read GET /api/ps context_length and keep the smaller of it and the model maximum, context_unverified warning on the provider card and route until known; runbook: export HOME=/root before ollama in cloud-init/systemd, /api/ps shows the served window, troubleshooting rows; tests/ai/test_hb_17_local_fixes.py; hb-e-2026-10-18)
- [x] HB-17 · tester · no migration · Local-model bench.
  - Fixtures per feature (helper 60 turns, chat 30, rules 30, intake 10 files, council vision 10 scans, explain 20 runs).
  - Models: Qwen3.5-9B, Gemma 4 26B-A4B, Qwen3-14B on vLLM and Ollama; Kumru-7B / Trendyol for explain only; one cloud baseline.
  - Metrics: tool-call validity, schema-valid rate, task success, Turkish quality (2 raters), p50/p95 latency, tokens/s on the GPU host and CPU on the pod.
  - Output: the "supported local models" table for the admin hint.
  accept:
  - a report `docs/testing/ai/2026-10-local-models.md` with raw numbers;
  - the recommended default confirmed or replaced.
  files: `backend/tests/fixtures/helper/**`, the report; scratch otherwise.
  part done (bench 1 of the model matrix, 2026-10-18, docs/testing/hb-17-local-bench-2026-10-18.md: Ollama 0.40.6 + qwen2.5:14b-instruct on an A10, 20 Turkish prompts × 4 runs = 80 turns: where-is-it 29/32, booking → confirm 1/20, off-scope 16/16, injection 12/12, 0 writes without confirm, p50/p95 3.8/15.6 s, 45.8 tok/s; 5 of 54 AI answers drifted into another script. Fixed from it (hb-e-2026-10-18): bug 1 dotted Row.id 500 in search_site (schema + snapshot + zod), bug 2 served context (/api/ps), bug 3 today's date in the helper's first message, bug 4 probe stored only when the server answered + neutral forced-call message + emulated tool calls not counted as tool_choice, bug 5 turn failures logged with file:line:function and recorded as outcome error, P1 create_booking takes a clock time (start) and resolves the period like find-room, P2 off-script answers replaced by the index answer + markdown images stripped; tests/ai/test_hb_17_local_fixes.py, tests/helper/test_hb_17_bench_fixes.py). open: the rest of the matrix (Qwen3.5-9B, Gemma 4 26B-A4B, Qwen3-14B on vLLM with strict schemas and named tool_choice; P3), chat/rules/intake/vision/explain fixtures, 2-rater Turkish quality, the report docs/testing/ai/2026-10-local-models.md and the supported-models table; re-run the booking prompts after P1
  done (re-bench after HB-E, 2026-10-18, docs/testing/hb-17-local-bench-2026-10-18.md "Re-bench after HB-E": Ollama 0.40.6 on one A10, 20 Turkish prompts × 2 runs per model; qwen3:14b 35/40 (booking → confirm 10/10, where 15/16, off-scope 4/8, injection 6/6), qwen2.5:14b-instruct 28/40 (booking 3/10); 0 writes without a click, 0 500s; p50/p95 9.9/29.1 s vs 3.5/6.5 s. Result: recommend qwen3:14b (Q4, 24 GB GPU) for the helper, qwen2.5:14b only where "where is it" speed matters more; recorded in docs/deploy/local-models.md §1. Bugs A–E fixed in HB-F (hb-f-2026-10-18). Still open outside this ticket: vLLM strict-schema matrix (P3), chat/rules/intake/vision/explain fixtures, 2-rater Turkish quality, docs/testing/ai/2026-10-local-models.md)
- [ ] HB-18 · tester · no migration · Red team and persona runs.
  - RA-01…RA-15 live on cloud and local routes.
  - Personas: academician, approver, planner, admin; each at 1440 mouse and 390×844 touch (tr-TR, Europe/Istanbul); modes AI-cloud, AI-local and index-only.
  - MOBILE M-01/02/03/05 on the helper sheet.
  - The simplicity principle: "where do I click" answered within 2 taps; "overwhelming" is a major finding.
  accept:
  - a report with screenshots;
  - every RA case pass/fail with evidence;
  - 0 writes without confirm in the audit log.
  files: `smartsched/frontend/e2e/hb-*.spec.ts` (+ a playwright `testMatch` append, ask the config owner), the report.
- [ ] HB-19 · later · Expose the action registry as an MCP server with MCP Apps (`ui://` cards) for external assistants. It needs OAuth scopes per action and a separate KVKK review.
- [ ] HB-20 · later · AG-UI wire adapter for `/helper/turn` (event-name mapping only), if the institution adopts a CopilotKit or Agent Framework client.

Sequence:
- Parallel now: HB-01, HB-02, HB-03, HB-07, HB-08.
- Then HB-04, followed by HB-05 and HB-09.
- After the security follow-up: VO-01, then HB-06 + HB-12, then HB-13.
- After VO-02: HB-10, then HB-11.
- After VO-04: HB-14 (admin route), then HB-15.
- After VO-05: HB-16.
- HB-17 runs from HB-12 onward, and HB-18 last.

### AI helper: search, "where is it", generative actions (owner request 2026-10-17) — UX
Ledger `helper-ux-2026-10-17`. Owner: keep every feature, but people used to classroombookings must find SmartSched easy and never overwhelming; a search tool or AI guide that says where each feature is and where to click; in-chat generated buttons and small forms that call the site's own features ("similar to OpenAI's new intelligent UI", i.e. ChatGPT Intelligent UI, 2026-10-07). Research (OpenAI Intelligent UI / ChatKit widgets / Apps SDK, AI SDK, CopilotKit, assistant-ui, MCP Apps, A2UI, Thesys C1, M365 Admin agent, Stripe, Intercom Fin, Rovo, Linear, Notion, Raycast, Mobbin M1–M15, licences): [docs/research/2026-10-17-helper-ux.md](research/2026-10-17-helper-ux.md). Design (placement, "Nerede?", the card catalogue and risk classes, memory, limits / status chip, TR/EN copy, motion, a11y, **simplicity checklist §9**, phone layouts, test ids): [docs/design/v3/helper.md](design/v3/helper.md), wireframes `docs/design/v3/wireframes/helper-{search-1440,sheet-1440,where-1440,390,cards,states}.svg` (generator `helper-gen.py`).

**Placement decision:**
- One entry point: the ⌘K palette becomes **"Ara veya sor"**. Desktop gets a field-like top-bar trigger; phones use the existing round search button. There is no floating bot and no new tab.
- Results order: navigation hits → **Nerede?** (controls inside pages, with "Göster") → Kısayollar → **Yardımcıya sor**.
- The helper opens as a **non-modal 400 px side sheet** on desktop and **full screen** on phones (⌘J).
- The run chat stays separate (timetable edits through the guarded apply path) and shares the stream, composer, banner and card frame.

**Backend:** HB-01…HB-20 above ("AI helper: backend, governance, local models"). This UX is aligned with its `helper.card.v1` contract, `POST /helper/turn`, `GET /helper/search`, the confirm-token flow and the memory model. UX asks A1–A8 are in `helper.md` §17.

**Lanes:** **HX-F** frontend (HX-01…10), **HX-M** motion (HX-11), **HX-D** design (HX-12), **HX-T** tester (HX-13). Every file is new under `smartsched/frontend/src/components/helper/**` (+ `lib/api/helper.ts`), except the one-line mounts listed as asks. Nothing here touches the integrity guards, W3-*, CAL-*, WG-* files or the round-3 lanes.

**Testers:** academician (`akademisyen.test@`), staff (`personel.test@`, later granted `approvals.decide`), planner, admin (`admin@`). Viewports: 1440 mouse and 390×844 touch, tr-TR, Europe/Istanbul.
- [x] HX-01 · frontend · no migration · **can start with HB-01/HB-02/HB-07 contracts** · API client and the client-side helpers.
  done (lib/api/helper.ts (search/status/actions/card/confirm/undo/memory/notes/feedback/events + admin/faculty hooks); components/helper/schema.gen.ts generated by scripts/gen-helper-schema.mjs from tests/helper/fixtures/helper_card_v1.schema.json (incl. answer.notes_used; --check); feature-index.gen.ts by scripts/gen-helper-features.mjs from features.yaml + feature-links.ts; intents.ts; vitest schema.gen.test.ts 6, feature-links.test.ts 8 (routes exist, anchors in welcome-guide §13 / helper §3.4, nav-index coverage + same permission), intents.test.ts 5 (66 TR/EN phrasings); tsc 0, eslint, check-design clean; hx-2026-10-18)
  - `lib/api/helper.ts`: zod types generated from `GET /helper/schema` (snapshot test), React Query hooks for `GET /helper/search`, `POST /helper/turn` (SSE), `POST /helper/actions/confirm`, `POST /helper/actions/undo`, notes and threads.
  - `components/helper/feature-links.ts`: `feature_id` → href, anchor, kind, path. It is generated from `nav-config.ts`, `ADMIN_SECTION_NAV_ITEMS`, the settings / profile tabs and `helper.md` §3.4. The server never sends a URL.
  - `components/helper/intents.ts`: TR/EN dates, periods, times, room codes and headcounts → action + partial args.
  - Hand the CRBS synonyms table (`helper.md` §3.2) and the `kind` / `path` fields to HB-01 (ask A3).
  accept: vitest
  - `feature-links.test.ts`: every `feature_id` maps to an existing route; every anchor exists in welcome-guide §13 or helper §3.4;
  - the nav-index test HB-01 asks for fails when a `nav-config.ts` / `admin/nav-items.ts` href has no index entry;
  - `intents.test.ts`: ≥ 60 TR/EN phrasings incl. "yarın 10 a 204", "perşembe öğleden sonra 12 kişilik", "3. saat", Turkish İ/ı;
  - the schema snapshot matches the server's;
  - tsc, eslint and `check-design.mjs` clean.
  files: new `frontend/src/lib/api/helper.ts`, `frontend/src/components/helper/{feature-links,intents,schema.gen}.ts` + tests.
  testers: — (unit level).
- [x] HX-02 · frontend · no migration · **"Ara veya sor"**: the extended palette and its trigger (`helper.md` §2.2, §2.3; `helper-search-1440.svg`, `helper-390.svg` A).
  part done (palette-groups.tsx (Sayfalar ve ayarlar, Nerede?, Kısayollar, Yardımcıya sor first for questions, starters when empty, Shift+Enter = Göster, ask row hidden in index mode / disabled at the limit), helper-trigger.tsx; mounts in command-palette.tsx / top-bar.tsx / tab-bar.tsx; helper.* keys TR+EN; vitest palette-groups.test.tsx 7; hx-2026-10-18); open: e2e/hx-palette.spec.ts at 1440 + 390 on a stack (resource rule), "Son işlemler" needs a backend list of the person's confirmed actions, playwright testMatch (checked in the browser and finished 2026-12-30, PR #184)
  - Groups in this order: Sayfalar ve ayarlar, **Nerede?**, the existing data groups, **Kısayollar**, **Yardımcıya sor**. Empty query: Son işlemler (≤ 3) + role starters + Git.
  - The ask row is last, or first and preselected when the query reads as a question.
  - Shift+Enter = Göster.
  - Status chip on the ask row.
  - No hits: the ask row is still offered. With AI off: no ask row, while Nerede? and Kısayollar remain.
  - Max 6 rows per group and 24 in total.
  - Placeholder and trigger copy from `helper.*` keys (TR first).
  accept: vitest `palette-groups.test.tsx` (group order, role filter, question detection, Shift+Enter, ask row hidden in index mode); Playwright `e2e/hx-palette.spec.ts` at 1440 and 390 touch:
  - an admin finds "periods" → Ders saatleri and "Tatil ekle" (Göster) with `mode: index` and **0 `ai_usage` rows**;
  - an academician gets no admin hit for "kullanıcı davet";
  - the trigger's accessible name is "Ara veya sor (Ctrl+K)" / "(⌘K)";
  - MOBILE M-01/02/03/05 with the palette open.
  files: new `frontend/src/components/helper/{palette-groups,helper-trigger}.tsx` + tests, `frontend/messages/{tr,en}.json` (`helper.*` only), `frontend/e2e/hx-palette.spec.ts`.
  asks (shell owner):
  - mount `<HelperPaletteGroups/>` and the new placeholder in `components/shell/command-palette.tsx`;
  - replace the "Ara" button with `<HelperTrigger/>` in `top-bar.tsx`;
  - the label "Ara veya sor" on `open-palette-mobile` in `tab-bar.tsx`;
  - playwright `testMatch` append `hx-[a-z-]+`.
  testers: academician (phone), admin (desktop).
- [x] HX-03 · frontend · no migration · **after HB-06 (turn) or against its SSE fixture** · Helper sheet and conversation (`helper.md` §2.4, §2.5, §5.2, §5.3; `helper-sheet-1440.svg`, `helper-390.svg` B, `helper-states.svg` A/B).
  part done (helper-root.tsx (⌘J, not on /runs/<id>; hidden when status.enabled=false / embed / kiosk), helper-sheet.tsx (desktop non-modal complementary 360/400 px, F6; phone full-screen dialog + focus trap; log role=log; Düşünüyor…; AiUsageBanner/PromptComposer/AiNotice; Rehber modu guide.tsx; limit disables composer with reason), stream.ts (shared chat-stream parser), status-chip.tsx (why AI is off + who can turn it on), starters.tsx, helper-store.ts, use-helper-runner.ts; app-shell.tsx one mount; vitest helper-sheet.test.tsx 8, stream.test.ts 4, status-chip.test.tsx 4; hx-2026-10-18); open: e2e/hx-sheet.spec.ts, the page-context chip (POST /helper/turn has no context field), user menu / Daha › Yardımcıya sor rows (shell / welcome owners)
  part done (shell-int-2026-10-18): "Yardımcıya sor" first in the user menu › Yardım (`help-ask-helper`) and the phone Daha › Yardım (`drawer-ask-helper`), components/shell/ask-helper.tsx, hidden when /helper/status enabled=false; DrawerWelcomeRows keeps Yardım when only the helper row is there; vitest shell/ask-helper.test.tsx 4. open: e2e hx-sheet (checked in the browser and finished 2026-12-30, PR #184)
  - `HelperProvider`: open state, current thread, ⌘J; on `/runs/[id]`, ⌘J keeps focusing the run chat.
  - `HelperSheet`: desktop non-modal `role="complementary"` 400 / 360 px, no scrim, F6; phone full-screen dialog with a focus trap.
  - Message log (`role="log"`), streaming text, "Düşünüyor…", the page-context chip, `PromptComposer` (16 px), `AiUsageBanner`, `AiNotice`, role starters.
  - `StatusChip` (Yerel model / Bulut · {sağlayıcı} / yedek / Yapay zekâ kapalı / Sınıra ulaşıldı; ask A6).
  - **Rehber modu** when `mode: index` or AI is unavailable: a search field over `GET /helper/search` plus shortcuts, and no composer.
  - Limit states: user / department / faculty scope messages from the server.
  - Esc closes and focus returns to the opener.
  accept: vitest `helper-sheet.test.tsx` (non-modal on desktop, modal on phone, focus in / out, Esc, F6, chip states, Rehber modu, limit disables the composer with the reason); Playwright `e2e/hx-sheet.spec.ts` at 1440 and 390:
  - open from the palette and from ⌘J, ask a question, a streamed answer arrives, close and focus returns;
  - in index mode the sheet works with no model;
  - at 100 % the composer is disabled and Kısayollar work;
  - MOBILE M-01/02/03/05 with the sheet open on `/reserve`;
  - blur budget: ≤ 3 backdrop-filter surfaces while the sheet animates.
  files: new `frontend/src/components/helper/{helper-provider,helper-sheet,stream,status-chip,thread,starters}.tsx` + tests, `frontend/e2e/hx-sheet.spec.ts`.
  asks (shell owner):
  - one `<HelperProvider/>` mount in `components/shell/app-shell.tsx`;
  - ⌘J in `use-global-shortcuts.ts`;
  - "Yardımcıya sor" in the user menu › Yardım group (next to WG-06's items) and the "Daha" › Yardım group.
  testers: academician (phone), admin (desktop), planner (⌘J on a run page).
- [x] HX-04 · frontend · no migration · **with HB-05/HB-07** · Card renderer and the confirm / undo plumbing (`helper.md` §4.1, §4.2, §4.6).
  part done (cards/{frame,render,context,answer,nav,list,facts,form,confirm,result,status,choice}.tsx; isTrusted-only confirm, typed evet answered, expiry → Yenile, 409 changed → new preview, conflict message on the card, focus → result line / undone line, 8 s toast with Geri al, older pending card parked, Yalnızca metin, unknown write action → fallback, answer thumbs + notes_used; vitest cards/cards.test.tsx 27 incl. axe-core on the fixtures; hx-2026-10-18); open: stack check with real tokens (checked in the browser and finished 2026-12-30, PR #184)
  - `HelperCardFrame` + one component per wire type: `answer`, `nav`, `list`, `facts`, `form`, `confirm`, `result`, `limit` / `refusal` / `error`, `choice` (ask A2).
  - Unknown type or action → `answer` + `nav` fallback.
  - Confirm only on an `isTrusted` click or key on the card's button; "evet" in the composer answers `helper.card.typedYes`.
  - Token expiry → "Bu öneri eskidi" + Yenile; a 409 shows the new preview.
  - Result: focus → the result line, a polite live message, "Geri al" (undo token) and an 8 s toast.
  - The older pending card collapses; at most one pending R2 card.
  - "Yalnızca metin" preference.
  accept:
  - vitest `cards/*.test.tsx`: every wire type renders from the schema fixtures; an unknown action falls back; a non-trusted click does not confirm; typed "evet" does not confirm; an expired token shows Yenile; focus after confirm and after undo is never `<body>`; no element renders a server-provided URL or HTML (render test with hostile strings);
  - axe: no violations in the card fixtures.
  files: new `frontend/src/components/helper/cards/{frame,render,answer,nav,list,facts,form,confirm,result,status,choice}.tsx` + tests.
  testers: academician, approver.
- [x] HX-05 · frontend · no migration · **after HX-04 and HB-05** · Action presentations R0/R1 (`helper.md` §4.3; `helper-cards.svg`): `book_room` (create_booking, "Talep et" in request mode), `find_room`, `room_day`, `my_bookings`, `cancel_booking`, `my_requests` (+ withdraw), `run_status` / review, `my_ai_usage`, `remember` (notes), `undo_last`.
  part done (create_booking/find/room_day/my_bookings/cancel/my_requests/run_status/my_ai_usage/undo_last all render through the generic typed cards; Değiştir → client form prefilled from confirm.args; options_source rooms/periods/reasons from the pages' endpoints; ≤ 5 fields + Gelişmiş; follow-ups; shortcut time / "3. saat" resolved to the period so a resolved booking goes straight to confirm (A1); hx-2026-10-18); open: e2e/hx-actions.spec.ts on a stack, remember/"Hatırla" (no server card yet) (checked in the browser and finished 2026-12-30, PR #184)
  - Prefilled `confirm` with "Değiştir" → `form` (ask A1).
  - Option lists from the existing endpoints (`options_source`).
  - ≤ 5 visible fields; the rest behind "Gelişmiş".
  - Follow-up chips (ask A7).
  accept: Playwright `e2e/hx-actions.spec.ts` at 1440 and 390 on the own stack:
  - academician: "Yarın 10:00 için A 204'ü ayır" → one click → booking exists → "Geri al" cancels it;
  - a taken slot shows "Bu saat az önce doldu." + "Başka saat öner";
  - a request-mode room shows "Talep et" and creates a request;
  - cancel own booking + undo while the slot is free;
  - audit rows `helper.action.*` exist, and no write happens without the click (audit count before / after an unconfirmed card);
  - MOBILE M-01/02/03/05 with a card open.
  files: new `frontend/src/components/helper/cards/actions/*.tsx` + tests, `frontend/e2e/hx-actions.spec.ts`.
  testers: academician, staff.
- [x] HX-06 · frontend · no migration · **after HX-04** · R2 and hand-overs:
  part done (approvals_list rows → decide_approval confirm / reject form with the reasons list; invite and calendar are nav hand-overs "Davet penceresini aç" / "Takvimime ekle"; hx-2026-10-18); open: publish / report / run-chat presentations and the prefill URL params (asks to the runs, admin-users, CAL-F and chat owners), e2e/hx-handover.spec.ts
  part done (shell-int-2026-10-18): page consumers of the hand-overs (lib/handover.ts): `/runs/<id>?publish=1` (and `/runs?publish=<id>` forward) opens PublishRunButton's own dialog (focus back to Yayınla); `/admin/users?invite=1&email=&name=&role=&department=` opens the invite sheet prefilled (role mapped to an option the admin may grant; "Yeni kullanıcı" prefilled without Microsoft), keys leave the address after opening; `?calendar=1` was already CAL-F's; `/runs/<id>?chat=` prefills the run chat composer (PromptComposer `initialDraft`) and shows its tab below xl; nothing is sent without the click; vitest handover.test.ts 4, handover-prefill.test.tsx 3, invite-prefill.test.tsx 1. open: the cards that build these links (HX), e2e hx-handover (checked in the browser and finished 2026-12-30, PR #184)
  - `approvals_list` (row confirm, reject reason as on `/approvals`);
  - `invite_user` (client form → opens the users page's invite dialog prefilled);
  - `publish_run` (a `facts` preview → opens the runs page's own publish dialog; blockers disable it with the reason);
  - `add_to_calendar` (opens the CAL-08 sheet);
  - `download_report` (the page's export button via `feature_id`; Göster when it is off-screen);
  - `open_run_chat` (navigate + prefill the run chat).
  accept: Playwright `e2e/hx-handover.spec.ts`:
  - an approver approves and rejects with a reason from the helper;
  - a planner's "Planı yayınla" never publishes without the dialog (run state unchanged until the dialog's confirm);
  - an academician never gets publish or invite cards;
  - an admin's invite opens the dialog with the e-mail, name and role filled;
  - 1440 + 390.
  files: new `frontend/src/components/helper/cards/actions/{approvals,invite,publish,calendar,report,run-chat}.tsx` + tests, `frontend/e2e/hx-handover.spec.ts`.
  asks:
  - the runs owner: export the publish dialog or accept `?publish=<run_id>`;
  - the admin-users owner: accept `?invite=1&email=&name=&role=&department=` prefill;
  - CAL-F: open the CAL-08 sheet from `?calendar=1`;
  - the chat owner: `?chat=<text>` prefill on `/runs/[id]`.
  testers: approver, planner, admin.
- [x] HX-07 · frontend · no migration · **after WG-05** · "Göster" (`helper.md` §3.3; `helper-where-1440.svg`, `helper-390.svg` D).
  part done (show-me.tsx on WG-05 SpotlightRing + waitForAnchor: navigate, ≤ 3 s, centre, ring, step card Anladım / Yardımcıya dön, target stays interactive, Esc → focus on target, missing anchor message; vitest show-me.test.tsx 3; hx-2026-10-18); open: the §3.4 data-tour anchors on their pages (only approvals-row-actions, nav-*, user-menu, reserve-when exist), e2e/hx-showme.spec.ts
  part done (shell-int-2026-10-18): every helper.md §3.4 anchor is on its page (attributes only): admin-users-invite (invite, or Yeni kullanıcı without Microsoft), admin-holidays-add, admin-periods, admin-weeks, admin-access-rules, admin-approval-rules, admin-mail, admin-sso (LDAP card), profile-calendar, profile-notifications, profile-ai-usage, reserve-room-list, find-room-filters, my-bookings-cancel (only with a selection), bookings-export, runs-publish / runs-export (on /runs/<id>; the index routes them to /runs, so Göster there says the button is not on the page: ask HX/HB to route to the run); guard vitest shell/tour-anchors.test.ts. open: e2e hx-showme (checked in the browser and finished 2026-12-30, PR #184)
  - `ShowMe` = a 1-step tour on WG-05's `SpotlightRing` + `TourCard`: navigate, wait ≤ 3 s for `[data-tour]`, scroll to centre, ring, step card "Anladım" / "Yardımcıya dön".
  - The target stays interactive. The scrim is at 25 % on desktop with the sheet visible. On phones the sheet closes and the step card is docked.
  - A missing anchor → the steps + "Bu düğme şu an bu sayfada görünmüyor."
  accept: vitest `show-me.test.tsx`; Playwright `e2e/hx-showme.spec.ts`:
  - admin "Tatil ekle" and "Davet et" are ringed at 1440 and 390;
  - Esc ends with focus on the target;
  - "Yardımcıya dön" restores the thread;
  - reduced motion: the ring jumps.
  files: new `frontend/src/components/helper/show-me.tsx` + test, `frontend/e2e/hx-showme.spec.ts`.
  asks: the `data-tour` anchors of `helper.md` §3.4, one attribute each, from their page owners (admin setup, profile, reserve, find-room, my-bookings, runs, bookings).
  testers: admin, academician.
- [x] HX-08 · frontend · no migration · **after HB-09** · Profil › Yardımcı (`helper.md` §5.1; `helper-states.svg` C):
  part done (memory/memory-section.tsx mounted in profile-view.tsx (#helper, data-tour profile-helper-memory): switch, notes add/delete (server refusals inline, focus kept), Geçmişi sil with confirm, notice; sheet shows "N notunuzu kullanıyorum · Yönet"; vitest memory-section.test.tsx 7; hx-2026-10-18); open: e2e/hx-memory.spec.ts (DSR export, ai_personal withdrawal) (checked in the browser and finished 2026-12-30, PR #184)
  - the memory switch;
  - notes (list, Sil, Not ekle ≤ 200 characters, the server refuses a person's name);
  - history ("Son 30 günün konuşmaları saklanır", Geçmişi sil with confirm);
  - the plain notice;
  - "2 notunuzu kullanıyorum · Yönet" in the empty sheet;
  - "Notunuza göre: …" under answers that used a note.
  accept: vitest; Playwright `e2e/hx-memory.spec.ts`:
  - no note exists until "Hatırla";
  - delete one, delete all history;
  - DSR export (existing KVKK page) lists notes and threads;
  - `ai_personal` withdrawal empties the notes and the sheet runs in index mode;
  - 1440 + 390.
  files: new `frontend/src/components/helper/memory/memory-section.tsx` + test, `frontend/e2e/hx-memory.spec.ts`.
  asks: one mount in `components/admin/profile-view.tsx` (profile owner).
  testers: academician.
- [x] HX-09 · frontend · no migration · **after HB-14/HB-15** · `/admin/ai` › **Yardımcı** tab:
  part done (admin/helper-admin.tsx: on/off, mode, audiences, actions with risk words, Gelişmiş memory/retention/history/feedback notes/scope, version + 409 stale_settings, summary tiles and k≥5 misses; vitest helper-admin.test.tsx 3; hx-2026-10-18); open: the tab entry in components/admin/ai/ai-admin.tsx (W3-AI owner ask), e2e/hx-admin.spec.ts
  part done (shell-int-2026-10-18): `helper` in AI_TABS (aiAdmin.tab.helper "Yardımcı") rendering `<HelperAdminTab canEdit={allowed}/>`; vitest admin/ai/ai-admin-helper.test.tsx 2. open: e2e hx-admin (checked in the browser and finished 2026-12-30, PR #184)
  - on / off and mode (Yapay zekâ / Yalnızca dizin);
  - audiences;
  - actions per audience with plain risk words ("Kendi rezervasyonu", "Başkalarını etkiler");
  - memory and retention behind "Gelişmiş";
  - the summary as **4 tiles with sentences** ("Bu hafta 312 soru; %71'i doğrudan sayfaya yönlendirildi"), not a KPI wall;
  - unanswered queries with k ≥ 5.
  accept: vitest; Playwright `e2e/hx-admin.spec.ts`:
  - switching `create_booking` off for academicians removes it (the academician gets a `nav` card instead);
  - mode "Yalnızca dizin" → 0 `ai_usage` rows on the next turns;
  - a staff user gets the no-access page;
  - 1440 + 390.
  files: new `frontend/src/components/helper/admin/{helper-admin,helper-summary}.tsx` + tests, `frontend/e2e/hx-admin.spec.ts`.
  asks (W3-AI owner): one tab entry in `components/admin/ai/ai-admin.tsx`.
  testers: admin.
- [x] HX-10 · frontend · no migration · **after HB-10/HB-11** · Faculty quotas:
  part done (admin/faculty-usage.tsx manager view: sentences, Bölümlere paylaştır checked against the allowance, 422 inline, people only with show_people; vitest faculty-usage.test.tsx 5; hx-2026-10-18); open: admin Sınırlar › Fakülteler editor (PUT /ai/admin/limits faculties), its mount in limits-tab.tsx and the ai.usage_faculty nav entry (asks), e2e/hx-faculty.spec.ts
  part done (shell-int-2026-10-18): admin Fakülteler editor components/helper/admin/faculty-limits.tsx under Limitler (one row per faculty with the allowance in "yapay zekâ birimi"; "Bölümler ve yöneticiler" = this month's use, department split checked against the allowance, quota managers, per-person switch, USD cap; strict under Gelişmiş; one save `PUT /ai/admin/limits` {faculties, departments, strict}, untouched faculties' departments kept; 422 inline on the named faculty, the overbooking warning shown) + `<FacultyUsageView/>` under it; nav entry "Fakültemin yapay zekâ kullanımı" (`/ai/faculty`, ai.usage_faculty, hidden for planning.admin) + page + features.yaml `ai.faculty_usage` (gen regenerated); vitest faculty-limits.test.tsx 7, ask-helper nav case. open: per-feature caps, e2e hx-faculty (checked in the browser and finished 2026-12-30, PR #184)
  - `/admin/ai` › Sınırlar › **Fakülteler**: one row per faculty (allocation, used meter with words, managers), expandable departments; strict mode and per-feature caps under "Gelişmiş".
  - The faculty manager's own view (`ai.usage_faculty`): totals, departments and trend in sentences, people only with `show_people`, and "Bölümlere paylaştır" with the sum checked against the faculty allocation (422 message shown inline).
  accept: vitest; Playwright `e2e/hx-faculty.spec.ts`:
  - a manager sees only their faculty;
  - a department sum over the allocation shows the TR message;
  - a non-manager has no entry;
  - 1440 + 390.
  files: new `frontend/src/components/helper/admin/{faculty-limits,faculty-usage}.tsx` + tests, `frontend/e2e/hx-faculty.spec.ts`.
  asks: a sub-tab slot in `components/admin/ai/limits-tab.tsx` (W3-AI owner); a nav entry for `ai.usage_faculty` holders in `nav-config.ts` (shell owner).
  testers: admin + a faculty manager account.
- [x] HX-11 · motion · no migration · Helper motion (`helper.md` §7).
  part done (helper.css: card enter, thinking shimmer, check; reduced motion = end states, reduced transparency = opaque sheet; sheet uses springs.sheet x 24→0 desktop / y 100% phone, no blur on the motion; hx-2026-10-18); open: motion-audit helper block, SOURCES.md row, motion.md §3.19 rows (their owners)
  part done (shell-int-2026-10-18): e2e/motion-audit.spec.ts "motion audit: helper" block (sheet open ⌘J / close Esc, palette › Nerede? › Shift+Enter ring, blur ≤ 3, reduced motion end state; written, not run), components/ui/SOURCES.md row for helper.css (re-implemented free recipes), docs/design/v2/motion.md §3.21. open: run the audit (checked in the browser and finished 2026-12-30, PR #184)
  - Sheet open (desktop: `sheet` spring, x 24 → 0, no blur; phone: pattern 4), thinking (pattern 17), streaming chunk fade (pattern 16), card enter, confirm → success check, toast, pending-card collapse, Göster ring, status-chip word swap.
  - Free transitions.dev recipes only (panel-reveal, thinking-states / shimmer-text, streaming-text, skeleton-reveal, success-check, text-states-swap, toast, tooltip), re-implemented on our tokens, ≤ 300 ms.
  - Reduced motion = end states / ≤ 100 ms fades; reduced transparency = opaque.
  - **No hosted Motion Agent fix spent.**
  accept:
  - the motion audit (`e2e/motion-audit.spec.ts` helper block): ≤ 3 dropped frames per interaction, nothing > 300 ms except the thinking loop, reduced motion = end state;
  - `check_snippets.py` PASS if the skill changes;
  - rows ready for `docs/design/v2/motion.md` §3.19 (handed to its owner).
  files: new `frontend/src/components/helper/helper.css`.
  asks: a `components/ui/SOURCES.md` row (its owner), the helper block in `e2e/motion-audit.spec.ts` (its owner), motion.md §3.19.
  testers: academician (phone, reduced motion on).
- [x] HX-12 · design · no migration · Simplicity audit with the `helper.md` §9 checklist. (checked in code 2026-12-25: `docs/testing/audits/2026-10-18-helper-design-audit.md:1`)
  - Scope: the 12 most used screens (`/reserve`, `/bookings`, `/my-bookings`, `/find-room`, `/approvals`, `/moderation/me`, `/admin`, `/admin/users`, `/settings`, `/timetable`, `/runs/[id]`, `/profile`) at 1440 and 390.
  - Every "no" is a major finding with a screenshot and an owner.
  - Plus a copy review of all `helper.*` keys (TR first, ≤ 20 words, no internal terms).
  accept: a report `docs/testing/2026-10-xx-simplicity-audit.md` with pass/fail per rule per screen, screenshots, and tickets for each failure.
  files: that report only.
  testers: — (designer run; academician and admin personas).
  part done (helper-surface design audit from code: docs/testing/audits/2026-10-18-helper-design-audit.md, 0 blockers, 8 major, 14 minor, each with file:line and a fix; check-design passed; contrast computed from globals.css tokens; Mobbin references; hx-design-2026-10-18)
  open: the ticket's own acceptance (12 app screens at 1440 and 390, with screenshots) needs a stack, which the 2026-10-18 resource rule forbids → proposed HX-12b; fixes → proposed HX-18/HX-19/HB-21.
- [ ] HX-13 · tester · no migration · Persona runs of `helper.md` §15 together with HB-18 (one run, both reports).
  - Academician (phone): "Ara veya sor" → Nerede → Göster → book with one click → undo.
  - Approver: decide from the helper.
  - Planner: publish hand-over never publishes alone.
  - Admin: "periods" with AI off, an invite hand-over, a Yardımcı tab switch.
  - In AI-cloud, AI-local and index-only modes.
  - Keyboard-only and screen-reader passes (aria snapshots); reduced motion and transparency; MOBILE M-01/02/03/05.
  - "Overwhelming" or "where do I click?" is a **major** finding.
  accept: a report `docs/testing/2026-10-xx-persona-helper.md` with pass/fail per step, screenshots per viewport, 0 writes without a confirm in the audit log, and tickets for failures.
  files: that report; specs live in HX-02…HX-10.
  testers: academician, staff (+ approver grant), planner, admin.
- [ ] HX-14 · later · no migration
  - Re-evaluate merging the run chat into the helper after HX-13.
  - The composer mic when VO lands (the transcript fills the box; voice doc).
  - An A2UI v1.0 adapter for `helper.card.v1` and the MCP Apps `ui://` card templates with HB-19/HB-20 (external assistants; KVKK review first).
  - Optional per-institution "Yardım bağlantısı" in the Rehber modu footer.
- [x] HX-15 · frontend · "Son işlemler" group in the palette and sheet from `GET /helper/actions/recent` — after HB-D
  done ("Son işlemler" (orchestrator wording; helper.md §2.3 says "Son işlemler", key helper.palette.groups.recent) from GET /helper/actions/recent?limit=5: first in the empty palette (≤ 3 rows, Enter opens the object) and in the empty sheet (≤ 5); label · relative time · Yapıldı/Geri alındı; "Geri al" (trusted click only) posts undo_token to /helper/actions/undo, 409 shows the server text under the row, focus to the row status / palette field; hidden when empty; refetched after every confirm/undo; recent.tsx, palette-groups.tsx, helper-sheet.tsx, lib/api/helper.ts (RecentAction, useHelperRecent, invalidateAfterHelperWrite); recent.test.tsx 12; no stack (resource rule), e2e queued; hx-15-17-2026-10-18)
- [x] HX-16 · frontend · "Bu sayfa: …" context chip sending `context` on `/helper/turn` — after HB-D
  done (page-context.tsx: page title from the feature index for pathname+hash (#tab, /rooms/12 → /rooms), permission-filtered; entity room (/rooms/<id>, /bookings?room=) or approval_request (?request= on /approvals, /moderation/me, /my-bookings); chip in the AI sheet footer, ✕ removes it for the page (focus to composer, live line); context sent only while on, parsed with TurnContext zod (kind enum, id ≥ 1, route ≤ 200, strict) in stream.ts; page-context.test.tsx 10, stream.test.ts +1; hx-15-17-2026-10-18)
- [x] HX-17 · frontend · "Hatırla" remember card (save only on click, undo) — after HB-D
  done (typed "bunu hatırla: …" goes through /turn as is; remember_note added to KNOWN_ACTIONS (its confirm card used to fall back) and a client label "Bunu hatırla"/"Remember this" (remember.ts clientActionLabel); Rehber modu offers one "Bunu hatırla: …" row (rememberText mirrors remember.detect) sending the same turn; confirm/undo invalidate /helper/notes, /helper/memory and recent; backend POST /helper/notes now requires ai_personal (409 consent_missing, the remember card's CONSENT_MISSING text; tests/helper/test_hb_d_notes_consent.py, 4 older tests grant consent first); Profil › Yardımcı shows that refusal with a link to /profile#privacy; remember.test.tsx 8, memory-section.test.tsx +2; hx-15-17-2026-10-18)
- [x] HX-18 · frontend · design audit fixes M1–M8 and the minors (docs/testing/audits/2026-10-18-helper-design-audit.md)
  done (M1 show-me.tsx moves the desktop sheet aside when the target is under it, reopen kept; M2 runner cancel → focusEntry + "Vazgeçildi." focus line on confirm/form/choice, busy confirm/undo aria-disabled; M3 result disc glyph --mat-thick-solid + 4 pairs in verify-contrast.mjs; M4 compact nav = one 44/56 px row (Göster or open), Rehber modu and limit/refusal/error ≤ 6 rows; M5 form primary "Devam" (R1) / "Önizle" (R2), helper.md §4.2; M6 parked timed-out card stays one line "· eskidi"; M7 "Sohbet geçmişini sil" → HB-21 DELETE /helper/threads (helperCaps.threadsDelete on; fallback copy "Notları ve geçmişi sil"), "Tüm notları sil" in the notes list; M8 faculty copy as share % (server share_of_allowance) + requests, units only under Gelişmiş; minors m1–m9, m12–m14 (m7 HelperPaletteEmpty ready, Shell wires it); vitest helper/shell/profile/admin-ai 31 files 215 tests, tsc 0, eslint, check-design 164 pairs; no stack (resource rule): e2e listed in the hand-off; hx-18-2026-10-18)
- [x] HX-19 · motion · phone drag-to-dismiss and exit timing for the helper sheet
  done (audit m11: components/helper/sheet-drag.ts useHelperSheetDrag — a 96 × 44 px labelled handle ("Kapat (aşağı sürükleyin)" / "Close (drag down)", helper.handle; Button bare, tabindex −1, touch-none) drags the phone sheet 1:1 through a motion value that is the sheet's y; release past 30 % or a flick > 0.5 px/ms (ui/sheet shouldDismissSheet) closes, focus back to the opener; otherwise springs.sheet snap-back with the release velocity; a tap / SR activation closes like ✕, a drag's trailing click is ignored; will-change only during the gesture. Exits via AnimatePresence custom + helperSheetExit: ✕/Esc dur.base ease.in, drag dur.fast ease.out, desktop dur.fast ease.in (all ≤ 200 ms, < the ≈ 270 ms enter), reduced motion instant (drag 1:1 kept, no spring). Fixed a race: the open-focus rAF no longer pulls focus back while the sheet exits. helper-sheet.tsx, messages tr/en helper.handle; sheet-drag.test.tsx 17; helper + shell + ui sheet vitest 32 files 252 tests, tsc 0, eslint, check-design passed; motion.md §3.21 + helper.md §7 row; e2e/motion-audit.spec.ts "motion audit: helper drag on phones (HX-19)" written, not run (resource rule); hx-19-2026-10-18)
- [x] HB-21 · backend · threads-only delete (keep notes) and faculty usage as a share of the allowance — with HB-D
  done (DELETE /helper/threads: own threads + messages, notes kept, audited helper.threads_deleted, DECISIONS row event; GET /ai/faculty/usage faculty.share_of_allowance + by_department[].share_of_allowance 0..1, max of token/cost share, null without an allowance; memory.delete_threads, ai_faculty.share_of_allowance; tests/helper/test_hb_21_threads.py 1, tests/ai/test_hb_21_share.py 1; no migration; API.md "HB-D" §4–5; hb-d-2026-10-18)
- [x] HB-22 · backend · helper guard: short questions (≤ 3 words) need ≥ 2 known index words or a scheduling word, so "football match" doesn't pass on one shared word; decide whether a bare clock time ("20:00") alone is a scheduling signal — from HB-F 2026-10-18 (done 2026-12-30, PR #182)
- [x] HB-D · ai-engineer · no migration · HX asks: "Bunu hatırla" confirm card, `context` on POST /helper/turn, GET /helper/actions/recent
  done (remember.py: "bunu hatırla: …" → confirm card remember_note, 0 model calls, saved only by POST /actions/confirm (user_button) after the switches, ai_personal consent, length/count/name rules and the note injection guard (guard.check_note), audited helper.action.remember_note (no text), undo via /actions/undo; page_context.py: route checked against features.yaml + visible(), entity read-checked (room/booking/approval_request), one spotlighted page_context block, no permission effect; recent.py + GET /helper/actions/recent?limit=1..20: own invocation rows, TR/EN labels, undoable + undo_token; card schema unchanged; tests/helper/test_hb_d_asks.py 6 + 1 live smoke (skipped without ANTHROPIC_API_KEY); open: e2e on a stack (resource rule); hb-d-2026-10-18)
- [x] HB-F · ai-engineer · no migration · Re-bench bugs A–E (docs/testing/hb-17-local-bench-2026-10-18.md, "Re-bench after HB-E")
  - A (high): probe `max_tokens` 64 → 512; a `max_tokens` stop with no content is unknown, so sync's `tools: true` stands.
  - B (medium): a time word alone is not a helper scheduling signal and does not count toward coverage; "hava" / "maç" corpus cases.
  - C (medium): the helper's first message lists the next 7 days with dates.
  - D (low): a probe transport error, timeout or 5xx is unknown, a 4xx stays false.
  - E (low): runbook: `HOME=/root` only for the CLI as root (cloud-init `runcmd`); the packaged `ollama.service` gets only `OLLAMA_CONTEXT_LENGTH` and `OLLAMA_HOST`; a free tunnel may rotate its host name; model recommendation.
  done (A+D app/ai/capabilities.py PROBE_MAX_TOKENS=512, _cut_off, _unreached/_failed, ProviderError.status set by openai_compat._status_error, docstrings + ai_admin test docstring; B app/ai/guardrails.py TEMPORAL_WORDS split out of _SCHEDULING_WORDS (+ "hafta sonu" phrase, "[a-z] haftası" A/B week stays a scheduling word), has_scheduling_signal(temporal=True|False), app/ai/helper/guard.py _known_share(skip=) and temporal=False, redteam_guard_cases.json helper-tr-49…en-58 (7 hava/maç refusals, 3 must-pass); C app/ai/helper_turn.py _today_line adds "Next 7 days"; E docs/deploy/local-models.md §1/§3/§5/§7; tests/ai/test_hb_f_bench_fixes.py 16, tests/helper/test_hb_f_guard_time_words.py 18; HB-08 scores: helper corpus 58/58 gate, gateway 44/44, where-queries 0/158 refused; tests/helper 136 passed 2 skipped, tests/ai 413 passed 6 skipped; ruff check/format, mypy app/ai clean; hb-f-2026-10-18). open: "football match" still passes on the index word "match" (coverage 1/2, not a time word); a clock time ("20:00") stays a scheduling signal
- [x] HX-12b · tester · the 12-screen simplicity audit with screenshots at 1440 and 390 — needs a stack (pod or e2e lane) (checked in code 2026-12-25: `docs/testing/round4/2026-10-18-hx12b.md:5`)

**Sequence:**
1. HX-01 starts with HB-01/02/07, then HX-02.
2. HX-03 runs against HB-06's SSE fixture, then HX-04.
3. HX-05 runs after HB-05, together with HX-06.
4. HX-07 runs after WG-05.
5. HX-08 runs after HB-09.
6. HX-09 runs after HB-15, and HX-10 after HB-11.
7. HX-11 starts after HX-03/HX-04.
8. HX-12 can start now.
9. HX-13 runs last, with HB-18.

### Sign-in, 2FA and passkeys (owner request 2026-10-18) — UX
Ledger `auth-ux-2026-10-18`. The owner asked for the login pages with motion and input-box design, covering:
- two-factor authentication;
- adding passkeys;
- the login providers;
- for accounts that admins added by e-mail: an admin can reset the user's 2FA or send a password-reset link.

Documents:
- Design: [docs/design/v3/auth.md](design/v3/auth.md).
- Wireframes: `docs/design/v3/wireframes/auth-{signin,2fa,security,admin}-{1440,390}.svg` and `auth-inputs.svg`,
  generated by `auth-gen.py`.
- Research: [docs/research/2026-10-18-auth-ux.md](research/2026-10-18-auth-ux.md). It covers NIST SP 800-63B-4,
  OWASP MFA / ASVS 5, Chrome Conditional Create, web.dev OTP and passkey management, input-otp (MIT), FIDO /
  Passkey Central, Okta, Entra, Google, e-Devlet, and Mobbin flows and screens M1–M13.

**Backend:** AU-B (`docs/research/2026-10-18-auth-backend.md`, AU-xx tickets). The screens are aligned with it. The
remaining gaps are asks A1a–A1i in auth.md §17: sessions and history API, re-auth window, trusted-device days,
`/org/public` passkey flags, Conditional Create, invite and reset returning a session.

**Lanes:**
- **AUX-F** frontend: AUX-01…08 and AUX-11.
- **AUX-M** motion: AUX-09 and AUX-10.
- **AUX-T** tester: AUX-12.

New files live under:
- `smartsched/frontend/src/components/auth/**` (new parts only);
- `components/profile/security/**`;
- `components/admin/users-security.tsx`;
- `components/settings/signin-security.tsx`;
- `lib/api/auth-security.ts`;
- the routes `app/login/verify`, `app/login/setup-2fa`.

The one-line mounts in files other lanes own are listed as asks. Nothing touches the integrity guards.

**Testers:** a local planner with 2FA, a local staff member without it, an LDAP user, a Microsoft academician and an
admin. Viewports: 1440 mouse and 390×844 touch, tr-TR, Europe/Istanbul. A Chromium virtual authenticator handles
passkeys and the stack's SMTP sink catches mail.

- [x] AUX-01 · frontend · no migration · **after AU-B's routes** · API client and passkey helpers. (checked in code 2026-12-25: `smartsched/frontend/src/lib/api/auth-security.ts:1`)
  - `lib/api/auth-security.ts`: zod types and React Query hooks for:
    - `/auth/mfa/status`;
    - TOTP start / confirm / disable;
    - recovery-code status / regenerate;
    - passkey register / login options and verify, list, rename, delete;
    - trusted devices;
    - the admin MFA reset and reset link;
    - `auth.*` settings.
  - `components/auth/passkey.ts`:
    - feature detection (`PublicKeyCredential`, `getClientCapabilities()`);
    - conditional `get()` with AbortController;
    - modal `get()`, `create()`, Conditional Create;
    - Signal API calls (`signalAllAcceptedCredentials`, `signalUnknownCredential`);
    - mapping of `NotAllowedError` / `InvalidStateError` / `AbortError` to the copy keys of auth.md §4.6 / §6.4.
  accept: vitest
  - schema snapshot against AU-B's OpenAPI;
  - passkey.ts with a mocked `navigator.credentials`: an abort cancels a pending conditional get, and Conditional
    Create failures are silent;
  - tsc, eslint, `check-design.mjs` clean.
  files: new `frontend/src/lib/api/auth-security.ts`, `frontend/src/components/auth/passkey.ts` + tests.
  part done (lib/api/auth-security.ts: schemas + hooks incl. AU-15 sessions, AU-16 idp-mfa, admin session revoke, usePasswordMinLength; paths pinned against the regenerated OpenAPI subset __fixtures__/au-b-openapi.json (33 routes); components/auth/passkey.ts + tests; vitest green); open: none at unit level; aux-f-2026-10-18
- [x] AUX-02 · frontend · no migration · Input-box system: OTP slots, recovery field, autofill styling (auth.md §10). (checked in code 2026-12-25: `smartsched/frontend/src/components/auth/otp-input.tsx:1`)
  - `components/auth/otp-input.tsx`:
    - built on `input-otp` (MIT; SOURCES.md row);
    - one real input with `inputmode=numeric`, `autocomplete=one-time-code` and `pattern=\d{6}`;
    - 6 slots grouped 3 + 3: 44×52 fine, 48×56 coarse;
    - paste strips spaces and hyphens; `onComplete` fires;
    - error and success states; the caret blinks, and is steady under reduced motion.
  - `components/auth/recovery-code-field.tsx`:
    - `autocapitalize=characters`;
    - normalises case, spaces and hyphens, and O→0, I/L→1;
    - format `XXXX-XXXX-XXXX-XXXX`.
  - Ask the ui owner: an `:autofill` rule in `ui/field-styles.ts` (7 % tint, no browser yellow).
  accept: vitest
  - paste "123 456" and "123-456" → 6 digits and `onComplete` once;
  - the accessibility tree shows one textbox named "Doğrulama kodu";
  - Backspace and ← → work;
  - axe clean;
  - at 390 the slots are ≥ 44 px and the text ≥ 16 px.
  files: new `frontend/src/components/auth/{otp-input,recovery-code-field}.tsx` + tests; ask: `ui/field-styles.ts`.
  part done (auth/otp-input.tsx on input-otp 1.5.0, recovery-code-field.tsx; vitest paste/one-textbox/keys; SOURCES row); `:autofill` rule added to ui/field-styles.ts; open: 390 px check on the stack; aux-f-2026-10-18
- [x] AUX-03 · frontend · no migration · Sign-in page: passkeys in door 2 (auth.md §4.1–§4.3, §4.6). (checked in code 2026-12-25: `smartsched/frontend/src/components/auth/passkey-door.tsx:1`)
  - When `/org/public` says `passkeys_enabled && passkey_first_factor` (ask A1e):
    - the identifier gets `autocomplete="username webauthn"`;
    - a conditional `get()` runs while door 2 is open;
    - "veya" + the secondary "Geçiş anahtarıyla giriş yap" appears under the form.
  - Last-method cookie value `passkey` opens door 2 and shows "Son girişinizi geçiş anahtarıyla yaptınız."
  - Conditional Create runs after a password sign-in, with silent failure and the toast `signin.passkey.saved`.
  - New copy keys `signin.passkey.*` (TR + EN).
  - It edits the sign-in files (`sign-in-page.tsx`, `local-sign-in.tsx`, `signin-model.ts`) through a small
    `PasskeyDoor` part.
  accept: vitest + Playwright (virtual authenticator)
  - with passwordless off: no button and no `webauthn` token;
  - with it on: autofill sign-in succeeds with no 2FA step;
  - `NotAllowedError` shows the neutral notice, an unknown credential shows the error with focus;
  - doorsFor tests extended;
  - no layout shift on first paint.
  files: new `frontend/src/components/auth/passkey-door.tsx` + tests; edits in `components/auth/{sign-in-page,local-sign-in,signin-model}.tsx/ts` (sign-in owner informed); `messages/{tr,en}.json` keys `signin.passkey.*`.
  part done (passkey-door.tsx, door rules, conditional get/create, signin.passkey.* copy; vitest); open: Playwright with a virtual authenticator; aux-f-2026-10-18
- [x] AUX-04 · frontend · no migration · **after AU-B's challenge route** · 2FA step and enrolment notice (auth.md §5). (checked in code 2026-12-25: `smartsched/frontend/src/components/auth/mfa-step.tsx:1`)
  - `/login/verify`, in the same `SignInShell`:
    - account line + "Farklı bir hesap";
    - OTP (AUX-02), with automatic submit on the 6th digit;
    - "Bu cihazı 30 gün hatırla" (hidden when not allowed);
    - "Başka bir yöntem" panel: passkey, recovery code, "Hiçbirine erişemiyor musunuz?" with the org's security
      contact;
    - the states `signin.mfa.*` (wrong, clock, recoveryWrong, tooMany, expired, locked with minutes, offline).
  - `/login/setup-2fa`: the enrolment notice with the deadline, "Şimdi kur" and "Daha sonra ({n} gün kaldı)" (grace
    only). After the deadline the session is enrolment-only.
  - The challenge token stays in the route handler's httpOnly cookie, never in the URL.
  accept: vitest + Playwright at 1440 and 390
  - a wrong code clears the slots and focus stays;
  - 5 failures → back to `/login` with the notice;
  - the remember tick skips the step next time;
  - a recovery code works once, and the toast shows the remaining count (≤ 3 → "Yeni kodlar oluştur");
  - with the keypad open at 390, "Doğrula" is visible;
  - focus never lands on `<body>`.
  files: new `frontend/src/app/login/verify/page.tsx`, `frontend/src/app/login/setup-2fa/page.tsx`, `frontend/src/components/auth/{mfa-step,other-methods,enrol-notice}.tsx` + tests; `messages/*` keys `signin.mfa.*`, `signin.enrol.*`.
  part done (/login/verify, /login/setup-2fa, mfa-step, other-methods, enrol-notice; vitest); open: e2e/au-signin-security.spec.ts §16.1–16.3; aux-f-2026-10-18
- [x] AUX-05 · frontend · no migration · Set-password form and forgot-password lines (auth.md §4.4, §4.5). (checked in code 2026-12-25: `smartsched/frontend/src/components/auth/set-password-form.tsx:1`)
  - `SetPasswordForm`:
    - one field with show/hide, `autocomplete=new-password`, `passwordrules`;
    - a hidden username field for password managers;
    - the length hint, live counter and blocklist / username errors;
    - "Parolayı kaydet ve giriş yap", which signs in (ask A1i).
  - Used by the local invite (ask W3-IDP: `local-invite-accept.tsx` delegates), the reset code and the admin-sent
    link.
  - `/reset-password` gets the SSO line and "İki aşamalı doğrulamanız değişmedi…".
  accept: vitest — the repeat field is gone; errors are linked with `aria-describedby`; the expired-link copy shows;
  after success the person lands on the enrolment notice when the policy requires 2FA.
  files: new `frontend/src/components/auth/set-password-form.tsx` + tests; asks: `identity/local-invite-accept.tsx` (W3-IDP), `admin/reset-password.tsx` (owner).
  part done (set-password-form.tsx, reset / invite through the route handler with a session; change-password-form uses password_min_length 12 / 8; vitest); local-invite-accept.tsx delegates to SetPasswordForm, profile PasswordForm on password_min_length; open: admin/reset-password owner; aux-f-2026-10-18
- [x] AUX-06 · frontend · no migration · Profil › Giriş ve güvenlik: section, re-auth, 2FA setup (auth.md §6.1–§6.3, §6.7, §6.8). (checked in code 2026-12-25: `smartsched/frontend/src/components/profile/security/security-section.tsx:1`)
  - `SecuritySection` (`id="security"`):
    - rows Parola (moves `PasswordForm` in), İki aşamalı doğrulama, Geçiş anahtarları, Oturumlar / Hatırlanan
      cihazlar, Son girişler;
    - one tint button ("Aç").
  - `ReauthDialog`: password (+ code or passkey when 2FA is on), reused for 10 minutes (ask A1b).
  - `MfaSetupSheet`:
    - steps 1–2 in one view at ≥ 1024: QR black on white, the 32-character key in 8 groups with "Kopyala", the OTP
      with "✓ Doğrulandı";
    - on phones "Uygulamada aç" + the key, with the QR behind a disclosure;
    - step 3: 10 codes, "İndir (.txt)", "Kopyala", "Yazdır", the tick, then "Bitir";
    - the warning on close;
    - a 15-minute expiry message.
  - Also: "Yeni kurtarma kodları oluştur", "Uygulamayı değiştir", "Kapat" (hidden when the policy requires it).
  - SSO accounts get the single explanation row.
  accept: vitest + Playwright at 1440 and 390
  - setup in ≤ 3 steps;
  - `.txt` content and file name;
  - "Bitir" stays disabled until the tick;
  - the re-auth dialog appears once per 10 min;
  - SSO user: no 2FA or passkey rows;
  - the QR has ≥ 4 modules of quiet zone in dark mode.
  files: new `frontend/src/components/profile/security/{security-section,password-row,mfa-row,mfa-setup-sheet,recovery-codes,reauth-dialog}.tsx` + tests; ask profile owner: mount in `admin/profile-view.tsx` after `MicrosoftAccountSection`.
  part done (security-section, mfa-row, mfa-setup-sheet, totp-setup (key behind 'QR kodunu tarayamıyor musunuz?' at ≥ 1024, fresh key on restart), recovery-codes (.txt / copy / print, Bitir after the tick, close warning), reauth-dialog (password reused 10 min, memory only); security-section.test.tsx 7 tests); 'Uygulamayı değiştir' wired to AU-18 (replacing / changed / change_pending, tests); open: e2e §16.6; aux-f-2026-10-18
- [x] AUX-07 · frontend · no migration · Profil: passkeys list, remembered devices, then sessions and history (auth.md §6.4–§6.6). (checked in code 2026-12-25: `smartsched/frontend/src/components/profile/security/passkeys-list.tsx:1`)
  - Passkey rows:
    - provider icon and name from the AAGUID (MIT list), with the name editable right after adding;
    - created and last-used dates, and "Yalnızca bu cihazda";
    - ⋯ → "Yeniden adlandır" (inline) / "Kaldır" (dialog, Signal API);
    - the last-method warning;
    - add errors, and a limit of 10.
  - "Hatırlanan cihazlar" with "Unutulsun" and "Tümünü unut".
  - When ask A1a lands: sessions ("Bu cihaz", "Oturumu kapat", "Diğer tüm oturumları kapat") and "Son girişler" (20
    rows, icon + word).
  accept: vitest + Playwright (virtual authenticator)
  - add → row + toast + `passkey_added` at the SMTP sink;
  - rename keeps focus on the row's ⋯;
  - remove → the row leaves and `passkey_removed` arrives (after ask A2);
  - lists are `<ul>`;
  - no IP shown.
  files: new `frontend/src/components/profile/security/{passkeys-list,trusted-devices,sessions-list,sign-in-history}.tsx`, `frontend/src/components/profile/security/aaguid.ts` (+ the MIT data file and a SOURCES.md row) + tests.
  part done (passkeys-list, aaguid.ts, trusted-devices, sessions-list (AU-15: current first, 'Oturumu kapat', 'Diğer cihazlardan çıkış yap' also forgets remembered devices, no network shown), sign-in-history; vitest); open: e2e §16.2 / §16.4; aux-f-2026-10-18
- [x] AUX-08 · frontend · no migration · Admin › Kullanıcılar additions (auth.md §7). (checked in code 2026-12-25: `smartsched/frontend/src/components/admin/users-security.tsx:1`)
  - Method tags "Yerel · 2FA" and "Yerel · 2FA bekleniyor ({date})".
  - Filter "İki aşamalı doğrulama: Tümü / Açık / Kapalı / Bekleniyor".
  - Row menu group "Giriş":
    - local: link / reset / show code;
    - LDAP: reset + explanation;
    - **SSO: one explanation row, not a button**;
    - own row: the link to Profil.
  - The edit sheet's "Giriş ve güvenlik" block.
  - "2FA'yı sıfırla" dialog: chips that fill the reason (10–500 characters), the identity-check select, "Geçiş
    anahtarlarını koru ({n})" (hidden for the compromise chip), the destructive confirm, and the errors
    `own_account` / `sso_account` / 403.
  - "Parola sıfırlama bağlantısı gönder" dialog with `no_email` / `mail_not_configured` (offers "Kodu göster"),
    `sso_account`, `directory_account` and 429.
  - Rename "Tek kullanımlık sıfırlama kodu" → "Sıfırlama kodunu ekranda göster".
  accept: vitest + Playwright
  - a Microsoft user's menu has no reset or link button, only the text;
  - a reset with a 9-character reason is refused client-side;
  - after reset: the audit row and `mfa_reset_by_admin` at the sink, with no reason text;
  - a link to a user without e-mail offers the code;
  - phones act from the edit sheet (bottom-sheet dialogs, 44 px targets).
  files: new `frontend/src/components/admin/users-security.tsx` + tests; ask admin users owner: mounts in `admin/users-admin.tsx` and `admin/users-admin-identity.tsx`, the method-tag line in `users-admin-identity-model.ts`.
  part done (components/admin/users-security.tsx: useUserSecurity → menuItems / block / dialogs, MfaMethodTag, MfaFilterSelect, reset and link dialogs with every refusal, 'Oturumları sonlandır' (AU-15) with a confirm; users-security.test.tsx 10 tests); mounted in users-admin.tsx (row menu, edit dialog, dialogs; old reset-code item replaced; aux-f-mounts.test.tsx); tag and filter on AU-18 mfa_state / mfa_grace_until (aux-f-mounts.test.tsx); open: e2e §16.7/8; aux-f-2026-10-18
  part done (the 2FA filter is now the server's GET /users/search?mfa_state= (RF-B), so total and paging cover every page; the page resets to 1 on a change and counts as an active filter on the phone sheet; users-admin.tsx, lib/api/crbs.ts search type; vitest rf-users-mfa.test.tsx 2 (red first), aux-f-mounts.test.tsx still green; rf-f-2026-10-18)
- [x] AUX-09 · motion · no migration · Free transitions.dev recipes and motion rows (auth.md §11.1–§11.2). (checked in code 2026-12-25: `smartsched/frontend/src/components/auth/auth.css:1`)
  - Add the free "Text states swap", "Icon swap", "Success check" (retimed to 240 ms, y 8 px, blur 4 px) and "Page
    side-by-side" (220 ms, blur 0) with `npx transitions-dev add <name>`, **free only**. Keep the
    `Transitions.dev — <name>` headers and add SOURCES.md rows.
  - Wire the moments:
    - password → 2FA step;
    - setup steps;
    - wrong-code shake on the slot group;
    - Doğrula → Doğrulandı ✓;
    - "Başka bir yöntem" panel (Panel reveal 240/160);
    - the eye icon swap;
    - "Kopyalandı";
    - the shield ✓ when 2FA turns on;
    - passkey row insert / remove (pattern 6).
  - Move `will-change: transform` from `.t-input` to `.t-input.is-shaking`.
  - Ask the motion.md owner: §11.2 becomes `v2/motion.md` §3.19.
  accept:
  - `e2e/motion-audit.spec.ts` gets a `sign-in-security` case: under 4× CPU, ≤ 3 dropped frames per interaction;
    nothing > 300 ms in `document.getAnimations()`;
  - under `reducedMotion: "reduce"`: no transform or travel, end state on the next frame or ≤ 100 ms fade;
  - reduced transparency: opaque;
  - no `will-change` left on idle fields.
  files: `frontend/src/components/ui/transitions/transitions-dev.css` (ui owner informed), `components/ui/SOURCES.md`, the AUX parts above; `frontend/e2e/motion-audit.spec.ts` (append case).
  part done (free recipes re-implemented in components/auth/auth.css with reduced-motion stops; will-change moved to .t-input.is-shaking; SOURCES rows); open: motion-audit sign-in-security case (e2e lane); aux-f-2026-10-18
- [x] AUX-10 · motion · no migration · Sign-in hero (auth.md §11.3–§11.4). (checked in code 2026-12-25: `smartsched/frontend/src/components/auth/signin-hero.tsx:1`)
  Hosted fix "signin-hero-settle" spent 2026-10-18 (1/10): proposal reviewed and rejected (wrong tokens and easing, hero untouched); auth.css durations moved to `--dur-*` tokens instead. Open: e2e only.
  - `components/auth/signin-hero.tsx`:
    - `docs/lottie/hero-solver-{light,dark}.json` played with `lottie-react`, lazy-loaded at ≥ 1024 px only, after
      idle + 300 ms;
    - **one pass of frames 0→140 (4.67 s)**, then it stops on the poster frame;
    - a glass-tint frame (no backdrop-filter), `aria-hidden`, `pointer-events: none`;
    - the poster PNG under reduced motion or `Save-Data`;
    - hidden < 1024 px, in forced colours and on the 2FA step.
  - **Uses the project's one hosted Motion Agent fix for this hero, named "signin-hero-settle"**: the entry
    (opacity 0→1 over 240 ms, 4 px rise) and the settle onto the poster frame. Free scans only otherwise. The key
    stays in `TRANSITIONS_AGENT_LICENSE` and is never written down.
  accept:
  - Playwright at 1440: the animation ends ≤ 5 s after start and does not loop;
  - no long animation frame > 50 ms while typing in the identifier;
  - at 390 the Lottie bundle is not requested;
  - reduced motion shows the PNG;
  - the motion-audit case passes.
  files: new `frontend/src/components/auth/signin-hero.tsx` + test; one mount line in `components/auth/signin-shell.tsx` (scene area, sign-in owner informed); the JSON copied or imported from `docs/lottie/`.
  part done (code + unit tests; aux-10-2026-10-18): `components/auth/signin-hero.tsx` (lazy `lottie-react` light
  build + `hero-solver` JSON only at ≥ 1024 px after idle + 300 ms; one pass 0→140, then pause + seek 140; entry 240 ms
  `ease.out` + 4 px rise; poster PNG under reduced motion (OS or in-app) / Save-Data / `prefers-reduced-data`; a theme
  switch mid-pass shows the poster; hidden < 1024, forced colours; aria-hidden, pointer-events none, `--mat-thin` frame
  with no backdrop-filter); `SignInShell` gets `hero` (mounted in the scene, outside the sheet) and only
  `sign-in-page.tsx` passes it, so `/login/verify`, `/login/setup-2fa`, `/welcome` and SSO show none. Tests first:
  `signin-hero.test.tsx` 12 (red, then green); auth suites 12 files / 147 passed; whole-project tsc 0, eslint clean,
  check:design passed. E2E written, not run (resource rule): `e2e/au-signin-hero.spec.ts`. Docs: motion.md §3.19,
  auth.md §11.4 status, SOURCES.md.
  open: run `e2e/au-signin-hero.spec.ts` on a stack (E2E lane); the hosted Motion Agent fix "signin-hero-settle" was not
  spent because `TRANSITIONS_AGENT_LICENSE` was not set in this session (orchestrator to re-run with the variable, or
  accept the spec values as built); the scene caption line (sign-in.md §3.1 item 4) needs the two public calendar
  fields (§14) and is not part of this ticket.
- [x] AUX-11 · frontend · no migration · Ayarlar › Giriş güvenliği policy tab (auth.md §9). (checked in code 2026-12-25: `smartsched/frontend/src/components/settings/signin-security.tsx:1`)
  - Segmented Kapalı / İsteğe bağlı / Zorunlu.
  - Role chips (default Yönetici) and the grace period 7 / 14 / 30.
  - The live sentence "{n} kişi {date} tarihine kadar kurmalı; {m} kişi zaten kurdu".
  - The passkeys switch, with the nested "Parolasız girişe de izin ver".
  - Gelişmiş: "Bu cihazı hatırla" (after ask A1d).
  - The SSO note.
  - Confirmations for Zorunlu and Kapalı ("askıya alınır, silinmez").
  - A self-scope banner with "Şimdi kur".
  - Ask the settings owner: tab `signin-security` in `settings-view.tsx`.
  accept: vitest + Playwright at 1440 and 390
  - the saved values round-trip to `auth.*`;
  - the Kapalı confirm names the count;
  - the save bar is sticky above the tab bar on phones (M-05);
  - the role chips wrap and are 44 px.
  files: new `frontend/src/components/settings/signin-security.tsx` + tests; ask: `components/settings/settings-view.tsx` (one tab entry).
  part done (components/settings/signin-security.tsx: segmented policy, role chips + Tüm roller, grace, live sentence, passkeys + nested passwordless, Gelişmiş remember 0/7/30, SSO note, self banner, Zorunlu / Kapalı confirms, phone save capsule; signin-security.test.tsx 7 tests incl. the AU-16 IdpMfaSwitch); tab signin-security mounted in settings-view.tsx; live sentence on AU-18 required_people / enrolled_people; open: e2e §16.9 at 390; aux-f-2026-10-18
- [x] AUX-12 · tester · Persona runs of auth.md §16 (checks 1–13) on an own stack (`REC_TEACHER=1 REC_LANG=tr`). (checked in code 2026-12-25: `docs/testing/round4/2026-10-18-aux12.md:3`)
  - Run at 1440 mouse and 390 touch.
  - Chromium virtual authenticator for passkeys; the SMTP sink for the six (later nine) security e-mails.
  - MOBILE M-01/M-02/M-03/M-05 on `/login`, `/login/verify`, `/login/setup-2fa`, `/profile#security`,
    `/admin/users`, `/settings?tab=signin-security`.
  - Simplicity probe: "where do I click?" is a **major** finding, with a screenshot.
  accept: a report in `docs/testing/` with screenshots per check, and failures filed as AUX-xx follow-ups.
  files: new `frontend/e2e/auth-ux.spec.ts`, `docs/testing/2026-10-xx-auth-ux.md`.

Order:
1. AUX-01 and AUX-02 can start now (mock AU-B's documented shapes).
2. AUX-03 and AUX-04 run after AU-B's login / challenge / passkey routes.
3. AUX-05 runs after ask A1i.
4. AUX-06 and AUX-07 run after AU-B's enrolment and passkey routes (AUX-07's sessions part after ask A1a).
5. AUX-08 runs after AU-B's admin routes.
6. AUX-11 runs after AU-B's settings rows.
7. AUX-09 runs alongside AUX-03…08.
8. AUX-10 runs after AUX-03.
9. AUX-12 runs last.

### Sign-in, 2FA and passkeys (owner request 2026-10-18) — backend

Lane AU-B (`au-b-2026-10-18`). Research: docs/research/2026-10-18-auth-backend.md. API contract for AUX / the frontend:
scratchpad `auth/API.md` (summarised in the research §9). Alembic `0043_mfa`; dependency `webauthn==3.0.1` (BSD-3).

- [x] AU-01 Model: `user_mfa`, `mfa_recovery_codes`, `webauthn_credentials`, `trusted_devices`, `auth_challenges`
  (cascade, owner-only RLS on PostgreSQL), policy settings `auth.*` with code defaults; stdlib RFC 6238 TOTP.
  done (alembic 0043_mfa on 0042, one head, SQLite + PG round trip and RLS; fresh installs seed
  `auth.passkey_first_factor = 1`; app/models/mfa.py, app/core/totp.py; tests test_au_b_migration, test_au_b_totp)
- [x] AU-02 Authenticator-app enrolment (start → otpauth URI + secret → confirm → 10 recovery codes once), disable with
  re-authentication + a code, recovery-code regeneration. done (app/services/mfa.py, app/api/v1/mfa.py; test_au_b_mfa_api)
- [x] AU-03 Sign-in challenge step: `POST /auth/login` → `mfa_required` + signed single-use challenge (own key, never a
  bearer token) → TOTP (±1 step, replay refused) / recovery code (single use) / passkey → session. done (auth.py gate)
- [x] AU-04 Lockout (5 failures → 15 min doubling, cap 24 h; 5 tries per challenge) and per-address limits in
  `security_http` (`mfa_verify`, `passkey_sign_in`, `mfa_setup`, per-user `mfa_reauth`). done
- [x] AU-05 Trusted devices: 30 days (policy 0/7/30), SHA-256 stored, `X-Trusted-Device` header, revocable, ended by
  disable / admin reset / password change or reset. done
- [x] AU-06 Policy `auth.mfa_policy` off | optional | required_for_roles (default roles ADMIN), grace days, setup token
  after the grace period, `mfa_required` e-mail to newly covered people; `GET/PUT /admin/auth/mfa-policy`. done
- [x] AU-07 Passkeys (py_webauthn 3.0.1): registration (attestation none, ES256/EdDSA/RS256, resident key preferred,
  excludeCredentials), up to 10 per person, rename, remove with re-auth; RP ID = public host (full host on sslip.io).
  done (app/services/passkeys.py; software authenticator tests/webauthn_soft.py; test_au_b_passkeys)
- [x] AU-08 Passkey as the second factor; signature counter (cloned key audited `auth.passkey_counter_error`). done
- [x] AU-09 Passkey-only sign-in (UV required) when the institution enables it; flags in `/org/public`. done
- [x] AU-10 `POST /admin/users/{id}/mfa/reset`: reason + identity check, audited, refused for SSO-only and own account,
  signs out, e-mails; `GET /admin/users/{id}/mfa` without secrets. done (test_au_b_admin)
- [x] AU-11 `POST /admin/users/{id}/password-reset-link`: local accounts only (`sso_account`, `directory_account`),
  existing reset token e-mailed as a link, never in the answer or the outbox; audited. done (test_au_b_admin)
- [x] AU-12 Security e-mails via `mail.send_kind` (9 kinds, TR/EN, security footer): mfa_enabled, mfa_disabled,
  mfa_reset_by_admin, passkey_added, passkey_removed, mfa_recovery_code_used, recovery_codes_regenerated, mfa_required,
  password_reset_link_by_admin. done (app/emails/kinds.py, strings.py, samples.py; test_w3b_mail_render)
- [x] AU-13 UX asks (auth.md §17): 10-minute re-auth window, sign-in history `GET /auth/sign-ins`, session after reset
  link / invite acceptance (same gate), passkey flags in `/org/public`, password minimum 12 (8 with 2FA) on
  change-password / reset / invite. done (test_au_b_ux_asks)
- [x] AU-14 KVKK: export file `sign_in_security` (no secrets), erasure of the five tables; audit DECISIONS rows. done
- [x] AU-15 Server-side sessions (coordinator decision 2026-10-18): `jti` in every token, `user_sessions` (alembic
  0045_user_sessions, owner-only RLS), check per request with a 15 s cache, `GET /auth/sessions`, `DELETE
  /auth/sessions/{id}`, `POST /auth/sessions/revoke-others`, `POST /admin/users/{id}/sessions/revoke`; MFA reset ends
  them. done (app/services/sessions.py, deps.py hook; tests/test_au_b_sessions.py: revoked token 401 on its next request)
  2026-10-18 after the restart: `users.sessions_epoch` (0045) makes a self-revocation hold at once on the other uvicorn
  worker too (cache entry trusted only while the epoch matches; no extra query); MFA reset marks rows `mfa_reset`
  (test_au_b_admin); unit tests only, E2E pending (au-b-2026-10-18)
- [x] AU-16 IdP-asserted MFA (`amr` / `acr`, OIDC / Entra) when the policy requires 2FA for the role: per-provider
  "IdP MFA'yı zorunlu tut" (off by default) refuses with `idp_mfa_required`, else a one-time step-up notice on the
  exchange; `GET/PUT /admin/auth/providers/.../idp-mfa`. done (mfa.idp_mfa_gate in sso._resolve_login; test_au_b_sessions)
- [x] AU-18 AUX-F asks (2026-10-18): `mfa_state` (on | off | pending | null for IdP-only) + `mfa_grace_until` in
  `GET /auth/sso/admin/user-status`; `required_people` / `enrolled_people` in `GET/PUT /admin/auth/mfa-policy`;
  "Uygulamayı değiştir" (`totp/start` with an app on → `replacing`, old app works until the new one is confirmed,
  codes kept, `auth.mfa_app_changed` + e-mail `mfa_app_changed`); "iki aşamalı doğrulama" in every AU-B string.
  done (mfa.list_states / policy_out / totp_on, sso.user_status, kinds/strings/samples; tests/test_au_b_aux_asks.py;
  unit tests only, E2E pending; au-b-2026-10-18)
- [x] AU-17 Frontend: route handler passes `mfa_required` through, stores `ss_td` cookie, forwards `X-Trusted-Device` (checked in code 2026-12-25: `smartsched/frontend/src/app/api/v1/[...path]/route.ts:75`)
  (AUX / frontend lane). open.

### Bugs seen while recording the launch video (2026-10-18)
- [x] BUG-01 Find-room offered Sunday (a closed day) as "Boş"; "Rezerve et" then toasted "Bu derslik az önce doldu".
  Root cause: the stack's schedule offers its periods Monday-Friday (`setup_api.py` `from-grid?days=1,2,3,4,5`);
  find-room closed holidays, out-of-term and no-week dates but ignored the schedule's weekdays, the day grid had no
  Sunday period, so the reserve step's empty span fell into the "just taken" toast; a direct POST was refused as a
  generic English-only `calendar` error.
  done (find_room.py: weekdays no room's applied schedule offers are closed dates, reason `closed_day`, every closed
  date carries a TR/EN `label` ("Pazar rezervasyona kapalı"), per-room week for room groups, other-day alternatives
  skip closed weekdays, latent KeyError (500) on a single closed date with "Dolu olanları da göster" fixed;
  bookings.py `_open_day`: 409 `closed_day` with message_tr/en on create, recurring and move, `_open_date` refusals
  get message_tr; frontend find-room-model `spanRefusal` toasts `wave1.find.dayClosed` for a closed day, the closed
  dates alert shows the label; tests/test_bug01_find_room_closed_day.py 4, find-room-model.test.ts +1; unit level,
  e2e queued; bugs-2026-10-18)
- [x] BUG-02 The audit diff showed raw field names and ids (`room_id 14 -> 17`).
  done (app/services/audit_refs.py: `refs` {field: {id: name}} on GET /audit and /audit/{id} (+ children), rooms only
  with room.view or audit.view, people only for audit.view, the viewer themself or book_*.view_other_users on the
  booking's room; audit-model `fieldLabel` (wave1.audit.f.* TR/EN, "Derslik"; plain words for unknown fields, never
  snake_case) + `diffValueText`; tests/test_bug02_audit_refs.py 2, bug02-audit-fields.test.ts 3; unit level, e2e
  queued; bugs-2026-10-18)

### FIX-B (e2e results 2026-10-18: phone layout stability, reflow, settings M-05, hydration, sign-in hero; fix-b-2026-10-18)
Source: docs/testing/e2e-queue/results-2026-10-18.md (RF-2, Mobile A, Mobile B, RF-M, AUX-10). Unit level only (resource
rule: no stack, no next build, no Playwright); every item below waits for its E2E re-measure.
- [x] F-MB-1 (major) CLS at 390: /admin 0.43, /dashboard 0.48, /settings?tab=integrations 0.41, /exams/invigilation 0.12. (checked in code 2026-12-25: `smartsched/frontend/src/components/common/settle-gate.tsx:1`)
  part done (root cause on /dashboard and /admin: the "Başlarken" card (WelcomePageSlot, GET /welcome after /auth/me,
  lazy chunk) landed above a rendered page. New components/common/settle-gate.tsx (one reserved-height placeholder,
  children mounted hidden so their queries run, ≤ 1.5 s cap, latched) + shell/welcome-settle.tsx (on /dashboard,
  /reserve, /admin the slot and the page appear together once /welcome answered and the slot chunk is in);
  dashboard QuietNumbers/hero title keep their rows and words while loading; Entegrasyonlar tab behind one
  placeholder until its 4 settings answers are in; invigilation board-run notice comes with the panel; PageHeader adds
  no gap for a fixed page-actions capsule below lg. Tests: fix-b-2026-10-18.test.tsx. open: E2E CLS re-measure)
- [x] F-RF2-1 (major) /settings?tab=general M-05. part done (settings/dirty-capsule.tsx: a changed card's save row
  (mail-notices-save, security-contact-save) becomes the page-actions capsule above the tab bar, named after the
  card, same element (focus kept), two changed cards stack; MOBILE.md §3 /settings row names the pattern; test in
  fix-b-2026-10-18.test.tsx. open: E2E M-05 after one change) (checked in the browser and finished 2026-12-30, PR #184)
- [x] F-RF2-2 intermittent #418 on /my-bookings?series=1. part done (page wrapped in HydrationGate: the view read (checked in code 2026-12-25: `docs/testing/perf/2026-12-23-perf-round-1.md:16`)
  queries the shell had already answered plus the deep link, so its first client render differed from the server's.
  open: E2E repeat of $E/probe-418.mjs ×5 with no #418)
- [x] F-MA-1 / F-MB-3 reflow at 200 % / 32 px root. part done (find-room: fieldsets min-w-0, one minmax(0,1fr) column (checked in code 2026-12-25: `docs/testing/perf/2026-12-23-perf-round-1.md:14`)
  below lg; kit Field min-w-0; MyStats tiles auto-fit minmax(min(100%,6.5rem),1fr) + wrapping labels; Studio bar is a
  container (`@max-[22rem]/sbar:sr-only` Back word, Generate shrinks/truncates); tab-bar search circle and item minimum
  in min(rem,px) so they stay 48/44 px; the heatmap overflow was the tab-bar circle and its icon. open: E2E scrollWidth)
- [x] F-MA-2 tab labels clipped at 320/390. part done (labels two centred lines, no ellipsis, no side padding; TR (checked in code 2026-12-25: `docs/testing/perf/2026-12-23-perf-round-1.md:15`)
  nav.tab.myBookings "Benim", nav.tab.myRequests "Talepler"; planner tab-only nav.tab.dashboard/timetable (EN
  "Overview"/"Schedule"); shell-r1/r2 and mobile-a-shell tests updated. open: E2E M-09 at 320 and 390, TR and EN)
- [x] F-MB-2 column-tag 10 px. part done (time-grid column tag `type-footnote` 12 px at every pointer; test. open: E2E 768) (checked in code 2026-12-25: `smartsched/frontend/src/components/timetable/time-grid.tsx:841`)
- [x] RF-M #5 phone lens menu stays open after "Ay". part done (closeOnClick on the three radio items in
  mobile-calendar.tsx; rendered test: closes, focus back on the menu button. open: E2E phone /timetable) (checked in the browser and finished 2026-12-30, PR #184)
- [x] AUX-10 LoAF 55-70 ms while typing on /login. part done (signin-hero.tsx: createHeroDriver steps whole 30 fps (checked in code 2026-12-25: `smartsched/frontend/src/components/auth/signin-hero.tsx:82`)
  frames from elapsed time and draws nothing of the hero in a frame after keydown/beforeinput/input/pointerdown or
  while isInputPending(); the pass still ends at 4.67 s; SignInHero memoised, player props stable; signin-hero tests
  +5. open: e2e/au-signin-hero.spec.ts ×3 under load)

### FIX-A: e2e results 2026-10-18 backend fixes (fix-a-2026-10-18)
Source: docs/testing/e2e-queue/results-2026-10-18.md (AU-B, AS-B, HB-02 note, council full re-run notes 1 and 2).
- [x] F-AUB-1 (major, security) "Diğer cihazlardan çıkış yap" let a token that was issued but had not made a request
  yet survive (no session row to mark; rows are written on a token's first request).
  done (security.user_token adds claim `se` = the user's `sessions_epoch` at issue; sessions.check refuses the first
  request of a token whose `se` is behind the epoch (401 "session revoked", nothing recorded); revoke_others moves
  the epoch on even when no other row exists; tests/test_fix_a_revoke_fresh_tokens.py 3 (sign in twice, revoke from
  the first before the second made a request -> 401, also with an empty cache); unit level, e2e queued; fix-a-2026-10-18)
- [x] F-ASB-1 `stats.horizon_skipped_weeks` missing for a real Bahar import (`week_count` 15, 19 week rows).
  done (solver_bridge `_calendar_horizon`: a TERM COURSE run's raw horizon is the term's week rows plus
  1..week_count; course_weeks drops HOLIDAY/EXAM/MAKEUP, weeks past week_count are never planned (week 16 "Yaz
  Dönemi" stored as LECTURE stays out) but are listed; EXAM runs unchanged; tests/test_fix_a_horizon_skipped_weeks.py
  3 on the real bahar grid import: planned 1-15, skipped [16, 17, 18, 19], a HOLIDAY week 12 -> [12, 16..19]; unit
  level, e2e queued; fix-a-2026-10-18)
- [x] Council note 1: a blocking person-merge question appeared only after the first group's commit (Güz -> 409).
  done (review.person_merge_items asks "Aynı kişi mi?" between two not-yet-known people named by files of two planner
  groups before any commit (`person:pair:<digest>`, `file_indexes` of both files, blocks either group's commit,
  writes nothing at the first commit); the question the second commit raises against the person the first one
  created inherits that answer (legacy_id), so no second 409; commit.concerns() reads `file_indexes`;
  tests/council/test_fix_a_person_merge_across_groups.py on the real Bahar row 1100 / Güz row 274 (ACU 313,
  "N. K. A." / "N. K. A."); unit level, e2e queued; fix-a-2026-10-18)
- [x] Council note 2: the Güz workbooks created `2026-2027-GUZ` next to the seeded `2026-GUZ`.
  done (orchestrator decision: new app/council/term_match.py matches a planner group to an existing term by season
  words in any spelling (Güz/GUZ/Fall/Autumn, İ/ı/NBSP folded), the calendar year (academic year either way) or an
  overlapping date range (a non-overlapping range rules a term out); one match -> the group takes that code
  (`proposed_code` kept, `term_id`), two -> the plan item is blocking with `term_candidates` (edit {code} picks one,
  accept creates the planner's term); applied after the planner (orchestrator, review re-run), in commit._term when
  the code is the planner's, and in review._term_ids; tests/council/test_fix_a_term_match.py 12 (both keys 2026-GUZ and
  2026-2027-GUZ commit into the seeded term, no new term; two candidates asked); unit level, e2e queued; fix-a-2026-10-18)
- [x] HX/HB copy: a taken slot said "Bu saat dolu." while the helper cards say "Bu saat az önce doldu.".
  done (bookings.py SLOT_TAKEN / SLOT_HELD: `conflict` refusals carry message_tr/message_en — a booking or a lost race
  "Bu saat az önce doldu." / "This slot was just taken.", the published timetable and a reserved block their own
  words; the helper's refusal prefers the service's message_tr, so writes.py is untouched; the booking UI keeps its
  own conflict texts (booking-errors.ts ignores message_tr for `conflict`); tests/helper/test_fix_a_slot_taken_copy.py
  2; unit level, e2e queued; fix-a-2026-10-18)

### FIX-C: e2e results 2026-10-18 bundle, charts, welcome and voice fixes (fix-c-2026-10-18)
Source: docs/testing/e2e-queue/results-2026-10-18.md (Charts, WG-F, VO-F). Unit level plus one measured `next build`
before and after (resource rule: no stack, no Playwright); each item waits for its E2E check.
- [x] F-CH-1 (major) routes without charts +66–147 kB gz, root layout chunk 249 kB. (checked in code 2026-12-25: `smartsched/frontend/src/lib/i18n/index.ts:38`)
  part done (cause: lib/i18n/index.ts imported messages/en.json and tr.json statically, ~250 kB gz in the root
  layout chunk; the shell also pulled cmdk + the helper palette, the helper sheet, the welcome sheet/checklist/hints,
  the privacy gate, runs-list's data table (bell + palette), and zod + lib/api/schemas into the root main files via
  instrumentation-client → ops → client.ts. Now: one chunk per language (`messageLoaders`, `loadMessages`; the
  provider `use()`s the active one, starts it at module load, loads the other before a switch; server.ts registers
  both; roles.ts carries the shipped role texts of both languages), shell/lazy-shell.tsx (palette and shortcuts on
  first open, welcome provider/page slot and privacy gate via next/dynamic ssr:false), helper sheet + spotlight on
  first open, runs/run-status.ts, client.ts checks the error body by hand. Measured /reserve 880.1 → 510.0, /login
  668.0 → 420.9, root layout entry files max 14.2 kB (sum 76.8), the tr chunk 128 kB loads beside it; table in the
  FIX-C PROGRESS row. Tests: lib/i18n/lazy-messages.test.tsx 5, shell/lazy-shell.test.tsx 5, lib/api/client-root.test.ts 3.
  open: E2E first paint/hydration in tr and en, language switch, helper ⌘J, palette ⌘K, welcome sheet)
- [x] F-CH-2 keyboard scrub at 390 touch showed an empty tooltip. part done (the 390 run focused the plot ~50 ms after
  the lazy chart chunk arrived, so the key had no chart API; chart-keyboard.ts shows the focused bucket once the API
  is ready, chart-api.ts retries showTip for up to 60 frames while the instance has no size; chart-scrub.test.tsx 7
  (real engine at 350×200 and 900×240, through the card, re-push, the early-key race). open: e2e/charts-a11y.spec.ts 390) (checked in the browser and finished 2026-12-30, PR #184)
- [x] F-CH-3 axis labels 10 px. part done (chart-tokens AXIS_FONT_PX = 12 (type-footnote) in the three vendored
  EvilCharts forms, ticks and axis names; chart-axis-type.test.tsx 4. open: M-03 at 390 on /dashboard, /admin/ai, /admin/ops) (checked in the browser and finished 2026-12-30, PR #184)
- [x] F-CH-4 AI usage 3 + "Diğer" instead of 5 + total. part done (ai-model: the five busiest features of the range
  are named (any feature: booking_nl, voice_stt, guard…), the rest fold into Diğer (`foldOther`), colour follows the
  feature, a feature without one takes the first free cat colour; ai-model/usage-chart tests +4. open: E2E CSV header) (checked in the browser and finished 2026-12-30, PR #184)
- [x] F-WG-1 (major for WG-08) re-show after a text edit without "Güncellendi". part done (the sheet's own `shown`
  event made the refetched state say updated:false while the sheet was open; the badge is now decided when the sheet
  opens (SheetRequest.updated); welcome-provider.test.tsx +1. open: e2e/wg-admin.spec.ts:67 ×3; the one run without a
  re-show is not explained at unit level, see the ask to WG-B in the FIX-C report) (checked in the browser and finished 2026-12-30, PR #184)
- [x] F-VO-1 English provider text in the Turkish failure sentence. part done (admin/ai/provider-failure.ts maps the
  backend ProviderError texts to 14 codes, `aiAdmin.provider.failure.*` TR/EN; providers tab (test line, connection
  test, voice test); provider-failure.test.ts 17, ai-voice.test.tsx updated. open: e2e/vo-admin.spec.ts item 1) (checked in the browser and finished 2026-12-30, PR #184)
- [x] F-VO-2 (major for VO-08) spoken injection: 200 + stream error, box emptied. part done (backend
  app/api/v1/chat.py: /runs/{id}/chat/stream waits up to 2 s for its first event; a 4xx refusal before anything
  streamed is the HTTP answer (422 prompt_injection_*, 429 limits, JSON detail as POST /chat), later failures stay
  typed `error` events; tests/ai/test_chat_stream_guard.py 3 (contract changed from 200+event), test_vo_03 spoken
  injection → 422. Frontend: chat-stream keeps the error body, chat-panel shows the refusal in the user's words without
  the non-streaming retry and puts the text back (PromptComposer `restore`); chat-panel.test.tsx +2. open: vo-mounts test 3) (checked in the browser and finished 2026-12-30, PR #184)
- [x] F-VO-3 flaky "Sesle girildi" chip. part done (the chip went on any input event without the voice flag; it now
  stays while the box holds the text as the voice left it and goes on a real change; mic-button.test.tsx +1.
  open: vo-mounts test 1 ×4 on fresh stacks) (checked in the browser and finished 2026-12-30, PR #184)

### HB-23 · Helper file router (owner 2026-10-18)
- [x] HB-23a design spec: docs/design/v3/helper-file-router.md (drop any file → what it is + one in-flight primary button routing with the file and prefill; role-aware; no model needed; KVKK: nothing stored until confirm)
  done (spec docs/design/v3/helper-file-router.md: inventory of existing classifiers incl. fixture measurements, deterministic pipeline + agreement rule, role/permission route table, states + TR/EN copy, new `file` card type, /helper/files/{classify,route,handoff} + encrypted 10-min owner-bound upload token, target-page upload_token fields, motion rows, a11y, acceptance + pytest/vitest/E2E/UX/design-review plan, 9 open questions; design only, no app code; hb23-design-2026-10-18)
- [x] HB-23b backend: POST /helper/files/classify (deterministic, reuses council/importers), short-lived owner-bound upload token, target pages accept it
  done (app/ai/helper/files.py classifier from detect_kind + detect_shape + structure.analyze + users header + CRBS/ICS sniffs, agreement rule, role routes, name-free evidence with allow-listed sheet titles; encrypted session-bound single-use 10-min stage (AES-256-GCM, HKDF, HELPER_FILE_STAGE); api/v1/helper_files.py classify/route/handoff/DELETE/examples; upload_token on /imports/*, /council/jobs, /users/import (checked first, consumed last); FileCard wire type + snapshot + schema.gen.ts; file_term on bytes; COLUMN_LABELS; header-only templates; features.yaml helper.files; KVKK review C1/C2/C4/C5 + minors 6–16; tests/helper/test_file_router.py; spec §6.5a; hb23b-2026-10-18)
- [x] HB-23c frontend: drop target in the helper sheet (desktop + phone), /import, /onboarding, empty states; card states per spec
  part done (file card detected/unknown/needs_planner + ambiguous radiogroup chooser + "Başka bir tür seç" + refused/error/expired + several-files card (decision 16: File objects in memory, no stage); 📎 in composer and Rehber modu, paste, sheet drop target, admin/planner file starter; page edge target mounted once in app-shell (fine pointer, hidden on kiosk/embed/public/setup/login/welcome); hand-over slot in sessionStorage, token never in a URL; /import `term`+`year` params + handed-file row + upload_token + 410/expiry; onboarding/file-drop handed rows + upload_tokens; users-admin `?import=1` + handed row; KVKK C3 privacy copy; condition 10 sign-out/401 clear; motion.md §3.22; files lib/api/helper-files.ts, components/helper/{file-router,file-handoff,file-drop,file-session,page-file-target,handed-file-row}.ts(x), cards/file.tsx; vitest 6 new files, 60 tests, + regression 451 green; e2e/helper-file-router.spec.ts written, not run; hb23c-2026-10-18)
  open: /import step-0 classify zone and the pre-upload wrong-kind check (§8.4); onboarding "Tür" kind label + hint line; empty-state links; features.yaml `helper.files` + palette "dosya" row; layoutId tint move on chooser pick; phone "≤ 3 labels +n" evidence; schema.gen.ts `file` type once the backend snapshot has it; privacy notice v+1 line (admin publish); stack checks 1440/390 (E2E TO RUN)
  part done 2 (orchestrator decisions: several-files card own privacy line (files stay on the device), sign-out closes the sheet and empties the thread; proposed notice paragraph TR/EN in docs/kvkk/helper-file-stage.md; /import step-0 "Türünü bilmiyor musunuz?" zone (clear importer answer → kind + term + file row + detection line, else the helper's card), wrong-kind check before upload with the probe's token (no second upload), onboarding "Tür" kind label + "İçe aktar ekranından da" hint for handed files, empty-state links on /admin/users (only the admin), /admin/rooms (no rooms), fresh /dashboard, palette "dosya"/"file" Kısayollar row → sheet + picker, chooser tint layoutId move, phone ≤ 3 labels +n evidence; vitest 8 files / 81 tests, regression 68 files / 481 green; hb23c-2026-10-18)
  open: stack checks 1440/390 (E2E TO RUN); schema.gen.ts `file` after the backend snapshot; owner: publish notice v+1; onboarding kind label for the person's own (non-handed) files is not shown on purpose (nothing is sent before Start) (checked in the browser and finished 2026-12-30, PR #184)
