-- SEAMLESS INTELLIGENCE (Dec 2026): additive only. Rollback: drop table if exists public.neuro_tasks, public.las_programs,
-- public.las_attempts, public.deen_logs cascade; drop trigger if exists neuro_futures_active_cap on public.neuro_futures;
-- alter table public.neuro_observations drop column if exists kind, drop column if exists last_seen, drop column if exists seen;
-- alter table public.neuro_futures drop column if exists bank;

-- 1. Background tasks (Live Engagement Engine): persistent id, progress, cancellation, retries, duplicate protection.
create table if not exists public.neuro_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  kind text not null check (kind in ('futures','las_build','las_lesson','research','consolidate')),
  dedupe text,
  args jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued','running','done','failed','cancelled')),
  progress jsonb not null default '{}'::jsonb,
  result jsonb,
  error text,
  attempts integer not null default 0,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists neuro_tasks_active_dedupe on public.neuro_tasks (user_id, dedupe) where status in ('queued','running');
create index if not exists neuro_tasks_user_idx on public.neuro_tasks (user_id, created_at desc);
alter table public.neuro_tasks enable row level security;
revoke all on public.neuro_tasks from anon, authenticated;

-- 2. Continuous personal intelligence: typed, sourced, recency-tracked knowledge on the existing observations table.
alter table public.neuro_observations add column if not exists kind text not null default 'observation';
alter table public.neuro_observations add column if not exists last_seen timestamptz;
alter table public.neuro_observations add column if not exists seen integer not null default 1;
do $$ begin
  alter table public.neuro_observations add constraint neuro_observations_kind_chk check (kind in ('fact','statement','observation','pattern'));
exception when duplicate_object then null; end $$;

-- 3. Futures Bank: max three active futures per user, enforced in the database too.
alter table public.neuro_futures add column if not exists bank jsonb;
-- (the three-active cap trigger ships with Stage B, together with the graceful server handling: supabase/seamless-b.sql)

-- 4. LAS: programmes (syllabus + Knowledge Hub) and attempts (assessments, spaced repetition).
create table if not exists public.las_programs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  topic text not null check (char_length(topic) between 2 and 200),
  profile jsonb not null default '{}'::jsonb,
  syllabus jsonb,
  sources jsonb not null default '[]'::jsonb,
  hub jsonb not null default '{}'::jsonb,
  progress jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','building','active','paused','completed','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists las_programs_user_idx on public.las_programs (user_id, updated_at desc);
create table if not exists public.las_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  program_id uuid not null references public.las_programs(id) on delete cascade,
  item text not null,
  kind text not null check (kind in ('exercise','quiz','review','lesson')),
  score numeric check (score is null or (score >= 0 and score <= 1)),
  detail jsonb,
  next_review date,
  created_at timestamptz not null default now()
);
create index if not exists las_attempts_user_idx on public.las_attempts (user_id, program_id, created_at desc);
alter table public.las_programs enable row level security; alter table public.las_attempts enable row level security;
revoke all on public.las_programs from anon, authenticated; revoke all on public.las_attempts from anon, authenticated;

-- 5. Deen: private Quran progress, dhikr, dua and reflections (no scores, no leaderboards).
create table if not exists public.deen_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  kind text not null check (kind in ('quran','dhikr','dua','reflection','journey','salah_self')),
  ref text,
  data jsonb not null default '{}'::jsonb,
  day date not null default (now() at time zone 'Europe/London')::date,
  created_at timestamptz not null default now()
);
create index if not exists deen_logs_user_idx on public.deen_logs (user_id, kind, day desc);
alter table public.deen_logs enable row level security;
revoke all on public.deen_logs from anon, authenticated;
notify pgrst, 'reload schema';

-- 7. Seamless authentication: email one-time codes beside passkeys (passkeys stay; nothing existing changes).
alter table public.app_users add column if not exists email text;
alter table public.app_users add column if not exists email_verified_at timestamptz;
create unique index if not exists app_users_email_uq on public.app_users (lower(email)) where email is not null;
alter table public.invites add column if not exists email text;
create table if not exists public.auth_codes (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  purpose text not null check (purpose in ('signup','signin','add_email')),
  code_hash text not null,
  bind_hash text not null,
  user_id uuid references public.app_users(id) on delete cascade,
  invite_id uuid references public.invites(id) on delete cascade,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index if not exists auth_codes_email_idx on public.auth_codes (email, created_at desc);
create index if not exists auth_codes_ip_idx on public.auth_codes (ip_hash, created_at desc);
alter table public.auth_codes enable row level security;
revoke all on public.auth_codes from anon, authenticated;
