# Prospectr

Prospectr finds small businesses with weak websites, audits them with fixed rules and stored evidence, and turns the result into sales conversations.
This project holds the internal API, workers and staff app.
The company website is now the independent Company X project at `../company-x`.

Phase 1 is built.
It covers the secure foundation, team and roles, the deterministic auditor, the worker queue, inbound inquiries, compliance records and the public integration.
`docs/PHASE_1_STATUS.md` lists exactly what works, what was deferred, and why.

## Layout

| Path | What it is |
|---|---|
| `apps/prospectr-backend` | FastAPI API and the background worker. Python 3.13, SQLAlchemy async, Postgres 16. |
| `apps/prospectr-admin` | The admin app. SolidJS single-page app on `http://localhost:5174`. |
| `../company-x` | Separate company website project; its own dependencies, theme, build and deployment. |
| `packages/prospectr-ui` | Design tokens for the internal admin app; Company X owns its local theme. |
| `docs/` | Requirements, plan, architecture, decisions, API reference, status. |
| `ops/` | Operational scripts, as they appear. |
| `secrets/` | Never committed. Local only. |

Company X runs separately with `npm run dev` from its own directory, on `http://localhost:5175`.
See `docs/WEBSITE_SEPARATION.md` for the public integration and deployment changes.

## First run

You need Docker, Python 3.13 with `uv`, and Node 22.

```sh
make setup            # dependencies, the audit browser, a starter .env
make secret-key       # paste the output into apps/prospectr-backend/.env as DATA_ENCRYPTION_KEY
make db-up migrate    # Postgres on 127.0.0.1:5544, then the schema
make bootstrap-admin EMAIL=you@yourcompany.com NAME="Your Name"
```

The last command prints a one-time link.
Keep it for a moment.

Then start three processes, each in its own terminal:

```sh
make api       # http://127.0.0.1:8010  (reference at /api/docs)
make worker    # runs audits
make admin     # http://localhost:5174
```

Open the link from `bootstrap-admin` in your browser.
You choose a passkey or an authenticator app, save your recovery codes, and land on the dashboard.

Use `localhost`, not `127.0.0.1`, for the admin app.
Passkeys are bound to the exact origin `http://localhost:5174`.

## Everyday commands

| Command | Does |
|---|---|
| `make check` | Lint, type checks and backend tests. Run it before calling a change done. |
| `make test-e2e` | Drives the admin app in a real browser against the running stack. |
| `make db-reset` | Wipes local data and rebuilds the schema. Asks before it acts. |
| `make help` | Lists everything. |

## Where to read next

- `docs/DEVELOPMENT.md` for how the pieces run and how to add a module.
- `docs/ARCHITECTURE.md` for tenancy, security and the audit engine.
- `docs/DECISIONS.md` for what was chosen and what was traded away.
- `docs/API.md` for every endpoint.
