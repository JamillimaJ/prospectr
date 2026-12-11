# Delivery Plan - Prospecting, Audit, Outreach & Delivery Platform

Companion to `FEATURE_LIST.md`.
Source: `BRD_SOW_SRS.pdf` v1.0 draft (1 December 2026).
The original phase proposal is retained below, with current owner decisions called out separately.
The implemented foundation uses FastAPI and SolidJS, and the Company X website is now an independent sibling project.
On 10 December 2026, the owner requested a Prospectr MCP server; FR-PLT-007 and section 10 add that scope.
The MCP server is planned, not implemented or connected.
Earlier phase durations remain historical staffing assumptions, not current delivery dates.

## 1. Working rules for this project

| Rule | Detail |
|---|---|
| GitHub account | `JamillimaJ` only |
| Forbidden destinations | `jamil-betopia` and `jamil-brain` - no pushes, PRs, issues or gists |
| Machine default today | Global `git user.name` and the active `gh` account are both `jamil-betopia`, so every repo for this project needs repo-local identity and a remote owned by `JamillimaJ` before the first commit |
| Requirement IDs | Every ticket, branch, test and commit references an `FR-*` ID from the BRD |
| Change control | Must items are never dropped without written approval; Could items move first when capacity tightens |

## 2. How the analysis was done

| Lens | Applied to |
|---|---|
| Architecture (senior-architect skill) | Pattern choice, database choice, monolith versus services, ADR list |
| Backend (senior-backend skill) | API contract, data model, queues, security hardening, mail and worker tiers |
| Frontend (senior-frontend skill) | Public site rendering, admin app structure, performance and accessibility budgets |
| CTO ops (cto-ops plugin) | Dependency and blast-radius reading of the phase plan, in the spirit of its `change-impact` skill |

A note on the cto-ops plugin.
It holds no skill built for reading a BRD.
Its `skill-find` skill says to reuse the closest existing one, so the dependency mapping below borrows the `change-impact` method: list what each piece touches, then check the phase order against that map.
The plugin's `api-contract`, `ship-readiness` and `ui-flow-audit` skills become useful once code exists.

## 3. Findings from the BRD

These are the points that change the plan.
Each one needs a decision in Phase 0.

### 3.1 Contradictions and gaps inside the document

| # | Finding | Where | Consequence |
|---|---|---|---|
| F1 | The hunter depends on getting past a source's "roughly 120-result cap", which describes scraping a maps product, while the assumptions say sources are accessed "in line with their terms" | FR-HNT-002, section 5, section 17 | The primary lead source is legally undecided. This is the largest open question in the document. |
| F2 | Multi-tenancy is rated Should and scheduled last, yet objective O7 and the scalability targets are written per tenant | FR-PLT-001, O7, section 16 | Tenant isolation must exist in the schema and RLS policies from the first migration. Retrofitting it across every table later is a rewrite. |
| F3 | Entity resolution sits in Module 13 (Phase 4) but multi-source discovery in Phase 2 already requires fuzzy deduplication | FR-GRF-007, FR-HNT-008 | Pull FR-GRF-001 and FR-GRF-007 into Phase 2. |
| F4 | The policy engine and provenance ledger are specified in late modules, but the first scrape and the first send both need them | FR-CMPL-001, FR-CMPL-004, FR-DSC-018, FR-CMP-020 | Build the policy engine, suppression and provenance in Phase 1 as foundation, before any collection. |
| F5 | Acceptance demands 90 percent inbox placement on warmed inboxes, and warm-up takes weeks of calendar time, yet domains and warm-up only appear in Phase 3 | Section 9, FR-CMP-004 | Buy domains in Phase 0 and start warm-up during Phase 2, or Phase 3 cannot pass acceptance on schedule. |
| F6 | Several Must items land in the final phase | FR-PRJ-007, FR-PLT-002, FR-INT-001 | Either accept that the "minimum viable platform" is not complete until week 40, or move them earlier. Attribution fields must be captured from Phase 1 even if reports come later. |
| F7 | Must items exist inside modules that are otherwise optional | FR-CPL-005, FR-CPL-006, FR-DEM-006, FR-OMN-006 | Treat these as conditional: mandatory only if the parent module is built. |
| F8 | The sitemap text says 76 pages in 11 groups, the tables hold 12 groups, and FR-WEB-008 says "about 70" | Section 1.1, FR-WEB-008 | Cosmetic. The tables count to 76 and are the baseline. |
| F9 | RLS wording ("service-role", "auth provider", "public insert-only") reads like a Supabase design, but no platform is named | FR-SEC-002, FR-SEC-003, FR-WEB-007 | Decide whether the original specification assumed Supabase and whether any existing code or schema exists for the 84 Existing items. |
| F10 | No company name, brand, target regions, cloud provider, budget or AI model provider appears anywhere | Whole document | Target regions drive the entire policy engine. They block Phase 2 collection and Phase 3 sending. |

### 3.2 Risks the document understates

| # | Risk | Why it matters | Proposed handling |
|---|---|---|---|
| R1 | Automated warm-up pools | Simulated opens, replies and spam rescue are artificial engagement, which mailbox providers prohibit and actively detect | Legal and provider-terms review before building FR-CMP-004. Fallback: slow natural ramp plus seed testing. |
| R2 | SMTP RCPT TO probing | Outbound port 25 is blocked on most clouds, large providers answer probes unreliably, and probing IPs get blocklisted | Run verification from infrastructure fully separate from sending. Put a paid verification provider behind the adapter in FR-DSC-017 as the default path. |
| R3 | Social and WHOIS sources | LinkedIn and Facebook restrict automated collection, and WHOIS registrant data is mostly redacted | Expect low yield. Rank site-based extraction and official registries first. |
| R4 | The public teaser | An anonymous endpoint that launches a headless browser against any URL is an SSRF target and a cost-drain target | Isolated worker pool with no route to internal networks, strict per-IP and global budgets, bot checks, result caching per domain. |
| R5 | Hash-chained audit log | A single chain forces every audited write in the system to serialize on the previous row | Chain per tenant, written by an append worker from an outbox, or chain batches rather than rows. Decide in an ADR. |
| R6 | The mail client | A three-pane client with IMAP sync, threading, search and attachment safety is a product on its own | Scope to Must items in Phase 3, defer the six Should items. |
| R7 | Timeline | Phase 2 carries 49 Must items and Phase 3 carries 48, each in eight weeks, for a team of four engineers and one data engineer | Deliver Must items only through Phase 3. All Should and Could work waits for Phase 4 or later. |
| R8 | Team assumption | The BRD estimates for eight people. This project currently has the two of us | Durations below keep the BRD's numbers for comparison only. Real dates need a staffing decision. |

## 4. Architecture decisions

Recommendations favor robustness, simplicity and long-term maintenance over build speed.
Each row becomes an ADR in Phase 0.

| # | Decision | Recommendation | Reasoning |
|---|---|---|---|
| A1 | System shape | Modular monolith for the API plus separately deployed worker pools | Small team, unclear domain boundaries, one transactional database. Workers split out because they scale and fail differently. |
| A2 | Backend language | Python for both API and workers (FastAPI) | The BRD already mandates Python and Playwright workers. One backend language means scoring rules, policy checks and models are written once and shared. |
| A3 | Frontend | Owner-selected SolidJS staff SPA and independent SolidStart Company X website | The company website owns its build and deployment and consumes a restricted public API contract. Prospectr retains staff identity, API, workers and operational data. |
| A4 | API contract | REST with OpenAPI as the single contract, TypeScript client generated from it | Contract tests are already a requirement. Skip GraphQL: one consumer team does not justify a second API style. |
| A5 | Database | Managed PostgreSQL, RLS on every table, `tenant_id` on every row from the first migration | Relational data, ACID needs and a 1M-row scale all sit comfortably in Postgres. Resolves F2. |
| A6 | Graph store | Typed edge tables in Postgres, no separate graph database | Owner networks and vendor links are shallow traversals. A second datastore adds backup, security and consistency cost for little gain. |
| A7 | Search | Postgres full-text and trigram indexes first | Revisit a dedicated index only if mail search misses the 400 ms target. |
| A8 | Queue and scheduler | Postgres-backed durable queue with a transactional outbox | Jobs commit atomically with the data that caused them, which makes idempotency and audit simple. 10k emails per day and 100 workers are well inside its range. Re-evaluate at Phase 5 scale. |
| A9 | Sequences | Campaign state stored as rows and advanced by a scheduler tick | Stop-on-reply, opt-out and policy changes must take effect instantly. Rows can be re-checked at send time; long-lived in-memory workflows cannot. |
| A10 | Identity | A dedicated identity provider with WebAuthn, TOTP, SAML/OIDC and SCIM | Hand-rolled passkeys and SSO are a standing liability. Authorization (RBAC plus ABAC) stays in our code and in RLS. |
| A11 | Secrets and keys | Cloud KMS with envelope encryption, secrets in a vault | Mailbox credentials decrypt only inside the sending worker's process. |
| A12 | Evidence storage | S3-compatible object storage, content-addressed by SHA-256, private buckets, signed URLs | Matches the `evidence` entity and makes tamper checks trivial. |
| A13 | Rule packs | Versioned YAML files in the repo with unit-test fixtures per rule | Meets FR-FOR-017. An audit stores the rule-pack version so any result can be reproduced. |
| A14 | AI boundary | Deterministic engine produces facts; model output is advisory, cited, logged and human-approved | Stated in the BRD. Enforce it structurally: model services have no write path to customer-facing channels. |
| A15 | CMS | Self-hosted headless CMS on the same Postgres | Keeps content, drafts and approvals under our own access control and backups. |
| A16 | Infrastructure | Terraform, containers, preview environment per pull request, blue/green deploys | Required by FR-WEB-034 and FR-PLT-005. |
| A17 | MCP access | A Python MCP adapter in Prospectr, reusing domain services, authorization, RLS, limits and jobs | FR-PLT-007 gives Codex/Claude controlled access without duplicating business logic or exposing the database or staff APIs through Company X. |

Open choices inside those decisions: cloud provider, the specific identity provider, the specific CMS, and the queue library.
Each gets a short comparison in its ADR.

### Current projects and planned MCP location

```text
brds/
  prospectr/
    apps/prospectr-backend/src/app/
      modules/                 existing domain modules
        mcp/                   planned MCP schemas, tools and adapters
      mcp_stdio.py             planned local MCP entry point
    apps/prospectr-admin/      SolidJS staff app
    packages/prospectr-ui/     internal app theme
    docs/                      platform requirements, architecture and runbooks
    ops/                       API/admin/worker delivery and recovery
  company-x/                   independent SolidStart company website
    src/theme.css              website-owned theme
    docs/INTEGRATION.md         restricted public-site API contract
```

MCP belongs in the Prospectr backend project and uses a separate internal access boundary.
It does not depend on Company X source or expose an MCP endpoint through its public proxy.
The projects remain local until the owner authorizes version-control operations.

## 5. Dependency map

Read left to right: a module cannot ship before the things it depends on.

| Module | Hard dependencies | Feeds |
|---|---|---|
| 2 Security | Identity provider, KMS | Everything |
| 21 Compliance (policy engine, suppression, provenance) | 2 | 3, 4, 5, 7, 9, 16 |
| 12 Audit log, job framework, worker monitor | 2 | Everything that writes or runs jobs |
| 6 Forensics engine | 12, rule packs, object storage | 1 (teaser, audit page), 3, 4, 5, 8, 15, 18 |
| 1 Public site | Design system, CMS, 6 for the teaser | 11 (inquiries), 19 (attribution) |
| 13 Entity model and resolution | Core schema from Phase 1 | 3, 4, 7 |
| 3, 4, 5 Scrapers | 6, 13, 21, lead-source decision (F1) | 7, 8, 11 |
| 7 Discovery waterfall | 3 or 4, 21 | 9 (tiers gate sending) |
| 17 Deliverability | Domains, mailboxes, DNS access | 9 |
| 9 Campaign engine | 7, 17, 21, warmed inboxes | 10, 11 |
| 10 Mail client | 9 mailboxes, IMAP sync | 11 |
| 11 CRM, booking, proposals | 1, 6, 10 | 18, 19 |
| 8 Trigger radar | 4 change events, 6 | 9, 11 |
| 15 Demo studio | 6, 11 | 18 |
| 16 Omnichannel | 21, 11, telephony provider | 19 |
| 14 Copilot | 9, 11, 19 data, evaluation harness | - |
| 18 Delivery and portal | 11, 2 | 19 |
| 19 Revenue intelligence | Attribution IDs captured since Phase 1 | - |
| 20 Platform (public API, MCP; SaaS mode parked) | Existing identity/permissions, tenant isolation, domain services and audit log; delegated MCP identity for FR-PLT-007 | AI clients, future integrations |

### Critical path

1. Lead-source decision (F1) and target regions (F10).
2. Policy engine, suppression and provenance.
3. Forensics engine with evidence vault.
4. Hunter plus entity resolution.
5. Discovery waterfall and tiering.
6. Domain warm-up, which runs on the calendar and cannot be compressed.
7. Campaign engine, then mail client, then CRM.

Items 1 and 6 are the two that slip silently.
Both start in Phase 0.

## 6. Phased plan

Durations repeat the BRD's figures, which assume its eight-person team.
The changes against the BRD's own phase table are marked.

### Phase 0 - Discovery (BRD: 2 weeks)

| Work | Output |
|---|---|
| Answer the open questions in section 8 | Signed-off answers |
| Legal review of regions, lead sources, warm-up, verification | Written positions per region |
| Write ADRs A1 to A17 | `docs/adr/` |
| Create the repository under `JamillimaJ` with repo-local identity, branch protection, CI skeleton | Empty, green pipeline |
| Design system kickoff: tokens, type, color, core components | `packages/ui` seed |
| **Added:** buy sending domains and create mailboxes so they begin aging | Domain inventory |
| Convert all 269 requirements into backlog items keyed by `FR-*` ID | Tracked backlog |

Exit: the lead-source and region decisions are recorded, and the backlog exists.

### Phase 1 - Foundation (BRD: 6 weeks)

| Work | Requirements |
|---|---|
| Identity, passkeys, sessions, roles, ABAC, registration lock | FR-SEC-001, 002, 005, 007, 009, 010 |
| Schema with `tenant_id` everywhere, RLS, policy tests in CI | FR-SEC-003, **F2** |
| KMS envelope encryption, vault, supply chain checks, network isolation, backups | FR-SEC-006, 008, 013, 014, 015, 018 |
| Immutable hash-chained audit log | FR-OPS-003, 004 |
| Job framework, worker auth, worker monitor, observability | FR-SEC-004, FR-OPS-002, 006, FR-PLT-005 |
| **Moved earlier:** policy engine, suppression list, provenance ledger, consent log | FR-CMPL-001, 004, FR-DSC-018 |
| Public site core: home, services, industries, contact, legal pages, CMS, navigation, SEO, consent, analytics | FR-WEB-001 to 004, 008 to 010, 012 to 016, 033 to 035 |
| Forensics core needed by the teaser: reachability, TLS, performance, screenshots | FR-FOR-001 to 004, 022 |
| Teaser, ROI calculator, inquiry form and inquiry inbox | FR-WEB-005, 006, 007, FR-CRM-007 |
| **Added:** attribution identifiers on every inquiry, lead and message | Groundwork for FR-INT-001 |
| **Owner addition:** MCP delegated identity, adapter contracts and local read-only tools for currently built modules | FR-PLT-007 milestone A; does not wait for the complete public API |

Exit demo: a visitor runs the teaser on a real URL, gives an email, lands in the admin inquiry queue, and every step appears in the audit log.
That thin slice exercises site, API, worker, storage, auth and logging together, which exposes integration problems in week six instead of week twenty.

### Phase 2 - Data engine (BRD: 8 weeks)

| Work | Requirements |
|---|---|
| Rest of the forensics engine, niche rule packs, evidence vault, leak estimator, PDF | FR-FOR-005 to 014, 016, 017 |
| **Moved earlier:** entity model and resolution with a review queue | FR-GRF-001, 007 |
| Hunter | FR-HNT-001 to 008, 014 |
| Market scraper and change-event stream | FR-MKT-001 to 005, 010 |
| Deep auditor | FR-AUD-001 to 005 |
| Discovery waterfall, verification, confidence, tiers, re-verification | FR-DSC-001 to 010, 013 |
| Public audit report pages | FR-HNT-006 |
| **Owner addition:** guarded MCP audit/inquiry/job operations; later expose only implemented data-engine capabilities | FR-PLT-007 milestone B |
| Retention and data-subject tooling | FR-CMPL-002, 003, 005 |
| **Moved earlier:** DNS pre-flight, mailbox connection, ramp limits, blocklist monitoring, seed tests; warm-up begins | FR-CMP-001, 002, 005, 006, FR-DLV-001, 002 |

Exit: a hunt on one niche in one city yields tiered, evidence-backed leads; a manual review of 100 audits finds fewer than 5 wrong flaws.

### Phase 3 - Outreach and sales (BRD: 8 weeks)

Must items only.

| Work | Requirements |
|---|---|
| Campaign engine | FR-CMP-003, 004, 007 to 012, 014, 016, 017, 019, 020 |
| Deliverability controls | FR-DLV-004, 005 |
| Mail client | FR-MAIL-001 to 009, 014, 017 |
| CRM, booking, proposals, e-signature | FR-CRM-001 to 006, 008, 014 |
| Trigger radar | FR-TRG-001 to 005, 009, 010 |
| Legal review gates and remaining policy rules | FR-CMPL-007 |

Exit: the full path runs on real leads, from hunt to signed proposal.
Seed tests show 90 percent placement, and the first 1,000 Tier 1 sends bounce under 2 percent.

### Phase 4 - Differentiators (BRD: 8 weeks)

| Work | Requirements |
|---|---|
| Should items deferred from Phases 1 to 3, ranked by measured need | Modules 1 to 12 |
| Demo studio | Module 15 |
| Lead graph features | FR-GRF-002 to 006 |
| Omnichannel layer | Module 16 |
| Copilot behind guardrails and an evaluation harness | Module 14 |
| Payments, remaining site pages and tools | FR-CRM-012, remaining FR-WEB |

Order inside this phase should follow Phase 3 data.
If replies are the bottleneck, build the demo studio first; if list quality is, build enrichment and the graph first.

### Phase 5 - Scale and platform (BRD: 8 weeks)

| Work | Requirements |
|---|---|
| Client portal, project workspace, retainers | Module 18 |
| Tenant administration, branding, limits, billing | FR-PLT-001 |
| Public API, webhooks, partner portal | FR-PLT-002, 004, FR-WEB-026, 029 |
| Revenue intelligence reports | Module 19 |
| PWA | FR-PLT-006 |
| Hardening, DR restore test, external penetration test | Section 9 acceptance |

Exit: launch readiness report with no open critical or high findings.

## 7. Quality gates

Every merged change meets the BRD's Definition of Done: reviewed, tests passing, security checks clean, documentation updated, accessibility checked for UI.

| Gate | Enforced by |
|---|---|
| Each Must requirement has an automated test or documented manual evidence | Test names carry the `FR-*` ID |
| No table readable or writable outside its RLS policy | Policy test suite in CI |
| Audit log rejects UPDATE and DELETE | Database test in CI |
| Public site budgets: LCP 2.0 s, CLS 0.05, INP 200 ms | Lighthouse budget in CI on the top 20 pages |
| WCAG 2.2 AA | Automated checks in CI plus a manual pass each release |
| API matches its contract | Contract tests generated from OpenAPI |
| 80 percent unit coverage on business rules | Coverage threshold on scoring, policy, tiering and rule packs |
| Every send passes the policy engine; opt-out propagates inside 60 seconds | End-to-end test |
| No secrets in code | Secret scanning in CI |
| MCP tools preserve authorization, RLS, limits, approval and revocation; both target clients complete a real round trip | MCP contract/security tests and recorded Codex + Claude Code acceptance |

## 8. Questions that block Phase 0 from closing

| # | Question | Blocks |
|---|---|---|
| Q1 | Which regions will we prospect in and send to first? | Policy engine, legal review, all outreach |
| Q2 | How will leads be sourced: an official places API, a licensed data provider, or scraping? Who accepts the legal position? | Modules 3 and 4 |
| Q3 | Does code, schema or a design exist for the 84 Existing requirements, and was it built on Supabase? | A5, A10, effort |
| Q4 | Who is building this: the two of us, or the eight-person team the BRD assumes? | Every date |
| Q5 | Which cloud provider, and what monthly budget for infrastructure, proxies, verification and domains? | A16, R2 |
| Q6 | What is the company name and brand for the public site? | Module 1, sending domains |
| Q7 | Is multi-tenant resale a real near-term goal or an option to keep open? | Depth of tenancy work beyond the schema |
| Q8 | Which model provider powers the optional intelligence features, and what data may leave our systems? | Module 14, FR-MAIL-010, 011 |
| Q9 | Who is the qualified counsel signing off the legal gates? | FR-CMPL-007, R1 |
| Q10 | What is `jamil-brain` (an account, an organization or a repository), so the push block can be enforced precisely? | Repository setup |

## 9. Next steps

1. Verify the current foundation and independent Company X integration against the current acceptance record.
2. Record the MCP identity, transport and approval design in ADR A17 without changing the current local-only version-control decision.
3. Implement FR-PLT-007 milestone A against existing inquiry, audit and job services, and prove a read-only round trip in Codex and Claude Code.
4. Add the small, explicitly authorized write surface in milestone B with shared business authorization and idempotency tests.
5. Continue the data-engine work; add MCP tools only as the underlying modules become usable.
6. Complete milestone C authentication and remote-client acceptance before exposing a hosted MCP endpoint.

## 10. Prospectr MCP server plan (FR-PLT-007)

### Goal and boundary

Let the owner use an AI client to inspect Prospectr records and perform explicitly allowed platform operations.
Examples include asking which inquiries need attention, reading a completed audit, starting a bounded URL audit and checking its job.
This is an integration interface to the existing application, independent of the optional autonomous copilot.
Adding the feature to this plan does not connect this conversation to the running application or grant an AI unrestricted access.

Use the official Python MCP SDK behind a small adapter inside the existing backend project.
Pin the SDK and supported protocol versions during implementation and test the versions actually supported by the target clients.
Keep query/mutation logic in shared domain services; REST routes, jobs and MCP tools use the same authorization and business rules.
Refactor route-only logic into those services where necessary rather than invoking routes with synthetic admin cookies or copying policy checks.

```text
Codex or Claude client
  -> local stdio adapter / protected HTTP MCP endpoint
  -> authenticated delegated principal and explicit tool scopes
  -> shared permissions + domain services + transaction-local tenant context
  -> Postgres records / durable jobs / audit log
```

MCP is not a generic SQL, filesystem, shell or arbitrary URL-proxy tool.
The server resolves the workspace from the authenticated principal, never from a model-supplied tenant ID alone.
All access uses the application database role with forced RLS, never the schema owner.
A local launcher still needs a scoped Prospectr identity; it does not inherit every privilege of the desktop user.

### Milestones and dependencies

| Milestone | Deliverable | Exit evidence |
|---|---|---|
| A. Local read-only connection | Stdio entry point, delegated identity/scopes, typed read tools for current modules, pagination/redaction, client setup examples | Codex and Claude Code each list permitted tools and read real authorized inquiry/audit/job data; unauthorized and cross-workspace calls fail |
| B. Guarded writes | Start audit, update inquiry assignment/status and retry job only where the equivalent business action exists; explicit write scopes, preview/confirmation for writes and idempotency | An approved operation creates exactly one authorized change/job; denial, duplicate request, expired approval, changed parameters and revocation are tested |
| C. Authenticated remote access | HTTPS Streamable HTTP endpoint, supported OAuth authorization/discovery, least-privilege scopes, revocation and operational controls | Real remote-client handshake and read/write authorization tests, including invalid audience/scope, expired tokens and reconnect/retry behavior |
| D. Domain expansion | Contact, hunt, campaign and CRM tools added as those modules ship | Each new tool passes the same permission, policy, suppression, quota, job and audit acceptance as the corresponding application operation |

Milestone A can proceed on the current foundation; it does not wait for hunt, campaigns, CRM, SaaS billing or a complete public API.
Delegated identity and service-level authorization are prerequisite work, because current browser sessions alone do not provide a suitable MCP identity model.
Milestone C must not expose anonymous HTTP access as a shortcut while OAuth is unfinished.
The optional Company X landing page remains a separate consumer of its narrow public API throughout.

### Candidate tool contract

Names are proposed and will be finalized with typed input/output schemas before implementation.
Only tools backed by completed services are registered; discovery must not advertise future campaign features as operational.

| Proposed tool | Access | Inputs and result |
|---|---|---|
| `prospectr_capabilities` | Read | Return the caller's supported tools, effective permissions and enabled modules without secrets |
| `list_inquiries`, `get_inquiry` | Read | Bounded filters/cursor or record ID; permission-filtered inquiry data and attribution |
| `list_audits`, `get_audit` | Read | Filters/ID; findings, rule versions and permitted evidence references |
| `get_job`, `get_worker_summary`, `get_dashboard_summary` | Read | Job ID or bounded summary filters; status, progress and relevant counts |
| `start_audit` | Explicit write scope + `audits.run` | Validated public URL/niche and idempotency key; return audit/job IDs immediately |
| `update_inquiry` | Explicit write scope + `inquiries.manage` | Inquiry ID and allowed assignment/status change; validate target, preview the change, then apply after approval |
| `retry_job` | Explicit write scope + `workers.manage` | Failed job ID and idempotency key; preserve retries, state checks and audit rules |

Read results are paginated, size-limited and redact personal fields according to the caller's permission.
An evidence reference is authorized like the corresponding record; never return a private filesystem path or encryption material.
Optional MCP resources can provide the same scoped record context; prompts/resources do not create a second permission path.
Long-running work returns a durable job ID with a status tool rather than holding a tool call open until completion.

### Identity, approvals and data handling

Local stdio uses a securely configured, scoped delegation credential, with a revocation path and no token in command arguments or committed client configuration.
If a delegation token is opaque, store its verifier/hash rather than the bearer value; restrict who can issue it and log issuance/revocation.
Remote HTTP uses the supported MCP OAuth authorization flow, token validation, audience/resource and scope checks, TLS and least privilege.
Keep browser session credentials, provider/mailbox credentials and MCP access tokens separate; token passthrough is not an authentication design.
Test that a revoked grant stops working on the next authorization check, including after reconnect.

Client confirmation UI is an additional safeguard, not the server's authorization decision.
For writes that require approval, the server stores or verifies a short-lived, single-use approval bound to the authenticated principal, operation, normalized parameters and target version.
A free-form `confirmed: true` argument from the model is not sufficient approval.
Preserve any existing recent-auth/second-admin rule; if MCP cannot satisfy it safely, keep that operation unavailable.
Bulk sends/exports, erasure, user/role changes and key reveals are excluded from the first release.
External sends added later must still pass policy, suppression, legal approval, budget and stop-on-reply checks at execution time.

Treat retrieved website HTML, messages and contact text as untrusted content, even when it arrives through an authorized tool.
Return provenance and record IDs, minimize personal data and keep instructions in retrieved text from changing tool permissions.
Log principal/client/tool/target/outcome/correlation, including denied calls, with tokens and sensitive values redacted.
Do not send data to an extra model provider merely to run the MCP server; the user selects the client and its data-handling context.

### Implementation and acceptance checklist

1. Add delegated-principal resolution, service-level permission checks and scoped credential lifecycle before exposing tools.
2. Define strict schemas and bounded result envelopes; distinguish domain errors from transport errors and preserve existing request/job identifiers.
3. Implement and test the stdio lifecycle, clean protocol stdout, stderr logging and deterministic tool registration.
4. Test read isolation, missing/invalid credentials, least privilege, pagination and redaction against the real database policies.
5. Add guarded writes with parameter-bound approval, concurrency/state checks and idempotent replays; test rejected and failed operations as well as success.
6. Test SSRF/rate-limit/quota behavior through the MCP audit tool, and verify that it enqueues the same durable audit work as the application.
7. Record successful Codex and Claude Code setup, tool listing and an actual authorized read; test an explicitly approved write for milestone B.
8. Add the remote endpoint only after OAuth/discovery, invalid-token/audience/scope, origin/host validation, revocation and reconnect tests pass.
9. Document setup, supported client/SDK/protocol versions, scoped tools, operational limits and incident/revocation procedures.

Any ChatGPT or Claude desktop/web connector is tested separately against that product's current connection and hosting requirements.
Do not claim that a localhost stdio server is automatically reachable from a hosted chat or that adding a document makes it available in the current conversation.
No MCP server or delegated-credential code is being implemented by this plan update.

### Official references checked for this addition

- [OpenAI: connecting ChatGPT and Codex through MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).
- [Claude Code: connecting tools through MCP](https://code.claude.com/docs/en/mcp).
- [Model Context Protocol architecture](https://modelcontextprotocol.io/docs/learn/architecture).
- [MCP security best practices](https://modelcontextprotocol.io/specification/latest/basic/security_best_practices).

These references establish client connection options and protocol/security requirements; the specific Prospectr tool set, priority and milestones above are this project's proposed implementation plan.
