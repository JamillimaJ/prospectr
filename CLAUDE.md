# Working in this repository

Read `README.md` for the layout and `docs/DEVELOPMENT.md` for how things run.
The rules below are the ones that are easy to break without noticing.

## Hard rules

- GitHub identity for this project is `JamillimaJ` only.
  The machine defaults point at another account, so never rely on the default `git` user or the active `gh` login, and never push to `jamil-betopia` or `jamil-brain`.
- No git operations at all until the owner asks for them.
  The project is deliberately local for now.
- Never read, print or copy anything under `secrets/` or any `.env` file other than `.env.example`.
- Never write the em dash character.
  Use a plain hyphen.
- In Markdown, put each sentence on its own line.

## Invariants the code depends on

- Every tenant table has `tenant_id` and forced row-level security.
  The API connects as `prospectr_app`, which cannot bypass it.
  A new table needs its policy and grants in the same migration that creates it.
- Open a database session through `get_db` or `transaction()`.
  They set `app.tenant_id` and `app.context` for the transaction; a raw session sees no rows.
- The audit log is append-only and hash-chained.
  Record security-relevant actions with `audit.record(...)` inside the same transaction as the change.
  Never try to update or delete a log row: a trigger refuses, even for the owner role.
- Audits are deterministic.
  A finding comes from a rule with an ID and a severity, and the score is arithmetic over those findings.
  Rules live in YAML packs under `modules/audits/engine/rulepacks/`; changing a rule or a weight means bumping that pack's `version`.
- Anything that fetches a URL supplied by a person must go through `shared/ssrf.py`.
- Sensitive routes take the `recent_auth` dependency.
  The admin app answers `STEP_UP_REQUIRED` with a confirmation prompt and retries, so a new sensitive route needs no front-end work.
- Suppression entries are permanent.
  There is no delete route and there must never be one.

## Done means

- `make check` passes: ruff, mypy strict, `tsc`, backend tests.
- For anything a person sees, `make test-e2e` passes and the screenshots in `apps/prospectr-admin/var/e2e-shots` have been looked at.
- A bug fix starts from a failing test that reproduces it the way a user would hit it.
- A deferral or a trade-off is written into `docs/PHASE_1_STATUS.md` or `docs/DECISIONS.md`, not left in a comment.

## Conventions

- Backend modules live in `src/app/modules/<name>/` with `routes.py` and, when there is real logic, `services.py`.
- Responses use `ok(data, request)`; failures raise `AppError(status, CODE, message)`.
- Front ends call the API only through same-origin `/api`.
- Colours, type and radii come from `packages/prospectr-ui/theme.css`; do not hard-code a new palette in an app.
- Solid is pinned to 1.9: SolidStart and `vite-plugin-solid` do not support 2.x yet.
