# Food2Work

**Work. Dignity. Opportunity.**

Food2Work is an India-first pilot platform that connects food assistance, voluntary dignified work, businesses, NGOs, donors and volunteers.

Food assistance and employment are **independent modules**. Food is never conditional on working, and work is always voluntary.

> **Status: pilot, in development.** See [Current status](#current-status) for exactly what works and what does not. Nothing here has been verified on real GitHub Pages / Apps Script infrastructure until you complete the checks in [Testing](#testing).

## Architecture

```
GitHub Pages: public site (/)  ──►  GitHub Pages: app (/app/)
                                          │  HTTPS POST (text/plain JSON)
                                          ▼
                              Google Apps Script Web App (/exec)
                                          │
                                          ▼
                                   Google Sheets (database)
```

- The browser never touches the spreadsheet. Every read and write goes through the Apps Script backend.
- No secrets live in the repository. The only configuration the frontend needs is the public `/exec` URL.

## Repository structure

```
/                      public website (static HTML), sitemap.xml, robots.txt, 404.html, sw.js
assets/css/site.css    public site styles
app/                   authenticated application (PWA): index.html, manifest, sw.js, assets/
apps-script/           the four Apps Script files (see below)
tests/                 backend test using an in-memory mock of Google services
```

`apps-script/` is the backend source of truth in this repository. `tests/backend.test.js` loads `apps-script/Code.gs` directly, so backend changes should be made here before syncing the four files to the deployed Apps Script project. Do not keep a second, divergent copy of the backend under `app/` or the site root.

The public pages sit in the repository **root**, not `/docs`, because GitHub Pages serves a single folder and `/app/` must be served too.

## Apps Script source and workflow

| File | Role |
|---|---|
| `Code.gs` | Entry points (`doGet`, `doPost`), router, database layer, auth, RBAC, all modules, audit log |
| `index.html` | Internal diagnostics page (backend status, POST test) |
| `css.html` | Styles for the diagnostics page |
| `appscript.html` | Client script for the diagnostics page |

Do not add other `.gs` or `.html` files to the Apps Script project.

For each backend change, edit the corresponding source in `apps-script/`, run the backend checks below from the repository root, then sync all four files to the Apps Script project and create a new Web App deployment version. `setup()` is only needed for first-time setup or schema changes; routine code deployments do not require rebuilding the database.

## Automatic database

Run `setup()` once from the Apps Script editor. It:

1. Creates the spreadsheet if `DB_ID` is not in Script Properties, and stores its ID there.
2. Creates all 29 worksheets and headers, and seeds Roles, Permissions and AppConfig.
3. Adds any missing worksheet or column on later runs, and never overwrites existing records.

To upgrade the schema, edit `SCHEMA` in `Code.gs`, deploy a new version and run `setup()` again. Columns are only ever added, and reads map by header name, so column order does not matter.

## API

All calls are `POST` to the `/exec` URL with `Content-Type: text/plain;charset=utf-8` and a JSON body. This avoids a CORS preflight, which Apps Script cannot answer. The session token travels in the body.

```json
{ "action": "food.request", "requestId": "unique-id", "token": "...", "payload": { } }
```

Responses: `{ "success": true, "message": "OK", "data": { }, "requestId": "..." }` or `{ "success": false, "message": "...", "errorCode": "FORBIDDEN" }`. Mutating actions require a `requestId` and are idempotent for 10 minutes.

No-login intake uses `public.food.request` and `public.help.report`; status lookup uses `public.request.track` with the request ID and one-time private tracking code. Tracking responses intentionally exclude contact and address details. NGO assignment and case review require authenticated, role-scoped actions.

## Deployment

### 1. Apps Script

1. Create a project at script.google.com and add exactly the four files from `apps-script/`.
2. Run `setup()` and approve the permissions.
3. In Project Settings → Script Properties add `BOOTSTRAP_EMAIL` and `BOOTSTRAP_PASSWORD` (12+ characters), then run `bootstrapAdmin()`. The password property is deleted afterwards.
4. Deploy → New deployment → Web app. **Execute as: Me. Who has access: Anyone.** Anyone access is required for cross-origin calls from GitHub Pages.
5. Copy the `/exec` URL. Open `<exec URL>?action=ping`; you should see `{"success":true,...}`.
6. After every code change, create a **new version** of the deployment; saving alone does not update `/exec`.

The Apps Script diagnostics page's **Test API (POST)** measures the browser-observed round trip for `system.health` and shows the response. Compare a cold first call with subsequent calls; this is end-to-end latency, not a server-only benchmark.

### 2. GitHub Pages

1. Put the repository contents on GitHub and enable Pages from the `main` branch, root folder.
2. Edit `app/assets/js/config.js` and set `API_URL` to your `/exec` URL.
3. The public Pages URL is `https://itsairamkumar.github.io/food2work`; update canonicals, sitemap and robots.txt if a custom domain is configured.
4. Open `/app/` and sign in with the bootstrap administrator.

### 3. Create staff accounts

While signed in as Super Administrator, register the organization from the **NGO partners** workspace, then create its scoped account from **Create staff account**. NGO accounts must be linked to an active registered NGO. Regional administrators need a `regionId`.

```js
fetch(F2W_CONFIG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain' },
  body: JSON.stringify({ action: 'admin.createStaff', requestId: crypto.randomUUID(), token: sessionStorage.getItem('f2w_t'),
    payload: { name: 'Staff Name', email: 'staff@example.org', password: 'a-strong-password', role: 'NGO Staff', ngoId: 'NGO-1' } }) })
  .then(r => r.json()).then(console.log);
```

The legacy API example below remains available for scripted provisioning; `ngoId` must refer to an active NGO created in the app.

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

## Testing

Backend logic (168 checks across RBAC, workflows, public food and community requests, NGO assignment, support, notifications, worker and employer profiles, verification reset, filtered job search, payment/donation flows, public tracking limits, lockout, idempotent setup, compact caching and lock contention; loads the source from `apps-script/Code.gs`):

```
node tests/backend.test.js
```

This uses an in-memory mock, so it does **not** cover real Apps Script quotas or browser behaviour. Before launch, check manually on the real deployment: sign-in from the GitHub Pages origin, one full workflow per role, mobile layout, PWA install, and Lighthouse/PageSpeed scores.

## Current status

**Works (backend tested against a mock):** accounts and sessions, RBAC, no-login food requests and community referrals with private tracking codes, NGO-scoped referral assignment and review, beneficiary food review, worker and employer profiles, employer verification, jobs, applications, offers, attendance, payments with ledger and reconciliation, donation records and transparency totals, volunteer activities, support tickets, in-app notifications, and a Super Admin aggregate overview. NGO Partner accounts are provisioned by an administrator; beneficiaries and community helpers use `/app/assistance.html` without signing in.

**Not built yet:** password reset and email/OTP verification, email delivery/queue, private camera/photo storage, food distribution and inventory screens, NGO and region management screens, full user administration and deactivation, complete attendance check-in/out, data-validation dropdowns in the sheet, session cleanup, payment gateway, and recurring donation/refund flows. The pilot donation flow records an existing payment reference; it does not process online payments.

**Not verified:** live cross-origin calls, PWA installability, mobile layouts, Lighthouse scores, real Apps Script performance.

## Roadmap

Account recovery and verification, private media storage, food distribution and inventory, full admin tools for users and NGOs, payment gateway and refunds, email/SMS/WhatsApp notifications, then additional languages.

## Licence

No licence has been chosen yet. Add a `LICENSE` file once the owner decides.

## Attribution

Food2Work — An Original Social Impact Initiative by A. Sairam Kumar Patro. [itsairamkumar.com](https://www.itsairamkumar.com/)

© 2026 Food2Work. An Original Social Impact Initiative by A. Sairam Kumar Patro.
