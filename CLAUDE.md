# Awards CMS - Claude Development Guide

**Read this file first.** It provides the project context, current state, and step-by-step implementation plan. If a session gets cut off, the next Claude session should read this file and the `IMPLEMENTATION-PLAN.md` to pick up where things left off.

## MANDATORY: Project Continuity Protocol

> **CLAUDE: This project has previously lost work and task history between sessions/recreated environments.** `BTA-CMS-PROJECT-TASKS.md` is the authoritative project handover record for the BTA workstream (task IDs, decisions, outstanding questions, git/recovery history). Before doing anything else in this project:
>
> 1. Read this file (`CLAUDE.md`) and `BTA-CMS-PROJECT-TASKS.md` before acting.
> 2. Verify the actual current repository and Git state yourself (branch, HEAD, `git status`, remote tips) — do not trust a prior session's report as still current.
> 3. Identify the recorded current task, its scope, dependencies and next intended action from the task sheet.
> 4. Work on one approved task at a time; do not expand scope mid-task.
> 5. Prefer read-only, evidence-first investigation before any implementation.
> 6. Update `BTA-CMS-PROJECT-TASKS.md` with evidence and the next action before ending a task.
> 7. Report discrepancies between the task sheet and actual repository state instead of silently resolving them.
> 8. Stop and report if the task sheet is missing, materially contradictory, or inconsistent with repository evidence — do not silently proceed as if project history is known from memory.
> 9. Never claim a task is complete without supporting evidence (exact test output, exact files changed).
> 10. Never claim a file is "safe" merely because it exists in the current working tree — distinguish working-tree-only, committed-locally, and pushed-to-remote (see `BTA-CMS-PROJECT-TASKS.md` Section H for what each level actually guarantees).
> 11. At the end of every task, explicitly report whether the work is untracked, committed locally, or pushed remotely.
> 12. Preserve the existing substantive CMS roadmap (the BTA-00x task sequence and related work) when starting a new session — continuity administration must never silently replace or reorder the underlying project work.

## ACTIVE WORK: BTA CMS Roadmap (HIGHEST PRIORITY — overarching execution plan)

> **CLAUDE: `BTA-CMS-ROADMAP.md` is the active, cross-session execution checklist for finishing the CMS as a commercial-grade platform, organized into sequential phases (0: UI/UX polish & live-data stabilization; 1: region-first operational tooling; 2: public-site sync & nominee growth; 3: sponsorship & judging workflows), each item a `[ ]` checkbox with target files and acceptance criteria, with a Status Log table at the top. Read it at the start of every session alongside `BTA-CMS-PROJECT-TASKS.md`. Work the next relevant unchecked item the user is asking about, check it off (`[x]`) and update its Status Log in the same commit as the work that completes it. It sits above the other `*-AUDIT-TODO.md` active-work items below as the overarching plan those audits feed into — it does not replace them. As of 2026-11-24, item `0.1` (Award Areas UX Overhaul) is implemented, tested and pushed on `claude/award-areas-ux-overhaul` as PR #366 — open and clean, awaiting merge, not yet done.**

## Design System Rules

> **CLAUDE: Read these rules before touching any HTML page.**

### Master Brand Template
**`home.html` is the master brand template.** All public-facing HTML pages must align with its design system:
- Background: `#0a0a0a` (body), `#111111` (cards), `#1a1a1a` (raised surfaces)
- Gold: `#C9A227` (primary accent), `#e0b93a` (hover)
- Fonts: `Playfair Display` (headings/display), `Inter` (body text)
- Header: sticky, `rgba(10,10,10,0.92)` + `backdrop-filter:blur(12px)`, BTA logo, "Back to Home" link
- Footer: `#050505` bg, `border-top:1px solid #1a1a1a`, nav links, copyright
- When making UI changes to any public page, use `home.html` as the reference.

### Pages Excluded from Design Updates
The following pages serve a **legal purpose** and must **not** be restyled, restructured, or have their visual layout changed as part of any design or branding update:

- **`privacy-policy.html`** — Legal document. Content and structure must remain as-is.
- **`terms-and-conditions.html`** — Legal document. Visual layout, section numbering and table-of-contents structure must remain as-is. **Exception (as of 2026-12-02, explicit user authorization):** this page's *content* (page title, "last updated" date, and each of its 10 numbered sections' heading/body text) is now CMS-managed via the admin **Website Content** tab's Terms & Conditions sub-tab (`terms_and_conditions` cms_config key), falling back to the original hardcoded copy when unset. The exclusion above now covers only *unrequested* visual redesigns or structural layout changes — not content edits made deliberately through the CMS, and not the markup additions (ids/wrapper elements) needed to make that possible.

These pages intentionally use a plain/light design to ensure readability and legal clarity. Future design sweeps, brand refreshes, and UI improvements **must exclude these two files**' visual design — `privacy-policy.html` remains fully untouched (including its content); `terms-and-conditions.html`'s content now flows through the CMS as described above, but its look and feel must not change without a separate, explicit request.

---

## PERMANENT BUSINESS DECISION: Geographic Coverage (Northern Ireland Excluded)

> **CLAUDE: Read this before touching anything related to areas, regions, countries, counties, cities, or location dropdowns. This is a settled business decision, not an open question to re-investigate.**

**Northern Ireland is explicitly excluded from the British Trade Awards' intended geographic coverage** (decided BTA-070, 2026-11-02). The supported countries are England, Scotland and Wales only.

- Do **not** reintroduce Northern Ireland into any public or admin geographic option, dropdown, select, or CSV-import help text.
- Do **not** add Northern Ireland to any supported country, county, region, city or area list (`location.js`, `areas-manager.js`, `home-data.js`'s `REGION_DATA`, the `areas`/`regions` tables, or anywhere else).
- Do **not** create Northern Ireland award areas or geographic seed records.
- `migrations/090-allow-northern-ireland-areas.sql` (which would have widened `areas.country`'s CHECK constraint to permit Northern Ireland) was authored in BTA-069 and **deleted in BTA-070** as a direct consequence of this decision — it is not needed and must not be recreated for this purpose.
- No historical Northern Ireland data exists anywhere in this repository's migrations or seed files (confirmed by a repository-wide audit, BTA-070) — there was nothing to clean up at the database level. If a live database somehow contains Northern Ireland rows at some future point, that is a separate, explicit data-cleanup decision, not something to infer from this rule.
- **Future geographic expansion** (adding/removing a country, region, county, city or other classification) must go through the CMS once the relevant admin capability exists, and requires its own business approval — it is not something to implement unilaterally just because this exclusion decision exists. See `BTA-CMS-PROJECT-TASKS.md` Decision register item 23 (resolved) and the geographic-architecture findings in BTA-070's report (Section M) for the current state of `areas`/`regions`-based geographic management.

---

## ACTIVE WORK: Full System Audit

> **CLAUDE: There is a master system audit at `CMS-AUDIT-TODO.md` covering 118 checks across 12 categories (automated tests, database schema, auth, multi-user, end-to-end flows, API health, frontend tabs, forms, security, integrations, performance, error recovery). Read it at the start of every session and work through items in order. Mark each item `[x]` in the same commit as the verification or fix. If an item reveals a bug, fix it before marking it done. Resume from the first unchecked `[ ]` item.**

## ACTIVE WORK: UX/UI Audit

> **CLAUDE: There is an active UX/UI improvement backlog at `UX-AUDIT-TODO.md`. Read it at the start of every session and work through items in order (Critical → High → Medium → Low). Mark each item `[x]` in the same commit as the implementation. Never start a new session without checking this file first.**

## ACTIVE WORK: Technical Improvements

> **CLAUDE: There is a technical improvement plan at `TECHNICAL-DEBT-TODO.md`. This covers three phases: (1) breaking the monolithic `index.html` into composable HTML partials, (2) implementing genuinely missing features (Post-Event tab, Ticket Issuance, Milestones, Special Requirements, Social Media audit, Auto-Segments), and (3) adding JSDoc type annotations for code quality. When the user asks to work on architecture, missing features, or code quality — read this file and pick up from the first unchecked `[ ]` item.**

## ACTIVE WORK: Professional Awards Company Audit

> **CLAUDE: A comprehensive 5-agent audit was run on 2026-05-22. All 20 items are COMPLETE — see `PROFESSIONAL-AUDIT-TODO.md` for the full record.**

## ACTIVE WORK: Deep System Audit (HIGHEST PRIORITY)

> **CLAUDE: A 4-agent deep audit (Security, UX/Workflows, Code Quality, Feature Completeness) was run on 2026-05-29. All findings are tracked at `DEEP-AUDIT-TODO.md` with 4 Critical, 10 High, 10 Medium, and 10 Low items. Read this file and work through items in order (DA-C1 → DA-C2 → … → DA-L10). Mark each `[x]` when committed and pushed. This is the HIGHEST PRIORITY active work.**

## ACTIVE WORK: Database Schema Audit

> **CLAUDE: A database schema audit was run on 2026-05-30 covering all 48 SQL migration files. Findings are tracked at `DB-SCHEMA-AUDIT-TODO.md` with 3 Critical, 3 High, 3 Medium, and 1 Low item. The most urgent finding is missing RLS policies on 8 tables (DB-C3) — without RLS, authenticated Supabase users can read all data directly. Work through items DB-C1 → DB-C3 → DB-H1 → … → DB-L1. Mark each `[x]` when committed and pushed.**

## ACTIVE WORK: Live Production RLS/Grant Exposure and Migration 093 (HIGHEST PRIORITY)

> **CLAUDE: BTA-078/079 confirmed, via a direct live read-only connection to production (`qdzyknercdqwhwijbcxf`), that `organisations`, `organisation_contacts`, `gdpr_requests`, `entries`, `award_assignments`, `invoices`, `payments`, `award_years`, `event_guests`, `sponsorship_opportunities` and all 22 of migration 088's tables are currently fully exposed to the public `anon` key (original permissive policy never dropped by migration 052). `anonymize_organisation` is confirmed directly callable by `anon`. A corrective migration, `migrations/093-harden-remaining-permissive-policy-tables.sql`, was authored in BTA-080 and locally tested (40 static tests) but has **not been applied to any database** — verifying it against the test project (`htcsewpztvxafksdzuhp`) has been blocked since BTA-081 by that project's Postgres connection timing out despite the control plane reporting healthy; a Supabase support ticket is open. Read `BTA-PROJECT-CONTINUITY-CHECKPOINT.md` first for the full current state, migration inventory, and exact resume instructions before touching this area. Do not apply any migration to production without it first being verified on the test project and separately, explicitly authorised.
>
> **UPDATE (BTA-098/099/100):** the `test-data-manager.js` dependency (BTA-085, resolved BTA-098) and the `payment-success.html` anon-key `payments` dependency (BTA-097/099, resolved BTA-100 — replaced with a public, rate-limited, Stripe-session-authorised lookup, `api/stripe-payment.js`'s `public-payment-confirmation` action) have both been resolved. A fresh repository-wide re-check at the end of BTA-100 found **zero remaining browser-side dependency on any of migration 093's 8 target tables**. This is a **repository-evidence conclusion only** — the live Supabase schema/policy state has not been re-verified since BTA-078/079. See `BTA-CMS-PROJECT-TASKS.md` Section Y for full detail. Migration 093 must still not be applied without live test-project verification and separate, explicit authorisation — the connectivity blocker from BTA-081/082 has not been re-checked.**
>
> **UPDATE (BTA-101–105):** the BTA-081/082 test-project connectivity blocker is resolved (confirmed live, BTA-101). Migration 093 has been **applied to and independently verified on the test project** (`htcsewpztvxafksdzuhp`) — BTA-104, after two timed-out `apply_migration` confirmation attempts (BTA-102, and BTA-104's own second attempt) and a successful third attempt made with the user actively present to answer the MCP confirmation prompt (see BTA-103 for why the timeouts occurred — an unanswered MCP human-confirmation/elicitation request, not a database or SQL defect). **Production (`qdzyknercdqwhwijbcxf`) is untouched and still fully exposed** — BTA-105's fresh live read-only re-inspection confirms production's 8 target tables are unchanged since BTA-078/079. BTA-105 classifies migration 093 as **Ready with prerequisites** for production: no technical incompatibility was found (every policy it drops and grant it revokes matches production's live state exactly, statement-by-statement), and the remaining prerequisites are procedural — explicit separate authorisation, and a human actively present for the confirmation prompt during the call. See `BTA-CMS-PROJECT-TASKS.md` Section Z for full detail. **Do not apply migration 093 to production without that separate, explicit authorisation — this update does not constitute it.**

## ACTIVE WORK: Vercel / Build / CSP Configuration Audit

> **CLAUDE: A deployment config audit was run on 2026-05-30. Findings are tracked at `VERCEL-CONFIG-AUDIT-TODO.md` with 2 Critical, 3 High, 2 Medium, and 1 Low item. Most urgent: VC-C1 (no SPA catch-all rewrite — deep links 404) and VC-C2 (undocumented env vars). Also: VC-M1 (`public-winners.html` missing from build copy list — breaks production page). Work through VC-C1 → VC-C2 → VC-H1 → … → VC-L1.**

## ACTIVE WORK: Email Templates Audit

> **CLAUDE: An email templates audit was run on 2026-05-30. Findings are tracked at `EMAIL-AUDIT-TODO.md` with 1 Critical, 2 High, 2 Medium, and 2 Low items. Most urgent: EA-C1 — database-template substitution path does NOT escape user data before injecting into email HTML (XSS risk). Work through EA-C1 → EA-H1 → … → EA-L1.**

## ACTIVE WORK: SEO Audit

> **CLAUDE: An SEO audit (reviewing a third-party developer's recommendations against the actual codebase) was run on 2026-09-08. Findings are tracked at `SEO-AUDIT-TODO.md` with 1 Critical, 3 High, 2 Medium, 1 Low, and 1 Unverified item. Most urgent: SEO-C1 — the 6 canonical tags that already exist all hardcode the Vercel staging domain instead of the real one; fix this and set up build-time templating from `APP_URL` *before* rolling out canonicals more broadly (SEO-H1). Also live right now: SEO-H2 — `robots.txt` references a `sitemap.xml` that doesn't exist. Work through SEO-C1 → SEO-H2 → SEO-H1 → … → SEO-L1; SEO-U1 needs a URL/screenshot from the developer before it can be actioned.**

## Project Overview

British Trade Awards CMS - a web-based admin system for managing awards ceremonies, organisations, entries, judging, events, payments, email marketing, and CRM.

**Tech Stack:**
- Frontend: Vanilla JavaScript + Bootstrap 5 (single-page app)
- Backend: Supabase (PostgreSQL) + Vercel serverless functions (`/api/` directory)
- Email: Resend API
- Payments: Stripe
- AI Vetting: Anthropic Claude API
- Build: esbuild (run `node build.js`)
- Tests: Jest (`npm test`)
- Deployment: Vercel

## IMPORTANT: Vercel Hobby Plan Limit

> **CLAUDE: DO NOT add more API files to `/api/`.** Vercel Hobby plan allows a maximum of **12 serverless functions**. We are currently at exactly **12/12**. If you need to add a new API endpoint, either:
> 1. Add it as a new `action` inside an existing handler (e.g., `data-proxy.js` or another relevant file)
> 2. Place utility/internal modules in `api/_lib/` (Vercel ignores this directory)
> 3. Merge two related endpoints into one file
>
> **Never** create a new `.js` file directly in `/api/` without removing or consolidating another first.
>
> `automation-scheduler.js` was moved to `api/_lib/` to stay within the limit.

## Key Files & Structure

```
/                        Root (frontend)
├── CLAUDE.md            THIS FILE - read first
├── IMPLEMENTATION-PLAN.md  Step-by-step completion plan with checkboxes
├── index.html           Main SPA (539KB - all admin UI)
├── app.js               App initialization, routing, module loading
├── config.js            Supabase config (env vars injected at build)
├── auth.js              Authentication (Supabase auth)
├── rbac.js              Role-based access control
├── styles.css           Main stylesheet
├── build.js             esbuild bundler → dist/
├── vercel.json          Deployment config + CSP headers
├── .env                 Environment variables (never commit)
│
├── api/                 Vercel serverless functions (Node.js backend)
│   ├── data-proxy.js    Database proxy (frontend → Supabase)
│   ├── stripe-payment.js    Stripe payment processing
│   ├── email-automation.js  Email sending via Resend
│   ├── entry-proxy.js       Public entry submission handler
│   ├── voting-proxy.js      Public voting handler
│   ├── upload-proxy.js      File upload handler
│   ├── registration-proxy.js  Event registration
│   ├── judge-automation.js    Judge assignment automation
│   ├── certificates-qr.js    Certificate & QR code generation
│   ├── social-media-api.js    Social media posting
│   ├── ai-vetting.js          AI company vetting via Claude API
│   ├── automation-scheduler.js  Scheduled tasks
│   ├── resend-email.js        Email sending utility
│   └── _lib/                  Shared utilities
│
├── tests/               Jest test files (65 suites, ~6400 tests)
│
├── *.js                 Frontend modules (one per feature area):
│   dashboard.js, awards.js, organisations.js, winners.js,
│   assignments.js, events.js, media-gallery-new.js, crm.js,
│   payments.js, email-builder.js, email-lists.js, email-templates.js,
│   marketing.js, social-media.js, entries.js, settings.js,
│   judge-portal.js, public-voting.js, submit-entry.js,
│   notifications.js, reporting.js, calendar.js, gdpr.js,
│   sponsor-portal.js, winner-pipeline.js, winner-announcements.js,
│   ticket-management.js, seating-enhancements.js, etc.
│
├── *.html               Public-facing pages:
│   submit-entry.html, vote.html, register.html,
│   judge-login.html, judge-portal.html, public-voting.html,
│   payment-success.html, payment-cancelled.html, etc.
│
└── database-*.sql       Database schema/migration files
```

## Current State (as of March 2026)

**Status: COMPLETE — Production-ready.**
Build passes (0 lint errors, ~1334KB JS chunks + core, 65KB CSS). 65/65 test suites pass (6398 tests, 0 failures).

### What's Complete (100%)
- Core CRUD: Awards, Organisations, Winners, Assignments, Events, Media
- CRM: Communications, deals, meetings, segments
- Email: Builder (drag-drop), lists, templates, campaigns, sending via Resend API
- Marketing: Banners, sponsors, press releases
- Dashboard with KPIs
- Authentication + RBAC
- Activity logging / audit trail
- Data proxy API (frontend ↔ Supabase) — all data operations routed through secure proxy
- Multi-tenancy support
- 35+ database tables with proper relationships
- Payments: Invoice creation/viewing/recording, Stripe checkout, webhooks, payment emails
- Social media: Scheduling, posting API (Twitter, LinkedIn, Facebook, Instagram), OAuth flow
- File uploads: Supabase Storage via upload-proxy, media gallery, org logos, entry attachments
- Entry system: 8-step wizard, server-side proxy, entry number generation, revision tracking
- Judge portal: Login, blind scoring, assignment automation, shortlist generation, AI vetting
- Public voting: Nominee pages, vote submission, rate limiting, verification
- Event management: Registration, check-in, QR codes, certificates, seating, attendee tracking
- Automation: Scheduled tasks, notification queue, workflow triggers
- Security: All frontend data operations use apiClient (server-side proxy), CSP headers, rate limiting, GDPR compliance

### Deployment Prerequisites
- Set environment variables in Vercel (see .env.example)
- Run SQL migrations in Supabase
- Configure Stripe webhook endpoint → /api/stripe-payment
- Configure social media API credentials per platform (env vars)

### Vercel Environment Variables (as of March 2026)

> **CLAUDE REMINDER:** Always refer to this section when API keys or credentials come up. Do not ask the user to re-check Vercel — use this list.

#### Configured (All Environments)

| Variable | Service | Status |
|---|---|---|
| `FROM_NAME` | Email sender display name | Set |
| `FROM_EMAIL` | Email sender address | Set |
| `APP_URL` | Application URL | Set |
| `RESEND_API_KEY` | Resend (email sending) | Set |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhooks | Set |
| `STRIPE_PRICE_ID` | Stripe product price | Set |
| `STRIPE_SECRET_KEY` | Stripe server-side | Set |
| `STRIPE_PUBLISHABLE_KEY` | Stripe client-side | Set |
| `SUPABASE_URL` | Supabase project URL | Set |
| `SUPABASE_ANON_KEY` | Supabase public key | Set |
| `SUPABASE_SERVICE_KEY` | Supabase service role key | Set |
| `ALLOWED_ORIGINS` | CORS origin allowlist for data-proxy (`data-proxy.js`) | Set (comma-separated URLs) |
| `CONTACT_EMAIL` | Fallback contact email in payment receipts (`stripe-payment.js`); falls back to `FROM_EMAIL` if unset | Set |

#### Required — verify these are set in Vercel before launch

> **CLAUDE: These two were found missing from this document during a 2026-07 release-candidate audit — their presence in Vercel was never actually confirmed. Verify both are set before relying on the features below; do not assume "Set" just because they're listed here.**

| Variable | Service | Why it's required |
|---|---|---|
| `CRON_SECRET` | Authenticates Vercel Cron's daily call to `/api/judge-automation?action=cron-tick` (judge assignment automation, `vercel.json`'s only scheduled cron) | `judge-automation.js` explicitly refuses to run (500) if this is unset — the daily automation silently does nothing every day until it's set. |
| `RESEND_WEBHOOK_SECRET` | Verifies the `x-resend-signature` header on Resend's bounce/complaint webhook (`email-automation.js`, actions `resend-bounce`/`resend-complaint`) | As of this audit, the endpoint refuses the request (500) if unset, rather than skipping verification — previously it skipped verification silently, letting anyone suppress any email address. Must be set to the same value configured in the Resend dashboard's webhook settings for this endpoint to work at all. |

#### Not Yet Configured (only needed when ready for these features)

| Variable | Service | Where to get it |
|---|---|---|
| `SITE_ACCESS_PASSWORD` | Pre-launch "Coming Soon" password gate (`middleware.js`) | Choose any password; set both this and `SITE_ACCESS_SECRET` together in Vercel to turn the gate on. Leave both unset to keep the public site open (fail-open). |
| `SITE_ACCESS_SECRET` | Signs the site-access cookie so it can't be forged (`middleware.js`) | Any long random string, e.g. `openssl rand -hex 32` |
| `ANTHROPIC_API_KEY` | AI vetting (Claude API) | console.anthropic.com → API Keys |
| `TWITTER_API_KEY` | Twitter/X posting (OAuth 1.0a consumer key) | developer.x.com → Projects & Apps → Keys and Tokens → API Key |
| `TWITTER_API_SECRET` | Twitter/X posting (OAuth 1.0a consumer secret) | developer.x.com → Projects & Apps → Keys and Tokens → API Key Secret |
| `TWITTER_ACCESS_TOKEN` | Twitter/X posting (OAuth 1.0a user access token) | developer.x.com → Projects & Apps → Keys and Tokens → Access Token |
| `TWITTER_ACCESS_TOKEN_SECRET` | Twitter/X posting (OAuth 1.0a user access token secret) | developer.x.com → Projects & Apps → Keys and Tokens → Access Token Secret |
| `LINKEDIN_ACCESS_TOKEN` | LinkedIn posting | linkedin.com/developers → Auth tab → OAuth 2.0 token (`w_organization_social` scope) |
| `LINKEDIN_ORG_ID` | LinkedIn posting | LinkedIn company page URL numeric ID |
| `FACEBOOK_PAGE_TOKEN` | Facebook & Instagram posting | developers.facebook.com → Graph API Explorer → Page Access Token (`pages_manage_posts`) |
| `FACEBOOK_PAGE_ID` | Facebook posting | Facebook Page → About → Page ID |
| `INSTAGRAM_ACCOUNT_ID` | Instagram posting | Graph API: `GET /{page-id}?fields=instagram_business_account` |

#### Optional (have safe fallbacks — not needed to launch)

| Variable | Service | Fallback if unset |
|---|---|---|
| `BTA_LOGO_URL` | Logo shown in Stripe Checkout and email headers (`stripe-payment.js`, `_lib/email-header.js`) | Falls back to `${APP_URL}/assets/british-trade-awards-logo.png`, or an empty string in email headers |
| `SENTRY_DSN` | Error tracking | Sentry stays disabled; `build.js` logs this plainly at build time |
| `DEV_EMAIL` | Redirects all outbound email to one inbox in non-production environments | Only read when `NODE_ENV !== 'production'` — irrelevant in production |

## Commands

```bash
npm test                    # Run all tests
npm run lint                # ESLint check
npm run lint:fix            # Auto-fix lint issues
npm run build               # Build to dist/
npm run validate            # Full validation (lint + format + typecheck + test + build)
npm run format              # Prettier format
```

## Development Rules

1. **Always run tests** after making changes: `npm test`
2. **Always run build** to verify: `npm run build`
3. **Check IMPLEMENTATION-PLAN.md** for current progress and next steps
4. **Update IMPLEMENTATION-PLAN.md** checkboxes as tasks are completed
5. Frontend modules export functions that `app.js` calls — follow existing patterns
6. API functions are Vercel serverless — export default `(req, res)` handler
7. All database access from frontend goes through `/api/data-proxy.js`
8. Keep CSP headers in `vercel.json` updated when adding new external resources
9. Supabase client is initialized in `config.js` — never hardcode credentials
10. Follow existing code style (no TypeScript, vanilla JS, Bootstrap 5)
