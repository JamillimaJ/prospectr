# Development

`README.md` covers the first run.
This file covers the day after.

## What runs where

| Process | Command | Address | Notes |
|---|---|---|---|
| Postgres 16 | `make db-up` | `127.0.0.1:5544` | Docker volume `pg-data`. |
| API | `make api` | `127.0.0.1:8010` | Reloads on change. Reference at `/api/docs`. |
| Worker | `make worker` | none | Start more than one to run audits in parallel. |
| Admin app | `make admin` | `http://localhost:5174` | Port is strict: passkeys are bound to this origin. |
| Company X website | `npm run dev` in its independent project | `http://localhost:5175` | Separate source and deployment. |

The staff app proxies `/api` to the API.
Company X forwards only its allowlisted public API contract through its own server.

## Configuration

`apps/prospectr-backend/.env.example` documents every backend setting.
Copy it to `.env`; `make setup` does that for you.
The one value you must supply is `DATA_ENCRYPTION_KEY`, from `make secret-key`.
Losing that key makes stored TOTP secrets unreadable, so anyone using an authenticator app would have to enrol again.

The admin app needs no `.env` in development; `PROSPECTR_API` changes its proxy target.
Company X owns its own configuration and `.env.example`.
See `WEBSITE_SEPARATION.md` for `SITE_ORIGIN`, the company name and public gateway settings.

## Database

Migrations are hand-written SQL in `apps/prospectr-backend/migrations/versions`, run by Alembic as the owner role.
They are written by hand because the things that matter most here, row-level security policies, grants and triggers, are things autogeneration does not see.

A new tenant table needs all of this in its migration:

1. `tenant_id uuid NOT NULL REFERENCES tenants(id)`.
2. `ENABLE` and `FORCE ROW LEVEL SECURITY`.
3. A policy comparing `tenant_id` with `app_tenant()`.
4. `GRANT`s to `prospectr_app`, and nothing to `prospectr_public` unless a public form inserts into it.

Then add the ORM model in `src/app/db/models.py`.

## Adding a backend module

1. Create `src/app/modules/<name>/routes.py` with an `APIRouter`.
2. Guard each route with `Depends(require("<permission>"))`, and add `Depends(recent_auth)` if it changes access or security.
3. Add any new permission to `shared/permissions.py` and to the table in `docs/API.md`.
4. Return `ok(data, request)`; raise `AppError(status, "CODE", "A sentence a person can act on")`.
5. Call `audit.record(...)` for anything worth knowing about later.
6. Register the router in `src/app/routes/__init__.py`.
7. Write the tests next to the others in `tests/`.

## Adding an admin screen

1. Add the page under `apps/prospectr-admin/src/pages` and a lazy route in `src/index.tsx`.
2. Add a nav entry with its permission in `src/components/Shell.tsx`.
3. Call the API through `api` from `src/lib/api.ts`; never use `fetch` directly.
4. Build from the pieces in `src/components/ui.tsx`.
   Every list needs a loading, empty and error state.
5. Add the screen to the list in `e2e/admin.spec.ts`, which checks it at desktop and phone width for sideways scroll.

## Tests

| Suite | Command | What it proves |
|---|---|---|
| Backend | `make test-backend` | 48 tests against a throwaway `prospectr_test` database: sign-in, roles, RLS isolation, the audit chain, SSRF guards, the public endpoints. |
| Browser | `make test-e2e` | 10 tests that drive the admin app in Chromium against the real API, database and worker. |

The browser suite needs `make db-up`, `make api` and `make worker` running.
It starts the admin app itself if it is not already up.
It bootstraps its own Super Admin, signs in with a virtual passkey device, runs a real audit of `example.com`, and deletes the accounts it made.
Screenshots land in `apps/prospectr-admin/var/e2e-shots`: look at them, since a test can pass while a screen looks wrong.

Two things the suite does to the development database, on purpose:

- It clears the sign-in rate-limit counter for `127.0.0.1` before it starts, because repeated runs from one machine would otherwise lock themselves out.
- It leaves behind the audits it ran and one suppression entry per run, since suppressions cannot be deleted.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| A passkey prompt fails at once | The page is on `127.0.0.1` or the wrong port. Use `http://localhost:5174`. |
| `503 NOT_BOOTSTRAPPED` | No tenant exists. Run `make bootstrap-admin`. |
| "Too many attempts" while signing in | 30 attempts per address per 15 minutes. Wait, or in development delete the `login-ip:` row from `rate_limits`. |
| An audit stays queued | No worker is running. `make worker`, then watch the Worker monitor page. |
| An audit finishes with no screenshots | The audit browser is missing. `cd apps/prospectr-backend && uv run playwright install chromium`. |
| Every API request returns 500 after a dependency update | `opentelemetry-api` 1.46 breaks FastAPI's built-in telemetry. It is pinned below 1.46 in `pyproject.toml`; keep the pin until FastAPI catches up. |
| The bootstrap command refuses an email | It must be a real mailbox domain. Reserved names such as `.local` and `.test` are refused, as they are everywhere else in the system. |
