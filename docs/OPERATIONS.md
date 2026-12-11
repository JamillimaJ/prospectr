# Operations

Current boundary, 10 December 2026: the public website has moved to the independent Company X project.
See `WEBSITE_SEPARATION.md` for current build, public API gateway and deployment instructions.
The site-related paths, combined release commands and test results below describe the historical pre-extraction setup.

How Prospectr is built, scanned, signed, deployed, switched, rolled back, backed up and restored.
It covers two requirements: FR-SEC-014 (supply chain) and FR-PLT-005 (blue/green deploys and tested disaster recovery).

Every command below was run on 5 December 2026 unless the text says otherwise.
The section [What was not exercised](#what-was-not-exercised) lists, plainly, what could not be run on a local machine.

## Map

| Task | Command | Script |
|---|---|---|
| Build the three images | `make images` | the `Dockerfile` in each app folder |
| Write SBOMs | `make sbom` | `ops/supply-chain/sbom.sh` |
| Scan dependencies | `make deps-scan` | `ops/supply-chain/deps-scan.sh` |
| Rehearse signing offline | `make sign-rehearsal` | `ops/supply-chain/sign-rehearsal.sh` |
| Verify an image before deploying | `ops/verify-image.sh <image>` | `ops/verify-image.sh` |
| Lint workflows, compose, Caddyfile, scripts | `make ops-lint` | `ops/supply-chain/lint.sh` |
| Deploy a release | `ops/deploy/switch.sh` | `ops/deploy/switch.sh`, `ops/deploy/lib.sh` |
| Roll back | `ops/deploy/rollback.sh` | `ops/deploy/rollback.sh` |
| Rehearse a deploy under load | `make deploy-rehearsal` | `ops/deploy/rehearse.sh` |
| Back up | `make backup` | `ops/backup/backup.sh` |
| Restore | `ops/backup/restore.sh <set> <new-db>` | `ops/backup/restore.sh` |
| Disaster-recovery drill | `make restore-drill` | `ops/backup/restore-drill.sh` |

No script holds a secret.
Each one reads its credentials from the environment, and the rehearsals generate throwaway ones that never touch disk.

## 1. Images

One image per app, each built from the `Dockerfile` in its own folder.

| Image | Base (pinned by digest) | Runs as | Listens | Health check |
|---|---|---|---|---|
| `prospectr-backend` | `python:3.13-slim-bookworm` | uid 10001 | 8000 | `GET /api/health` |
| `prospectr-admin` | `nginxinc/nginx-unprivileged:stable-alpine` (nginx 1.30) | uid 101 | 8080 | `GET /healthz` |
| `prospectr-site` | `node:22-bookworm-slim` | uid 1000 (`node`) | 3000 | `GET /` |

```sh
make images
```

That runs three builds:

```sh
docker build -t prospectr-backend:local apps/prospectr-backend
docker build -t prospectr-admin:local --build-context ui=packages/prospectr-ui apps/prospectr-admin
docker build -t prospectr-site:local  --build-context ui=packages/prospectr-ui apps/prospectr-site
```

Both front ends import `packages/prospectr-ui/theme.css`.
The build context stays the app folder, and the shared tokens arrive as a named context called `ui`, so each app keeps its own `.dockerignore`.
Every `.dockerignore` is an allow-list: nothing enters a build unless it is named, which keeps `.env`, `var/`, tests and caches out by construction.

### Backend

- One image, two commands: the API by default, and `python -m app.worker` for a worker.
- Multi-stage: a builder resolves `uv.lock` with `uv sync --frozen --no-dev`, and the runtime stage receives only the finished virtual environment.
- The runtime stage runs `playwright install --with-deps --only-shell chromium`, so the browser build always matches the locked Playwright version.
- `alembic.ini` and `migrations/` ship in the image, which is how a deploy migrates: `alembic upgrade head` with the new image.
- Both processes stop cleanly on SIGTERM.

### Admin

- A static Vite build served by unprivileged nginx.
- Unknown paths fall back to `index.html`, so a reload on a client-side route works.
- A missing file under `/assets/` is a real 404, and `/api` answers 404 here: the API is only ever reached through the front door.
- Headers: a Content-Security-Policy (`default-src 'self'`, no inline script), `X-Frame-Options: DENY`, `nosniff`, a referrer policy, `Cross-Origin-Opener-Policy`, a permissions policy that allows passkeys only from the app's own origin, and `noindex`.
- Fingerprinted assets are cached for a year; `index.html` is revalidated on every load.
- Source maps are built but deleted from the image.

### Site

- The SolidStart server build, running `node .output/server/index.mjs`.
- Two values are compiled in at build time: `VITE_SITE_URL` (the canonical public origin) and `PROSPECTR_API_ORIGIN` (where the site's own `/api` proxy forwards).
  Behind the production front door `/api` never reaches the site container, so the second is only a fallback.

### Evidence: what was built and run

| Image | Size reported by `docker images` | Build |
|---|---|---|
| `prospectr-backend:local` | 1.46 GB (388 MB as a gzipped `docker save`) | passed |
| `prospectr-admin:local` | 91.3 MB | passed |
| `prospectr-site:local` | 329 MB | passed |

The backend is large because it carries Chromium (282 MB) and the system libraries and fonts Chromium needs (about 330 MB).

Each image was started on a spare loopback port with a read-only root file system and every Linux capability dropped.

| Check | Result |
|---|---|
| Backend API against the development Postgres, on `127.0.0.1:18010` | `GET /api/health` returned 200 `{"status":"ok"}` three seconds after start. |
| Backend in production mode | `/api/docs` returned 404, and `Strict-Transport-Security` was present. |
| Backend SIGTERM | Exited with code 0 in 0.45 seconds. |
| Chromium inside the backend image | Launched as uid 10001 on a read-only file system, reported version 159.0.8154.6 and returned an 11,279 byte screenshot. |
| Admin on `127.0.0.1:18174` | `/` 200 with every header above, `/audits/123` 200 (fallback), `/assets/missing.js` 404, `/api/health` 404, zero `.map` files. |
| Admin in a real browser | Headless Chromium loaded `/`, `/login` and `/audits`; the sign-in screen rendered and the console showed zero Content-Security-Policy violations. |
| Site on `127.0.0.1:18175` | `/` 200, 54 kB of server-rendered HTML with the right title, running as `node`. |

One build failed along the way, and it is worth knowing why.
The first backend build stopped with `libatomic.so.1: cannot open shared object file`: Playwright's bundled Node driver links `libatomic1`, which slim images lack.
The Dockerfile now installs it before the browser.

## 2. Supply chain (FR-SEC-014)

### SBOM

```sh
make sbom
```

Writes CycloneDX JSON for the runtime dependencies of each part into `ops/sbom/`.

| File | Source | Tool | Components |
|---|---|---|---|
| `prospectr-backend.cdx.json` | `uv.lock` | `uv export --frozen --no-dev --format cyclonedx1.5` | 46 |
| `prospectr-admin.cdx.json` | `package-lock.json` | `@cyclonedx/cyclonedx-npm` 7.0.1 through `npx` | 38 |
| `prospectr-site.cdx.json` | `package-lock.json` | `@cyclonedx/cyclonedx-npm` 7.0.1 through `npx` | 225 |

The tools run on demand and add nothing to any app's manifest.
The npm SBOMs are read from the lockfile alone (`--package-lock-only`) and are reproducible: the same lockfile gives the same file.
The release workflow also generates an SBOM from each pushed image, which covers the operating-system packages these three files do not.

### Dependency scan

```sh
make deps-scan
```

| Scan | Scope | Gate |
|---|---|---|
| `pip-audit` 2.10.1 on the hashed export of `uv.lock`, runtime | what ships in the backend image | any known vulnerability fails |
| `pip-audit` on the development group | test and lint tools | reported, not gating |
| `npm audit --omit=dev` in admin and site | what ships | high or critical fails |
| `npm audit` in admin and site | everything, build tools included | reported, not gating |

PyPI advisory data carries no severity level, so the Python gate cannot be "high or critical only": every finding counts.
`DEPS_SCAN_STRICT=1` makes the reported scans gate too.
The script never edits a manifest or a lockfile; a finding goes to the engineer who owns the dependency.

Result on 5 December 2026: **exit 0, the gate passed.**

| Scan | Result |
|---|---|
| Backend runtime | No known vulnerabilities found. |
| Backend development group | No known vulnerabilities found. |
| Admin runtime | 0 critical, 0 high, 0 moderate, 0 low. |
| Admin full | 0 critical, 0 high, 0 moderate, 0 low. |
| Site runtime | 0 critical, 0 high, 0 moderate, 0 low. |
| Site full | 0 critical, 0 high, **4 moderate**, 0 low. |

The four moderate findings are one advisory seen four times, all in development tooling:

- `glob` at or below 14.0.5, GHSA-c6wh-w8c3-cv3g: an absolute `ignore` pattern is silently bypassed when the `root` or `cwd` path contains braces.
- It arrives through `rimraf`, through `chrome-launcher`, through the direct development dependency `@lhci/cli` (0.16.1).
- npm's only suggested fix is a downgrade to `@lhci/cli` 0.3.3, which is not a real fix.
- Nothing from that chain ships in an image.
  The owner of the site should watch for an `@lhci/cli` release that moves off the affected `glob`.

### Signing and provenance

`.github/workflows/release.yml` runs on a `v*.*.*` tag.

1. `scan`: `make deps-scan` must pass before anything is built.
2. `image`, once per app:
   1. Build and push to `ghcr.io/<owner>/prospectr-<app>`, with BuildKit provenance (`mode=max`) and its SBOM attached.
   2. Generate a CycloneDX SBOM of the pushed image with Syft.
   3. `cosign sign` the image **by digest**, keyless.
   4. `cosign attest --type cyclonedx` to attach that SBOM as a signed attestation.
   5. `actions/attest-build-provenance` for SLSA build provenance, stored with GitHub and pushed to the registry.
   6. Verify all of it with `ops/verify-image.sh` and `gh attestation verify`.
      The job fails if verification fails.

Keyless means nobody holds a signing key.
cosign asks GitHub for a short-lived OIDC token that says "this is `release.yml` in this repository at this tag", Fulcio issues a ten-minute certificate for that identity, and the signature is recorded in the public Rekor log.

Permissions are least-privilege: the workflow grants nothing at the top level, the scan job gets `contents: read`, and only the image job gets `packages: write`, `id-token: write` and `attestations: write`.
Every third-party action is pinned to a full commit SHA with its version in a comment.

### Verifying an image before a deploy

```sh
COSIGN_REPO=<owner>/<repo> ops/verify-image.sh ghcr.io/<owner>/prospectr-backend:v1.4.0
```

It checks that the signature was made by this repository's `release.yml`, on GitHub Actions, from a `v*` tag, then checks the SBOM attestation.
The last line it prints is the digest reference.
Deploy that, never the tag: a tag can be moved after it was verified.

With `--key cosign.pub` the same script verifies against a public key instead, for registries that cannot reach Sigstore.

### Evidence: signing rehearsed offline

GitHub and GHCR are not reachable from here, so the mechanics were proved locally with `make sign-rehearsal`.
It starts a throwaway registry on `127.0.0.1:15000`, pushes `prospectr-admin:local`, signs it and attaches `ops/sbom/prospectr-admin.cdx.json` as a CycloneDX attestation with a throwaway cosign key pair, and then runs `ops/verify-image.sh` three ways.
cosign 3.1.6 ran from its container image, pinned by digest; nothing was installed on the machine.

| Case | Expected | Result |
|---|---|---|
| Signed image, the signer's public key | accepted | accepted, and the script printed `...@sha256:b60f0bf9...ab455690` |
| Signed image, a different key | refused | refused: `signature verification FAILED` |
| An image nobody signed | refused | refused: `no signatures found` |

The registry, both key pairs and the temporary tags were removed afterwards.
This proves sign, attest, verify and verify-attestation, and the verify script.
It does not prove keyless signing, which only the release workflow can do.

### CI

`.github/workflows/ci.yml` runs on every pull request and on pushes to `main`.

| Job | What it runs |
|---|---|
| `backend` | `ruff check`, `ruff format --check`, `mypy`, `pytest` against a Postgres 16 service. |
| `frontend` | `npm run typecheck` and `npm run build` for admin and site. |
| `admin-e2e` | The admin Playwright suite against a real API, database and worker. |
| `site-e2e` | `npm run test:e2e` (Playwright with axe) and `npm run lhci` (Lighthouse CI). |
| `supply-chain` | `make ops-lint`, `make deps-scan`, `make sbom`, and uploads the SBOMs. |
| `images` | Builds all three images without pushing, so a broken Dockerfile is caught before a release. |

The backend test suite includes the row-level-security isolation tests.
Running it on every pull request is the "policy tests in CI" clause of FR-SEC-003.

Two details in that file are deliberate:

- The backend job's Postgres service publishes port 5544 with the development owner credentials, because `tests/conftest.py` connects to exactly that.
- The browser jobs start Postgres with `make db-up` instead of a service container, because the admin suite's helpers run `docker exec prospectr-dev-postgres-1 ...` and only the compose project produces that container name.
  The shared steps live in `.github/actions/start-stack`.

`.github/dependabot.yml` covers `uv`, npm for both apps, the Dockerfile base images, the compose files and GitHub Actions, weekly.
It will not propose Solid 2.x or `opentelemetry-api` 1.46 and later, for the reasons recorded in `CLAUDE.md` and `pyproject.toml`.

### Evidence: validation

```sh
make ops-lint
```

| Check | Result |
|---|---|
| `yamllint` 1.38.0, strict, on 7 files (both workflows, the composite action, `dependabot.yml`, both compose files, the lint config) | passed, no findings |
| `actionlint` 1.7.12 on both workflows | 0 errors in 2 files |
| Pin check | 11 distinct actions, all pinned by 40-character commit SHA |
| `docker compose config` on `docker-compose.prod.yml`, alone and with the rehearsal overlay | both resolve |
| `caddy validate` and `caddy fmt` on `ops/deploy/Caddyfile` | `Valid configuration`, and formatted |
| ShellCheck 0.11.0 at style severity on 12 scripts | passed, no findings |

actionlint was also given a deliberately broken workflow, to confirm it was really inspecting: it reported the undefined property.
The first run of these checks did find things, all fixed: brace spacing in the compose file, one unused shell variable, and a missing shell directive in `lib.sh`.

## 3. Blue/green deploys (FR-PLT-005)

### Shape

```
                 browser
                    |
             Caddy (front door)                 state/active.caddy says: blue
              /api  |   everything else
        +-----------+-----------+
        |                       |
   api-blue   site-blue   admin-blue   worker-blue      <- live
   api-green  site-green  admin-green  worker-green     <- idle, or the previous release
        |
     Postgres (outside this compose file) and the shared evidence directory
```

`docker-compose.prod.yml` defines the front door and both colours.
Postgres is not in it: production reaches a separately run database through `DATABASE_URL`.
Caddy 2.11.9 is pinned by digest and is the only container that publishes a port.
It binds to loopback unless `FRONT_BIND` says otherwise.

Every app container runs with a read-only root file system, no Linux capabilities and `no-new-privileges`.
Caddy replaces any `X-Forwarded-For` a client sends, which is what makes it safe for the API to trust that header.
That was checked: a request sent with `X-Forwarded-For: 1.2.3.4` reached the upstream carrying the real peer address instead.

Settings are listed in `ops/deploy/env.example`.
Copy it to a root-only file outside the repository and name that file in `PROSPECTR_ENV_FILE`, or export the same names from a secret manager.

### Deploying

```sh
export PROSPECTR_ENV_FILE=/etc/prospectr/prod.env
export MIGRATION_DATABASE_URL=... APP_DB_PASSWORD=...     # owner credentials, for this shell only

BACKEND_IMAGE="$(COSIGN_REPO=<owner>/<repo> ops/verify-image.sh ghcr.io/<owner>/prospectr-backend:v1.4.0 | tail -1)" \
ADMIN_IMAGE="$(COSIGN_REPO=<owner>/<repo> ops/verify-image.sh ghcr.io/<owner>/prospectr-admin:v1.4.0 | tail -1)" \
SITE_IMAGE="$(COSIGN_REPO=<owner>/<repo> ops/verify-image.sh ghcr.io/<owner>/prospectr-site:v1.4.0 | tail -1)" \
ops/deploy/switch.sh
```

What `switch.sh` does, in order:

| Step | Action | If it fails |
|---|---|---|
| 1 | Reads the live colour and picks the other one. The first deploy goes to blue. | |
| 2 | Removes what remains of the idle colour, which held the release before last. | |
| 3 | Runs `alembic upgrade head` with the new backend image. | Stops. Traffic untouched. |
| 4 | Starts the idle colour's API, site and admin, and waits for all three to pass three probes in a row. | Stops the new containers. Traffic untouched. |
| 5 | Starts the idle colour's worker and checks it stays up for ten seconds without a restart. | Stops the new containers. Traffic untouched. |
| 6 | Rewrites `state/active.caddy` and runs `caddy reload`, then confirms the new upstream from Caddy's own running configuration. | Caddy keeps its old configuration. Traffic untouched. |
| 7 | Sends SIGTERM to the old worker and waits for it. The old API, site and admin stay up. | |

The switch in step 6 is atomic.
The API, site and admin upstreams live in one file, Caddy validates the whole new configuration before adopting it, and requests already in flight finish on the old one.

**Readiness.**
The API probe asks `/api/ready`, which means the database is reachable and migrations are at head.
Only when an image answers 404, because it predates that route, does `/api/health` stand in.
A 503 from `/api/ready` means "not yet" and the script keeps waiting, up to `DEPLOY_TIMEOUT` (180 seconds).

**Workers.**
A worker finishes the job in hand when it receives SIGTERM, removes its heartbeat row and exits 0.
`stop_grace_period` is 270 seconds, longer than the 240 second job timeout, so Docker never kills a job mid-flight.
For a few seconds during a switch both colours' workers take jobs.
That is safe: they claim rows with `FOR UPDATE SKIP LOCKED`, and the schema serves both versions.

**State** lives in `ops/deploy/state/` on the deploy host (or `PROSPECTR_STATE_DIR`): the live colour, the images each colour runs, the upstream file, and `history.log`.

### Rolling back

```sh
ops/deploy/rollback.sh
```

The previous colour is still running, so a rollback is a readiness check, a worker start, one Caddy reload and a worker stop.
No image is pulled and no migration runs.
Running it a second time rolls forward again.

Two limits to know before you need them:

- **The schema is not rolled back.**
  That is safe only because of the rule below.
- **A rollback target exists for one release.**
  The next `switch.sh` reuses the idle colour, and that holds even when the switch fails: a failed deploy consumes the rollback colour while leaving live traffic alone.

### The migration rule: expand, then contract

During a deploy, and for as long as rollback must stay possible, two versions of the code run against one schema.
So a migration may only make changes the previous release can live with.

| Release | Allowed | Example: renaming `phone` to `phone_e164` |
|---|---|---|
| N (expand) | Add tables, add nullable columns or columns with a default, add indexes with `CONCURRENTLY`, add new policies and grants. | Add `phone_e164`. Write both columns. Read the old one. |
| N+1 (migrate) | Backfill. Switch reads to the new shape. | Backfill `phone_e164`. Read it. Still write both. |
| N+2 (contract) | Drop or rename what nothing reads any more, add `NOT NULL`. | Drop `phone`. |

Never in a single release: drop or rename a column or table, tighten a constraint the old code violates, or change a column's type in place.
A contract migration ends the rollback window for the release before it, so ship it alone and only after its predecessor has proved itself.
New tenant tables still need their policy and grants in the same migration that creates them.

### Evidence: the rehearsal

```sh
make deploy-rehearsal
```

It ran the real `switch.sh` and `rollback.sh` in a separate compose project, `prospectr-rehearsal`, against a throwaway Postgres with its data in memory.
The front door listened on `127.0.0.1:18080` (site) and `127.0.0.1:18081` (admin).
Four loops sent requests without pause to four URLs: the site, the admin app, and `/api/health` through each.
Every response was recorded with the colour that answered it.

Final run, 5 December 2026, times in UTC, on images built from the code as it stood at 03:45 UTC:

| Time | Event |
|---|---|
| 03:47:18 | First deploy to blue. Migrations ran; schema at `0002 (head)`. |
| 03:47:25 | Blue ready: API through `/api/ready`, site `/`, admin `/healthz`, three consecutive passes. |
| 03:47:35 | `worker-blue` up and stable for 10 seconds. |
| 03:47:41 | Traffic on blue. Request loops started. |
| 03:47:44 | Switch to green began, under load. |
| 03:47:54 | Green ready through `/api/ready`. |
| 03:48:04 | `worker-green` stable. Caddy reloaded. Traffic on green. |
| 03:48:05 | `worker-blue` stopped on SIGTERM with exit code 0. Switch took 21 seconds end to end. |
| 03:48:08 | Rollback began, under load. |
| 03:48:22 | Traffic back on blue. |
| 03:48:23 | `worker-green` stopped with exit code 0. Rollback took 15 seconds, 10 of them the worker check. |
| 03:48:26 | A deliberately broken release attempted (wrong admin image, 20 second timeout). |
| 03:48:53 | Refused: `green never became ready, nothing was switched (live colour is still blue)`. |

| Measure | Value |
|---|---|
| Requests sent | 39,168 |
| Answered 200 | 39,168 |
| **Failed** | **0** |
| Answered by blue | 29,406 |
| Answered by green | 9,762 |
| Colour sequence seen by one loop | blue, green, blue, and blue throughout the refused release |
| Live workers at the end | exactly 1, heartbeat 2 seconds old |

Everything the rehearsal started was removed: containers, network, volumes and state.

Three more things the rehearsals established:

- **The readiness gate waits.**
  Before `/api/ready` existed in the code, a run used a stand-in route that answered 503 for its first eight seconds.
  The gate held for twelve to fourteen seconds, against five without it, and reported `api via /api/ready`.
- **The fallback works.**
  Earlier runs, on images without the route, reported `api via /api/health`.
- **The worker gate was added because a rehearsal needed it.**
  One run used an image built while another engineer was mid-change: the worker crashed on start with `ImportError: cannot import name 'services' from 'app.modules.ads'`, the API was healthy, and the first version of `switch.sh` moved traffic anyway and left no working worker.
  Step 5 now exists for that case, and the same image is refused: `worker-blue did not start and stay up, nothing was switched`.
  The module landed minutes later and the rebuilt image passed.

## 4. Backup and disaster recovery (FR-PLT-005)

### Objectives

| Objective | Value | Basis |
|---|---|---|
| Recovery point objective (RPO) | **1 hour** | Stated. Backups run hourly, so at most one hour of data is at risk. |
| Recovery time objective (RTO) | **1 hour**, from the decision to restore to a verified database | Stated. Most of it is provisioning a server and fetching the set. |
| Measured restore and verify time | **0.87 to 1.20 seconds**, six drills | Measured today on the development database: 10 MB, 35 tables, 265 rows, 4 evidence files. |

Read the measured number for what it is.
It proves the procedure works end to end and shows the fixed overhead is about a second.
It says little about a production-sized database, where `pg_restore` time grows with the data.
Re-measure at every quarterly drill and revise the RTO when the number stops being comfortable.

An RPO below one hour needs continuous WAL archiving and point-in-time recovery.
That is not built.

### What a backup is

```sh
make backup            # development defaults
```

Elsewhere, set the standard libpq variables and the two directories:

```sh
PGHOST=... PGPORT=5432 PGUSER=prospectr_backup PGPASSFILE=/etc/prospectr/backup.pgpass PGDATABASE=prospectr \
BACKUP_DIR=/var/backups/prospectr EVIDENCE_DIR=/srv/prospectr/evidence \
BACKUP_AGE_RECIPIENT=age1... \
ops/backup/backup.sh
```

One directory per backup, named `prospectr-<UTC timestamp>`:

| File | Contents |
|---|---|
| `db.dump` | `pg_dump` custom format. |
| `evidence.tar.gz` | The evidence directory. |
| `table-counts.tsv` | Rows per table. |
| `audit-heads.tsv` | Per tenant: audit log entries and the head hash of the chain. |
| `MANIFEST` | Timestamp, schema version, server version, counts of policies, forced-RLS tables and grants. |
| `SHA256SUMS` | Checksums of all of the above. |

How it behaves:

- **One snapshot.**
  A session exports a repeatable-read snapshot, `pg_dump` attaches to it, and the row counts and audit heads are read inside it.
  So a restore can demand exact equality, even from a busy database.
- **The role must see every row.**
  Tenant tables force row-level security, so for a role subject to it `pg_dump` fails and the row counts come back short.
  The script checks for superuser or `BYPASSRLS` and refuses to continue otherwise.
- **Encryption** is on when `BACKUP_AGE_RECIPIENT` or `BACKUP_GPG_RECIPIENT` is set.
  The dump and the archive are encrypted as they are written; plaintext never lands on disk.
- **Retention.**
  Sets older than `BACKUP_RETENTION_DAYS` (default 14) are pruned, but the newest `BACKUP_RETENTION_MIN` (default 3) always stay.
  Age is read from the directory name, not the file system.
- **Atomic.**
  A set is written under `.incomplete-<timestamp>` and renamed when whole, so a crashed run never leaves something that looks like a backup.
- It only reads the database.

Not in a backup, and needed for a full recovery: `DATA_ENCRYPTION_KEY`.
Without it the restored TOTP secrets are unreadable and everyone using an authenticator app must enrol again.
Keep it in the secret manager, with its own backup.

### Scheduling

Units for systemd are in `ops/backup/systemd/`:

```sh
sudo cp ops/backup/systemd/prospectr-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now prospectr-backup.timer
```

The timer fires hourly with `Persistent=true`, so a backup missed during downtime runs when the machine returns.
Settings come from `/etc/prospectr/backup.env`, root-owned and mode 0600.

The cron equivalent:

```
7 * * * *  prospectr-backup  set -a; . /etc/prospectr/backup.env; set +a; /opt/prospectr/ops/backup/backup.sh >>/var/log/prospectr-backup.log 2>&1
```

Copy each set off the machine.
A backup that shares a disk with the database protects against a bad deploy, not against losing the server.
The service unit has a commented `rclone` line as a starting point.

### Restoring

```sh
PGHOST=... PGUSER=... PGPASSWORD=... PGDATABASE=postgres \
ops/backup/restore.sh /var/backups/prospectr/prospectr-20261205T033832Z prospectr
```

`PGDATABASE` names a maintenance database to connect through.
The second argument is the database to create.

- It **never** drops or overwrites: if the target exists, it refuses.
- The roles `prospectr_app` and `prospectr_public` must exist first, because the dump's grants and policies name them.
  On a brand-new server set `RESTORE_CREATE_ROLES=1` and `APP_DB_PASSWORD`, and the script creates both exactly as the first migration does.
- `RESTORE_EVIDENCE_DIR` says where to unpack the evidence; without it the archive is unpacked to a temporary directory, verified and removed.
- `BACKUP_AGE_IDENTITY` names the age identity file for an age-encrypted set.

Then it verifies, and any failed check exits 1 with the database left in place for inspection:

| Check | Passes when |
|---|---|
| Checksums | every file matches `SHA256SUMS` |
| Migration version | equals the one recorded at backup time |
| Row counts | every table holds exactly the recorded number of rows |
| Audit log chain | every row's hash, recomputed with `audit_log_row_hash`, matches, and every row links to the one before it |
| Audit log heads | each tenant's entry count and head hash equal the recorded ones |
| Protections | the three append-only triggers, forced RLS, the policies and the application roles' grants are all present |
| Evidence | every evidence row has its file, and the file's SHA-256 equals the value in the database |

The chain check is the query behind `GET /audit-log/verify` in `app/modules/audit_log/services.py`, with `PARTITION BY tenant_id` added so one pass covers every tenant.

Full recovery onto a new server, in order:

1. Provision Postgres 16 and fetch the newest backup set and the decryption key.
2. Run `restore.sh` into a database named `prospectr`, with `RESTORE_CREATE_ROLES=1` and `RESTORE_EVIDENCE_DIR` pointing at the new evidence directory.
3. Give uid 10001 ownership of the evidence directory.
4. Put `DATA_ENCRYPTION_KEY` and the rest of the settings in place.
5. Deploy with `ops/deploy/switch.sh`.
   Its migration step is a no-op when the schema is already at head.
6. Check `GET /audit-log/verify` in the admin app, and sign in.

### Evidence: the drill

```sh
make restore-drill
```

It backs up the live development database (read only), restores into `prospectr_drill_<timestamp>`, verifies, times it and drops the scratch database.
It will not drop a database without that prefix.

Final drill, 5 December 2026:

```
  ok    migration version                              0002
  ok    row counts, all 35 tables                      265 rows
        tenants 1, users 1, lead_audits 14, evidence 26, inbound_inquiries 3,
        consent_log 15, suppressions 9, jobs 14, audit_log 121
  ok    audit log chain, broken links                  0
  ok    audit log head hash per tenant                 1 tenant(s) match
  ok    audit log append-only triggers                 3
  ok    tables with forced row-level security          29
  ok    row-level security policies                    29
  ok    grants to the application roles                137
  ok    evidence files in the archive                  4
  ok    evidence rows whose file matches its SHA-256   4
```

| Timing | Value |
|---|---|
| Backup (dump 0.09 s, evidence archive 0.04 s) | 0.13 to 0.23 s |
| Restore | 0.61 to 0.75 s |
| Verify | 0.25 to 0.37 s |
| **Restore and verify together** | **0.87, 0.88, 0.95, 0.96, 1.13 and 1.20 s** over six drills |
| Whole drill | 1.1 to 1.4 s |
| Backup set size | 360 kB |

The scratch database was dropped each time.
Afterwards the server held only `postgres`, `prospectr`, `prospectr_test` and the templates.

The failure paths were exercised too:

| Case | Result |
|---|---|
| gpg-encrypted set (throwaway key), full drill | Passed. The set held `db.dump.gpg` and `evidence.tar.gz.gpg`. |
| Restore onto a brand-new Postgres with no application roles | Refused: `role(s) missing on this server: prospectr_public, prospectr_app`. |
| The same, with `RESTORE_CREATE_ROLES=1` | Passed every check. `prospectr_app` was created with login and without `BYPASSRLS`. Evidence unpacked to the named directory. |
| Restore over the existing `prospectr` database | Refused: `already exists. Restores only ever go into a new database.` |
| One byte flipped in the dump | Refused at the checksum step: `the backup set fails its checksums: do not use it`. |
| One audit row altered in a copy, then backed up and restored | Backup warned of 1 broken link. Restore failed: `audit log chain, broken links  expected 0, got 1`. |
| Retention, 14 days, keep 3 | Sets from 1 and 10 November pruned; 20 November kept as one of the newest three. |

The tampering case ran entirely inside a throwaway Postgres container, never against the development database.

### Quarterly drill checklist

Run it in the first week of each quarter and file the result with the date.

- [ ] Confirm the timer ran: `systemctl list-timers prospectr-backup.timer`, and the newest set is under one hour old.
- [ ] Confirm the newest set also exists off the machine.
- [ ] Fetch a set **from the off-site copy**, not from the local disk.
- [ ] Restore it onto a server that is not production, with the real decryption key, taken from where it is really kept.
- [ ] Every verification line reads `ok`.
- [ ] Record the restore and verify time, and the size of the database, next to last quarter's.
- [ ] Start the stack against the restored database and sign in with a passkey and with an authenticator code.
      The second proves `DATA_ENCRYPTION_KEY` was recoverable.
- [ ] Open an audit and confirm its screenshots load from the restored evidence.
- [ ] Run `GET /audit-log/verify` in the admin app: intact.
- [ ] Run `make deploy-rehearsal` on the current release: zero failed requests.
- [ ] Compare the measured time with the RTO.
      Revise the RTO, or the method, if the margin is gone.
- [ ] Drop the drill database and delete the fetched set.
- [ ] Write down anything that surprised you, and fix the runbook the same day.

## What was not exercised

Nothing in this list has been run.
Treat each as unverified until it has.

| Item | Why not | What would verify it |
|---|---|---|
| `.github/workflows/ci.yml` and `release.yml` executing | The project is deliberately not a git repository and has no remote. | The first push. Both files pass `actionlint` and `yamllint`, which check syntax and expressions, not behaviour. |
| The composite action `.github/actions/start-stack` | Same. | The first run of `admin-e2e`. |
| `npm run test:e2e` and `npm run lhci` in the site | The scripts were not in `apps/prospectr-site/package.json` when this was written. | Those two scripts landing. Until then the `site-e2e` job fails. |
| Keyless signing: GitHub OIDC, Fulcio, Rekor | Needs GitHub Actions. | The first tagged release. Its verify steps fail the job if signing did not work. |
| Pushing to GHCR, `actions/attest-build-provenance`, `gh attestation verify` | No registry or GitHub API reachable. | The first tagged release. |
| `ops/verify-image.sh` in keyless mode | Nothing signed that way exists yet. | The release workflow runs it. Key mode was exercised. |
| Dependabot | Needs the repository on GitHub. | Its first pull request. `dependabot.yml` is valid YAML; GitHub has not parsed it. |
| Backup encryption with `age` | `age` is not installed here, and installing system packages was out of scope. | A drill with `BACKUP_AGE_RECIPIENT` and `BACKUP_AGE_IDENTITY`. The gpg path uses the same pipeline and passed. |
| The systemd timer and the cron line | Nothing was installed into the system. | Installing them on the deploy host and watching one run. |
| Off-site copy of backups | No destination exists. | Choosing one and enabling the `rclone` line. |
| Caddy obtaining certificates, HTTPS, HTTP/3 | The rehearsal used plain HTTP on loopback. | The first deploy with real host names. |
| A deploy on real hardware, pulling by digest from a registry | Local images only. | The first production deploy. |
| A worker stopping gracefully **mid-job** | Workers were idle when stopped; both exited 0. | Stopping a worker during an audit and confirming the audit completes. |
| Restore time at production size | The development database is 10 MB. | The quarterly drill. |
| A migration that genuinely differs between colours | Both colours ran the same images. | The first release that carries an expand migration. |
| The admin Content-Security-Policy on signed-in screens | Only the sign-in screen and unauthenticated routes were loaded. | Running the admin Playwright suite against the production image. |
