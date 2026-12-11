# Feature List - Prospecting, Audit, Outreach & Delivery Platform

Source: `BRD_SOW_SRS.pdf`, version 1.0 draft, dated 1 December 2026, prepared for Nafiz.
This file retains the 268 source requirements and records owner-requested additions separately.
On 10 December 2026, the owner added a Prospectr MCP server as FR-PLT-007.
The current scope is 269 functional requirements: the original 268 plus this one addition.
Analysis and implementation sequencing live in `PLAN.md`.

## 1. What the product does

The platform finds local businesses with visible digital gaps, proves those gaps with measured evidence, identifies the decision-maker, reaches them through governed outreach, converts replies into signed proposals, then delivers and retains the work.
The independent Company X website feeds the same pipeline with inbound leads.
The planned Prospectr Model Context Protocol (MCP) server will let authorized AI clients such as Codex and Claude inspect records and invoke approved operations through the internal platform.

The source describes nine stages: Discover, Prove, Identify, Time, Reach, Converse, Convert, Deliver and retain, Learn.

## 2. Totals

| Module | Prefix | Must | Should | Could | Existing | New | Total |
|---|---|---|---|---|---|---|---|
| 1. Public website | WEB | 19 | 13 | 3 | 7 | 28 | 35 |
| 2. Identity, access control and security | SEC | 15 | 3 | 0 | 6 | 12 | 18 |
| 3. Scraper mode 1: Pain-Point Hunter | HNT | 9 | 6 | 0 | 6 | 9 | 15 |
| 4. Scraper mode 2: Full Market Scraper | MKT | 6 | 5 | 1 | 5 | 7 | 12 |
| 5. Scraper mode 3: Single-URL Deep Auditor | AUD | 5 | 6 | 1 | 5 | 7 | 12 |
| 6. Deterministic audit and forensics engine | FOR | 17 | 5 | 0 | 13 | 9 | 22 |
| 7. Verified owner and email discovery | DSC | 12 | 5 | 1 | 9 | 9 | 18 |
| 8. Buying-intent and trigger radar | TRG | 7 | 3 | 1 | 4 | 7 | 11 |
| 9. Cold and bulk emailing engine | CMP | 17 | 5 | 0 | 11 | 11 | 22 |
| 10. Unified mail client | MAIL | 11 | 6 | 0 | 8 | 9 | 17 |
| 11. CRM, tracking, booking and proposals | CRM | 9 | 7 | 1 | 7 | 10 | 17 |
| 12. Dashboard, worker monitor, audit log | OPS | 5 | 5 | 1 | 3 | 8 | 11 |
| 13. Lead graph and entity intelligence | GRF | 2 | 4 | 1 | 0 | 7 | 7 |
| 14. Autonomous revenue copilot | CPL | 2 | 4 | 1 | 0 | 7 | 7 |
| 15. Instant demo and redesign studio | DEM | 1 | 4 | 1 | 0 | 6 | 6 |
| 16. Omnichannel outreach layer | OMN | 1 | 3 | 2 | 0 | 6 | 6 |
| 17. Deliverability and reputation lab | DLV | 4 | 3 | 0 | 0 | 7 | 7 |
| 18. Client delivery, retention, recurring revenue | PRJ | 1 | 4 | 2 | 0 | 7 | 7 |
| 19. Revenue intelligence and forecasting | INT | 1 | 3 | 1 | 0 | 5 | 5 |
| 20. Platform engineering and extensibility | PLT | 3 | 2 | 2 | 0 | 7 | 7 |
| 21. Compliance, ethics and trust framework | CMPL | 6 | 1 | 0 | 0 | 7 | 7 |
| **Total** | | **153** | **97** | **19** | **84** | **185** | **269** |

The original BRD baseline remains 152 Must, 97 Should and 19 Could requirements.
FR-PLT-007 adds one owner-requested Must requirement; it is not part of the original PDF.
Add the 76 specified website pages and templates to the 269 functional requirements.
Company X owns the 35 FR-WEB requirements and sitemap; Prospectr owns the other 234 functional requirements, including MCP.

## 3. Users and roles

| Role | What they do | Main modules |
|---|---|---|
| Business Owner / Super Admin | Sets strategy, approves spend, manages users, sees revenue and compliance | 11, 12, 19, 21 |
| Scraper Operator | Runs hunts, market scans and audits, maintains rule packs | 3, 4, 5, 6, 12 |
| SDR / Inbox Manager | Runs campaigns, handles replies, books calls, manages deliverability | 9, 10, 11, 17 |
| Delivery Team | Builds and maintains client projects, retainers and demos | 15, 18 |
| Prospect | Views audit pages, uses free tools, responds or opts out | Public site |
| Client | Uses the portal, proposals, invoices and reports | Portal |
| Partner / Affiliate | Refers or resells | Partner portal |
| Legal / Compliance advisor | Reviews policies, templates and regions | 21 |

### Permission matrix

| Capability | Super Admin | Scraper Operator | SDR / Inbox | Delivery | Client | Partner |
|---|---|---|---|---|---|---|
| Public website content (CMS) | Full | View | View | Edit | - | - |
| Run scrapers and audits | Full | Full | View | - | - | - |
| Edit rule packs and scoring | Full | Full | - | - | - | - |
| View leads and contacts | Full | Full | Full | View | - | - |
| Verify and edit contact data | Full | Full | Full | - | - | - |
| Create and launch campaigns | Full | - | Full | - | - | - |
| Connect mailboxes and domains | Full | - | Full | - | - | - |
| Mail client (read, reply) | Full | - | Full | - | - | - |
| CRM pipeline and proposals | Full | View | Full | View | Own only | Referrals |
| Bulk export | Approve | - | Quota | - | - | - |
| Worker monitor | Full | Full | View | - | - | - |
| Audit log | Full | View own | View own | - | - | - |
| Policy engine and suppression | Full | - | Add only | - | - | - |
| User and role management | Full | - | - | - | - | - |
| Client portal | Full | - | - | Full | Own only | - |

Attribute-based rules (niche, region, campaign, mailbox) refine the matrix.
Permission changes need a second admin's approval and are logged.

## 4. Functional features by module

Priority uses MoSCoW.
Status says whether the item came from the original specification (Existing) or was added in the source draft or a marked owner scope addition (New).

### Module 1 - Public company website (`/`)

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-WEB-001 | Conversion-focused homepage | Must | Existing | Outcome headline, trust proof above the fold, one primary CTA, built-in A/B testing |
| FR-WEB-002 | Vertical capability sections | Must | Existing | Sections and full pages for plumbing, gyms, retail, dental, enterprise/SMB, extendable through the content model |
| FR-WEB-003 | Solution architecture showcase | Must | Existing | Visual explainers for booking/CRM, POS and inventory, rebuilds, workflow automation |
| FR-WEB-004 | Delivery process section | Must | Existing | Step-by-step process with timeframes, deliverables, client responsibilities |
| FR-WEB-005 | Free live website and system teaser | Must | Existing | Visitor enters a URL, rate-limited SSRF-protected worker returns results inside 30 s with streamed progress, full report gated by email and consent |
| FR-WEB-006 | ROI and missed-revenue calculator | Must | Existing | Inputs for customer value, missed calls/leads, close rate; ranged output, assumptions, shareable link, PDF |
| FR-WEB-007 | Inbound inquiry form | Must | Existing | Insert-only write to `inbound_inquiries`, spam protection, consent checkbox, instant confirmation |
| FR-WEB-008 | Complete sitemap | Must | New | Every page in the sitemap from one design system with shared navigation, breadcrumbs, footer |
| FR-WEB-009 | Mega-menu navigation | Must | New | Grouped menus, sticky header with CTA, mobile drawer, keyboard access, instant search |
| FR-WEB-010 | Headless CMS and content model | Must | New | Drafts, scheduling, preview links, version history, roles, approvals |
| FR-WEB-011 | Programmatic niche and city pages | Must | New | Template pages such as `/industries/dental-clinics/austin-tx` with unique local data and thin-content quality gates |
| FR-WEB-012 | Technical SEO foundation | Must | New | Canonicals, hreflang, sitemaps, structured data, redirects manager, 404 monitoring, Core Web Vitals budgets in CI |
| FR-WEB-013 | Performance targets | Must | New | LCP under 2.0 s, CLS under 0.05, INP under 200 ms on mobile |
| FR-WEB-014 | Accessibility | Must | New | WCAG 2.2 AA, automated checks in CI, manual audit each release |
| FR-WEB-015 | Consent and privacy management | Must | New | Region-aware banner, granular categories, consent logs, Global Privacy Control, script blocking |
| FR-WEB-016 | Analytics and attribution | Must | New | Privacy-respecting analytics, UTM and first-touch stored with each inquiry, funnel and cohort reports |
| FR-WEB-017 | Experimentation framework | Should | New | Server-side A/B and multivariate tests with guardrail metrics and automatic winner promotion |
| FR-WEB-018 | Personalized landing experience | Should | New | Outreach visitors see their business name, score and top flaw through signed, expiring, revocable tokens |
| FR-WEB-019 | Live chat and qualification assistant | Should | New | Rules-based flow with optional model help on approved content, handoff to booking or a human |
| FR-WEB-020 | Native booking experience | Should | New | Scheduler with availability rules, buffers, round-robin, time zones, reminders, CRM sync |
| FR-WEB-021 | Interactive quote builder | Should | New | Module picker with instant ranges, shareable summary, converts to a proposal draft |
| FR-WEB-022 | Proof and results engine | Should | New | Verified case studies, sourced testimonials, counters with methodology, logo permission records |
| FR-WEB-023 | Lead magnets and gated content | Should | New | Guides and templates with progressive profiling and consent-aware nurture |
| FR-WEB-024 | Newsletter and nurture | Should | New | Double opt-in, preference center, segmented sequences, one-click unsubscribe |
| FR-WEB-025 | Localization | Should | New | Multi-language, multi-currency, locale routing, RTL, region-specific legal pages |
| FR-WEB-026 | Partner and affiliate portal | Should | New | Applications, unique links, referral tracking, commission statements, partner directory |
| FR-WEB-027 | Client portal entry | Should | New | Login to workspace, proposals, invoices, reports with MFA and SSO option |
| FR-WEB-028 | Help center and ticketing | Should | New | Searchable knowledge base, ticket form with SLA, status page link |
| FR-WEB-029 | Public API docs | Should | New | Versioned reference, quickstarts, SDK snippets, sandbox keys |
| FR-WEB-030 | Interactive 3D / motion showcase | Could | New | Animated architecture diagrams that respect reduced motion and degrade to static images |
| FR-WEB-031 | Podcast and video hub | Could | New | Video library with transcripts, chapters, schema |
| FR-WEB-032 | Community and Q&A | Could | New | Moderated community with voting and accepted answers |
| FR-WEB-033 | Form security and anti-abuse | Must | New | Bot detection, rate limits, honeypots, server validation, disposable-email checks, upload scanning |
| FR-WEB-034 | Hosting and deployment | Must | New | Global CDN, immutable builds, preview environments, instant rollback, DDoS and WAF |
| FR-WEB-035 | Content governance | Must | New | Style guide, every number links to a method or source, legal review workflow |

#### Sitemap - 76 pages and templates

| Group | Count | Pages |
|---|---|---|
| Core | 7 | `/`, `/services`, `/solutions`, `/pricing`, `/book`, `/contact`, `/get-quote` |
| Services | 10 | `custom-software`, `workflow-automation`, `web-platforms`, `booking-crm-systems`, `pos-inventory`, `mobile-apps`, `ai-automation`, `integrations-api`, `managed-care`, `website-audit` under `/services/` |
| Industries | 11 | `/industries` plus `dental-clinics`, `plumbing-home-services`, `gyms-fitness`, `retail`, `hvac-electrical`, `law-professional-services`, `restaurants-hospitality`, `real-estate`, `auto-repair`, `enterprise-smb-systems` |
| Tools | 6 | `/free-audit`, `/tools/roi-calculator`, `/tools/website-grader`, `/tools/speed-test`, `/tools/competitor-compare`, `/tools/downtime-checker` |
| Proof | 4 | `/work`, `/work/[slug]`, `/testimonials`, `/results` |
| Company | 8 | `/about`, `/team`, `/careers`, `/careers/[role]`, `/press`, `/partners`, `/partners/white-label`, `/affiliates` |
| Resources | 8 | `/blog`, `/blog/[slug]`, `/guides`, `/webinars`, `/glossary`, `/faq`, `/changelog`, `/roadmap` |
| Support | 3 | `/help`, `/support`, `/status` |
| Developers | 2 | `/developers`, `/developers/api-reference` |
| Client | 4 | `/login`, `/portal`, `/audit/[slug]`, `/proposal/[token]` |
| Legal and trust | 10 | `/privacy`, `/terms`, `/cookies`, `/security`, `/dpa`, `/subprocessors`, `/accessibility`, `/data-requests`, `/how-we-found-you`, `/unsubscribe` |
| System | 3 | `/sitemap.xml` and `/robots.txt`, `/404` and `/500`, `/thank-you/*` |

#### Global components

- Header with logo, mega-menu, search, phone, persistent CTA, shrinking on scroll.
- Footer with sitemap links, newsletter, legal, social, address, trust badges, status link.
- Reusable blocks: hero, proof bar, feature grid, process steps, comparison table, pricing cards, testimonial slider, FAQ accordion, CTA band, form, calculator, case-study card, author box.
- Conversion aids: exit-intent offer, sticky mobile call and book bar, honest messaging with no fake urgency.
- Trust signals: permitted client logos, security statement, sourced ratings, response-time promise, guarantee terms.

### Module 2 - Identity, access control and security

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-SEC-001 | Admin-only gate | Must | Existing | All `/admin/*` routes and scraper, mail, CRM endpoints need an admin session or service token; 401 without leaking route existence |
| FR-SEC-002 | Registration disabled | Must | Existing | No public sign-up, blocked at the auth provider and again by database policy, invite-only |
| FR-SEC-003 | Row-Level Security everywhere | Must | Existing | RLS on every table, insert-only public access for inquiries, policy tests in CI |
| FR-SEC-004 | Worker authentication | Must | Existing | HMAC or Bearer requests between backend and workers with timestamps, nonces, short expiry |
| FR-SEC-005 | Role-based sub-admins | Must | Existing | Scraper Operator, SDR / Inbox Manager, Super Admin with distinct permissions |
| FR-SEC-006 | Encrypted mailbox credentials | Must | Existing | Stored encrypted, never returned by an API, decrypted only inside the sending worker |
| FR-SEC-007 | Passkeys and MFA | Must | New | WebAuthn primary, TOTP fallback, recovery codes, step-up for sensitive actions |
| FR-SEC-008 | Envelope encryption with KMS | Must | New | Per-record data keys, scheduled rotation, break-glass access with alerts |
| FR-SEC-009 | Attribute-based access control | Must | New | Scope by niche, region, campaign, tier, mailbox; time-boxed grants; second-admin approval |
| FR-SEC-010 | Session security | Must | New | Short sessions, device binding, idle timeout, remote sign-out, CSRF and SameSite |
| FR-SEC-011 | Anomaly detection on admin activity | Should | New | Alerts and optional auto-lock for impossible travel, new devices, unusual exports |
| FR-SEC-012 | SSO and SCIM | Should | New | SAML/OIDC and automated provisioning |
| FR-SEC-013 | Secrets management | Must | New | Vault only, CI secret scanning, rotation runbooks |
| FR-SEC-014 | Supply chain security | Must | New | SBOM, dependency scanning, signed images, pinned versions |
| FR-SEC-015 | Network isolation | Must | New | Workers in private subnets, egress through managed proxies, no public admin ports |
| FR-SEC-016 | Field-level masking | Should | New | Role-based masking, export watermarking, per-user export quotas |
| FR-SEC-017 | Vulnerability management | Must | New | Quarterly external pen test, disclosure policy, critical fixes in 72 hours |
| FR-SEC-018 | Backups and recovery | Must | New | Encrypted point-in-time backups, cross-region copies, quarterly restore tests, RPO 15 min, RTO 4 h |

### Module 3 - Scraper mode 1: Pain-Point Hunter (`/admin/scraper/hunter`)

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-HNT-001 | Hunt inputs | Must | Existing | Niche keyword, location, lead cap, validation, duplicate-hunt warnings |
| FR-HNT-002 | Geo-grid splitting | Must | Existing | Zip and radius grid so each cell stays under the source's roughly 120-result cap |
| FR-HNT-003 | Qualification filter | Must | Existing | Keep businesses with no site, HTTP errors, bad SSL, poor mobile, slow load, missing conversion tools |
| FR-HNT-004 | Pre-run filter builder | Must | Existing | Minimum rating and reviews, missing-feature flags, include/exclude lists, presets |
| FR-HNT-005 | Opportunity score | Must | Existing | Deterministic 0-100 score with a stored formula version |
| FR-HNT-006 | Shareable audit page | Must | Existing | `/audit/[slug]` with unguessable slugs, optional expiry, revocation |
| FR-HNT-007 | Adaptive grid | Must | New | Cells subdivide or merge from saturation feedback |
| FR-HNT-008 | Multi-source discovery | Must | New | Maps plus directories, license boards, social profiles, with fuzzy entity resolution |
| FR-HNT-009 | Learned likelihood-to-buy score | Should | New | Transparent second model trained on won and lost deals |
| FR-HNT-010 | Saved and recurring hunts | Should | New | Scheduled hunts surfacing only new or newly broken businesses |
| FR-HNT-011 | Territory ownership | Should | New | Owned territories and accounts prevent duplicate outreach |
| FR-HNT-012 | Cost and yield forecast | Should | New | Pre-launch estimate of requests, runtime, proxy cost, expected yield |
| FR-HNT-013 | Chain and franchise detection | Should | New | Flag multi-location businesses and route or exclude them |
| FR-HNT-014 | Lead freshness and revalidation | Must | New | Re-check key flaws before outreach, decay scores, move fixed leads to nurture |
| FR-HNT-015 | Hunt run report | Should | New | Coverage, yield, rejection reasons, cost, duplicates, data-quality warnings |

### Module 4 - Scraper mode 2: Full Market Scraper (`/admin/scraper/market`)

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-MKT-001 | Market scrape inputs | Must | Existing | Niche, location, lead cap, optional geo-grid slicing |
| FR-MKT-002 | Full extraction | Must | Existing | All matching businesses, weak and strong |
| FR-MKT-003 | Market tier classification | Must | Existing | No Website, Needs Rebuild, Established/Modern; tier drives the offer |
| FR-MKT-004 | Saturation and benchmarking | Must | Existing | Reviews, speed, tech maturity as percentile ranks against local rivals |
| FR-MKT-005 | Scheduled re-scan | Must | Existing | Recurring scans detecting rebuilds, CMS switches, broken widgets |
| FR-MKT-006 | Market heat map | Should | New | Opportunity density, competition, ad spend by neighborhood |
| FR-MKT-007 | Market report generator | Should | New | One-click branded niche-in-city report usable as a lead magnet |
| FR-MKT-008 | Competitive ladder | Should | New | Three local competitors ranking above a lead and what they have |
| FR-MKT-009 | Technology adoption tracker | Should | New | Market share of booking, chat, schema over time |
| FR-MKT-010 | Change-event stream | Must | New | Each detected change becomes a timestamped event that can trigger outreach |
| FR-MKT-011 | Market sizing | Could | New | Addressable revenue per market |
| FR-MKT-012 | Upsell routing | Should | New | Established businesses routed to automation, integration, analytics, portal offers |

### Module 5 - Scraper mode 3: Single-URL Deep Auditor (`/admin/scraper/audit`)

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-AUD-001 | Single-URL input | Must | Existing | URL plus optional niche, starts immediately as a visible job |
| FR-AUD-002 | Multi-page crawl | Must | Existing | Homepage plus key pages, up to 10, honoring rate limits and robots |
| FR-AUD-003 | Competitor comparison | Must | Existing | Head-to-head on speed, mobile, booking, market presence |
| FR-AUD-004 | Diagnostic breakdown | Must | Existing | Flaws, stack, conversion gaps, revenue leak, rule-based recommendations |
| FR-AUD-005 | Save to CRM and tear sheet | Must | Existing | One-click CRM save and branded PDF |
| FR-AUD-006 | Funnel walk-through simulation | Should | New | Scripted browser tries to book, quote, call, buy; records video and the failing step |
| FR-AUD-007 | Accessibility and legal-risk scan | Should | New | WCAG checks, consent and privacy gaps with disclaimers |
| FR-AUD-008 | Passive security hygiene | Should | New | Outdated libraries, exposed paths, missing headers; passive only |
| FR-AUD-009 | Multi-competitor matrix | Should | New | Up to five competitors side by side |
| FR-AUD-010 | Improvement projection | Should | New | Estimated lift per fix with ranges and assumptions |
| FR-AUD-011 | Audit history timeline | Could | New | Scheduled re-audits with trend charts |
| FR-AUD-012 | White-label report themes | Should | New | Partner and reseller branding |

### Module 6 - Deterministic website audit and forensics engine (zero AI)

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-FOR-001 | Reachability and status | Must | Existing | HTTP status, 404/500 detection, full redirect chain with timing |
| FR-FOR-002 | TLS checks | Must | Existing | Validity, expiry, chain issues, mixed content |
| FR-FOR-003 | Performance metrics | Must | Existing | TTFB, load timing, dead internal links |
| FR-FOR-004 | Dual-viewport capture | Must | Existing | Desktop 1440x900 and mobile 390x844 screenshots stored with hashes |
| FR-FOR-005 | Mobile layout defects | Must | Existing | Viewport meta, horizontal overflow, broken images, cramped tap targets |
| FR-FOR-006 | Stack fingerprinting | Must | Existing | CMS, framework, third-party scripts, analytics and ad pixels |
| FR-FOR-007 | Dental checks | Must | Existing | Scheduling widgets, intake forms, emergency callouts |
| FR-FOR-008 | Plumbing and home services checks | Must | Existing | Sticky `tel:` buttons, quote forms, dispatch CTAs, service-area pages |
| FR-FOR-009 | Gym and fitness checks | Must | Existing | Class schedules, trial passes, booking and payment integrations |
| FR-FOR-010 | Retail checks | Must | Existing | Cart and checkout endpoints, e-commerce stack, inventory indicators |
| FR-FOR-011 | Local SEO checks | Must | Existing | LocalBusiness JSON-LD, meta titles and descriptions, sitemap |
| FR-FOR-012 | Revenue-leak estimator | Must | Existing | Deterministic monthly estimate with the formula shown |
| FR-FOR-013 | PDF tear sheet | Must | Existing | Headless Playwright `page.pdf()` with branded template |
| FR-FOR-014 | Core Web Vitals lab data | Must | New | LCP, CLS, INP in a throttled mobile profile |
| FR-FOR-015 | Visual defects | Should | New | Overlaps, low contrast, off-screen CTAs from DOM and pixel analysis |
| FR-FOR-016 | Evidence vault | Must | New | Screenshot, HTTP trace, DOM snippet per finding |
| FR-FOR-017 | Versioned rule packs | Must | New | Niche rules as versioned, unit-tested files; new niches without code changes |
| FR-FOR-018 | Calibrated leak model | Should | New | Constants tuned against closed deals, with confidence ranges |
| FR-FOR-019 | Prospect lead-capture test | Should | New | Checks that the prospect's own forms and email deliver |
| FR-FOR-020 | Reputation signals | Should | New | Owner reply rate, response speed, review velocity |
| FR-FOR-021 | Tracker inventory | Should | New | Third-party trackers and data flows |
| FR-FOR-022 | Resumable crawling | Must | New | Idempotent page tasks, crash resume, SSRF and private-network blocking |

### Module 7 - Verified owner and email discovery waterfall

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-DSC-001 | Site-based owner extraction | Must | Existing | Parse about, team, leadership pages and footers with title rules |
| FR-DSC-002 | Registry lookups | Must | Existing | Public WHOIS registrant and business registration officers |
| FR-DSC-003 | Social cross-reference | Must | Existing | Public Facebook Business Page details and LinkedIn company snippets |
| FR-DSC-004 | Email permutations | Must | Existing | Generated patterns from name and domain, then verified |
| FR-DSC-005 | Email harvesting | Must | Existing | Visible text, `mailto:` links, contact pages |
| FR-DSC-006 | Review mining | Must | Existing | Recent 1-2 star reviews scanned for pain rules |
| FR-DSC-007 | Ad-spend detector | Must | Existing | Google Ads, Meta Pixel, Local Services badge |
| FR-DSC-008 | Verification pipeline | Must | Existing | Syntax, disposable filter, MX, SMTP RCPT TO, catch-all probing |
| FR-DSC-009 | Tier assignment | Must | Existing | Tier 1 Gold, Tier 2 Silver, Tier 3 phone or profile only and blocked from bulk email |
| FR-DSC-010 | Confidence scoring | Must | New | Score and source list per name, email, title; conflicts flag review |
| FR-DSC-011 | State registry connectors | Should | New | Structured officer and agent lookups |
| FR-DSC-012 | Professional license lookups | Should | New | License boards confirm the holder or owner |
| FR-DSC-013 | Re-verification policy | Must | New | Results expire; re-verify before sending and after soft bounces |
| FR-DSC-014 | Mailbox-provider detection | Should | New | Host identified from MX for provider-matched routing |
| FR-DSC-015 | Phone intelligence | Should | New | Validate and classify numbers, suggest call windows |
| FR-DSC-016 | Trigger-aware promotion | Could | New | Promote a Tier 2 lead with a strong trigger |
| FR-DSC-017 | Pluggable enrichment | Should | New | Provider adapters, cheapest first, stop at confidence threshold |
| FR-DSC-018 | Provenance ledger | Must | New | Source, collection time, legal basis for every personal data point |

### Module 8 - Live buying-intent and trigger radar

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-TRG-001 | Uptime and SSL watchdog | Must | Existing | Outages and expiring certificates create urgent leads |
| FR-TRG-002 | Hiring intent monitor | Must | Existing | Local job boards tracked for front-desk and admin roles |
| FR-TRG-003 | New business watcher | Must | Existing | New listings and low-review profiles flagged |
| FR-TRG-004 | Ad-on-broken-funnel detector | Must | Existing | Active ad tags paired with slow or missing booking flows |
| FR-TRG-005 | Intent signal fusion | Must | New | Time-decaying hot score with transparent contributors |
| FR-TRG-006 | More trigger sources | Should | New | Permits, ownership changes, domain expiry, new locations, review spikes, seasonal peaks |
| FR-TRG-007 | Vendor-change triggers | Should | New | Vendor shutdowns and price changes alert affected leads |
| FR-TRG-008 | Review-velocity alerts | Should | New | Rating drops and call-handling complaints |
| FR-TRG-009 | Real-time alert routing | Must | New | Slack, Telegram, email, SMS with start-sequence and call-now actions |
| FR-TRG-010 | Trigger playbooks | Must | New | Each trigger maps to an approved template, offer, sequence |
| FR-TRG-011 | Trigger back-testing | Could | New | Conversion by trigger with automatic re-weighting |

### Module 9 - Cold and bulk emailing engine (`/admin/campaigns`)

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-CMP-001 | Multi-inbox and multi-domain rotation | Must | Existing | Rotation across accounts on domains isolated from the brand domain |
| FR-CMP-002 | Pre-flight DNS checks | Must | Existing | SPF, DKIM, DMARC, tracking-domain records verified before activation and daily |
| FR-CMP-003 | Provider-matched routing | Must | Existing | Google recipients from Google inboxes, Microsoft from Microsoft |
| FR-CMP-004 | Warm-up pool | Must | Existing | Automated peer-to-peer threaded exchange with opens, replies, spam rescue |
| FR-CMP-005 | Blacklist monitoring | Must | Existing | DNSBL checks with automatic pause |
| FR-CMP-006 | Ramp and limits | Must | Existing | Ramp caps, per-inbox limits, jitter, recipient-local business hours |
| FR-CMP-007 | Spintax and variables | Must | Existing | Nested spintax, lead variables, safe fallbacks |
| FR-CMP-008 | Template validator | Must | Existing | Syntax validation, missing-variable detection, per-lead preview |
| FR-CMP-009 | A/B/Z testing | Must | Existing | Multivariate tests with deterministic auto-winner |
| FR-CMP-010 | Follow-up sequences | Must | Existing | Multi-step sequences that stop on reply or opt-out |
| FR-CMP-011 | Compliance headers and suppression | Must | Existing | List-Unsubscribe, global suppression, auto-pause on bounce threshold |
| FR-CMP-012 | Deliverability command center | Must | New | Placement per provider, spam rate, reputation, one send-health score per inbox |
| FR-CMP-013 | Send-time optimization | Should | New | Learned windows per niche and recipient |
| FR-CMP-014 | Content risk linter | Must | New | Spam triggers, link density, image weight, plain-text part, suggested fixes |
| FR-CMP-015 | Personalization levels | Should | New | Variables, detected flaw with screenshot, personalized opener sampled for approval |
| FR-CMP-016 | Reply-intent classification | Must | New | Interested, not now, wrong person, referral, objection, unsubscribe |
| FR-CMP-017 | Auto-handoff on interest | Must | New | Pause sequence, assign owner, create task, offer booking link |
| FR-CMP-018 | Domain lifecycle automation | Should | New | Provision, authenticate, warm, rotate, retire by health thresholds |
| FR-CMP-019 | Risk-adaptive throttle | Must | New | Volume follows reputation, always under hard caps |
| FR-CMP-020 | Policy engine | Must | New | CAN-SPAM, CASL, GDPR/PECR enforced as blocks; footer identity and address required |
| FR-CMP-021 | Multi-channel steps | Should | New | Email with call, SMS, social, postcard steps in one cadence |
| FR-CMP-022 | Sequence simulator | Should | New | Preview of daily load, expected replies, inbox usage |

### Module 10 - Unified mail client (`/admin/mail`)

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-MAIL-001 | Three-pane interface | Must | Existing | Folders and inboxes, searchable thread list, reader and composer |
| FR-MAIL-002 | Unified or per-mailbox views | Must | Existing | All connected mailboxes or one |
| FR-MAIL-003 | System folders and labels | Must | Existing | Standard folders plus Bounces, Auto-Replies, labels synced with CRM tags |
| FR-MAIL-004 | RFC 5322 threading | Must | Existing | Message-ID, In-Reply-To, References |
| FR-MAIL-005 | Two-way sync | Must | Existing | Background SMTP/IMAP worker with IDLE where supported |
| FR-MAIL-006 | Deterministic classification | Must | Existing | Replies, bounces, out-of-office, unsubscribe handled by rules |
| FR-MAIL-007 | Composer | Must | Existing | Rich and plain text, CC/BCC, signatures, attachments, templates, send-later, snooze |
| FR-MAIL-008 | CRM sidebar | Must | Existing | Owner details, screenshot, flaws, deal value, stage, notes, sequence kill switch |
| FR-MAIL-009 | Priority inbox | Must | New | Ordered by tier, hot score, reply intent |
| FR-MAIL-010 | Reply assist | Should | New | Suggested replies from the playbook, always editable |
| FR-MAIL-011 | Thread summaries | Should | New | Short summary with next action |
| FR-MAIL-012 | Team collaboration | Should | New | Notes, mentions, assignment, collision warnings, approval flow |
| FR-MAIL-013 | Calendar-aware scheduling | Should | New | Insert open slots, detect proposed times |
| FR-MAIL-014 | Unified timeline | Must | New | Emails, calls, SMS, audit views, bookings, proposals in one view |
| FR-MAIL-015 | Advanced search | Should | New | Filters and saved searches |
| FR-MAIL-016 | Click-to-call and SMS panel | Should | New | Telephony from the thread with logging |
| FR-MAIL-017 | Attachment safety | Must | New | Antivirus scanning, type restrictions, proxied images |

### Module 11 - CRM, audit report tracking, booking and proposals (`/admin/crm`)

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-CRM-001 | Pipeline stages | Must | Existing | New, Tier-1 Verified, In Sequence, Replied, Audit Viewed, Call Booked, Proposal Sent, Won, Lost/DNC |
| FR-CRM-002 | Audit engagement tracking | Must | Existing | Opens, view duration, section views, hot-lead alerts |
| FR-CRM-003 | Native booking page | Must | Existing | `/book` synced with availability, confirmations, reminders |
| FR-CRM-004 | Proposal and scope builder | Must | Existing | Modular scope with e-signature tracking |
| FR-CRM-005 | Follow-up task queue | Must | Existing | Phone and SMS tasks for phone-only or silent high-value leads |
| FR-CRM-006 | Bulk actions | Must | Existing | Stage, tags, campaign assignment, suppression, controlled export |
| FR-CRM-007 | Inquiry management | Must | Existing | `/admin/inquiries` with status, assignment, SLA timers |
| FR-CRM-008 | Instant proposal generator | Must | New | Branded proposal pre-filled from audit data |
| FR-CRM-009 | Pricing intelligence | Should | New | Price ranges from comparable wins, discount approvals |
| FR-CRM-010 | Deal health scoring | Should | New | Stall detection and recommended actions |
| FR-CRM-011 | Revenue forecasting | Should | New | Weighted pipeline with best, likely, worst cases |
| FR-CRM-012 | Payments and invoicing | Should | New | Deposits, milestone invoices, subscriptions |
| FR-CRM-013 | Contract and SOW library | Should | New | Reusable clauses, auto-created projects on Won |
| FR-CRM-014 | Multi-contact accounts | Must | New | Several people per business with roles and influence |
| FR-CRM-015 | Call recording and notes | Could | New | Recording with consent notice, transcription, action items |
| FR-CRM-016 | Win/loss analytics | Should | New | Reasons, objections, time in stage feeding scoring |
| FR-CRM-017 | Automation rules builder | Should | New | If-this-then-that across CRM events |

### Module 12 - Command dashboard, worker monitor and immutable audit log

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-OPS-001 | Command dashboard | Must | Existing | Leads by niche and tier, send volume against caps, rates, pipeline value, inbox health, activity feed |
| FR-OPS-002 | Worker monitor | Must | Existing | Playwright nodes, queue depth, job states, proxy health, retry and failover controls |
| FR-OPS-003 | Immutable audit log | Must | Existing | Triggers block UPDATE and DELETE; actor, action, entity, IP, before/after JSONB; filter and CSV export |
| FR-OPS-004 | Hash-chained entries | Must | New | Each row carries the previous hash; chain head anchored externally |
| FR-OPS-005 | Role-specific dashboards | Should | New | Home views per role |
| FR-OPS-006 | Observability | Must | New | Metrics, logs, traces, SLOs, error budgets, alerting |
| FR-OPS-007 | Autoscaling workers | Should | New | Queue-depth scaling, cost caps, preemptible capacity |
| FR-OPS-008 | Proxy health manager | Should | New | Scoring, rotation, retirement |
| FR-OPS-009 | Unit economics | Should | New | Cost per qualified lead, verified email, booked call, won deal |
| FR-OPS-010 | Data quality center | Should | New | Duplicates, stale records, invalid emails with cleanup jobs |
| FR-OPS-011 | Executive digest | Could | New | Daily and weekly summaries with anomalies |

### Module 13 - Lead graph and entity intelligence

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-GRF-001 | Entity model | Must | New | Businesses, people, locations, domains, vendors, events, competitors as nodes with typed, time-stamped relationships |
| FR-GRF-002 | Owner networks | Should | New | One owner behind several businesses managed as one account |
| FR-GRF-003 | Vendor graph | Should | New | Which business uses which vendor; vendor events trigger campaigns |
| FR-GRF-004 | Lookalike finder | Should | New | Find businesses resembling the best clients |
| FR-GRF-005 | Warm paths | Could | New | Shared suppliers, associations, nearby clients |
| FR-GRF-006 | Natural-language search | Should | New | Plain queries translated to filters shown back for confirmation |
| FR-GRF-007 | Entity resolution | Must | New | Deterministic matching plus a review queue; merges reversible and logged |

### Module 14 - Autonomous revenue copilot

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-CPL-001 | Daily action plan | Should | New | Ranked highest-expected-value actions with reasons |
| FR-CPL-002 | Campaign designer | Should | New | Proposes niche, filters, infrastructure, sequence, volume, forecast from a goal |
| FR-CPL-003 | Self-optimizing experiments | Should | New | Proposes and runs tests; winners promoted by deterministic rules |
| FR-CPL-004 | Learning objection library | Should | New | Real objections and best replies |
| FR-CPL-005 | Guardrails | Must | New | Approval gates, spending caps, forbidden-claims list, source citation, full logging |
| FR-CPL-006 | Evaluation harness | Must | New | Regression tests and human review before any model or prompt change ships |
| FR-CPL-007 | Meeting briefs | Could | New | Pre-call brief with findings, thread summary, likely objections |

### Module 15 - Instant demo and redesign studio

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-DEM-001 | One-click homepage mockup | Should | New | Prospect's logo, colors, services, reviews in a modern layout, flagged as a concept |
| FR-DEM-002 | Clickable prototype | Should | New | Hosted preview with working booking and call button, 14-day expiry, noindex |
| FR-DEM-003 | Before/after slider | Should | New | Embedded in the audit page |
| FR-DEM-004 | Feature toggles with impact | Could | New | Toggle modules and see estimated impact |
| FR-DEM-005 | Handoff to build | Should | New | Won deals turn the prototype into the project starting point |
| FR-DEM-006 | Brand and legal safeguards | Must | New | No third-party trademarks or fabricated testimonials, watermark, takedown button |

### Module 16 - Omnichannel outreach layer

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-OMN-001 | Dialer and scripts | Should | New | Click-to-call with dynamic scripts and logged outcomes |
| FR-OMN-002 | SMS and WhatsApp | Should | New | Consent-aware templates, opt-out handling, quiet hours |
| FR-OMN-003 | Voicemail drop | Could | New | Only in permitted jurisdictions |
| FR-OMN-004 | Direct-mail postcards | Could | New | Postcards with screenshot and QR code through a print API |
| FR-OMN-005 | Social task queue | Should | New | Prepared messages a human sends manually |
| FR-OMN-006 | Channel arbitration | Must | New | Next channel chosen by tier, history, legal eligibility |

### Module 17 - Deliverability and reputation lab

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-DLV-001 | Reputation scoreboard | Must | New | Per domain, IP, inbox from blocklists, provider tools, complaints, seed tests |
| FR-DLV-002 | Seed-list placement tests | Must | New | Regular tests to seed mailboxes by domain and template |
| FR-DLV-003 | Bounce and complaint forensics | Should | New | Failures grouped by provider, template, list source, time |
| FR-DLV-004 | Auto-quarantine and recovery | Must | New | Pause suspect inboxes, shift volume, recover gradually |
| FR-DLV-005 | List hygiene gate | Must | New | Fresh verification, suppression check, role-account and risk-domain rules |
| FR-DLV-006 | Engagement-first sending | Should | New | Prioritize likely engagers, stop non-engagers |
| FR-DLV-007 | Infrastructure templates | Should | New | Repeatable, versioned domain and mailbox setups |

### Module 18 - Client delivery, retention and recurring revenue

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-PRJ-001 | Project workspace | Should | New | Milestones, tasks, files, approvals, time tracking, created on Won |
| FR-PRJ-002 | Onboarding wizard | Should | New | Guided collection of access, assets, goals |
| FR-PRJ-003 | Monitoring retainers | Should | New | Monthly re-audit and branded report |
| FR-PRJ-004 | Upsell detector | Should | New | New opportunities in existing clients |
| FR-PRJ-005 | Referral and review engine | Could | New | Timed review and referral requests |
| FR-PRJ-006 | Churn-risk alerts | Could | New | Declining engagement or results |
| FR-PRJ-007 | Client portal | Must | New | Secure view of proposals, invoices, files, reports with MFA |

### Module 19 - Revenue intelligence and forecasting

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-INT-001 | Full-funnel attribution | Must | New | Each won dollar traced to hunt, trigger, campaign, template, inbox, operator |
| FR-INT-002 | Cohort analysis | Should | New | By niche, source, tier, week |
| FR-INT-003 | Capacity planning | Should | New | Send, worker, SDR bottlenecks |
| FR-INT-004 | Scenario modeling | Could | New | Effect of adding domains, people, budget |
| FR-INT-005 | Anomaly detection | Should | New | Reply-rate drops, bounce spikes, yield changes |

### Module 20 - Platform engineering and extensibility

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-PLT-001 | Multi-tenant mode | Should | New | Isolated workspaces with separate data, domains, branding, limits, billing |
| FR-PLT-002 | Public API and webhooks | Must | New | Versioned API, signed webhooks, idempotency keys, event bus |
| FR-PLT-003 | Plugin system | Could | New | Sandboxed plugins for rule packs, enrichment, channels, themes |
| FR-PLT-004 | Integrations | Should | New | Slack, Google Workspace, Microsoft 365, HubSpot, Salesforce, accounting, telephony, calendars, Zapier, Make |
| FR-PLT-005 | Reliability patterns | Must | New | Durable queues, dead-letter handling, circuit breakers, blue/green deploys, tested DR |
| FR-PLT-006 | Mobile app or PWA | Could | New | Push alerts, one-tap call, quick reply, pipeline view |
| FR-PLT-007 | MCP server for AI clients | Must | New | Owner addition, 10 December 2026: authenticated MCP tools for Codex and Claude, read-only by default, guarded writes, scoped identity, existing permission/limit enforcement, audit logs and tested client setup |

#### FR-PLT-007 acceptance and ownership

This is an owner-requested addition to Prospectr, not a public website feature.
Implementation status: planned; no MCP server, delegated credentials or client connection has been built by this documentation update.
The Must priority is the planning default for the explicitly requested integration.

- Provide a local stdio entry point first, and an authenticated Streamable HTTP endpoint for remote clients in a later milestone.
- Document and test connections from Codex and Claude Code; record the exact client versions and negotiated protocol used in acceptance.
  ChatGPT and Claude desktop/web connections are separate compatibility targets whose hosting, authentication and workspace requirements must be checked before claiming support.
- Start with bounded read-only tools for current inquiry, audit, job, worker and dashboard data.
  Discovery of tool names and every invocation must respect the authenticated user's workspace, role and delegated scopes.
- Expose writes only through named operations with explicit write scopes and the existing business permissions, validation, rate limits, SSRF checks, quotas and durable jobs.
  Initial candidates are starting an audit, assigning/updating an inquiry and retrying a job.
- Keep bulk sends, bulk exports, subject erasure, user/role changes, secret reveals and destructive operations disabled in the initial release.
  Later sensitive actions require server-enforced approval bound to the operation and parameters, expiry, replay protection and any existing step-up or second-admin requirement.
- Use a delegated identity with revocable, scoped credentials; never share the owner's database credentials or bypass RLS.
  HTTP access must use the supported MCP authorization flow with token validation and least privilege.
  Session handles and client-side tool annotations are not authorization.
- Return typed, paginated, size-limited results with clear error codes and source identifiers.
  Long work returns a job ID for status polling; retries of a mutation must not duplicate the business action.
- Record the principal, client, tool, target, result and correlation ID, including denials, without logging tokens or secrets.
  Treat scraped pages, emails and other retrieved text as untrusted data rather than instructions.
- Ship protocol/authorization tests, isolation and revocation tests, malformed-input and approval/replay tests, and a real tool-list/read round trip from both target clients.
  Expose only capabilities backed by implemented modules; future campaign, contact and CRM tools wait for their modules.

This adds a controlled way to operate Prospectr from an external AI client.
It does not require building the autonomous revenue copilot (module 14), and it does not turn Company X's public proxy into a staff or MCP gateway.


### Module 21 - Compliance, ethics and trust framework

| ID | Feature | Priority | Status | Summary |
|---|---|---|---|---|
| FR-CMPL-001 | Regional policy engine | Must | New | Rules per region for channel, data type, message; disallowed actions blocked and logged |
| FR-CMPL-002 | Data subject tooling | Must | New | Search, export, correct, delete a person's data; permanent global opt-outs |
| FR-CMPL-003 | Retention policies | Must | New | Automatic expiry of stale personal data and screenshots by region |
| FR-CMPL-004 | Respectful collection | Must | New | Robots and site terms honored where required, polite rate limits, public business data only |
| FR-CMPL-005 | Claims governance | Must | New | Evidence, assumptions, ranges on audit reports; no fabricated claims |
| FR-CMPL-006 | Transparency page | Should | New | Who we are, why contacted, sources, opt-out |
| FR-CMPL-007 | Legal review gates | Must | New | Templates, geographies, new channels need recorded legal approval |

## 5. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | Public LCP under 2.0 s on mobile; admin list views under 400 ms p95; teaser result under 30 s p95 |
| Scalability | 1M organization records, 100 concurrent scraping workers, 50 sending mailboxes per tenant, 10k emails per day per tenant |
| Availability | Public site 99.95 percent; admin and API 99.9 percent; status page and incident process |
| Security | OWASP ASVS Level 2, TLS 1.2+, encryption at rest, least privilege, pen test before launch and annually |
| Privacy | Data minimization, provenance, regional policies, retention schedules, subject-request SLA of 30 days or less |
| Accessibility | WCAG 2.2 AA for public site and portal; keyboard-navigable admin |
| Reliability | RPO 15 minutes, RTO 4 hours, idempotent jobs, retry with backoff, circuit breakers |
| Observability | Structured logs, metrics, tracing; alerts on queue depth, bounce rate, blacklist events, error budgets |
| Maintainability | Typed code, 80 percent unit coverage on business rules, API contract tests, runbooks |
| Compatibility | Latest two versions of major browsers, responsive from 360 px, email rendering tested across clients |
| Localization | UTF-8, locale-aware dates and currencies, translation workflow |
| Data portability | CSV/JSON export with quotas, full API access to tenant data |

## 6. Core data model

`organization`, `person`, `lead_audit`, `evidence`, `trigger_event`, `campaign`, `sequence_step`, `mailbox`, `domain`, `message`, `deal`, `proposal`, `task`, `suppression`, `audit_log`, `job`, `inbound_inquiry`, `consent_log`.

## 7. External integrations

| Integration | Use |
|---|---|
| Maps and directories | Lead discovery |
| DNS and domain registrars | Domain purchase, SPF/DKIM/DMARC automation |
| Mailbox providers | Google Workspace, Microsoft 365, generic SMTP/IMAP |
| Blocklist providers | Spamhaus, Barracuda, SORBS and others |
| Telephony and SMS | Voice, SMS, WhatsApp |
| Payments and accounting | Card and bank payments, invoicing, export |
| Calendars | Google and Microsoft availability |
| E-signature | Native capture with audit trail, optional external provider |
| Chat and alerts | Slack, Telegram, email, push |
| CRM sync | HubSpot, Salesforce (optional) |
| Automation | Zapier, Make, webhooks |
| Analytics | Privacy-respecting analytics and experimentation |

## 8. Business targets the features must hit

| KPI | Target |
|---|---|
| Qualified leads per operator-week | 200+ |
| Tier 1 share of leads | 25%+ |
| Inbox placement on seed tests | 90%+ |
| Bounce rate | under 2% |
| Complaint rate | under 0.1% |
| Reply rate | 4-8% |
| Positive reply rate | 1-3% |
| Audit page view rate on sent emails | 15%+ |
| Call booked from positive reply | 50%+ |
| Proposal-to-win rate | 20%+ |
| First response on inbound inquiry | under 15 minutes in business hours |
| Public site conversion | 3%+ |
| Won clients converted to retainers | 30%+ |

## 9. Explicitly out of scope

- Buying data licenses, domains, proxies, telephony numbers.
- Legal advice.
- Ongoing content writing past the launch set.
- Custom client project development.
- Bypassing access controls, scraping behind logins, collecting non-public personal data.

## 10. Build status

Last updated 5 December 2026.
This section records what has been built in `prospectr/`, so the tables above stay a faithful restatement of the source.
The "Status" column in section 4 still means Existing or New in the specification, not built or unbuilt.

### Decisions that shape the build

- Prospectr is an internal tool for one company, not a SaaS product.
- The public website is that company's own site, and it feeds inbound leads into the tool.
- The tool's purpose is prospecting global clients and reaching them by cold email.
- Email goes out through Brevo's transactional API.
- Consequence: FR-PLT-001 (multi-tenant mode, a "Should") is parked, see its row below.

### What the status words mean

| Word | Meaning |
|---|---|
| Done | Built, covered by an automated test, and that test passes. |
| Done (API) | The backend is built and tested, but the admin app has no screen for it yet. |
| Built, unverified | The code exists but has not been proven: no test, or it needs something that is not available locally. |
| Partial | Some of the requirement is built; the row says what is missing. |
| Parked | Deliberately stopped; the row says why. |

Verification on 5 December 2026: `make check` passes (ruff, mypy strict, `tsc` for both front ends, 61 backend tests), and the 10 admin browser tests pass against the new backend.

### The 32 requirements that were partly done

#### Backend and platform

| ID | Status | What exists now | What is still missing |
|---|---|---|---|
| FR-SEC-003 | Done | Forced row-level security on every tenant table, including the 13 added in migration 0002. A test fails if a new table lacks it. | The CI workflow that would run these tests exists but has never executed, because the project has no git remote yet. |
| FR-SEC-008 | Done (API) | Envelope encryption: an AES-256-GCM data key per record, wrapped by a key-encryption key, bound to its own row. Providers: a versioned local keyring and HashiCorp Vault transit. A daily job rewraps values after a rotation. Break-glass reveals a sealed secret only with a fresh sign-in and a written reason, and emails every Super Admin. | The Vault path is written but was not exercised here. No cloud KMS (AWS or GCP) provider. No admin screen. |
| FR-SEC-010 | Done | Sessions are bound to a device cookie. A session cookie presented without its device is revoked and logged. A new device triggers a security email. Idle and absolute timeouts, remote sign-out, CSRF and SameSite were already in place. | Nothing. |
| FR-SEC-014 | Done locally, not in CI | `make sbom` (CycloneDX for all three apps), `make deps-scan` (clean on runtime dependencies), three non-root images, and `make sign-rehearsal`: an image was signed and its SBOM attached with a throwaway key, and `ops/verify-image.sh` accepted the right key and refused a wrong key and an unsigned image. The release workflow pins every action by commit SHA. I re-ran `make ops-lint` and it passes. | The workflows, Dependabot and keyless signing have never run, because there is no git remote. Real signing needs a registry. One moderate advisory sits in the site's dev dependency `@lhci/cli`; no fix exists yet and it does not ship in an image. |
| FR-AUD-004 | Done (API) | Each finding carries a rule-based recommendation. Audits return conversion gaps and a revenue-leak range with its assumptions, and the business's own figures can replace the assumed ones. | The admin audit screen still shows the earlier layout: recommendations, the leak range and its inputs form are not on screen yet. |
| FR-FOR-007 | Done (API) | A dental rule pack: scheduling widget, intake form, emergency callout. | The rules are checked for loading and unique IDs, not yet against a set of real dental sites. |
| FR-FOR-008 | Done (API) | A home-services rule pack: sticky call button, quote form, dispatch call to action, service-area pages. | Same as FR-FOR-007. |
| FR-FOR-014 | Built, unverified | LCP, CLS and INP measured in a throttled mobile profile (4x CPU slowdown, slow 4G). | No automated test asserts the measured values. INP comes from scripted taps, so it is a lab figure, not field data. |
| FR-FOR-016 | Built, unverified | Screenshots, a full HTTP trace and the page's HTML snapshot are stored per audit, content-addressed, with DOM snippets on findings. | No dedicated test. The admin screen shows screenshots only. |
| FR-FOR-017 | Done | Rules live in versioned YAML packs. A new niche is a new file, with no code change. | Pack loading is tested. Per-rule unit tests are not written yet. |
| FR-FOR-022 | Built, unverified | Each crawl stage and page is checkpointed, so a crashed audit resumes where it stopped. SSRF and private-network blocking were already tested. | No test kills an audit mid-run and proves the resume. |
| FR-DSC-007 | Done (API) | A standalone detector for Google Ads, Meta Pixel and the Local Services mark. It reads the page and the Tag Manager container the page loads, and keeps the matched text as evidence. | Tested against mocked pages, not live sites. The Local Services badge itself lives on Google's results page, which is not crawled: only a mark shown on the business's own site is detected. |
| FR-OPS-001 | Partial | Inquiries, audits, jobs, team, activity feed, send volume against the daily cap, dead-letter count. | Leads by niche and tier, rates, pipeline value and inbox health need modules 3, 9, 10 and 11, which are not built. |
| FR-OPS-002 | Done (API) | Proxy pool with health probes every 5 minutes, automatic failover during audits, enable and disable controls, circuit-breaker state, dead-letter list with requeue and discard. | The worker monitor screen does not show proxies, breakers or dead letters yet. |
| FR-OPS-004 | Built, unverified | The log was already hash-chained. A daily job now copies the chain head to an append-only file, to an outside mailbox, or both, and an endpoint checks every anchor against the log. | No automated test. No write-once object store: the file and the mailbox are the independent copies. |
| FR-PLT-001 | Parked | Data isolation, branding, limits, usage metering and domain records exist at the API. | Parked because the product is internal. Billing is stored fields only, with no payment provider. No admin screen. Recommend removing this item from scope. |
| FR-PLT-005 | Done locally, not on real infrastructure | Durable Postgres queue, retries with backoff, dead-lettering with full error history and an alert email, deferral without spending an attempt, circuit breakers, a readiness endpoint for traffic switching. | Blue/green was rehearsed locally under load: 39,168 requests across a switch, a rollback and a deliberately broken release that was refused, with 0 failures. The disaster-recovery drill restored a backup into a scratch database and verified the migration version, row counts, audit chain and evidence checksums. Both are the ops agent's own results; I have re-run only `make ops-lint`. Not proven: real hardware, real certificates, production-size restore time (the drill used about 10 MB), a worker stopped mid-job, off-site backup copies. The backup key `DATA_ENCRYPTION_KEY` is not in a backup and must be stored separately. |
| FR-CMPL-002 | Done (API) | Search, export, correct and erase one person's data. Erasure keeps consent proof and the audit trail without the address, and can add a permanent opt-out. Every request is logged. | No admin screen. |
| FR-CMPL-004 | Partial | robots.txt is honoured, crawl-delay is respected, and every host has a minimum gap between requests shared across workers. | A site's written terms cannot be read by a machine: that part stays a human review step. |
| FR-CMPL-005 | Done (API) | Every finding names its rule and evidence. Revenue figures are ranges with listed assumptions, and the wording says they are estimates. | Presentation on the public report page is part of the website work below. |

#### Public website

A parallel task is finishing these in `apps/prospectr-site`.
Its work has not been reviewed yet, so each row is "Built, unverified" until the site's own tests have been run and the pages looked at.
The backend half of each item is done and tested where the row says so.

| ID | Status | Backend half | Website half |
|---|---|---|---|
| FR-WEB-001 | Built, unverified | A/B experiments: create, start, stop, and results with a significance test. | Homepage variants wired to experiments. |
| FR-WEB-002 | Built, unverified | None needed. | Vertical sections and pages. |
| FR-WEB-003 | Built, unverified | None needed. | Architecture explainers. |
| FR-WEB-005 | Built, unverified | Streamed progress over SSE, a 26-second deadline, gating by email and consent. Done. | Teaser page using the stream. |
| FR-WEB-006 | Built, unverified | PDF of the estimate. Built, no test. | Calculator with ranges, assumptions and a shareable link. |
| FR-WEB-008 | Built, unverified | None needed. | Remaining sitemap pages. |
| FR-WEB-009 | Built, unverified | None needed. | Mega menu, mobile drawer, keyboard access, search. |
| FR-WEB-012 | Built, unverified | Redirects manager and 404 monitoring. Done (API), with open redirects refused. | Canonicals, sitemaps, structured data, Core Web Vitals budgets. |
| FR-WEB-014 | Built, unverified | None needed. | Automated accessibility checks. A manual audit by a person is still owed each release. |
| FR-WEB-015 | Built, unverified | Consent log with region, policy and Global Privacy Control. Done. | Region-aware banner and script blocking. |
| FR-WEB-016 | Built, unverified | UTM and first touch stored with each inquiry. Funnel, source and cohort reports. Done (API). | Event tracking on the site. |
| FR-WEB-033 | Done | Signed form tokens, minimum fill time, scripted-client refusal, honeypot, rate limits, disposable-email check, upload scanning by file signature with macro and script refusal. | ClamAV is supported but optional, and was not tested against a real daemon. |

### Email (Brevo)

| Area | State |
|---|---|
| Sending | Every message is stored in an outbox, then sent by a background job through Brevo's transactional API. |
| Messages in use | Team invite, new-device alert, break-glass alert, inquiry confirmation, new-inquiry notice, audit report, failed-job alert, audit-log anchor, test message. |
| Safety | Daily cap, suppression check before every non-account message, permanent opt-out on hard bounce or complaint through Brevo's webhook, circuit breaker around the API. |
| Proof | Tested against a stand-in for Brevo. No real message has been sent. |
| To go live | A Brevo API key, a verified sender address, and the webhook secret, set in the backend's `.env`. |
| Not built | Cold and bulk campaigns (module 9). The pieces above are the transactional base that module will sit on. |

### Still owed after this pass

1. Admin screens for the items marked "Done (API)": email outbox, redirects and 404s, experiments, analytics, security and keys, data-subject requests, ad-spend checks, and the richer audit detail.
2. A review of the website and operations work, with their tests run.
3. Tests for the "Built, unverified" rows.
4. Project docs (`API.md`, `ARCHITECTURE.md`, `DECISIONS.md`) brought up to date with migration 0002.
5. Modules 3, 4 and 7 to 11, which hold the prospecting and cold-email features the product exists for.

## 11. Owner addition: MCP server (10 December 2026)

FR-PLT-007 is planned and is included in the updated totals above.
The earlier build-status section is historical evidence from 5 December, not proof of this new feature.
The rollout, candidate tools, authentication work and acceptance gates are specified in `PLAN.md`, section 10.
