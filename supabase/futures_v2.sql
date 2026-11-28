-- FUTURES v2 (standalone section): additive only. Existing neuro_futures rows and columns are untouched.
-- Rollback: alter table public.neuro_futures drop column if exists saved, drop column if exists levers, drop column if exists status,
--           drop column if exists next_checkin, drop column if exists prediction; drop table if exists public.neuro_future_checkins;
alter table public.neuro_futures add column if not exists saved boolean not null default false;
alter table public.neuro_futures add column if not exists levers jsonb;
alter table public.neuro_futures add column if not exists status text;
alter table public.neuro_futures add column if not exists next_checkin date;
alter table public.neuro_futures add column if not exists prediction jsonb;
create index if not exists neuro_futures_user_created_idx on public.neuro_futures (user_id, created_at desc);

-- Tracking: each check-in records what actually happened next to what was predicted (for learning from real outcomes).
create table if not exists public.neuro_future_checkins (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  future_id uuid not null references public.neuro_futures(id) on delete cascade,
  status text not null check (status in ('ahead','on_track','behind','off_track','abandoned','achieved')),
  actual_value numeric,
  note text check (note is null or char_length(note) <= 600),
  predicted jsonb,
  weeks integer,
  created_at timestamptz not null default now()
);
create index if not exists neuro_future_checkins_user_idx on public.neuro_future_checkins (user_id, future_id, created_at desc);
alter table public.neuro_future_checkins enable row level security;
revoke all on public.neuro_future_checkins from anon, authenticated;
notify pgrst, 'reload schema';
