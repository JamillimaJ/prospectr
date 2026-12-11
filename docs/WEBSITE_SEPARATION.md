# Company website extraction

Implemented 10 December 2026.
This document supersedes site-related topology and build instructions in the historical Phase 1 status and operations notes.

## Projects and ownership

The former `apps/prospectr-site` directory moved to the sibling project `../company-x`.
It is the company's website, with Company X as a temporary display name.
It owns its package/lockfile, theme, content, public assets, tests, Makefile, Docker image, compose service and CI definition.
It builds from its own directory without a Prospectr checkout or the old shared `ui` Docker build context.

Prospectr remains the internal staff app, backend, workers and database.
There is no change to the staff WebAuthn relying party, roles, tables or stored business records.
FR-WEB-001 through FR-WEB-035 and the public sitemap belong to Company X; all other requirement IDs remain with Prospectr.
Public integration work is shared, and extraction does not imply missing feature acceptance.

## Local development

Run the database, API, worker and staff app with Prospectr's existing commands.
Run Company X separately with `npm run dev` from its own directory.
The website remains at `http://localhost:5175`, and the default backend remains at `http://127.0.0.1:8010`.
Prospectr's `make setup`, `make check`, `make images`, dependency scans, SBOM generation and CI/release matrix no longer include the website.
Company X's `make check` runs its own typing, proxy tests and production build.

## Public integration

Company X's server forwards a strict path/method allowlist under `/api/v1/public`.
It streams uploads, SSE and PDF responses and does not forward staff cookies, authorization or CSRF headers.
It returns failures when the backend is unavailable rather than accepting a lead it has not stored.
The public website requires no shared session, cross-origin browser access or direct database access.
The complete route contract and trust-chain instructions live in Company X's `docs/INTEGRATION.md`.

Current public metadata, redirect, experiment and analytics APIs remain here as transitional integration services.
The PDF endpoint still visits `SITE_ORIGIN/tools/roi-calculator?print=1`.
Set `SITE_ORIGIN` to Company X's actual origin, and preserve that rendering route across independent releases.
Set `PUBLIC_COMPANY_NAME` to the public company name for email branding.
Explicit workspace branding and configured sender-name overrides still take precedence.
The staff `RP_NAME` remains Prospectr.

## Production topology

Prospectr's blue/green set now contains only backend/API, worker and admin containers.
Its Caddy gateway uses `ADMIN_ADDRESS` for staff traffic and `PUBLIC_API_ADDRESS` for `/api/v1/public/*`; all other paths on the public API host answer 404.
Brevo webhooks use the Prospectr public API host directly, not the Company X proxy.
Company X runs its own site container and edge, with independent image selection and rollback.

Before the first deployment after extraction:

1. Configure `PUBLIC_API_ADDRESS`, replacing the former `SITE_ADDRESS` setting.
2. Set backend `SITE_ORIGIN` to Company X and `PUBLIC_COMPANY_NAME` to the approved display name.
3. Configure Company X's runtime `PROSPECTR_API_ORIGIN` to the public API origin.
4. Configure the company edge to forward all website requests, including `/api`, to the company server.
5. If preserving original visitor IPs, enable Company X proxy trust only behind a controlled edge and set Prospectr's `COMPANY_PROXY_CIDRS` to the actual company proxy addresses.
6. Use the updated Prospectr switch script with `BACKEND_IMAGE` and `ADMIN_IMAGE`; it no longer accepts or waits for `SITE_IMAGE`.
7. Deploy Company X separately using its own Dockerfile and compose service.

Keep old colour-state files and images available for operational recovery if there was a previous deployment.
An older state file can contain unused site-image entries; new scripts ignore them, and the next switch rewrites the active Caddy snippets.
Do not run a historical combined site deployment command expecting it to manage Company X.
The local rehearsal now needs only the backend/admin images and exercises the staff/API switch, rollback and refusal gates.
It is not a website deployment rehearsal.

## Verification record

The public proxy has focused tests for endpoint restrictions, staff credential stripping, trusted forwarding headers, multipart bodies, SSE, PDF bytes, upstream failures and redirects.
Browser journeys moved with the site and were updated for Company X's project-contact CTA.
Full end-to-end acceptance still requires a running API, database and worker plus a usable browser.
No hosted site, remote repository or production database was changed during extraction.

Verified during extraction:

- Company X typecheck, production build, eight public-proxy tests and five built-server smoke tests passed.
- The Prospectr admin production build passed.
- Backend Ruff lint/format and strict mypy passed.
- Company X and Prospectr compose definitions, including the rehearsal overlay, parsed successfully.
- All operation scripts passed Bash syntax checks; workflow/dependency YAML files parsed successfully.
- Backend pytest could not collect because the database at port 5544 was unreachable.
- This environment denied socket binding and Docker daemon access, so live browser acceptance, image builds, Caddy execution and deployment rehearsals were not run.
- The built-server smoke tests use srvx's test loader and controlled upstream responses, so they validate actual routing/SSR without claiming live backend or browser verification.
