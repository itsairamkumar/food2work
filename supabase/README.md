# Food2Work Postgres / Supabase Upgrade Guide

Google Sheets serves the initial pilot reliably with zero infrastructure cost. Once total rows across active tables cross **10,000–20,000+ rows** (monitored live inside **Database & scale** in the Super Administrator dashboard), migrate to Supabase / PostgreSQL without changing any frontend code or API contract.

## Migration Steps

1. **Monitor capacity in the Admin Workspace**:
   - Open **Database & scale** (`admin.storage`) as **Super Administrator**.
   - Click **Export JSON snapshot** (`admin.exportMigration`) to download a full, structured snapshot of all 29 schema tables.

2. **Provision PostgreSQL / Supabase**:
   - Run [`supabase/schema.sql`](schema.sql) in the Supabase SQL Editor.
   - All 29 tables match `SCHEMA` in `apps-script/Code.gs`, with Row Level Security (RLS) enabled on every table so direct unauthenticated browser queries remain blocked.

3. **Import JSON Snapshot**:
   - Load the exported `tables` JSON into PostgreSQL via a short server-side script using the Supabase `service_role` key (keep `service_role` strictly on the server, never in `app/assets/js/config.js`).

4. **Point the API Gateway**:
   - Deploy a Supabase Edge Function / Node gateway preserving the exact `POST` envelope:
     `{ action, requestId, token, payload } -> { success, message, data, errorCode, requestId, serverMs }`
   - Update `window.F2W_CONFIG.API_URL` in `app/assets/js/config.js`. Zero frontend refactoring is needed.
