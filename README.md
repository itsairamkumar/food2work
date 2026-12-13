# Food2Work

**Work. Dignity. Opportunity.**

Food2Work is an India-first pilot platform that connects food assistance, voluntary dignified work, businesses, NGOs, donors and volunteers.

Food assistance and employment are **independent modules**. Food is never conditional on working, and work is always voluntary.

> **Status: pilot, in development.** See [Current status](#current-status) for exactly what works and what does not. Nothing here has been verified on real GitHub Pages / Apps Script infrastructure until you complete the checks in [Testing](#testing).

## Authentication, RBAC and security

- Passwords are salted and iterated SHA-256 (Apps Script has no bcrypt/argon2). Tune `CFG.ROUNDS` against login latency.
- Sessions use random tokens; only a hash is stored. They expire after 12 hours and are revoked on logout. Session and role data is cached for 5 minutes, so a deactivation can take up to 5 minutes to apply. Table reads are also cached for up to 5 minutes and app-managed writes invalidate the affected table immediately; direct spreadsheet edits may take up to 5 minutes to appear.
- Five failed logins lock an email for 15 minutes.
- Every protected action is authorised on the server by role, and scoped by region or NGO where relevant. Public registration can never assign a privileged role.
- Privileged and state-changing operations are written to `AuditLogs`. Payment history is append-only in `PaymentLedger`.
- The app renders all data as text, never as HTML. The session token is held in `sessionStorage` and never cached by a service worker.
- The spreadsheet should be shared with nobody except administrators. Do not commit secrets.
- UPI PINs, banking passwords and card codes are never collected.

## PWA and SEO

- `/app/` has a manifest and a service worker that caches only the static shell. The public site has its own worker for public pages. Icons are placeholders; replace them with real artwork.
- Public pages have unique titles and descriptions, canonical URLs, Open Graph and Twitter tags, a sitemap and `robots.txt`. The app is `noindex` and is crawlable so search engines can read that directive. There is no Search Console verification tag yet.
- No ranking or indexing is promised.

## Roadmap

Account recovery and verification, private media storage, food distribution and inventory, full admin tools for users and NGOs, payment gateway and refunds, email/SMS/WhatsApp notifications, then additional languages.

## Attribution

Food2Work - An Original Social Impact Initiative by A. Sairam Kumar Patro. [itsairamkumar.com](https://www.itsairamkumar.com/)