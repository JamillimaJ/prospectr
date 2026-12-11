# Architecture

This describes the system as built in Phase 1.
`PLAN.md` holds the longer-range design; `DECISIONS.md` records where Phase 1 departs from it.

## Shape

```
 browser                                   browser
    |                                         |
 admin app (Solid SPA, :5174)        Company X project (SSR, :5175)
    |  same-origin /api proxy                 |  public API allowlist
    +--------------------+--------------------+
                         |
                 FastAPI API (:8010)
                         |
            Postgres 16 (:5544)  <----  worker process(es)
            data, queue, audit log        |
                                          +--> the open web (SSRF guarded)
                                          +--> var/evidence (screenshots)
```

The staff app and Company X are separate projects and independent deployments.
Company X consumes only the public API contract; it has no database access or staff credentials.
One API process retains inquiry, consent, suppression and audit execution.
`WEBSITE_SEPARATION.md` records the extraction and current deployment boundary.
Workers are separate processes that share the database and nothing else.
There is no cache, no broker and no second datastore: Postgres holds the data, the job queue, rate-limit counters and the audit log.

## Tenancy and database roles

Every business table carries `tenant_id`, and row-level security is forced on each one.

| Role | Used by | Can do |
|---|---|---|
| `prospectr_owner` | Migrations only | Owns the schema. |
| `prospectr_app` | API and workers | Reads and writes through RLS. `NOBYPASSRLS`. |
| `prospectr_public` | Assumed per request for public endpoints | Insert only, on `inbound_inquiries`, `consent_log`, `site_events`. |

Each transaction sets two local settings that the policies read:

| Setting | Values | Meaning |
|---|---|---|
| `app.tenant_id` | a UUID or empty | Which tenant's rows are visible. |
| `app.context` | empty, `auth`, `worker`, `system` | A named exception: `auth` may look a user up by email before a tenant is known, `worker` may claim jobs across tenants, `system` is the bootstrap command. |

A session opened without them sees nothing.
That is the point: a forgotten `WHERE tenant_id = ...` cannot leak another tenant's data, because the database refuses first.

## Sign-in

Nobody registers.
A Super Admin issues an invite; the first one comes from `make bootstrap-admin`.

| Piece | How it works |
|---|---|
| Passkeys | WebAuthn, usernameless, user verification required. The primary method. |
| Authenticator app | TOTP as the fallback. The secret is stored encrypted with a Fernet key from the environment. |
| Recovery codes | Eight, shown once, stored hashed, each usable once. |
| Session | An opaque random token in an HttpOnly cookie; only its hash is stored. Idle limit 30 minutes, absolute limit 12 hours. |
| CSRF | A second, readable cookie whose value must come back in `X-CSRF-Token` on every write. |
| Step-up | Sensitive routes need a sign-in or re-confirmation within 10 minutes, or answer `STEP_UP_REQUIRED`. |
| Rate limits | Fixed windows counted in Postgres, so every API process shares one count. |

Changing someone's role or disabling them ends all of their sessions in the same transaction.

## Roles

`super_admin`, `scraper_operator`, `sdr`, `delivery`.
The permission map lives in `shared/permissions.py`, and `docs/API.md` has the full table.
The API enforces permissions; the admin app only hides what a role cannot use.

## Audit log

Append-only, per tenant, hash-chained.

1. Writing an entry takes an advisory lock for the tenant, so sequence numbers have no gaps or races.
2. Each row stores `prev_hash` and its own `hash`, computed in the database from the row's content and the previous hash.
3. Triggers reject `UPDATE`, `DELETE` and `TRUNCATE` for every role, the owner included.
4. `GET /audit-log/verify` walks the chain and reports the first broken link.

The entry is written inside the same transaction as the change it describes, so neither can exist without the other.

## Job queue and workers

Jobs are rows.
A worker claims one with `SELECT ... FOR UPDATE SKIP LOCKED`, so two workers never take the same job and no broker is needed.

| Behaviour | Detail |
|---|---|
| Heartbeat | Each worker updates its row every few seconds; the monitor shows it online or offline. |
| Failure | A failed job goes back to the queue with a growing delay until `max_attempts`, then stays failed for a person to retry. |
| Crash | A job held for five minutes by a worker that stopped beating is requeued. |
| Enqueue | A job is inserted in the same transaction as the record that needs it, so there is never an audit with no job, or a job with no audit. |

## The audit engine

The engine turns a URL into facts, findings and a score, with no model in the loop.

| Step | What it gathers |
|---|---|
| `reachability` | Redirect chain, status, time to first byte. |
| `security` | TLS validity, protocol, expiry. |
| `content` | Title, meta tags, structured data, contact and booking signals, stack fingerprints, `robots.txt`, `sitemap.xml`. A deep audit also checks up to nine linked key pages. |
| `screenshots` | Real renders at 1440x900 and 390x844 in headless Chromium, plus largest paint, layout shift, sideways scroll, tap-target sizes, broken images and script errors. |

Each finding names a rule ID, a severity and a category.
The score is `100 - (25 per critical + 15 per high + 8 per medium + 3 per low)`, never below zero.
Every result stores the rule version, so a score can always be explained and reproduced.

Screenshots are stored by the SHA-256 of their bytes under `var/evidence`.
The hash is kept in the database, which makes later tampering detectable.

### Fetching strangers' URLs safely

A URL typed by a visitor is hostile input.

- Only `http` and `https`, only default ports, no credentials in the URL.
- The host is resolved and every address must be public: no loopback, private, link-local or metadata ranges.
- The check runs again at connect time, inside a custom network backend, so a DNS answer that changes between check and use is caught.
- Each redirect hop is validated the same way.
- The browser blocks every request to a non-public address through a route guard.
- Response bodies and redirect counts are capped.

One residual risk is recorded in `PHASE_1_STATUS.md`: Chromium does its own DNS resolution, so a rebinding attack timed between the guard and the browser's connect is not fully closed.

## Public endpoints

The public site may create inquiries, start a free check, read that check by its unguessable token, unlock it with an email, record consent, record events and unsubscribe.
Each endpoint is rate limited, forms carry a honeypot, and disposable email domains are refused.
Before unlocking, a free check returns only the first two findings, while always reporting the true total.

## Front ends

The staff app imports `packages/prospectr-ui/theme.css`.
Company X owns a local copy of the original tokens at `src/theme.css`, so its build requires no Prospectr files.
The staff app uses its same-origin `/api` proxy with staff cookies.
Company X uses a separate same-origin public API route that strips credentials and streams only allowlisted requests.

The admin app keeps one API client.
It attaches the CSRF header, unwraps the response envelope, sends the person to sign-in when the session ends, and turns `STEP_UP_REQUIRED` into a confirmation prompt followed by one retry of the original request.
