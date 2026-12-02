# SEO Audit — 2026-09-08

## Summary

A third-party developer reviewed the live site and sent over SEO recommendations (canonical URLs, schema markup, llms.txt, a sitemap, and an alt-text complaint), plus AI-generated implementation notes for the first three. This document verifies each point against what's actually in the codebase, adds findings the review missed, and gives a straight verdict on what's worth doing and in what order.

**Verdict up front:** three of his five points are genuinely worth doing, one couldn't be verified, and one (llms.txt) is fine to defer exactly as he said. The bigger issue is one he didn't flag: the few canonical tags that already exist point at the wrong domain, and building more on the same pattern would make that worse, not better.

**Severity counts:** 1 Critical · 3 High · 2 Medium · 1 Low · 1 Unverified

---

## UPDATE — 2026-12-02: implemented and re-verified against the live repo

The same developer sent an essentially identical second copy of these recommendations. Rather than assume anything above was still accurate (the Website Content CMS module didn't exist when this was first written), every item was re-checked live against the current repo before implementing, per this project's continuity protocol. **SEO-C1, SEO-H1, SEO-H2, SEO-H3 and SEO-L1 are now implemented, tested and pushed on `claude/seo-canonicals-schema-sitemap`, PR held for review.** SEO-M1 (meta descriptions) was out of this round's explicitly-approved scope and remains open. SEO-U1 is partially resolved — see its own entry below.

Findings beyond the original scope, caught during re-verification and fixed in the same pass:
- **`home.js`'s nominee/winner logo images had `alt=""`** (empty, not missing) even though the company name was sitting right there in the same render function — a real, different alt-text bug from the one originally reported. Fixed to use the company name, matching the sibling renderers in `public-voting.js`/`public-winners-app.js` that already did this correctly.
- **3 pages requiring login (`award-nominees.html`, `award_companies.html`, `company-profile.html`) had no `noindex` and weren't in `robots.txt`'s `Disallow` list**, unlike every other auth-gated page — a crawler could index a "please log in" page. Closed the gap.
- **`somerset-brickwork-masonry-simple.html` is a genuine, unlinked duplicate** of `somerset-brickwork-masonry.html` (an orphaned alternate list-view rendering of the same nominees) — exactly the "don't self-canonicalize a duplicate" case the recommendations themselves warn about. It now canonicalizes to the real page and is excluded from the sitemap.
- **`public-voting.html`'s query-param canonical decision was made explicitly** (not defaulted into): bare-URL self-canonical, per the user's explicit choice, revisit if/when the page becomes real server-rendered per-filter landing content.

See `BTA-CMS-PROJECT-TASKS.md` for the full implementation record.

---

## CRITICAL

### [x] SEO-C1 — Existing canonical tags point at the Vercel staging domain, not the real site — RESOLVED 2026-12-02

- **Files:** `home.html`, `home-stage2.html`, `home2.html`, `home-blue.html`, `home-blue1.html`, `home-blue2.html`, `home-blue3.html`
- **Description:** 6 of the site's 40 HTML pages already have a `<link rel="canonical">` tag, and all of them hardcode `https://awards-cms.vercel.app/` — the Vercel preview URL, not `britishtradeawards.com` (the domain already referenced in `robots.txt`'s `Sitemap:` line and in the FAQ's own hyperlinks). If canonical tags get rolled out site-wide using this same hardcoded pattern, every page will tell Google "the preferred version of this content lives on the staging domain," which is actively worse than having no canonical tags at all — it risks the real domain never getting indexed properly once it goes live.
- **Why this matters more than it looks:** this isn't a one-line fix, it's a process fix. Canonicals need to be generated from a single source of truth (the `APP_URL` env var already configured in Vercel per `CLAUDE.md`), not typed by hand into 40 files. Hand-typing them is exactly how the current wrong-domain tags happened.
- **Suggested fix:** Add canonical (and `og:url`) tag injection to `build.js`, templated from `process.env.APP_URL`, applied to every page in `PUBLIC_PAGES`. Fix the 6 existing hardcoded tags in the same pass. Do this *before* rolling out canonicals more broadly (SEO-H1) — otherwise the broader rollout just multiplies the same mistake.
- **Verdict: worth fixing, and it should happen first, not alongside.**

---

## HIGH

### [x] SEO-H1 — Add canonical tags to the rest of the indexable pages — RESOLVED 2026-12-02

- **Files:** all pages listed under `Allow:` in `robots.txt` that don't yet have one — `submit-entry.html`, `nominate.html`, `vote.html`, `public-voting.html`, `public-winners.html`, `privacy-policy.html` — plus the other genuinely public pages not yet in `robots.txt` at all (`about.html`, `faqs.html`, `terms-and-conditions.html`, `cookie-policy.html`, `become-a-sponsor.html`).
- **Developer's verdict: "important."** Confirmed and agreed, once SEO-C1's domain problem is fixed first.
- **The one nuance his own notes surface but don't resolve for this specific site:** `public-voting.html` takes `city`, `country`, `sector`, and `category` as query parameters (`?city=Manchester&category=Electrician`), and his own guidance explicitly warns against every filter combination getting indexed separately. Two real options, and this needs a decision, not just an implementation:
  - **Self-canonicalize to the bare URL** (`public-voting.html`, no query string) if the filtered views aren't meant to rank individually in Google — simplest, safest default.
  - **Self-canonicalize to the exact query combination** if each city/category pairing is meant to be a real, independently-discoverable landing page (e.g. someone searching "best electricians Manchester" should be able to land directly on that filtered view). This only makes sense once that page is redesigned to be genuinely useful standalone content, not just a filter UI — which is exactly the still-open "redesign public-voting.html as a proper county/city landing page" item from the Stage 2 build list.
- **Suggested fix:** bare-URL self-canonical for now (matches current reality — the page is a filter tool, not yet a set of standalone landing pages); revisit once/if the landing-page redesign happens.
- **Verdict: worth doing, but decide the query-param approach explicitly rather than defaulting into it.**

### [x] SEO-H2 — `robots.txt` references a sitemap that doesn't exist — RESOLVED 2026-12-02

- **File:** `robots.txt`
- **Description:** The file already contains `Sitemap: https://britishtradeawards.com/sitemap.xml` — but no `sitemap.xml` exists anywhere in the repo. Any crawler that respects this line gets a 404. This isn't "would be nice to add a sitemap" (the developer's framing) — it's a broken reference that's live right now.
- **Suggested fix:** Generate `sitemap.xml` at build time in `build.js` from the same `PUBLIC_PAGES` list already used for the copy step (excluding anything `robots.txt` disallows), so it can't drift out of sync with what's actually public. Static and small enough that a manual file would also work, but it will rot the first time a page is added or removed.
- **Verdict: worth doing, and it's the one item here that's a live bug rather than a missing enhancement.**

### [x] SEO-H3 — Add Organization and WebSite schema now; hold off on Event and LocalBusiness — RESOLVED 2026-12-02

- **Files:** `home.html`, `home-stage2.html` (Organization + WebSite); everywhere else, not yet
- **Developer's verdict:** suggested Organization, WebSite, BreadcrumbList, Event, and LocalBusiness, with his own explicit caveat: *"don't add schema simply because we can... it should accurately represent information that's actually on the page."*
- **Taking him at his own word, checked against real content:**
  - **Organization / WebSite** — buildable now with real values (name, url, logo), even though the legal name, registration number, and address are still `[Placeholder]` text in the footer (`terms-and-conditions.html`, `privacy-policy.html`, `home.html`'s footer). Ship the fields that are real; add the rest when the legal placeholders are filled in — don't schema-mark placeholder text as if it were real company data.
  - **BreadcrumbList** — buildable now on pages that already render a visible breadcrumb (e.g. the somerset nominee page pattern), since schema should mirror what's genuinely on the page.
  - **Event** — *not yet.* The one candidate for this (`UK Tour Dates`, home page bento box 3) currently reads "Dates to be confirmed" — literally a placeholder. Marking that up as an `Event` would be schema describing content that doesn't exist yet, which is precisely what he warned against.
  - **LocalBusiness** — *not yet.* This would live on individual nominee/business listings, and per earlier findings the public "Find a Trade" directory is a working front-end wired to zero real data (search always returns "coming soon"). No live business listing pages exist yet to attach this schema to.
- **Verdict: do Organization/WebSite/BreadcrumbList now with real data only; Event and LocalBusiness are correctly sequenced *after* their underlying content ships, not before.**

---

## MEDIUM

### [ ] SEO-M1 — Several public pages have no meta description at all

- **Files:** `faqs.html`, `terms-and-conditions.html`, `privacy-policy.html`, `cookie-policy.html`, `submit-entry.html`, `public-voting.html`, `vote.html` (confirmed empty via direct check — 7 of 10 sampled pages)
- **Description:** not raised by the developer, found in the course of checking his points. Without a meta description, Google auto-generates a snippet from page content, which for an FAQ accordion or a legal document tends to produce a poor, unrepresentative search snippet.
- **Suggested fix:** one unique, human-written sentence per page. Cheap, no architecture decisions needed, can be done in the same pass as SEO-H1.
- **Verdict: worth doing, low effort, bundle with the canonical rollout since it touches the same `<head>` blocks.**

### [ ] SEO-M2 — `home.html`/`home-stage2.html` meta description said "Enter 2026" — now fixed

- **Files:** `home.html`, `home-stage2.html`
- **Description:** found and fixed in this same pass. The meta description still said "Enter 2026" after the Stage 1 Key Dates were corrected to a Dec 2026–2027 cycle (`about.html` now correctly says "Launching in 2027"). `home-stage2.html`'s copy of the same line also referenced "Enter 2026," which was doubly wrong there since Stage 2 is about voting, not entering. Both now read correctly (`home.html`: "Enter 2027"; `home-stage2.html`: reworded to lead with voting).
- **Related, not fixed:** the header logo badge on `home.html` still reads "Est. 2026" (`home.html` header markup). Left alone since "Est." plausibly refers to the company's founding/incorporation year rather than the programme's launch year, and changing it wasn't part of what was asked — flagging so it gets a deliberate answer rather than staying an accidental leftover.
- **Verdict: done. Confirm "Est. 2026" is intentional before the site goes live.**

---

## LOW

### [x] SEO-L1 — llms.txt — RESOLVED 2026-12-02

- **Developer's verdict:** "optional but worth doing in the future," not an established ranking factor.
- **Checked:** no `llms.txt` exists yet. Agreed with his framing — cheap, low-risk, genuinely plausible fit for a directory-style site, but not the kind of thing worth interrupting other work for.
- **Verdict: agreed, defer. Revisit once the actual "Find a Trade" directory has real listings — an llms.txt written for a stub directory has nothing useful to point AI systems at yet.**
- **2026-12-02:** the deferral above still holds as general guidance, but the user explicitly asked for `llms.txt` to be written now rather than waiting. Written describing the programme itself (not the stub directory) and linking the pages that already have real content — nothing in it describes the directory as launched.

---

## UNVERIFIED

### [x] SEO-U1 — "Some of the images have alt text saying stuff like 'Your logo'" — PARTIALLY RESOLVED 2026-12-02

- **Checked:** every `alt="..."` value across every `.html` file in the repo, plus a search of the admin SPA bundle (`index.html`) for similar phrasing. No `alt="Your logo"` or equivalent exists anywhere. The closest match is `vote.html`'s nominee logo (`nominee-voting.js`): it correctly sets `alt` to the real company name when a logo exists, and only falls back to the generic `alt="Company Logo"` when there is no real logo to describe — which is correct, accessible behavior, not a bug.
- **Original verdict: could not reproduce.** Still true — the literal `"Your logo"` string has never existed in this repo.
- **2026-12-02:** the same developer repeated this complaint in a second review, so it was re-checked against every img tag (static HTML via a DOM parse, plus every public-facing JS renderer) rather than assumed stale. Found two **real, different** bugs: `home.js`'s `renderNominees()`/`renderWinners()` (the homepage's live nominee/winner grids) both rendered the company's actual logo with `alt=""` — empty, not a placeholder string — even though `company_name` was sitting right there in the same function. Fixed to use the company name, matching the sibling renderers (`public-voting.js`, `public-winners-app.js`) that already did this correctly. No other missing/placeholder alt text found anywhere else in static HTML or public JS.

---

## Priority order

1. ~~SEO-C1 — fix the domain in the canonical tags that already exist, and set up build-time templating so it can't happen again~~ **Done 2026-12-02.**
2. ~~SEO-H2 — generate `sitemap.xml` (robots.txt is pointing at a 404 right now)~~ **Done 2026-12-02.**
3. ~~SEO-H1~~ **Done 2026-12-02.** SEO-M1 (meta descriptions) remains open — out of this round's scope.
4. ~~SEO-H3 — Organization/WebSite/BreadcrumbList schema, real data only~~ **Done 2026-12-02.**
5. ~~SEO-L1 — llms.txt~~ **Done 2026-12-02** (written ahead of the original deferral, per explicit instruction).
6. ~~SEO-U1~~ **Partially done 2026-12-02** — the exact reported string was never reproducible, but 2 real, different alt-text bugs were found and fixed elsewhere (`home.js`).

**Still open:** SEO-M1 (meta descriptions missing from several public pages) — not part of this round's approved scope.
