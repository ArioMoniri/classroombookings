# SmartSched deployment

One-click Docker Compose stack for SmartSched (FastAPI + CP-SAT backend, Next.js frontend, PostgreSQL,
nginx), with an optional legacy classroombookings (CRBS) profile and an optional Caddy HTTPS edge.

```bash
cd smartsched/deploy
./deploy.sh --admin-email you@uni.edu.tr   # creates .env with random secrets, builds, starts, waits for health
# -> SmartSched is up: http://localhost:8080   admin: ADMIN_EMAIL / ADMIN_PASSWORD from .env (shown once on a terminal)
```

Both branches deploy with this one command; `profile.env` decides what the first boot loads. Every deploy-time
value (domain, profile, institution name, AI provider + key, SMTP, security.txt contact, calendar OAuth clients,
observability, backups) is a flag or an environment variable, and every setting is also editable in the admin
panel afterwards: [docs/deploy/ONE-CLICK.md](../../docs/deploy/ONE-CLICK.md).

Requirements: Docker Engine 24+ with the Compose v2 plugin (2.24+ for the `--tls` override; 2.17+
otherwise), 4 CPU / 8 GB RAM recommended (see [Sizing](#sizing)). Nothing else is needed on the host.
`make -C smartsched deploy` does the same thing.

| Command | What it does |
|---|---|
| `./deploy.sh` | create `.env` if missing (every `__GENERATE__` becomes a random secret), `docker compose build`, `up -d`, wait for `/api/v1/health` through nginx, print the URL and where the admin credentials are |
| `./deploy.sh --legacy` | also build and start the legacy CRBS app (`php:8.3-apache` + `mysql:8.4`) on `127.0.0.1:8081` |
| `./deploy.sh --tls` | add the Caddy edge (`docker-compose.caddy.yml`): automatic Let's Encrypt on :80/:443 for `TLS_DOMAIN`. On by itself when `.env` has `TLS_DOMAIN` + `ACME_EMAIL`; `--no-tls` skips it for one run |
| `./deploy.sh --domain HOST` | write `TLS_DOMAIN`, `PUBLIC_URL`, `CORS_ORIGINS`, `ACME_EMAIL` (default: the admin e-mail; `--acme-email`) into `.env` and turn on the Caddy edge |
| `./deploy.sh --org-name ... --smtp-host ... --security-contact ... --ai-provider ...` | deploy-time settings, written into the database once through the panel's own validation (`seed/bootstrap_settings.py`); secrets (`AI_API_KEY`, `SMTP_PASSWORD`, `*_CLIENT_SECRET`) from the environment only. A redeploy never overwrites what an administrator changed (`BOOTSTRAP_FORCE=1` does) |
| `./deploy.sh --profile empty\|institution` | the seed profile for this run (default: `profile.env`) |
| `./deploy.sh --backups` | install the nightly `backup.sh` as `/etc/cron.d/smartsched-backup` (as root; otherwise the line is printed) |
| `./deploy.sh --update` | `git pull --ff-only`, pull pinned base images, rebuild, restart; migrations run on start (`--no-pull` skips git) |
| `./deploy.sh --logs` / `--status` | follow logs / container status + health |
| `./deploy.sh --down` | stop everything (data volumes kept). `--down --volumes` deletes ALL data after a typed confirmation (`FORCE=1` skips it) |
| `./validate.sh` | static checks that need no Docker daemon (also run in CI) |

Combine flags as needed, e.g. `./deploy.sh --update --legacy --tls`.

## What runs

| Service | Image | Runs as | Listens | Persistent data |
|---|---|---|---|---|
| `db` | `postgres:16.15-alpine3.24` | `postgres` (entrypoint drops root) | 5432, internal only | volume `pgdata` |
| `backend` | built from `smartsched/backend/Dockerfile` (`python:3.12.15-slim-bookworm`) | uid 1000 `app` | 8000, internal only | volume `uploads` (`/data/uploads`) |
| `frontend` | built from `smartsched/frontend/Dockerfile` (`node:22.23.3-alpine3.24`, Next.js standalone) | uid 1000 `node` | 3000, internal only | none |
| `proxy` | `nginxinc/nginx-unprivileged:1.28.2-alpine` | uid 101 | host `PROXY_BIND:PROXY_PORT` -> 8080 | none (config bind-mounted read-only) |
| `crbs-db` (legacy) | `mysql:8.4.11` | `mysql` | internal only | volume `crbs-mysql` |
| `crbs` (legacy) | built from `legacy/Dockerfile` (`php:8.3.35-apache-bookworm`) | `www-data` | host `127.0.0.1:8081` -> 8080 | volumes `crbs-local`, `crbs-uploads` |
| `caddy` (`--tls`) | `caddy:2.11.7-alpine` | root (binds 80/443, the only root container) | host 80/443 | volumes `caddy-data`, `caddy-config` |

Every service has a healthcheck, `restart: unless-stopped`, json-file log rotation (5 x 20 MB),
example CPU/memory limits (variables in `.env`) and `no-new-privileges`.

Backend start sequence (`smartsched/backend/docker-entrypoint.sh`): wait for the DB, then
`alembic upgrade head` (skip with `RUN_MIGRATIONS=0`), then `python -m app.cli seed-admin`, which creates
`ADMIN_EMAIL`/`ADMIN_PASSWORD` only when the users table is empty (skip with `SEED_ADMIN=0`). Then
`uvicorn --workers $UVICORN_WORKERS`. With arguments the entrypoint runs those instead of uvicorn, after
the migrate and seed steps:

```bash
docker compose --env-file .env run --rm backend python -m app.cli import planning-list /data/uploads/x.xlsx --term 2026-BAHAR
```

### Routing (nginx/default.conf)

| Path | Goes to | Notes |
|---|---|---|
| `/` | frontend | Next.js pages; `/_next/static` cached 1 year (hashed names) |
| `/api/v1/*` | frontend route handler, then backend | the handler turns the httpOnly cookie into `Authorization: Bearer`; the browser never talks to FastAPI directly |
| `/api/v1/runs/{id}/events` | same | SSE: `proxy_buffering off`, no upstream gzip, 1 h read timeout |
| `/api/v1/calendar/feeds/*`, `/api/v1/ics/*` | same | calendar subscription feeds; `access_log off` because the URL holds the feed token |
| `/api/docs`, `/api/openapi.json` | backend | Swagger UI for operators |
| `/uploads/rooms/*` | backend StaticFiles | room photos |
| `/uploads/*` (anything else) | 404 | imported workbooks live in `/uploads/imports/` and FastAPI serves that mount without auth |
| `/healthz` | nginx | container healthcheck |

`client_max_body_size 50m` (workbooks, photos). Uploads are streamed (`proxy_request_buffering off`).

## Configuration

All settings live in `deploy/.env`, created from `.env.example` by `deploy.sh`. Every variable that
`docker-compose*.yml` uses is listed there, and `validate.sh` fails if one is missing. Rules:

- Put comments on their own line. Compose reads `KEY=   # comment` as the value `# comment`.
- `NEXT_PUBLIC_*` values are inlined at build time. After changing them, run `./deploy.sh --update`.
- `ADMIN_PASSWORD` only applies on the first start. Changing it later does nothing; change it in the UI.
- `PUBLIC_URL` is how browsers reach the panel. The backend builds calendar feed links and the Google /
  Microsoft OAuth redirect URIs from it (an administrator can override it in the integration settings).
- In production the backend refuses to start with a default, short (< 32 characters) or shared
  `APP_SECRET` / `JWT_SECRET`, or a placeholder `ADMIN_PASSWORD`. `deploy.sh` generates suitable values.
- `POSTGRES_PASSWORD` is fixed when the `pgdata` volume is first created. To rotate it, run
  `ALTER USER` inside the DB, then update `.env`.
- `.env` is `chmod 600` and git-ignored. Back it up together with the database: `APP_SECRET` also
  encrypts the API keys stored in settings.
- Deploy-time settings (`ORG_NAME`, `AI_*`, `SMTP_*`, `SECURITY_CONTACT`, `GOOGLE_*` / `MICROSOFT_*`) are **not**
  `.env` keys: they live in the database (the admin panel), written once from the deploy command line.

## Seed profile (what the first deploy loads)

Both branches carry the same code; `profile.env` decides what a one-click deploy loads:

| Branch | `SEED_PROFILE` | First deploy |
|---|---|---|
| `claude/gracious-cerf-w1598m` | `institution` | sets `bookings.approval_mode=all` and loads the room master. The timetable workbooks are **not** loaded (see below) |
| `claude/smartsched-universal` | `empty` | nothing: the setup wizard + `/onboarding` |

**The timetable workbooks.** They name staff, so they do not come from the repository: the copies in
`smartsched/backend/tests/fixtures` are test data with invented names. On a new server do one of these:

- sign in as administrator, upload your files under **Veri > İçe aktar** (`/import`), then publish the imported
  board (**Yayınla**). This is the normal way;
- or give the deploy a folder of your own, outside the repository:
  `SEED_FILES_DIR=/srv/our-files ./deploy.sh --no-build`. It needs the seven files under the names
  `seed.py` lists (six workbooks and `room_master.csv`). The deploy then also derives the soft preference rules
  from the free-text columns, publishes each term's board where nothing is published yet (`publish-boards`) and runs
  the learning extraction.

Until then the deploy prints `waiting for your files [...]` and what to do. A step that waits is not recorded as done
and does not fail the deploy. If somebody uploaded terms on the import page first, a folder given later does not
import over them (`SEED_FORCE=1` overrides). A server that loaded the workbooks with an earlier version keeps its data
and its marker; nothing changes for it.

`deploy.sh` runs `seed/seed.py` after the stack is healthy (`up` and `--update`), in the backend image with
the files mounted read-only. Each finished step is recorded in the settings row `deploy.seed_profile`, so later
deploys skip it and a failed seed resumes where it stopped (`./deploy.sh --no-build`). A database that already
has terms but no marker is not touched (`SEED_FORCE=1` overrides). A missing `profile.env` means `empty`;
`SEED_PROFILE=empty ./deploy.sh` overrides the file for one run. `validate.sh` plans both profiles.

The room-master step is an idempotent upsert and is marked `rerun_on_change`: the marker also records the
SHA-256 of `room_master.csv` (`hashes`), and a deploy whose `room_master.csv` differs runs that step again (no
workbook is re-imported). That is how a room change (owner 2026-11-02: B 406 + B 407 merged, D 107 removed, D 106
60 / 30) reaches an existing database: rooms the master no longer lists are retired (not bookable, never deleted),
a merged room's future bookings move into the room it was merged into when the slot is free (the others are
listed in the import report), and every bookable room is filed into its building's room group.

The `publish-boards` step (`python -m app.cli publish-imported-boards`) publishes each term's imported weekly board
(COURSE and EXAM) where the term has no published run; a term a planner already published is kept. Without it the
occupancy heatmap and the booking occupancy had no timetable (owner 2026-11-02).

The learning step calls `python -m app.cli learning-refresh`; until that command exists the step is
skipped and retried on the next deploy.

`profile.env` is branch-specific: `.gitattributes` marks it `merge=ours`, so merging one branch into the other
keeps the receiving branch's profile. Every clone that merges between the branches needs once:

```bash
git config merge.ours.driver true
```

## Onboarding (Ingestion Council)

`/onboarding` accepts any schedule files: room lists, request lists, existing boards, exam lists,
calendars, staff lists and memos, in xlsx, csv, docx, pdf, txt, json or as images. The council in the
backend reads them one by one; see `docs/universal/ARCHITECTURE.md`. Nothing extra needs deploying: the
council runs in the backend container on the same job queue as imports and solves.
`alembic upgrade head` (run on start) creates its tables (`0020_council`).

- **Without an API key** the council runs its deterministic path: the university importers for known
  formats, and heuristic column mapping plus extraction for everything else. Images and scans, rule
  texts and prose then show "needs the AI model" in review. Nothing is invented.
- **With a key** (Settings → AI, or `ANTHROPIC_API_KEY`), each role makes strict-tool calls within
  `COUNCIL_JOB_TOKEN_BUDGET`. Usage and cost are shown per step in the UI and stored on the job.
- Settings, all in `.env.example`: `COUNCIL_AI`, `COUNCIL_MODEL`, `COUNCIL_FAST_MODEL` (for example
  `claude-haiku-5-5` for vision and the judge), `COUNCIL_REVIEW_THRESHOLD`, `COUNCIL_STEP_TIMEOUT_S`,
  `COUNCIL_JOB_TOKEN_BUDGET`, `COUNCIL_MAX_FILES`, `COUNCIL_MAX_FILE_MB`, `COUNCIL_SELF_CONSISTENCY`,
  `COUNCIL_JUDGE_SAMPLE`.
- Uploads are stored under `UPLOAD_DIR/council/<job>/` (the `uploads` volume) and are part of the audit
  trail. Back them up with the database. nginx accepts at most 50 MB per request, so split very large
  uploads into two jobs.
- Progress streams over SSE (`/api/v1/council/jobs/{id}/events`, unbuffered in `nginx/default.conf`).
  The UI falls back to polling.
- A job interrupted by a restart is marked FAILED on start and can be re-run from the stored files
  (`POST /api/v1/council/jobs/{id}/rerun`).

### Postgres locale and Turkish sorting

`initdb` uses `--encoding=UTF8 --locale=C.UTF-8` (byte order: `Ç Ö Ş Ü İ ı` sort after `z`, capitals before
lower case). Evaluated 2026-10-15 on `postgres:16.15-alpine3.24`: `--locale-provider=icu --icu-locale=tr-TR`
gives Turkish alphabetical order (`Cebir Çevre … Isı ışık iktisat İşletme … Sanat Şehir`) but also Turkish
*case mapping* for the whole database: `lower('ADMIN')` = `admın` and `'admin' ILIKE 'ADMIN'` is false, which
breaks case-insensitive matching of e-mails / user names / codes in SQL, and it needs a fresh volume. Keep
`C.UTF-8`; sort Turkish text with the ICU collation that the image already ships, per column or per query:
`ORDER BY name COLLATE "tr-TR-x-icu"` (works on the existing database; SQLite ignores it, so the backend
should add it only for PostgreSQL).

## The job queue (read before scaling)

Solver runs and imports execute inside the backend process, in an in-process asyncio queue
(`app/workers/queue.py`). No separate worker container exists and no worker command needs to be started.
Job status and progress are written to the `schedule_runs` / `import_jobs` rows, so any API process can
report them. Consequences:

- Each uvicorn worker process has its own queue (max 2 concurrent jobs per process). A job runs in the
  process that received `POST /runs`.
- Live SSE progress (`/runs/{id}/events`) only streams from the process running the job. Other
  processes send keep-alives and the final `done` event from the DB. The UI polls `GET /runs/{id}`, so
  it is unaffected.
- The CP-SAT call runs in a worker thread (`asyncio.to_thread`), so the API and `/health` stay
  responsive while a solve runs. CP-SAT still uses the process's CPU cores, so size `solver_workers`
  and `UVICORN_WORKERS` to the host.
- Restarting the backend kills running jobs. On startup, runs and import jobs left `QUEUED`/`RUNNING`
  by a previous boot of the process, or whose heartbeat is older than `RUN_STALE_AFTER_S`, are marked
  `FAILED` ("interrupted by restart"); re-run them from the UI. Workbook parsing runs in a short-lived
  child process (`app/core/safe_files.run_isolated`), off the event loop like the solve.
  `docker compose stop` gives uvicorn 30 s to finish requests (`stop_grace_period: 40s`).

## Scaling

The backend keeps no session state: auth is a JWT, data is in Postgres, and uploads are in a volume.

1. **Vertical first.** One backend container with `UVICORN_WORKERS=2..4`, `SOLVER_WORKERS` = the cores
   you give a solve, and `BACKEND_CPUS` >= `UVICORN_WORKERS x SOLVER_WORKERS` if solves may run in
   parallel. This covers one faculty or university planning office.
2. **Several backend replicas** (`docker compose up -d --scale backend=3`). nginx resolves the
   `backend` name once at start, so `docker compose restart proxy` after scaling. Set
   `RUN_MIGRATIONS=0` on all but one replica, or run `docker compose run --rm backend true` once
   before scaling, so that migrations do not race. The `uploads` volume must be shared: on one host
   that is automatic, across hosts use NFS / a CSI RWX volume / object storage. Jobs stay in the
   replica that accepted them; the DB-backed status keeps the UI correct.
3. **Dedicated workers** (planned). Swap `JobQueue.enqueue` for RQ or Celery on Redis (the interface
   is `enqueue(key, fn, on_status)`), add a `worker` service with the same image
   (`python -m app.cli worker`), and give the API replicas `UVICORN_WORKERS=2` and few CPUs. This step
   also gives progress fan-out over Redis pub/sub and job recovery after restarts.
4. **Frontend** is stateless (`--scale frontend=N`, then restart the proxy). **Postgres**: use a
   managed instance or a primary with streaming replicas. Set `DATABASE_URL` in `.env` and delete the
   `db` service.

## Sizing

These are estimates for one university planning office with ~1 500 sections per term (~1 300
weekly events, ~60 rooms, 14 weeks). The solver benchmarks in `backend/app/solver/README.md` give
1 300 events / 60 rooms FEASIBLE within a ~100 s budget using 8 CP-SAT threads.

| Component | CPU | RAM | Disk |
|---|---|---|---|
| backend | 4 vCPU (`SOLVER_WORKERS=4..8`) | 2-4 GB (CP-SAT model ~0.5-1.5 GB per concurrent solve, rough estimate) | uploads: < 1 GB per year |
| frontend | 0.5-1 vCPU | 256-512 MB | - |
| db | 1-2 vCPU | 1-2 GB | < 2 GB per year (assignments x runs). Prune old runs |
| proxy | 0.25 vCPU | 64 MB | - |

Total: a 4-8 vCPU / 8 GB VM is enough. Raise `BACKEND_CPUS`/`SOLVER_WORKERS` before raising RAM.
Exam periods with room sharing are the largest models. Give them `SOLVER_DEFAULT_TIME_LIMIT=120+`.

## Backups

The database and the `uploads` volume are the state. Keep a copy of `.env` too, offline: `APP_SECRET`
decrypts the stored API keys.

```bash
# /etc/cron.d/smartsched-backup: nightly at 02:30, keep 14 days (backup.sh: pg_dump -Fc + the uploads volume,
# then the textfile metric the observability profile alerts on when the last backup is older than 26 h)
30 2 * * * root /opt/classroombookings/smartsched/deploy/backup.sh >> /var/log/smartsched-backup.log 2>&1
```

`./deploy.sh --backups` writes that file (with `ENV_FILE` set to this deploy's `.env`). The AWS pod runs it as
`smartsched-backup.timer` instead (7 days in `/var/lib/smartsched-ci/backups`, on the pod disk).

(`smartsched_uploads` is `<COMPOSE_PROJECT_NAME>_uploads`. Copy `/var/backups/smartsched` off the
host. Legacy MySQL: `docker compose exec -T crbs-db sh -c 'mysqldump -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"'`.)

### Upload retention

Stored uploads (source workbooks under `uploads/imports`, intake documents) hold personal data (instructor
names, enrolments). `purge-uploads.sh` deletes files older than `UPLOAD_RETENTION_DAYS` (`.env`, default 30)
and the job directories left empty; `uploads/rooms` (room photos, the organisation logo) is never purged.
It runs in a one-off backend container (`docker compose run --no-deps`), so it uses the backend's own
`UPLOAD_DIR` and works while the stack is stopped. `--dry-run` lists what would go.

```bash
./purge-uploads.sh --dry-run
# /etc/cron.d/smartsched-upload-purge (the AWS pod uses the systemd timer smartsched-upload-purge.timer)
17 3 * * * root /opt/classroombookings/smartsched/deploy/purge-uploads.sh >> /var/log/smartsched-purge.log 2>&1
```

After the purge, `GET /api/v1/imports/{id}/file` returns 404 for old jobs; the imported data stays.

### Restore

```bash
docker compose --env-file .env stop backend frontend
docker compose --env-file .env exec -T db pg_restore -U smartsched -d smartsched --clean --if-exists --no-owner < db-2026-10-08.dump
docker run --rm -v smartsched_uploads:/u -v "$PWD":/b alpine:3.24 sh -c 'rm -rf /u/* && tar xzf /b/uploads-2026-10-08.tgz -C /u'
docker compose --env-file .env up -d     # entrypoint re-applies any newer migrations
```

Restore into the same or a newer SmartSched version. Alembic only migrates forward.

## Upgrade and rollback

```bash
./deploy.sh --update            # git pull --ff-only, rebuild with pinned bases, restart, migrate on start
```

1. Take a backup first (the cron command above, run by hand).
2. Read `docs/PROGRESS.md` and the commit log for new `.env` keys. `validate.sh` lists keys that are
   in `.env.example` but missing from compose. Add new keys to your `.env` by hand; `deploy.sh` never
   overwrites an existing `.env`.
3. Rollback: `git checkout <previous tag>`, then `./deploy.sh --update --no-pull`. If the newer version
   ran a migration, restore the pre-upgrade dump (there are no down-migrations in production).

Pinned base images: every third-party image is `name:version@sha256:<multi-arch index digest>`: the
compose `image:` lines, and the Dockerfile bases, which compose passes as build args (`PYTHON_IMAGE`,
`NODE_IMAGE`, `PHP_IMAGE`; the Dockerfile `ARG` defaults name the same tag without the digest, so a plain
`docker build` still works). The pod CI python image uses the backend's `PYTHON_IMAGE`. `validate.sh`
fails on a missing digest or a tag that differs between compose and a Dockerfile (`pins.py check`).
`./pin-digests.sh` re-resolves the digests of the pinned tags (security rebuilds of the same tag); bump a
tag by editing compose and the Dockerfile default together. A bot (Dependabot/Renovate) could open these
PRs; it is not configured.

Python dependencies: the backend image installs with `smartsched/backend/requirements.lock` as pip
constraints (exact versions of every transitive dependency, universal markers so amd64 and the arm64 pod
resolve the same set). After changing `pyproject.toml`:
`cd smartsched/backend && uv pip compile pyproject.toml --universal --python-version 3.12 --no-annotate -o requirements.lock`.
The pod CI `backend` gate installs with the same constraints, and the `images` gate imports the intake
parsers (xlrd, defusedxml, pdfplumber, pypdfium2, icalendar, ...) in the freshly built image.

## TLS

The production frontend build marks the session cookie `Secure`. Browsers accept that on
`http://localhost`. From any other host the login therefore only works over HTTPS: a plain-http login
from another machine fails silently and bounces back to `/login`. Pick one:

**A. Caddy in compose (simplest).** Point DNS at the host, open ports 80/443, then
`./deploy.sh --domain <domain>` (it writes `TLS_DOMAIN`, `ACME_EMAIL`, `PUBLIC_URL=https://<domain>` and
`CORS_ORIGINS=["https://<domain>"]` into `.env`; later runs keep HTTPS on). Caddy gets and renews certificates and forwards to nginx (nginx is then bound to
`127.0.0.1` only).

**B. Host Caddy.** `apt install caddy`, set `PROXY_BIND=127.0.0.1`, and use this `/etc/caddy/Caddyfile`:

```
smartsched.example.edu.tr {
	reverse_proxy 127.0.0.1:8080 {
		flush_interval -1
	}
}
```

**C. certbot + host nginx.** `certbot --nginx -d smartsched.example.edu.tr`, then
`location / { proxy_pass http://127.0.0.1:8080; proxy_set_header Host $host; proxy_set_header X-Forwarded-Proto https; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_buffering off; client_max_body_size 50m; proxy_read_timeout 3600s; }`.

The inner nginx keeps an incoming `X-Forwarded-Proto` and trusts `X-Forwarded-For` from private
ranges, so the backend sees the real scheme and client IP.

**Without TLS, inside a closed network.** `COOKIE_SECURE=auto` in `.env` marks the session cookie `Secure` only
when the browser came over https (the first value of `X-Forwarded-Proto`), so a plain-http sign-in from another
machine works. Over plain http anyone on that network can read the session; the default (always `Secure`) stays
right for every address people reach from outside. `true` and `false` fix it either way.

## Legacy CRBS profile

`./deploy.sh --legacy` builds the PHP app from the repository root. Only `index.php`, `assets/`,
`crbs-core/`, `local/` and `uploads/` enter the image (`legacy/Dockerfile.dockerignore`). It runs as
`www-data` on `127.0.0.1:8081`, with MySQL settings coming from the environment
(`legacy/config.php` -> `local/config.php`).

- First visit: the CRBS installer runs. Database host `crbs-db`, name/user/password from `.env`
  (`CRBS_DB_*`).
- Existing CRBS data: `docker compose --env-file .env exec -T crbs-db sh -c 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"' < crbs-dump.sql`,
  then `docker compose exec crbs sh -c 'date > local/installed'`.
- Import into SmartSched: rebuild the backend with `BACKEND_EXTRA_PIP=pymysql`, then
  `docker compose --env-file .env --profile legacy exec backend python -m app.cli import crbs --dsn mysql://crbs:<CRBS_DB_PASSWORD>@crbs-db:3306/crbs`.
  The alternative is to upload SQL dumps in the UI.

## Local model profile (optional)

The AI features can run on a model inside the institution through an OpenAI-compatible server. The runbook
[docs/deploy/local-models.md](../../docs/deploy/local-models.md) covers GPU sizing, the vLLM and Ollama commands, the
firewall, registering the server (`allow_local`, sync, probe) and the KVKK note. The recommended setup is a
**separate GPU host** running vLLM.

For a pilot next to the stack, the `ollama` service runs only with its profile. It has no published port, so the
backend reaches it as `http://ollama:11434/v1`. It uses `OLLAMA_CONTEXT_LENGTH` (default 16384) and `OLLAMA_MEMORY`
(default `12g`) from `.env`, and the image is pinned by digest (`pins.py`). Compose never pulls a model:

```sh
docker compose --env-file .env --profile ollama up -d ollama
docker compose --env-file .env exec ollama ollama pull qwen3.5:9b
```

It is off by default and is not meant for the 8 GB pod (no LLM on the pod; the helper's index search needs none).

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `deploy.sh`: "Docker daemon is not reachable" | start Docker (`systemctl start docker`) or add your user to the `docker` group and log in again |
| `required variable X is missing a value` | `.env` predates a new key. Copy it from `.env.example` (or delete `.env` on a fresh install) |
| health wait times out | `./deploy.sh --logs`. Backend stuck at "waiting for database": wrong `POSTGRES_PASSWORD` for an existing `pgdata` volume. Alembic error: restore the last backup and report the migration |
| login from another PC bounces back to `/login` | Secure cookie over plain http; use [TLS](#tls), or `COOKIE_SECURE=auto` inside a closed network |
| 413 on upload | file > 50 MB. Raise `client_max_body_size` in `nginx/default.conf` (and in Caddy) |
| run shows `FAILED` "interrupted by restart" | backend restarted mid-solve (in-process queue). Start the run again |
| API slow while a solve runs | CP-SAT is using all CPU cores. Lower `solver_workers` or solve time limits, or move to dedicated workers ([Scaling](#scaling)) |
| SSE progress not live | a different uvicorn process holds the job (see [the job queue](#the-job-queue-read-before-scaling)); the UI polling still shows progress |
| frontend shows "Backend unreachable" (502 from `/api/v1`) | the frontend reaches FastAPI at `NEXT_PUBLIC_API_URL` (default `http://backend:8000`, baked in at build time). Check `docker compose ps backend`, fix the URL in `.env`, then `./deploy.sh --update`. There is no mock mode |
| `port is already allocated` | change `PROXY_PORT` (or `CRBS_PORT`) in `.env` |
| legacy app "unable to write" | the `crbs-local` / `crbs-uploads` volumes were created by an older root-owned image: `docker compose exec -u 0 crbs chown -R www-data: local uploads` |

## Verification status

`validate.sh` runs in pod CI (gate `validate`): YAML, env completeness, no committed secrets, no
inline-comment values, pinned images, non-root final stages, COPY sources, shellcheck, `nginx -t`,
`docker compose config` for the base stack and the Caddy override. The pod CI `images` gate builds all
three images, and the `deploy` step runs `deploy.sh --update --no-pull --tls` with a health check on the
pod for the deploy branch ([pod-ci/README.md](pod-ci/README.md)). The manual workflow
`.github/workflows/smartsched.yml` still has the `docker` (buildx) and `stack-smoke` (`deploy.sh`, login
through nginx, non-root check, `--down --volumes`) jobs.

## AWS pod

The project's own deployment is one EC2 instance driven by `infra/aws/POD_ACTION` (`up`, `status`,
`logs`, `stop`, `start`, `cost`, `down destroy`). The pod generates its `.env` and stores the
administrator password in the SSM SecureString `/smartsched/admin_password`. Setup, costs and the budget
stop: [docs/deploy/AWS.md](../../docs/deploy/AWS.md).
