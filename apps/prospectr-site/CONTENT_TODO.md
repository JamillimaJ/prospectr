# Content the business still has to supply

Nothing on the site is invented.
Where a fact was missing, the code holds a marked placeholder instead.
This file lists every one of them and where to change it.

## 1. Company details - `src/content/company.ts`

Every value that starts with `[TODO` is a placeholder.
Placeholder contact details are hidden from visitors.
Placeholder legal details show in highlighted square brackets on the draft legal pages.

| Field | What is needed | Where it shows |
|---|---|---|
| `siteUrl` (or `VITE_SITE_URL` at build time) | The live origin, for example `https://www.yourdomain.com` | Canonical links, Open Graph URLs, `robots.txt`, `sitemap.xml`, JSON-LD |
| `legalEntity` | Registered legal entity name | Footer, privacy, terms, how we found you, Organization JSON-LD |
| `registration` | Company number and jurisdiction | Privacy policy |
| `postalAddress` | Registered postal address | Footer, contact, privacy, how we found you |
| `contactEmail` | Public contact address | Contact page, terms, Organization JSON-LD |
| `privacyEmail` | Address for data requests | Privacy policy, how we found you |
| `phone` | Public phone number, or leave as is to hide it | Contact page |
| `governingLaw` | Governing law and courts | Terms |
| `legalReviewedOn` | Date of the legal review | Top of every legal page |
| `replyPromise` | Response-time commitment such as "within one working day", or keep `null` | Contact page, thank-you page |
| `outreachSources` | The real public sources used to find businesses | How we found you |
| `retention.teaserResults`, `retention.inquiries` | Retention periods | Privacy policy |
| `subprocessors` | Hosting, email delivery and other processors | Privacy policy |
| `legalDraft` | Set to `false` only after legal sign-off | Removes the draft notice and `noindex` from the four legal pages, and adds them to the sitemap |

## 2. Legal pages - need a lawyer

`/privacy`, `/terms`, `/cookies` and `/how-we-found-you` open with a "Draft pending legal review" notice and are `noindex` while `company.legalDraft` is `true`.
Three passages are inline placeholders written in the route files, not in `company.ts`:

- `src/routes/privacy.tsx`: legal bases per purpose and region.
- `src/routes/privacy.tsx`: the data protection authority to name.
- `src/routes/terms.tsx`: limitation of liability wording.

## 3. Statements to confirm before launch

These describe how the business operates.
They follow the product requirements, but nobody has verified them against day-to-day practice.

- `/how-we-found-you`: "We do not buy contact lists", "we follow the instructions site owners publish for automated visitors", "we keep our request rate low".
- `/how-we-found-you` and `/unsubscribe`: the opt-out is permanent and stored as a one-way hash (this matches `docs/API.md`).
- `/cookies`: "This site sets one cookie, and only while analytics is allowed" (`prospectr_vid`), and the table of five stored items.
  Re-check once hosting, a CDN or a WAF sits in front of the site, because those can add cookies.
- `/privacy`: IP addresses are processed briefly for rate limiting.
  Confirm what the backend and its logs actually retain.
- Home page: "We do not sell a rebuild to a site that needs three fixes" and "We have no testimonials to show you yet".
  Remove the second line when real, permitted testimonials exist.
- `src/content/process.ts` (`principles`): four commitments shown on the home page.

## 4. Pricing - `src/content/pricing.ts`

- `priceFrom` is `null` for all three packages, so the page says "Quoted per project" or "Quoted per plan" instead of a figure.
  Set a number to show "From ...".
- `currency` (`USD`) and `locale` (`en-US`) are placeholders.
  They also format the ROI calculator.
- The package names, audiences and inclusion lists are a proposed structure and need sign-off.
- `pricingNotes` includes "Every quote is fixed in writing before work starts", which is a commercial commitment.

## 5. Service and industry copy

- `src/content/services.ts`: ten services with deliverables and "what we need from you" lists.
  These describe an offer, so the delivery team should confirm each line.
- Four of the ten were added to complete the sitemap and have never been confirmed as things the business sells: `custom-software`, `mobile-apps`, `ai-automation` and `integrations-api`.
  Each page describes what the service is and how the work would run, with no results, prices or client names.
  Confirm that each one is really on offer, or remove its entry, which removes the page, the menu entry, the sitemap entry and the search entry together.
- `ai-automation` promises human review of anything that reaches a customer, an activity log and an off switch.
  Those are delivery commitments and need sign-off.
- `mobile-apps` says apps are submitted under the client's own developer accounts.
  Confirm that this is the practice.
- `src/content/process.ts`: `timeframe` is `null` for four of the five steps and renders as "Agreed in your quote".
  Fill in real durations if the business wants to publish them.
- `src/content/industries.ts`: ten industries.
  The copy is reasoning about what visitors want, with no statistics, and should be read by someone who knows each trade.

## 6. ROI calculator defaults - `src/lib/roi.ts`

`roiDefaults` are neutral starting values for the inputs, and the page labels them as placeholders rather than benchmarks.
Replace them only with figures that have a source the page can cite.

## 7. Brand assets

- `public/favicon.svg` and the header mark are a simple placeholder logo.
- `public/og.png` is a screenshot of the home page hero, used as the social share image.
  Replace it with a designed 1200 x 630 card.

## 8. Deliberately absent

No testimonials, client names, logos, review scores, case-study numbers, team members, awards, social links or status page are shown, because none were supplied.
Add them only with a source and, for client names and logos, written permission.

## 9. Pages waiting on content - `src/content/pages.ts`

Every page in the registry has a `state`.
`live` pages are indexable and in `sitemap.xml`.
`planned` and `empty` pages show a "Current state" note, are `noindex` and stay out of the sitemap.
To publish one, supply the content below, rewrite the entry and set `state: "live"`.

| Page | State | What the business must supply |
|---|---|---|
| `/work` and `/work/[slug]` | empty | Case studies in `caseStudies` (`src/content/collections.ts`): client name, where the written permission is kept, the before and after audits, and a source for every figure |
| `/testimonials` | empty | Named testimonials with written permission, the date and the work each refers to |
| `/results` | empty | Measured results, each with what was measured, the tool, the period and the data owner's permission |
| `/team` | empty | Names, roles, photographs and short biographies, with each person's agreement |
| `/careers` and `/careers/[role]` | empty | Open roles in `careerRoles`: title, location, type, responsibilities, requirements and how to apply |
| `/press` | empty | Press releases, coverage links, a media kit and a press contact |
| `/blog` and `/blog/[slug]` | empty | Articles in `posts`, each with a real publication date and, if named, a real author |
| `/guides` | empty | Guides, and the decision on whether any are gated behind an email address |
| `/webinars` | empty | Dates, sign-up links or recordings with transcripts |
| `/changelog` | empty | A dated list of audit rule changes, starting from the current rule version |
| `/roadmap` | planned | Whether to publish a roadmap at all, and which commitments carry dates |
| `/book` | planned | The booking module; until then the page takes call requests through the enquiry form |
| `/tools/website-grader`, `/tools/speed-test`, `/tools/competitor-compare`, `/tools/downtime-checker` | planned | The tools themselves; each page states that it is not built |
| `/partners`, `/partners/white-label`, `/affiliates` | planned | Programme terms, commission rates, the application process and the partner portal |
| `/help` | planned | Help articles |
| `/support` | planned | A response-time commitment and the ticket system; the form on the page already works |
| `/status` | planned | The URL of a real status page, or a monitoring feed to display |
| `/developers`, `/developers/api-reference` | planned | A public API, its versioned reference, quickstarts and sandbox keys |
| `/login`, `/portal`, `/audit/[slug]`, `/proposal/[token]` | planned | The client portal and signed personal links from the backend |

## 10. Live pages to confirm

These are indexable now and describe how the business operates, so someone should read each line.

- `/about` says "some conversations end with three small repairs and no rebuild" and "Most agencies begin with what they would like to sell".
  It also says there are no testimonials, logos, case-study figures or awards yet; remove that section when there are.
  It carries no founding date, location, team size or history, because none were supplied.
- `/get-quote` repeats the pricing notes, including the fixed written quote.
- `/faq` (`src/content/faq.ts`): every answer restates something said elsewhere on the site.
  "Will you tell me to rebuild a site that only needs repairs? No." is a commitment.
  "Speed is measured once per check, from our server" should be checked against the backend.
- `/glossary` (`src/content/glossary.ts`): the three Core Web Vitals thresholds are Google's published ones (2.5 s, 0.1, 200 ms).
  Re-check them if Google changes its guidance.

## 11. City pages - `src/content/locations.ts`

`locations` is empty, so the site has no niche-and-city pages and none are in the sitemap.
The business must supply its real service areas before any can be published.
Each entry needs:

- the industry slug, the city slug, the city name and the region;
- an introduction of at least 60 words written for that place and trade alone;
- at least three distinct areas actually served;
- at least two local facts, each with a source the page can show.

An entry that fails these rules is ignored: no page, no sitemap entry, no search entry.
The rules live in `qualityProblems` in the same file.
A development-only fixture at `/industries/dental-clinics/fixture-city` exercises the template; it is compiled out of production builds.

## 12. New legal and trust pages - need a lawyer

`/security`, `/dpa`, `/subprocessors`, `/accessibility` and `/data-requests` use the same draft notice and `noindex` as the other legal pages while `company.legalDraft` is `true`.
Inline placeholders written in the route files:

- `src/routes/security.tsx`: hosting provider, region, TLS configuration, backups and any certifications.
- `src/routes/security.tsx`: the disclosure policy (acknowledgement time, scope, any reward), and a security contact address.
- `src/routes/dpa.tsx`: the DPA text itself, including international transfer terms.
- `src/routes/subprocessors.tsx`: the notice period for subprocessor changes; the list itself comes from `company.subprocessors`.
- `src/routes/accessibility.tsx`: limitations found in the latest manual audit with its date, a response-time commitment and the enforcement body.
- `src/routes/data-requests.tsx`: the response deadline under the applicable law and the authority to complain to.

Statements on these pages to verify against practice before launch:

- `/security`: the controls listed (address screening, rate limits, trap fields and timing checks, upload scanning, per-account separation in the database, the tamper-evident log, passkey or authenticator sign-in, hashed opt-outs) come from the product documentation and the backend contract.
- `/security`: "We will not take legal action over good-faith research" is a legal commitment.
- `/subprocessors`: "The pages load no third-party scripts, fonts or trackers".
  Re-check after adding hosting, a CDN, analytics or chat.
- `/accessibility`: the statement of what is tested must match `ACCESSIBILITY.md` and the e2e suite.
- `/data-requests`: "None of it costs anything", and that requests sent through the contact form are acted on.

## 13. Consent by region - needs counsel - `src/lib/region.ts`

The site picks one of three consent regimes from the visitor's country.
The mapping and the defaults are engineering choices that a lawyer has not reviewed.

- `opt_in` applies to the EEA, the United Kingdom, Switzerland and to any visitor whose country is unknown.
  Nothing optional runs before a yes.
- `opt_out` applies to the United States.
  First-party analytics is on by default and the footer link reads "Do not sell or share my personal information / Your privacy choices".
  The banner says "We do not sell personal information"; confirm that this is true of the business.
- `notice` applies everywhere else.
  Analytics is on by default there too, behind a notice with the same choices.
  Counsel should confirm that default country by country, or name the countries that must move to `opt_in` (Brazil, Canada and others have their own rules).
- A Global Privacy Control signal switches both optional categories off in every region without showing the banner.
  A visitor can still switch analytics on, but only by ticking a box that says they are overriding the signal.
  Counsel should confirm that an override is acceptable at all.
- The country comes from a proxy header and is trusted only when the server runs with `TRUST_GEO_HEADERS=true`.
  Set it only behind a CDN or load balancer that overwrites `cf-ipcountry`, `x-vercel-ip-country`, `cloudfront-viewer-country` or `x-country-code` itself.
  Without it every visitor gets `opt_in`, which is safe but stricter than needed.
- The banner wording for each regime lives in `src/components/ConsentBanner.tsx` and the public description in `src/routes/cookies.tsx`.
  Both need the same review as the other legal pages.

## 14. Home page experiment - `src/routes/index.tsx`

`heroCopy` holds two versions of the home page headline and lead, `control` and `outcome`.
Neither makes a claim about results, but both are marketing copy and need sign-off.
The experiment only runs when the admin has a running experiment with the key `home-hero` and variants named `control` and `outcome`.
Until then every visitor sees `control`.
A visitor who has not allowed analytics, or who sends Global Privacy Control, always sees `control` and is never counted.

## 15. Figures taken from the API

The home page shows "checks in the rule pack" and "audits completed" from `GET /api/v1/public/stats`.
They are real counts, not copy, and the block shows nothing when the API does not answer.
"Audits completed" counts every audit the system has run, including test runs, so decide whether to show it before launch or reset the count.

## 16. Accessibility record - `ACCESSIBILITY.md`

The manual checklist in `ACCESSIBILITY.md` has not been worked through by a person with a screen reader.
`/accessibility` says so in plain words.
After a real manual pass, add a dated entry to `ACCESSIBILITY.md` and fill in "Known limitations" on the page.
