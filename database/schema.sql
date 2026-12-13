-- JobMate database schema
-- Run this whole file once in Supabase: SQL Editor -> New query -> paste -> Run.
-- It is safe to run again: every statement skips or replaces what already exists.

-- =============================================================
-- 1. TABLES
-- =============================================================

-- Jobs collected by the scraper. Public read; only the scraper (secret key) writes.
create table if not exists public.jobs (
  id           bigint generated always as identity primary key,
  title        text not null,
  company      text,
  city         text,
  description  text,
  apply_email  text,
  apply_url    text,
  source       text not null,          -- e.g. 'himalayas', 'jobicy', 'systems-ltd'
  source_url   text not null unique,   -- the original post; stops the same job being saved twice
  posted_at    timestamptz,
  expires_at   timestamptz,           -- some sources require us to remove jobs after this date
  scraped_at   timestamptz not null default now(),
  -- Full-text search column, kept up to date by Postgres automatically.
  -- Weights: title matters most (A), then company (B), then description (C).
  search       tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(company, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'C')
  ) stored
);

-- Columns added after the first release (create table above skips existing tables).
alter table public.jobs add column if not exists expires_at timestamptz;

create index if not exists jobs_search_idx    on public.jobs using gin (search);
create index if not exists jobs_city_idx      on public.jobs (city);
create index if not exists jobs_source_idx    on public.jobs (source);
create index if not exists jobs_posted_at_idx on public.jobs (posted_at desc nulls last);

-- One profile per signed-up user. id is the same as the Supabase Auth user id.
create table if not exists public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  name             text,
  email            text,
  cv_url           text,      -- path of the CV file in the 'cvs' storage bucket
  cv_text          text,      -- plain text extracted from the CV PDF
  cities           text[] not null default '{}',
  experience_level text check (experience_level in ('fresh', 'junior', 'mid', 'senior')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- AI results for one user + one job. The primary key means each pair is scored once (cache).
create table if not exists public.matches (
  user_id        uuid   not null references auth.users (id) on delete cascade,
  job_id         bigint not null references public.jobs (id) on delete cascade,
  score          smallint not null check (score between 0 and 100),
  missing_skills text[] not null default '{}',
  reason         text,
  cover_letter   text,
  created_at     timestamptz not null default now(),
  primary key (user_id, job_id)
);

-- Application tracker. One row per user + job.
create table if not exists public.applications (
  id           bigint generated always as identity primary key,
  user_id      uuid   not null references auth.users (id) on delete cascade,
  job_id       bigint not null references public.jobs (id) on delete cascade,
  status       text   not null default 'saved'
               check (status in ('saved', 'applied', 'interview', 'rejected', 'offer')),
  applied_at   timestamptz,
  follow_up_at timestamptz,
  created_at   timestamptz not null default now(),
  unique (user_id, job_id)
);

create index if not exists applications_user_idx on public.applications (user_id);

-- =============================================================
-- 2. ACCESS (who may touch which table through the API)
-- =============================================================
-- anon = visitor who is not logged in, authenticated = logged-in user,
-- service_role = our server/scraper using the secret key (bypasses Row Level Security).

grant select on public.jobs to anon, authenticated;
grant select, insert, update, delete on public.profiles, public.matches, public.applications to authenticated;
grant all on all tables in schema public to service_role;
grant usage on all sequences in schema public to authenticated, service_role;

-- =============================================================
-- 3. ROW LEVEL SECURITY
-- =============================================================
-- With RLS on, a row is only visible/changeable if a policy allows it.
-- (select auth.uid()) is the id of the logged-in user making the request.

alter table public.jobs         enable row level security;
alter table public.profiles     enable row level security;
alter table public.matches      enable row level security;
alter table public.applications enable row level security;

-- Jobs: everyone can read. No insert/update policy, so only the secret key can write.
drop policy if exists "Jobs are public" on public.jobs;
create policy "Jobs are public" on public.jobs
  for select to anon, authenticated
  using (true);

-- Profiles, matches, applications: each user only sees and changes their own rows.
drop policy if exists "Users manage own profile" on public.profiles;
create policy "Users manage own profile" on public.profiles
  for all to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "Users manage own matches" on public.matches;
create policy "Users manage own matches" on public.matches
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own applications" on public.applications;
create policy "Users manage own applications" on public.applications
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- =============================================================
-- 4. AUTOMATIC PROFILE ON SIGN-UP
-- =============================================================
-- When a new user signs up (e.g. with Google), create their profile row.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep profiles.updated_at current on every update.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- =============================================================
-- 5. CV STORAGE
-- =============================================================
-- Private bucket for CV PDFs (max 5 MB). Files are stored as  <user id>/cv.pdf
-- so each user can only reach files inside their own folder.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cvs', 'cvs', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

drop policy if exists "Users read own CV" on storage.objects;
create policy "Users read own CV" on storage.objects
  for select to authenticated
  using (bucket_id = 'cvs' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users upload own CV" on storage.objects;
create policy "Users upload own CV" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'cvs' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users replace own CV" on storage.objects;
create policy "Users replace own CV" on storage.objects
  for update to authenticated
  using (bucket_id = 'cvs' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'cvs' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Users delete own CV" on storage.objects;
create policy "Users delete own CV" on storage.objects
  for delete to authenticated
  using (bucket_id = 'cvs' and (storage.foldername(name))[1] = (select auth.uid())::text);
