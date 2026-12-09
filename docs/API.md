# Prospectr API

Base path: `/api/v1`.
Both front ends call it through a same-origin `/api` proxy to `http://127.0.0.1:8010`.
In development the interactive reference is at `http://127.0.0.1:8010/api/docs`.

## Conventions

Every success is wrapped:

```json
{ "data": <payload>, "meta": { "request_id": "…", "total": 12, "page": 1, "page_size": 25 } }
```

`total`, `page` and `page_size` appear only on paginated lists.
Every failure is wrapped:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Some fields are invalid",
             "details": [{ "field": "email", "message": "…" }] },
  "meta": { "request_id": "…" } }
```

| Status | `error.code` | Meaning |
|---|---|---|
| 400 | `CHALLENGE_EXPIRED`, `INVALID_CODE`, `PASSKEY_REJECTED` | Retry the step |
| 401 | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` | Not signed in, or the sign-in failed |
| 403 | `FORBIDDEN` | The role lacks the permission |
| 403 | `CSRF_FAILED` | Missing or wrong `X-CSRF-Token` |
| 403 | `STEP_UP_REQUIRED` | Re-confirm identity, then repeat the same request |
| 404 | `NOT_FOUND`, `INVITE_INVALID` | |
| 409 | various | The action conflicts with current state; show `message` |
| 422 | `VALIDATION_ERROR`, `INVALID_URL`, `CONSENT_REQUIRED` | Field errors in `details` |
| 429 | `RATE_LIMITED` | `details[0].retry_after_seconds` |
| 503 | `NOT_BOOTSTRAPPED` | No tenant yet: run `make bootstrap-admin` |

### Session and CSRF

Signing in sets two cookies: `prospectr_session` (HttpOnly) and `prospectr_csrf` (readable).
Send requests with credentials.
Every `POST`, `PATCH` and `DELETE` made while signed in must carry `X-CSRF-Token: <value of prospectr_csrf>`.
Sessions end after 30 idle minutes or 12 hours.
Any `401` on an authenticated route means: go to the sign-in page.

### Step-up

Sensitive routes (marked **step-up**) need a sign-in or re-confirmation within the last 10 minutes.
When one answers `403 STEP_UP_REQUIRED`, run a step-up, then repeat the original request unchanged.
`GET /auth/me` returns `session.step_up_fresh_until` so the UI can know in advance.

### Passkey JSON

`options` objects are standard WebAuthn JSON (`PublicKeyCredentialCreationOptionsJSON` / `RequestOptionsJSON`).
Pass them to `@simplewebauthn/browser` (`startRegistration({ optionsJSON })`, `startAuthentication({ optionsJSON })`) and send its return value back as `credential`.
The relying party is `localhost` and the only accepted origin is `http://localhost:5174`.

## Auth

| Method and path | Auth | Body | `data` |
|---|---|---|---|
| `GET /auth/invites/{token}` | none | | `{ email, role, full_name }` |
| `POST /auth/invites/{token}/passkey/options` | none | `{ full_name }` | `{ challenge_id, options }` |
| `POST /auth/invites/{token}/passkey/verify` | none | `{ challenge_id, credential, full_name, name? }` | `{ recovery_codes: string[8] }` and signs in |
| `POST /auth/invites/{token}/totp/setup` | none | | `{ secret, otpauth_uri }` |
| `POST /auth/invites/{token}/totp/verify` | none | `{ full_name, code }` | `{ recovery_codes: string[8] }` and signs in |
| `POST /auth/passkey/login/options` | none | | `{ challenge_id, options }` (usernameless) |
| `POST /auth/passkey/login/verify` | none | `{ challenge_id, credential }` | `{ signed_in: true }` |
| `POST /auth/totp/login` | none | `{ email, code }` | `{ signed_in: true }`; `code` is a 6-digit code or a recovery code |
| `POST /auth/logout` | session | | `{ signed_out: true }` |
| `GET /auth/me` | session | | profile, below |
| `POST /auth/step-up/passkey/options` | session | | `{ challenge_id, options }` |
| `POST /auth/step-up/passkey/verify` | session | `{ challenge_id, credential }` | `{ fresh: true }` |
| `POST /auth/step-up/totp` | session | `{ code }` | `{ fresh: true }` |
| `GET /auth/passkeys` | session | | `[{ id, name, created_at, last_used_at }]` |
| `POST /auth/passkeys/options` | **step-up** | | `{ challenge_id, options }` |
| `POST /auth/passkeys/verify` | **step-up** | `{ challenge_id, credential, name? }` | `{ id, name }` |
| `DELETE /auth/passkeys/{id}` | **step-up** | | `{ removed: true }`; `409 LAST_FACTOR` if it is the only factor |
| `POST /auth/totp/setup` | **step-up** | | `{ secret, otpauth_uri }`; `409 TOTP_ENABLED` |
| `POST /auth/totp/confirm` | session | `{ code }` | `{ enabled: true }` |
| `DELETE /auth/totp` | **step-up** | | `{ enabled: false }`; `409 LAST_FACTOR` without a passkey |
| `GET /auth/recovery-codes` | session | | `{ remaining }` |
| `POST /auth/recovery-codes` | **step-up** | | `{ recovery_codes: string[8] }`, replacing the old set |
| `GET /auth/sessions` | session | | `[{ id, method, ip, user_agent, created_at, last_seen_at, current }]` |
| `DELETE /auth/sessions/{id}` | session | | `{ revoked: true }` |

Recovery codes are shown once.
Nothing can show them again.

`GET /auth/me`:

```json
{ "id": "uuid", "email": "…", "full_name": "…",
  "role": "super_admin", "role_label": "Super Admin",
  "permissions": ["audits.run", "users.manage", "…"],
  "tenant": { "id": "uuid", "name": "Prospectr" },
  "has_totp": true, "passkey_count": 1,
  "session": { "id": "uuid", "method": "passkey", "expires_at": "…", "step_up_fresh_until": "…" } }
```

### Roles and permissions

Roles: `super_admin`, `scraper_operator`, `sdr`, `delivery`.
Hide navigation the signed-in user's `permissions` do not cover; the API enforces it regardless.

| Permission | super_admin | scraper_operator | sdr | delivery |
|---|---|---|---|---|
| `dashboard.view` | yes | yes | yes | yes |
| `users.manage` | yes | | | |
| `audits.run`, `audits.view` | yes | yes | yes | |
| `inquiries.view` | yes | yes | yes | yes |
| `inquiries.manage` | yes | | yes | |
| `workers.view` | yes | yes | yes | |
| `workers.manage` | yes | yes | | |
| `audit_log.view_all` | yes | | | |
| `audit_log.view_own` | yes | yes | yes | |
| `suppression.view`, `suppression.add` | yes | | yes | |
| `suppression.manage`, `consent.view` | yes | | | |

## Team (`users.manage`)

| Method and path | Body | `data` |
|---|---|---|
| `GET /users` | | `User[]` |
| `POST /users/invite` **step-up** | `{ email, role, full_name? }` | `{ user: User, invite_link }`; `409 EMAIL_TAKEN` |
| `POST /users/{id}/reinvite` **step-up** | | `{ user, invite_link }` |
| `PATCH /users/{id}` **step-up** | `{ role?, status?: "active" \| "disabled" }` | `User`; `409 SELF_CHANGE`, `LAST_SUPER_ADMIN`, `NOT_ACTIVE` |

`User`: `{ id, email, full_name, role, role_label, status: "invited" | "active" | "disabled", has_totp, last_login_at, created_at, invite_expires_at }`.
`invite_link` is shown once: outbound email does not exist yet, so the inviter passes the link on.
Changing a role or disabling an account ends that person's sessions.

## Dashboard (`dashboard.view`)

`GET /dashboard/summary`:

```json
{ "inquiries": { "new": 3, "last_7_days": 9, "sla_breached": 1, "sla_minutes": 15 },
  "audits": { "last_7_days": 14, "teaser_runs": 11, "teaser_unlocked": 4, "average_score": 61 },
  "jobs": { "queued": 0, "running": 1, "failed": 0, "workers_online": 1 },
  "team": { "active": 2 },
  "trend": [{ "day": "2026-11-22", "inquiries": 0, "audits": 2 }],
  "activity": [{ "seq": 41, "ts": "…", "actor": "a@b.c", "action": "auth.login", "entity_type": "user" }] }
```

`trend` always holds 14 days, oldest first.
`average_score` is `null` when nothing completed.

## Audits (`audits.run` to start, `audits.view` to read)

| Method and path | Query or body | `data` |
|---|---|---|
| `POST /audits` | `{ url, niche? }` | `AuditSummary` (status `queued`); `422 INVALID_URL` |
| `GET /audits` | `kind=teaser\|deep`, `status`, `q`, `page`, `page_size` | `AuditSummary[]` |
| `GET /audits/{id}` | | `AuditDetail` |
| `GET /audits/{id}/evidence/{evidence_id}` | | the image bytes |

`AuditSummary`: `{ id, kind: "teaser" | "deep", url, final_url, niche, status: "queued" | "running" | "completed" | "failed", score: 0-100 | null, flaw_counts: { critical?, high?, medium?, low? }, created_at, run_at }`.

`AuditDetail` adds:

```json
{ "progress": [{ "step": "reachability", "status": "pending|running|done" }],
  "flaws": [{ "rule_id": "FOR-005-viewport", "severity": "critical|high|medium|low",
              "category": "availability|security|performance|mobile|seo|conversion",
              "title": "…", "detail": "…", "evidence": { } }],
  "stack": [{ "name": "WordPress", "category": "cms", "version": "…" }],
  "metrics": { "status": 200, "ttfb_ms": 180, "title": "…", "redirect_chain": [{ "url": "…", "status": 301, "ms": 40 }],
               "tls": { "ok": true, "protocol": "TLSv1.3", "expires_at": "…", "days_left": 61 },
               "robots_txt": true, "sitemap_xml": false,
               "mobile": { "lcp_ms": 1900, "cls": 0.02, "load_ms": 2400, "scroll_width": 390, "client_width": 390,
                           "tap_targets": 31, "small_tap_targets": 4, "broken_images": [], "console_errors": 0 },
               "desktop": { } },
  "pages": [{ "url": "…", "status": 200, "ms": 210 }],
  "rule_version": "core-2026.12.0", "error": null,
  "evidence": [{ "id": "uuid", "type": "screenshot_mobile|screenshot_desktop", "sha256": "…",
                 "meta": { "width": 390, "height": 844 }, "captured_at": "…", "url": "/api/v1/audits/…/evidence/…" }] }
```

Steps, in order: `reachability`, `security`, `content`, `screenshots`.
Poll `GET /audits/{id}` about once a second while the status is `queued` or `running`.
`flaws` arrive sorted, most severe first.
A deep audit also fills `pages` (up to nine linked pages).
The score is `100 - (25 per critical + 15 per high + 8 per medium + 3 per low)`, floored at 0.

## Worker monitor (`workers.view`; `workers.manage` to retry and cancel)

| Method and path | `data` |
|---|---|
| `GET /workers` | `{ workers: [{ id, hostname, pid, started_at, last_heartbeat_at, online, current_job_id, jobs_done }], queue: { counts: { queued, running, completed, failed, paused, cancelled }, oldest_queued_seconds } }` |
| `GET /jobs?status=&page=&page_size=` | `Job[]` |
| `POST /jobs/{id}/retry` | `Job`; `409 NOT_RETRYABLE` unless failed or cancelled |
| `POST /jobs/{id}/cancel` | `Job`; `409 NOT_CANCELLABLE` once finished |

`Job`: `{ id, type, status, attempts, max_attempts, payload, worker_id, run_at, started_at, finished_at, last_error, created_at }`.

## Inquiries (`inquiries.view`; `inquiries.manage` to change)

| Method and path | Query or body | `data` |
|---|---|---|
| `GET /inquiries` | `status`, `q`, `page`, `page_size` | `Inquiry[]`; `meta.status_counts` maps status to count |
| `GET /inquiries/{id}` | | `Inquiry` |
| `PATCH /inquiries/{id}` | `{ status?, assigned_to?: uuid, unassign?: true }` | `Inquiry` |
| `GET /inquiries/meta/assignees` | | `[{ id, name }]` |

`Inquiry`: `{ id, name, email, phone, niche, url, notes, source: "contact_form" | "teaser" | "roi_calculator" | "service_page" | "industry_page", utm: { utm_source?, … }, consent, status: "new" | "contacted" | "qualified" | "closed" | "spam", assigned_to, assignee_name, audit_id, created_at, first_response_at, sla: { target_minutes: 15, minutes, responded, breached } }`.
Moving out of `new` to anything but `spam` records the first response.

## Compliance

| Method and path | Permission | Body | `data` |
|---|---|---|---|
| `GET /suppressions?page=&page_size=` | `suppression.view` | | `[{ id, identifier_hint, scope, reason, created_at }]` |
| `POST /suppressions` | `suppression.add` | `{ identifier, reason?: "unsubscribe" \| "complaint" \| "bounce" \| "manual" \| "legal" }` | `{ added, identifier_hint }` |
| `GET /suppressions/check?identifier=` | `suppression.view` | | `{ suppressed }` |
| `GET /consent-log?page=&page_size=` | `consent.view` | | `[{ id, subject, purpose, status: "granted" \| "denied" \| "withdrawn", source, ts }]` |

The list stores a hash and a masked hint (`j***@example.com`), never the address.
Entries cannot be removed: an opt-out is permanent.

## Audit log (`audit_log.view_all`, or `audit_log.view_own` for your own entries)

| Method and path | Query | `data` |
|---|---|---|
| `GET /audit-log` | `action` (prefix), `entity_type`, `actor`, `since`, `until`, `page`, `page_size` | `Entry[]`, newest first |
| `GET /audit-log/verify` | | `{ intact, entries, head_hash, first_broken_seq }` (view_all only) |
| `GET /audit-log/export.csv` | same filters | a CSV download (view_all only) |

`Entry`: `{ seq, ts, actor, actor_user_id, action, entity_type, entity_id, ip, diff, hash, prev_hash }`.

## Public website endpoints (no session, all rate limited)

| Method and path | Body | `data` |
|---|---|---|
| `POST /public/inquiries` | `{ name, email, phone?, niche?, url?, notes?, consent: true, utm?, source?, company_website: "" }` | `201 { received: true }` |
| `POST /public/teaser` | `{ url, company_website: "" }` | `201 { token, status }`; `422 INVALID_URL`; `429` after 5 per visitor per hour |
| `GET /public/teaser/{token}` | | `TeaserView` |
| `GET /public/teaser/{token}/screenshot/{mobile\|desktop}` | | JPEG |
| `POST /public/teaser/{token}/unlock` | `{ email, name?, consent: true, utm? }` | `TeaserView` with everything; `409 NOT_READY` |
| `POST /public/unsubscribe` | `{ email }` | `{ unsubscribed: true }`, always |
| `POST /public/consent` | `{ visitor_id, choices: { analytics: bool, marketing: bool } }` | `201 { recorded: true }` |
| `POST /public/events` | `{ name, path?, utm? }` | `201 { recorded: true }` |

`company_website` is a honeypot: render it hidden and leave it empty.
`utm` keeps only `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`, `referrer`, `landing_page`.
Disposable email domains are refused with a field error on `email`.
Event names: `page_view`, `teaser_started`, `teaser_completed`, `teaser_unlocked`, `calculator_used`, `inquiry_submitted`, `cta_clicked`.
Send events only after the visitor allows analytics.

`TeaserView`:

```json
{ "status": "queued|running|completed|failed", "url": "…", "final_url": "…",
  "progress": [{ "step": "reachability", "status": "pending|running|done" }],
  "score": 68, "total_flaws": 5,
  "flaws": [{ "rule_id": "…", "severity": "high", "category": "conversion", "title": "…", "detail": "…" }],
  "unlocked": false, "stack": [], "vitals": { "lcp_ms": 924, "cls": 0 },
  "screenshots": ["/api/v1/public/teaser/…/screenshot/desktop", "/api/v1/public/teaser/…/screenshot/mobile"],
  "rule_version": "core-2026.12.0", "error": null }
```

Before unlocking, `flaws` holds the first two and `stack` is empty; `total_flaws` always tells the truth.
Poll once a second while `queued` or `running`; a typical check takes 5 to 15 seconds.
