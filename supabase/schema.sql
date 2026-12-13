-- Food2Work PostgreSQL / Supabase Migration Schema (v2)
-- Matches all 29 tables defined in apps-script/Code.gs SCHEMA so API contracts stay 100% identical.

create table if not exists users (
  id text primary key,
  email text unique not null,
  pw_hash text not null,
  salt text not null,
  name text not null,
  phone text default '',
  role text not null,
  region_id text default '',
  ngo_id text default '',
  status text not null default 'Active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_users_role on users(role);
create index if not exists idx_users_ngo on users(ngo_id);

create table if not exists sessions (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  token_hash text unique not null,
  expires_at timestamptz not null,
  revoked text not null default 'no',
  created_at timestamptz not null default now()
);
create index if not exists idx_sessions_user on sessions(user_id, revoked);

create table if not exists roles (role text primary key, description text default '');
create table if not exists permissions (role text not null, permission text not null, primary key (role, permission));
create table if not exists regions (id text primary key, name text not null, status text default 'Active');
create table if not exists cities (id text primary key, region_id text not null, name text not null);

create table if not exists ngos (
  id text primary key,
  name text not null,
  region_id text not null,
  registration_number text default '',
  address text default '',
  service_areas text default '',
  contact_email text default '',
  contact_phone text default '',
  status text not null default 'Active',
  created_at timestamptz not null default now()
);
create index if not exists idx_ngos_region on ngos(region_id, status);

create table if not exists workers (
  id text primary key,
  user_id text unique not null references users(id) on delete cascade,
  skills text default '',
  experience text default '',
  city text not null,
  availability text default '',
  status text not null default 'Active',
  created_at timestamptz not null default now(),
  education text default '',
  preferred_category text default '',
  expected_salary numeric default 0,
  emergency_name text default '',
  emergency_phone text default ''
);
create index if not exists idx_workers_city_cat on workers(city, preferred_category);

create table if not exists employers (
  id text primary key,
  user_id text unique not null references users(id) on delete cascade,
  business text not null,
  city text not null,
  verified text not null default 'no',
  status text not null default 'Active',
  created_at timestamptz not null default now(),
  region_id text default '',
  category text default '',
  owner_name text default '',
  address text default '',
  gstin text default '',
  contact_email text default '',
  contact_phone text default ''
);
create index if not exists idx_employers_verified on employers(verified, region_id);

create table if not exists beneficiaries (
  id text primary key,
  user_id text unique not null references users(id) on delete cascade,
  region_id text default '',
  status text default 'Active',
  created_at timestamptz not null default now()
);

create table if not exists food_requests (
  id text primary key,
  user_id text default '',
  region_id text default '',
  ngo_id text default '',
  household_size integer not null default 1,
  need text not null,
  status text not null default 'Pending',
  reviewed_by text default '',
  review_note text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text default '',
  phone text default '',
  email text default '',
  state text default '',
  district text default '',
  city text default '',
  address text default '',
  pin_code text default '',
  lat text default '',
  lng text default '',
  monthly_income text default '',
  employment_status text default '',
  category text default '',
  emergency text not null default 'no',
  consent text default 'yes',
  tracking_hash text default ''
);
create index if not exists idx_food_status_ngo on food_requests(status, ngo_id, emergency, created_at desc);
create index if not exists idx_food_pin on food_requests(pin_code);

create table if not exists community_reports (
  id text primary key,
  reporter_name text default '',
  reporter_email text default '',
  person_name text not null,
  phone text default '',
  state text not null,
  district text not null,
  city text not null,
  address text not null,
  pin_code text not null,
  lat text default '',
  lng text default '',
  category text not null,
  description text not null,
  family_details text default '',
  anonymous text default 'no',
  consent text default 'yes',
  status text not null default 'Pending',
  assigned_ngo text default '',
  review_note text default '',
  tracking_hash text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_comm_ngo on community_reports(assigned_ngo, status, created_at desc);

create table if not exists food_distribution (
  id text primary key,
  request_id text not null,
  ngo_id text not null,
  items text default '',
  status text not null,
  distributed_by text default '',
  created_at timestamptz not null default now()
);

create table if not exists jobs (
  id text primary key,
  employer_id text not null references employers(id) on delete cascade,
  title text not null,
  city text not null,
  workers integer not null default 1,
  hours text not null,
  duration text not null,
  pay numeric not null,
  status text not null default 'Open',
  created_at timestamptz not null default now(),
  description text not null,
  category text default '',
  skills text default '',
  experience text default '',
  safety text default '',
  payment_frequency text default '',
  deadline text default ''
);
create index if not exists idx_jobs_open on jobs(status, city, category, created_at desc);

create table if not exists manpower_requests (
  id text primary key,
  employer_id text not null,
  job_id text not null,
  count integer not null,
  status text not null,
  created_at timestamptz not null default now()
);

create table if not exists applications (
  id text primary key,
  job_id text not null references jobs(id) on delete cascade,
  worker_id text not null references workers(id) on delete cascade,
  status text not null default 'Applied',
  created_at timestamptz not null default now()
);
create index if not exists idx_apps_worker on applications(worker_id, job_id);

create table if not exists assignments (
  id text primary key,
  job_id text not null references jobs(id) on delete cascade,
  worker_id text not null references workers(id) on delete cascade,
  status text not null default 'Offered',
  created_at timestamptz not null default now()
);
create index if not exists idx_asg_worker on assignments(worker_id, status);

create table if not exists attendance (
  id text primary key,
  assignment_id text not null references assignments(id) on delete cascade,
  date text not null,
  status text not null default 'Submitted',
  created_at timestamptz not null default now()
);

create table if not exists payments (
  id text primary key,
  assignment_id text not null references assignments(id),
  client_amount numeric not null,
  worker_amount numeric not null,
  ngo_amount numeric not null,
  status text not null default 'Pending',
  reference text default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_payments_status on payments(status);

create table if not exists payment_ledger (
  id text primary key,
  payment_id text not null references payments(id),
  entry text not null,
  amount numeric,
  reference text default '',
  created_at timestamptz not null default now()
);

create table if not exists donations (
  id text primary key,
  donor_id text not null references users(id),
  amount numeric not null,
  purpose text not null,
  reference text unique not null,
  status text not null default 'Pending',
  created_at timestamptz not null default now()
);
create index if not exists idx_donations_status on donations(status, purpose);

create table if not exists volunteers (
  id text primary key,
  user_id text unique not null references users(id) on delete cascade,
  skills text default '',
  city text not null,
  availability text default '',
  status text not null default 'Active',
  created_at timestamptz not null default now()
);

create table if not exists volunteer_activities (
  id text primary key,
  volunteer_id text default '',
  activity text default '',
  date text default '',
  status text not null,
  created_at timestamptz not null default now(),
  kind text not null,
  ngo_id text default ''
);

create table if not exists inventory (
  id text primary key,
  ngo_id text not null,
  item text not null,
  qty numeric default 0,
  unit text default '',
  updated_at timestamptz not null default now()
);

create table if not exists notifications (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  message text not null,
  read text not null default 'no',
  created_at timestamptz not null default now()
);
create index if not exists idx_notifs_user on notifications(user_id, read, created_at desc);

create table if not exists support_tickets (
  id text primary key,
  user_id text not null references users(id),
  category text not null,
  subject text not null,
  body text not null,
  status text not null default 'Open',
  assigned_to text default '',
  response text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at text default ''
);

create table if not exists audit_logs (
  id text primary key,
  user_id text default '',
  role text default '',
  action text not null,
  entity text not null,
  entity_id text default '',
  detail text default '',
  created_at timestamptz not null default now()
);
create index if not exists idx_audit_recent on audit_logs(created_at desc);

create table if not exists app_config (key text primary key, value text default '');
create table if not exists system_logs (
  id text primary key,
  level text not null,
  message text not null,
  created_at timestamptz not null default now()
);

-- Enforce strict server-side API access by enabling Row Level Security on every table
alter table users enable row level security;
alter table sessions enable row level security;
alter table roles enable row level security;
alter table permissions enable row level security;
alter table regions enable row level security;
alter table cities enable row level security;
alter table ngos enable row level security;
alter table workers enable row level security;
alter table employers enable row level security;
alter table beneficiaries enable row level security;
alter table food_requests enable row level security;
alter table community_reports enable row level security;
alter table food_distribution enable row level security;
alter table jobs enable row level security;
alter table manpower_requests enable row level security;
alter table applications enable row level security;
alter table assignments enable row level security;
alter table attendance enable row level security;
alter table payments enable row level security;
alter table payment_ledger enable row level security;
alter table donations enable row level security;
alter table volunteers enable row level security;
alter table volunteer_activities enable row level security;
alter table inventory enable row level security;
alter table notifications enable row level security;
alter table support_tickets enable row level security;
alter table audit_logs enable row level security;
alter table app_config enable row level security;
alter table system_logs enable row level security;
