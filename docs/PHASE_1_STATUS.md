# Phase 1 status

Current boundary, 10 December 2026: the public website has moved to the independent Company X project.
See `WEBSITE_SEPARATION.md` for current build, public API gateway and deployment instructions.
The site-related paths, combined release commands and test results below describe the historical pre-extraction setup.

Written 5 December 2026.
The owner asked for modules 1, 2, 3, 4, 5, 6, 7, 9 and 10, with the admin role first.
What exists so far is the foundation slice of that: modules 1, 2, 5 and 6 in part, plus pieces of 11, 12 and 21 that the foundation needed.
Modules 3 (Pain-Point Hunter), 4 (Market Scraper), 7 (owner and email discovery), 9 (cold email engine) and 10 (mail client) have not been started.
Against the 268 requirements in `FEATURE_LIST.md`: 18 are complete, 32 are partly done and 218 are not started.
Everything below marked "Works" was exercised, not just written.

## What was verified, and how

| Check | Result |
|---|---|
| Backend tests | 48 pass. |
| Ruff lint and format | Clean. |
| mypy strict | Clean, 49 files. |
| Admin `tsc` and production build | Clean. |
| Admin browser suite | 10 of 10 pass in Chromium against the real API, database and worker. |
| Site `tsc` and production build | Clean. |
| Site routes | 12 sampled routes answer 200, and an unknown path answers a real 404. |
| Site in a browser | No console errors and no sideways scroll on five key pages at 1440 and 390 px. |
| Real audits | `example.com` scores 68 with 5 findings in about 4 seconds; `wikipedia.org` scored 83. Both screenshots are stored and served. |

## Works

### Platform and security

- Postgres schema with forced row-level security on every tenant table, and three database roles.
- Invite-only accounts: no registration route exists.
- Passkey sign-in, authenticator-app fallback, single-use recovery codes.
- Server-side sessions with idle and absolute limits, CSRF protection, and per-device sign-out.
- Step-up confirmation for sensitive actions, with a prompt in the admin app that retries the original request.
- Four roles with a permission map enforced by the API.
- Rate limiting on sign-in and every public endpoint.
- Append-only, hash-chained audit log with verification and CSV export.

### Admin app

| Screen | What it does |
|---|---|
| Accept invite | Name, then a passkey or an authenticator app, then recovery codes that must be acknowledged. |
| Sign in | Passkey, or email plus a code or recovery code. |
| Dashboard | Inquiries, audits, free checks and queue health, a 14-day trend, recent activity. |
| Inquiries | Status tabs with counts, search, the 15-minute response clock, assignment, status changes. |
| Auditor | Run a deep audit, filter the list, open a result with score, findings, evidence, screenshots, measurements, stack and redirects. |
| Worker monitor | Queue counts, workers with heartbeats, jobs with retry and cancel. |
| Compliance | Add an opt-out, check an address, browse the suppression list and the consent log. |
| Team | Invite, re-issue a link, change a role, disable and enable. |
| Audit log | Filters, per-entry detail with hashes, chain verification, export. |
| Your account | Passkeys, authenticator app, recovery codes, signed-in devices. |

### Public site

- Home, six service pages, ten industry pages, pricing, contact, the free website check, the ROI calculator, privacy, terms, cookies, "How we found you", unsubscribe, thank-you and 404.
- The free check runs a real audit, shows progress, the score and two findings, and unlocks the rest for an email with consent.
- Consent banner with granular choices, recorded server-side; Global Privacy Control is honoured; no event is sent before consent.
- UTM, referrer and landing page captured per session and attached to every form.
- `robots.txt`, `sitemap.xml`, canonical tags, Open Graph and JSON-LD.

## Bugs found by end-to-end testing, and fixed

| Bug | Fix |
|---|---|
| Sign-in with a code rejected valid accounts whose address used an unusual domain. | The login field no longer judges format; unknown addresses get the same answer as a wrong code. |
| The bootstrap command accepted an address the invite API refuses. | It now applies the same validation. |
| After signing in from a deep link, the app bounced on to the dashboard. | The destination is read once. |
| Signing out remembered the last page for the next person. | A deliberate sign-out returns to the plain sign-in page. |
| Wide tables made whole pages scroll sideways on phones. | Screen-reader-only labels are now contained by the table scroller; grids have a shrinkable base column. |
| The menu drawer animated across the screen when the window crossed the desktop breakpoint. | It slides only in answer to the menu button. |
| Validation errors showed the validator's raw wording. | Messages are rewritten for people, for example "Enter a valid email address." |
| Compact selects in tables rendered at full control height. | A dedicated compact control style. |

## Deferred, with reasons

| Item | Why it waited | What unblocks it |
|---|---|---|
| Outbound email, including emailed invites | Sending belongs to the outreach modules. Invite links are shown to the inviter instead. | The sending infrastructure of Phase 3. |
| CMS | Nobody but developers edits pages yet. Content is typed files. | A non-developer needing to publish. |
| The other pages of the 76-page site map | Phase 1 built the pages that carry the lead funnel. Four service pages and all niche-and-city pages are not written. | Real content and local data. |
| Generated PDF for the ROI calculator | The page prints cleanly to PDF from the browser. | A decision that a branded file is worth a rendering service. |
| Second-admin approval and attribute-based rules | Role permissions and step-up cover Phase 1's actions. | The first action dangerous enough to need two people, such as bulk export or bulk send. |
| KMS and envelope encryption | One Fernet key protects TOTP secrets on a single host. | Must be done before mailbox credentials are stored. |
| Object storage for evidence | Local content-addressed files, behind a store interface. | The first deployment. |
| Generated TypeScript client | Types are hand-written while the API still moves. | The API settling. |
| Deployment, CI, preview environments | Nothing is hosted yet, and the project is local by the owner's choice. | A decision on hosting and on git. |
| Scraping, lead records, outreach, CRM, delivery | Outside the Phase 1 module list. | Phase 2 onward. |

## Known limits to be honest about

- **A TOTP code can be reused inside its 30-second window.**
  Rate limiting narrows this; a per-user "last used step" column closes it.
- **Authenticator sign-in is a single factor.**
  Email plus a code is something you have, and nothing you know.
  Passkeys are the intended everyday method, and the account page says so.
- **DNS rebinding against the audit browser is not fully closed.**
  HTTP fetches re-validate the address at connect time.
  Chromium resolves names itself, so a hostile DNS server could switch answers between our guard and the browser's connection.
  Running the browser in a network namespace with no route to private ranges closes it, and belongs with deployment.
- **Performance numbers are one unthrottled lab run.**
  They are useful for comparison and are not field data.
  The admin app says this under the measurements.
- **Progress is polled.**
  Once a second for a running audit, every five seconds for the worker monitor.
- **The site has not had a Lighthouse, axe or screen-reader pass,** and was not tested in Safari or Firefox.
  The free check's rate-limit, failed-audit and lost-connection states are built but were never triggered in a browser.
- **The site has no automated browser suite of its own yet.**
  The admin app does.
- **Legal pages are drafts.**
  They say so at the top, are marked `noindex`, and stay out of the sitemap until `legalDraft` is switched off.

## Needed from the business before launch

`apps/prospectr-site/CONTENT_TODO.md` holds the full list.
The short version:

1. Legal entity, address, contact details and governing law.
2. A lawyer's review of privacy, terms, cookies and the outreach disclosure.
3. Prices: every amount is currently shown as "Quoted per project" so that no figure is invented.
4. Confirmation of each service's deliverables and timeframes.
5. A real logo and social card.
6. Proof, when it exists: the site carries no testimonials, client names, ratings or case-study numbers, because there are none yet.

## Data left in the development database by testing

- Completed audits of `example.com` and `wikipedia.org`.
- Three test inquiries and one unlocked free check.
- A handful of suppression entries on `example.org` and `prospectr-qa.org`, which cannot be removed by design.
- Audit-log entries for all of the above.

`make db-reset` clears everything if a clean start is wanted.

## Completion pass, 5 December 2026

Migration 0002 and the modules built on it finished the backend half of the 32 partly-done requirements.
The per-requirement status, including everything deferred and why, is in section 10 of `docs/FEATURE_LIST.md`.
The main deferrals: admin screens for the new APIs, tests for the rows marked "Built, unverified", and the multi-tenant item FR-PLT-001, which is parked because the product is internal.
