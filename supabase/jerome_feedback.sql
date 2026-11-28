-- Jerome's feedback (28 Nov 2026): commitment tracker, weekly review, "Why?" corrections. Additive only.
-- Rollback: drop table if exists public.neuro_commitments, public.neuro_reviews, public.neuro_feedback;
create table if not exists public.neuro_commitments (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  what text not null check (char_length(what) between 1 and 300),
  who text check (who is null or char_length(who) <= 80),
  due_at timestamptz,
  all_day boolean not null default false,
  due_text text check (due_text is null or char_length(due_text) <= 80),
  tz text not null default 'Europe/London',
  status text not null default 'open' check (status in ('open','done','missed','dropped')),
  source text not null default 'voice' check (source in ('voice','typed','conversation','email','manual')),
  source_ref text,
  quote text check (quote is null or char_length(quote) <= 400),
  why jsonb,
  dedupe text not null,
  nudged_at timestamptz,
  asked_at timestamptz,
  done_at timestamptz,
  note text check (note is null or char_length(note) <= 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists neuro_commitments_dedupe_idx on public.neuro_commitments (user_id, dedupe);
create index if not exists neuro_commitments_user_status_idx on public.neuro_commitments (user_id, status, due_at);

create table if not exists public.neuro_reviews (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  week_start date not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists neuro_reviews_week_idx on public.neuro_reviews (user_id, week_start);

-- "Not right? Correct it": what the user corrected, so Freya learns from it.
create table if not exists public.neuro_feedback (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  kind text not null check (char_length(kind) <= 40),
  ref text check (ref is null or char_length(ref) <= 120),
  item text check (item is null or char_length(item) <= 600),
  correction text not null check (char_length(correction) between 1 and 600),
  created_at timestamptz not null default now()
);
create index if not exists neuro_feedback_user_idx on public.neuro_feedback (user_id, created_at desc);
alter table public.neuro_commitments enable row level security;
alter table public.neuro_reviews enable row level security;
alter table public.neuro_feedback enable row level security;
revoke all on public.neuro_commitments, public.neuro_reviews, public.neuro_feedback from anon, authenticated;
notify pgrst, 'reload schema';
