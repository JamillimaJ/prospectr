# Accessibility

The target is WCAG 2.2 level AA on every page of the marketing site.
This file holds three things: what the automated suite checks, the manual checklist it cannot replace, and a dated record of what has really been checked.
The public statement at `/accessibility` must never claim more than the record below.

## How to run the checks

The suite needs the dev server on port 5175 and, for the funnel tests, the backend on port 8010.
It starts the dev server itself if none is running.

| Command | What it runs |
|---|---|
| `npm run test:a11y` | axe on every template plus the keyboard tests, at 1440 px and 390 px |
| `npm run test:e2e` | everything: accessibility, keyboard, consent regimes and the lead funnel |
| `npm run lhci` | a production build, then Lighthouse CI with accessibility at 0.95 or better |

Results land under `var/`, which is not part of the source tree.

## What the automated suite covers

### axe (`e2e/a11y.spec.ts`)

axe-core runs with the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa`.
A single violation fails the test.
It runs on 34 template paths at both widths, among them the 404 page, the 500 page, the ROI print view and the four development fixtures for templates whose collections are still empty.
It also runs on five interactive states: the consent banner in each of the three regimes (summary and detail views), the search box with results, an open menu or drawer, and the contact form showing validation errors.
Every template is also loaded at 320 px wide and must not scroll sideways (WCAG 1.4.10).

### Keyboard (`e2e/keyboard.spec.ts`)

- The skip link is the first Tab stop, is visible when focused and moves focus into the main region.
- A header menu opens with Enter or Space, Tab walks into it, Escape closes it and returns focus to its button, and tabbing away closes it.
- `/` and Ctrl+K focus the search box, the arrow keys move through results, Enter opens one.
- `/` typed inside a form field stays a character.
- The mobile drawer opens from the keyboard, holds the search box as its first stop, and Escape returns focus to the button that opened it.
- The consent banner can be opened, changed and saved with the keyboard alone.
- Submitting an invalid form moves focus to the first field in error, which carries `aria-invalid` and a linked message.
- Every visible form control on five pages has a programmatic label.
- Focus not obscured (WCAG 2.4.11): with the banner open, Tab is pressed through three whole pages and the focused element must never be fully hidden by the sticky header or the banner.
- Target size (WCAG 2.5.8): on 27 pages every link, button and control is at least 24 by 24 CSS px. Links inside a sentence are exempt, as the criterion allows.

### Consent (`e2e/consent.spec.ts`)

The three regimes and Global Privacy Control are tested for behaviour, not only for markup.
That includes the equal prominence of accepting and refusing in the opt-in regime.

## What automation cannot tell us

axe finds a minority of real barriers.
It cannot judge whether alternative text is meaningful, whether the reading order makes sense, whether a screen reader announces a live update at a useful moment, or whether the copy is plain enough.
The checklist below exists for that.

## Manual checklist

Work through this before a release that changes templates or shared components.
Record the date, the person, the tools and every failure in the record at the foot of this file.

### Screen readers

- [ ] NVDA with Firefox on Windows: home, free check from start to result, contact form, ROI calculator.
- [ ] VoiceOver with Safari on macOS: the same four journeys.
- [ ] VoiceOver on iOS and TalkBack on Android: drawer, search, consent banner.
- [ ] Each page announces one `h1`, and the heading outline matches the visual order.
- [ ] After a client-side navigation the new page title is announced and focus is in the main region.
- [ ] The free check announces "running", then the result, without reading the whole page again.
- [ ] Form errors are announced when they appear, and each is read again on entering its field.
- [ ] Upload progress, completion, failure and removal are announced for attachments.
- [ ] Search announces the number of results, and each result is read with its group.
- [ ] The four solution diagrams are skipped or summarised sensibly, and the text version under each is complete.
- [ ] The score dial reads as "Score N out of 100" with its band.
- [ ] Screenshot alternative text in a check result describes what the picture shows.

### Keyboard and focus

- [ ] The focus ring is visible on every control against every background, including the dark footer and the dark result card.
- [ ] No keyboard trap anywhere, including the file picker and the native select.
- [ ] Focus order follows the visual order at 1440 px and 390 px.

### Zoom, reflow and text

- [ ] 200 percent browser zoom at 1280 px wide: nothing is clipped or overlaps.
- [ ] 400 percent zoom: one column, no sideways scroll except the cookie table, which scrolls inside its own focusable region.
- [ ] Text spacing override (line height 1.5, paragraph spacing 2, letter spacing 0.12, word spacing 0.16): no clipped text.
- [ ] Text-only zoom to 200 percent in Firefox.

### Colour and motion

- [ ] Windows forced colours (high contrast): controls, focus rings, the score dial and the diagrams stay legible.
- [ ] `prefers-reduced-motion`: no smooth scroll, no spinner-only feedback without text.
- [ ] Nothing relies on colour alone: severity badges carry words, the score carries a band label.
- [ ] Contrast of text over the dark hero and footer checked by eye where axe reports "needs review".

### Other input

- [ ] Voice control ("click Send enquiry"): visible labels match accessible names.
- [ ] Touch: every target is comfortable at 390 px, and nothing needs a hover.
- [ ] Printing the ROI report: one page, readable in black and white.

## Record

### 2026-12-05

Performed, all by automation, on the dev server at `http://localhost:5175` with Chromium 1255 (Playwright 1.65):

AUTOMATED_RESULTS

Performed by a person looking at screenshots, not with assistive technology:

- Full-page screenshots at 1440 px and 390 px of the home page, the free check, contact, the ROI calculator and its print view, the cookie policy, solutions, an industry page and the four fixture templates were read for layout faults.
- The ROI print view was rendered to PDF in three margin setups and came out as one A4 page each time.

Not performed:

- No screen reader was used. Nothing in the "Screen readers" section of the checklist has been checked.
- No test ran in Firefox or Safari. Every automated check used Chromium only.
- No real phone or tablet was used. The 390 px results come from an emulated viewport.
- 200 percent zoom, the text spacing override, forced colours and voice control were not checked. The 320 px reflow test stands in for 400 percent zoom only as far as sideways scrolling goes.
- Reduced motion was switched on in one test to steady its measurements, but nobody looked at the pages in that mode.
- The free check's result page was scanned by axe only in its empty state. The running, result and unlocked states were exercised by the funnel test and screenshotted, but axe did not run on them.
- No user with a disability has tested the site.

Defects the automated run found and that were fixed the same day:

- Pricing: three links whose accessible name did not contain their visible text (WCAG 2.5.3).
- Cookie policy: the table's scroll container could not be reached from the keyboard at 390 px (WCAG 2.1.1).
- The last links in the footer were fully hidden behind the open consent banner when focused (WCAG 2.4.11). The footer now grows by the banner's height while it is open.
- The skip link scrolled to the main region but left focus in the header.
- Breadcrumb links, standalone text links and form checkboxes were under 24 px tall (WCAG 2.5.8).
