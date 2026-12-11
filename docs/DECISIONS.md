code

# Decisions made in Phase 1

`PLAN.md` lists sixteen architecture decisions, A1 to A16.
This file records what Phase 1 actually did about each one that came up, and the new decisions that building it forced.
An entry marked **Changed** departs from the plan; the reason and the way back are given.

## Set by the owner

| Decision          | Choice                                                                                                                      |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Project name      | `prospectr`                                                                                                               |
| Version control   | Local only for now. No repository, commits or pushes until asked. When that changes, the GitHub identity is `JamillimaJ`. |
| Repository layout | Mirrors CleanOnes: `apps/<name>-backend`, `apps/<name>-admin`, `docs/`, `ops/`, `secrets/`, a root `Makefile`.  |
| Backend           | FastAPI.                                                                                                                    |
| Front end         | SolidJS.                                                                                                                    |
| Admin sign-in     | Passkeys first, authenticator app as the fallback.                                                                          |
| Lead source       | Our own Playwright scraping, in a later phase.                                                                              |
| Phase 1 scope     | Modules 1, 2, 3, 4, 5, 6, 7, 9 and 10, admin role first.                                                                    |

## Against the plan

| Plan                                   | Status             | What was done and why                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1 Modular monolith, separate workers  | Kept               | One API, `python -m app.worker` as its own process.                                                                                                                                                                                                                                                                                                                                 |
| A2 Python everywhere on the back end   | Kept               | Python 3.13, FastAPI, SQLAlchemy 2 async.                                                                                                                                                                                                                                                                                                                                             |
| A3 Next.js, two apps                   | **Changed**  | SolidJS at the owner's request. Still two apps: a Solid SPA for admin, SolidStart with server rendering for the public site, so admin code never ships to visitors.                                                                                                                                                                                                                   |
| A4 OpenAPI as the contract             | Partly             | FastAPI serves OpenAPI at `/api/docs` in development. The TypeScript types are written by hand in Phase 1; generating them from the schema is the next step once the API stops moving weekly.                                                                                                                                                                                       |
| A5 Postgres with RLS and `tenant_id` | Kept               | Forced RLS on every tenant table from the first migration.                                                                                                                                                                                                                                                                                                                            |
| A8 Postgres queue                      | Kept               | `FOR UPDATE SKIP LOCKED`, jobs enqueued in the same transaction as their cause.                                                                                                                                                                                                                                                                                                     |
| A10 Dedicated identity provider        | **Changed**  | Sign-in is built in: `py_webauthn` for passkeys, `pyotp` for codes, server-side sessions. The owner chose passkeys plus TOTP, and one invite-only team does not need SAML or SCIM yet. The auth module sits behind `current_user` and `recent_auth`, so an identity provider can replace it without touching the other modules. Revisit when client single sign-on is needed. |
| A11 Cloud KMS                          | **Deferred** | Field encryption uses one Fernet key from the environment. Enough for TOTP secrets on a single host. Move to envelope encryption with a KMS before mailbox credentials are stored.                                                                                                                                                                                                    |
| A12 Object storage for evidence        | **Deferred** | Evidence is content-addressed by SHA-256 on local disk, behind a small store interface. Swapping in S3-compatible storage changes one module.                                                                                                                                                                                                                                         |
| A13 Rule packs as versioned YAML       | **Changed**  | Rules are Python functions with stable IDs and one version string. Twenty-five rules do not justify a rule language, and Python rules are unit-testable today. Move to data files when non-engineers need to edit rules.                                                                                                                                                              |
| A14 Deterministic facts, advisory AI   | Kept               | No model is involved anywhere in Phase 1.                                                                                                                                                                                                                                                                                                                                             |
| A15 Self-hosted CMS                    | **Deferred** | Site content is typed TypeScript files in the site app. A CMS earns its place when someone other than a developer edits pages.                                                                                                                                                                                                                                                        |
| A16 Terraform, previews, blue/green    | **Deferred** | Phase 1 runs locally. Nothing is deployed, so no infrastructure code exists yet.                                                                                                                                                                                                                                                                                                      |

## New in Phase 1

### D1. Solid 1.9, not 2.x

The `latest` tag on npm is Solid 2.0.4, but SolidStart and `vite-plugin-solid` still declare Solid 1.x as their peer.
Both apps pin `solid-js@^1.9`.
Upgrade once those two packages support 2.x.

### D2. Three database roles

The API never connects as the schema owner.
Public endpoints drop further, to a role that can only insert into three tables.
A bug in a public handler therefore cannot read a single row.

### D3. The audit log defends itself in the database

Immutability is enforced by triggers, not by application code.
An attacker with the application's credentials, or a careless migration, still cannot rewrite history without leaving a broken chain.

### D4. Server-side sessions, not JWTs

A session can be revoked the instant a role changes or an account is disabled.
A signed token would stay valid until it expired.

### D5. Rate limits live in Postgres

Fixed windows in one table.
It is slower than Redis and plenty fast for sign-in and public forms, and it removes a whole service from the stack.

### D6. Invite links are shown to the inviter

Outbound email is module 9 territory and is not connected.
Until it is, the admin app shows the single-use link once, and the inviter passes it on.

### D7. The first admin's email is held to the invite rule

`bootstrap-admin` validates the address the same way the invite API does.
An earlier version accepted `name@something.local`, which the rest of the system then refused to recognise in forms.

### D8. Code sign-in does not validate the email's format

The field only looks an account up.
Rejecting odd-looking addresses there locked out valid accounts and gave strangers a hint about which addresses could exist, so every unknown address now gets the same answer as a wrong code.

### D9. Polling, not streaming, for progress

Audit progress and the worker monitor poll once a second and every five seconds.
An audit lasts 5 to 15 seconds, so server-sent events would add moving parts for no visible gain.

### D10. End-to-end tests run against the real stack

The browser suite uses the real API, database and worker, with a virtual passkey device in Chromium.
It creates its own Super Admin through the bootstrap command and removes its accounts afterwards.
It runs against the development database; a dedicated database for it is worth adding when continuous integration exists.

## D11. Company X owns a separate website project (10 December 2026)

The public website has been extracted to a standalone `company-x` sibling project.
It owns a local theme, package/lockfile, tests, CI, image and deployment.
Prospectr retains staff identity, the API, workers and durable operational records.
The company server forwards an explicit public request contract and strips staff credentials.
Public display names and outbound company email use Company X; the internal relying-party name remains Prospectr.
`SITE_ORIGIN` refers to the company website and `PUBLIC_COMPANY_NAME` controls the backend company name.
The site is no longer in Prospectr's make targets, CI/release matrix or blue/green container set.
The original requirements remain in scope under their existing IDs.
Detailed migration and verification limits are in `WEBSITE_SEPARATION.md`.
