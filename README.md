# Food2Work

**Work. Dignity. Opportunity.**

**Food2Work — An Original Social Impact Initiative by A. Sairam Kumar Patro.**  
Creator Website: [https://www.itsairamkumar.com/](https://www.itsairamkumar.com/)

---

## 1. Project Overview

**Food2Work** is a lightweight, responsive, hybrid serverless social impact platform designed for an **India-first pilot**. It connects vulnerable households, voluntary adult workers, businesses, partner NGOs, donors, and community volunteers in a structured digital ecosystem.

### Vision & Core Principles

- **Human dignity comes first.**
- **Strict module independence:** Food assistance is **never** conditional on performing work or registering as a worker.
- **Voluntary adult employment:** Workers freely choose shifts after seeing transparent wages, hours, and workplace safety conditions.
- **Transparent financial governance:** Client obligations, worker wages, and NGO/platform allocations are recorded in an append-only `PaymentLedger`.
- **Zero fabricated metrics:** Dashboards report only genuine database records and display clear empty states until live records exist.

---

## 2. Core Features

- **Independent Food Assistance Module:** Beneficiary registration, food assistance requests, duplicate-request protection, NGO staff verification, NGO admin approval, inventory batch tracking, and atomic distribution recording.
- **Independent Employment & Manpower Module:** Employer registration, structured manpower requests, job publication, voluntary worker job applications, worker selection/assignment, shift attendance logging, and work completion verification.
- **Financial & Payment Ledger Module:** Illustrative pilot shift model (e.g., `₹550` client payment = `₹400` worker wage + `₹150` NGO/platform allocation), 8 payment statuses, authorized manual payment verification, CSV reconciliation export, and an immutable append-only `PaymentLedger`.
- **Donations & Volunteers Module:** Donation registration with reference tracking, authorized verification, public aggregated transparency summaries, NGO volunteer activity creation, and volunteer participation tracking.
- **Support & Auditability:** User notifications, support/grievance ticket workflows, and full server-side `AuditLogs`.

---

## 3. Technology Stack & Hybrid Serverless Architecture

| Layer | Technology | Role |
|---|---|---|
| **Public Website** | Semantic HTML5, CSS3, Vanilla ES6+ JS (GitHub Pages) | SEO landing pages, program guides, policies, documentation |
| **Application Portal** | Separate `/app/` SPA + PWA (GitHub Pages) | Role-based dashboards, forms, tables, offline shell |
| **Backend & API** | Google Apps Script (V8 Runtime, Web App `/exec`) | Authentication, RBAC, business rules, validation, audit logging |
| **Database** | Google Sheets (Auto-initialized) | 28 structured worksheets with LockService concurrency protection |

```text
GitHub Pages Public Website (/, /docs/)
        │
        ▼
GitHub Pages Application Portal (/app/ PWA)
        │  HTTPS POST (Content-Type: text/plain;charset=utf-8, redirect: follow)
        ▼
Google Apps Script Web App (/exec)  [Strictly 4 Files]
        │  LockService + Batch Reads/Writes
        ▼
Google Sheets Database (Auto-created & Schema-Verified)
```

---

## 4. Repository Structure

```text
Food2Work/
├── apps-script/               # Strict 4-file Google Apps Script project
│   ├── Code.gs                # Complete backend API, DB layer, Auth, RBAC, modules
│   ├── index.html             # Internal Apps Script diagnostic & setup console
│   ├── css.html               # Design system for internal diagnostic UI
│   └── appscript.html         # Client JS for internal diagnostic UI
├── app/                       # Separate authenticated PWA frontend
│   ├── index.html             # App shell (noindex, nofollow)
│   ├── manifest.webmanifest   # Standalone PWA manifest
│   └── assets/
│       ├── css/app.css        # White + Deep Navy + Royal Indigo UI system
│       ├── js/                # config.js, api.js, ui.js, auth.js, views.js, app.js
│       └── images/            # Brand SVG & PNG icons
├── docs/                      # Public informational & legal pages
│   ├── index.html             # Public portal hub
│   ├── about.html             # Initiative overview & creator attribution
│   ├── mission.html           # Mission & 8 fundamental principles
│   ├── how-it-works.html      # End-to-end workflows
│   ├── food-assistance.html   # Non-conditional food support guide
│   ├── employment.html        # Voluntary employment & pilot allocation guide
│   ├── workers.html           # Worker onboarding guide
│   ├── employers.html         # Employer onboarding guide
│   ├── ngos.html              # NGO partnership guide
│   ├── donors.html            # Donor transparency guide
│   ├── volunteers.html        # Volunteer guide
│   ├── contact.html           # Support & inquiries
│   ├── privacy.html           # Privacy policy
│   ├── terms.html             # Terms & conditions
│   └── documentation.html     # Technical overview
├── assets/                    # Public website CSS, JS, and icons
├── scripts/                   # Site generation & domain configuration scripts
├── tests/                     # Automated backend & integration test suite
├── index.html                 # Public landing page
├── 404.html                   # Branded fallback page
├── manifest.webmanifest       # Root PWA manifest
├── sw.js                      # Public-only Service Worker (never caches API/PII)
├── robots.txt                 # Search indexing rules (excludes /app/)
├── sitemap.xml                # Public SEO sitemap
├── LICENSE
└── README.md
```

---

## 5. Strict Four-File Apps Script Structure

The `apps-script/` directory contains **exactly four files**:

1. **`Code.gs`**: Contains platform constants, the 28-worksheet schema definition, `DB` Google Sheets abstraction layer, salted iterated SHA-256 password hashing, revocable hashed session tokens, `CacheService` login rate-limiting, 10-role RBAC & region/NGO scope guards, Food Assistance, Employment/Manpower, Append-Only Financial Ledger, Donations, Volunteers, Notifications, Support Tickets, Reporting, `doGet`/`doPost` router, and `HtmlService` helpers.
2. **`index.html`**: Lightweight internal Apps Script HTML Service diagnostic and setup dashboard (database health, worksheet status pills, first-time Super Admin bootstrap, and internal API tester).
3. **`css.html`**: Responsive stylesheet matching the White + Deep Navy + Royal Indigo design system.
4. **`appscript.html`**: Internal diagnostic client script using `google.script.run` solely inside the Apps Script console (never used by the GitHub Pages frontend).

---

## 6. Automatic Google Sheets Database Initialization

No manual spreadsheet creation is required. On first initialization (`initializeFood2Work()`, `system.health`, or the first API call):

1. Acquires `LockService.getScriptLock()` to prevent concurrent duplicate spreadsheets.
2. Checks `PropertiesService.getScriptProperties()` for `F2W_SPREADSHEET_ID`.
3. Creates `Food2Work_Pilot_Database` automatically if absent and persists its ID.
4. Creates all **28 worksheets** (`Users`, `Roles`, `Permissions`, `Sessions`, `Regions`, `Cities`, `Workers`, `Employers`, `NGOs`, `Beneficiaries`, `FoodRequests`, `FoodDistribution`, `Jobs`, `ManpowerRequests`, `Applications`, `Assignments`, `Attendance`, `Payments`, `PaymentLedger`, `Donations`, `Volunteers`, `VolunteerActivities`, `Inventory`, `Notifications`, `SupportTickets`, `AuditLogs`, `AppConfig`, `SystemLogs`).
5. Inserts formatted headers, applies `DataValidation` rules, recovers any missing worksheets/columns on subsequent runs without overwriting existing data, and idempotently seeds default `Roles`, `Permissions`, `AppConfig`, and India-first pilot `Regions`/`Cities`.

---

## 7. Deployment Instructions

### Step 1: Deploy Google Apps Script Backend

1. Go to [script.google.com](https://script.google.com) and create a new project named **Food2Work Backend**.
2. Create **exactly four files** matching `apps-script/`:
   - `Code.gs`
   - `index.html`
   - `css.html`
   - `appscript.html`
3. In **Project Settings**, ensure the V8 runtime is enabled.
4. Run `initializeFood2Work()` once from the Apps Script editor (or open the deployed Web App URL directly in your browser and click **Initialize / Verify Database**).
5. Click **Deploy &rarr; New deployment &rarr; Web app**:
   - **Execute as:** `Me` (the spreadsheet owner)
   - **Who has access:** `Anyone`
6. Copy the generated `/exec` URL (`https://script.google.com/macros/s/.../exec`).
7. Open the `/exec` URL directly in your browser to access the internal Diagnostic Console and create the initial **Super Administrator** account.

### Step 2: Configure & Deploy GitHub Pages

1. Update `DEFAULT_API_BASE_URL` in `app/assets/js/config.js` with your deployed `/exec` URL (this is a public Web App endpoint, not a secret). Alternatively, users/administrators can enter the `/exec` URL at runtime via the **API Settings** button in `/app/`.
2. Update canonical URLs, `sitemap.xml`, and `robots.txt` to match your actual GitHub Pages URL:
   ```sh
   node scripts/generate-public-site.mjs --base-url=https://<your-username>.github.io/Food2Work
   ```
3. Push the repository to GitHub and enable **Settings &rarr; Pages &rarr; Deploy from branch (`main`, `/ (root)`)**.

### Cross-Origin CORS Transport Note

Google Apps Script Web Apps do not respond to HTTP `OPTIONS` preflight requests. To guarantee reliable browser-to-`/exec` communication from GitHub Pages without preflight failure:
- `app/assets/js/api.js` sends `POST` requests with `Content-Type: text/plain;charset=utf-8` (a CORS simple request), `redirect: 'follow'`, and no custom headers.
- Session tokens are transmitted inside the JSON body (`authToken`), and `Code.gs` parses `e.postData.contents` directly.
- If a strict corporate proxy blocks `script.googleusercontent.com` redirects, you may front `/exec` with a thin stateless HTTPS proxy (such as a Cloudflare Worker forwarding `POST` requests and adding `Access-Control-Allow-Origin`) and point `config.js` to that proxy URL without modifying the four Apps Script files.

---

## 8. Authentication, RBAC & Security

- **10 Enforced Roles:** `Super Administrator`, `Regional Administrator`, `NGO Administrator`, `NGO Staff`, `Employer / Business`, `Worker`, `Beneficiary`, `Donor`, `Volunteer`, and `Public Visitor`.
- **Server-Side Scope Enforcement:** Every protected API action checks role permissions, `regionId` ownership for Regional Admins, `ngoId` ownership for NGO Admins/Staff, and `profileId`/`userId` ownership for Workers, Employers, Beneficiaries, Donors, and Volunteers.
- **Public Registration Guard:** `auth.register` strictly rejects attempts to self-assign privileged roles and logs blocked attempts in `AuditLogs`.
- **Passwords & Sessions:** Salted 500-round iterated SHA-256 password hashing with constant-time comparison, `CacheService` brute-force lockout (5 failures / 15 min), and SHA-256-hashed revocable session tokens with configurable expiry.
- **Idempotency & Concurrency:** `LockService` guards all writes; mutating food, job, payment, and donation endpoints check `requestId` to prevent duplicate processing.

---

## 9. PWA & SEO Implementation

- **PWA:** `manifest.webmanifest` (root and `/app/`), PNG icons (`192x192`, `512x512`, `180x180`), standalone display mode, and `sw.js` caching only safe static public assets. API `/exec` calls, tokens, and `/app/` private data are **never cached** in the Service Worker.
- **SEO:** Semantic HTML5 landmarks, unique titles and meta descriptions, canonical links, Open Graph metadata, JSON-LD `WebSite` structured data, `sitemap.xml`, and `robots.txt` (`Disallow: /app/` + `<meta name="robots" content="noindex, nofollow">` on `app/index.html`).

---

## 10. Testing & Quality Assurance

Run the automated end-to-end backend, RBAC, financial ledger, and cross-origin HTTP integration test suite locally using Node.js (`v20+`):

```sh
node tests/run-tests.mjs
```

The test harness loads `apps-script/Code.gs` inside an isolated GAS service runtime (mocking `SpreadsheetApp`, `PropertiesService`, `LockService`, `CacheService`, `Utilities`, `HtmlService`, and `ContentService`), starts a local HTTP server simulating both GitHub Pages static hosting and the `/exec` endpoint, and verifies:
- Automatic spreadsheet creation, idempotent re-initialization, and missing-worksheet/header recovery.
- Password hashing, login rate limiting, session expiry/revocation, and non-enumerating password reset.
- RBAC enforcement across all roles (blocking privileged self-registration, cross-region access, cross-NGO access, and unauthorized payment modifications).
- Full independent Food Assistance workflow (request, duplicate prevention, verification, approval, inventory deduction, distribution).
- Full independent Employment workflow (manpower request, job publishing, application, assignment, attendance, completion verification, append-only `PaymentLedger`, manual payment verification).
- Donations, volunteer activities, support tickets, and audit logging.
- Live HTTP static asset & `/exec` CORS `text/plain` POST + 302 redirect roundtrip.

---

## 11. Pilot Deployment Checklist

1. Configure pilot region(s) and partner NGOs in `Regions`, `Cities`, and `NGOs`.
2. Bootstrap the initial **Super Administrator** via the Apps Script diagnostic console.
3. Verify `AppConfig` pilot rates (`PILOT_CLIENT_RATE_INR`, `PILOT_WORKER_WAGE_INR`, `PILOT_NGO_ALLOCATION_INR`).
4. Run controlled test accounts, then clear test rows before opening public pilot registration.
5. Verify mobile responsiveness and PWA installability on Chrome/Edge/Safari.

---

## 12. Future Roadmap

- Modular payment gateway integration (UPI / Razorpay / bank payout webhooks) behind the existing `Payments` & `PaymentLedger` abstraction.
- Verified SMS/OTP and WhatsApp notification providers.
- Multilingual regional Indian language packs (Odia, Hindi, Marathi, Kannada, Tamil, Bengali, Telugu).
- Migration adapter from `DB` (Google Sheets) to Cloud SQL / PostgreSQL without rewriting business handlers.

---

## Attribution

**© 2026 Food2Work. An Original Social Impact Initiative by A. Sairam Kumar Patro.**  
Website: [https://www.itsairamkumar.com/](https://www.itsairamkumar.com/)
