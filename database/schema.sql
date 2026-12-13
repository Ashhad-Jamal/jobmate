-- JobMate database schema (Paste & Apply)
-- Run this whole file in Supabase: SQL Editor -> New query -> paste -> Run.
-- It is safe to run again: every statement skips or replaces what already exists.

-- =============================================================
-- 0. REMOVE THE OLD SCRAPER TABLES
-- =============================================================
-- The first version (Dec 2026) had jobs/matches tables for scraped jobs.
-- If they exist, drop the old tables once so the new ones can be created.
-- `matches` only existed in the old design, so this never touches new data.
do $$
begin
  if to_regclass('public.matches') is not null then
    drop table if exists public.matches, public.applications, public.jobs, public.profiles cascade;
  end if;
end;
$$;

-- =============================================================
-- 1. TABLES
-- =============================================================

-- One profile per signed-up user. id is the same as the Supabase Auth user id.
create table if not exists public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  name           text,
  email          text,
  cv_path        text,          -- file path in the 'cvs' storage bucket, e.g. <user id>/cv.pdf
  cv_file_name   text,          -- original file name, shown to the user
  cv_text        text,          -- plain text extracted from the CV PDF
  cv_updated_at  timestamptz,
  ai_calls_today integer not null default 0,   -- daily AI limit, see consume_ai_credit()
  ai_calls_date  date,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Every job a user pasted, the AI analysis of it, and where the application stands.
create table if not exists public.applications (
  id              bigint generated always as identity primary key,
  user_id         uuid not null references auth.users (id) on delete cascade,

  -- The job, as pasted (or read from a link) and summarised by the AI
  job_text        text not null check (char_length(job_text) <= 20000),
  job_url         text,
  job_title       text not null,
  company         text,
  city            text,
  apply_email     text,

  -- AI match analysis
  score           smallint check (score between 0 and 100),
  matching_skills text[] not null default '{}',
  missing_skills  text[] not null default '{}',
  match_reason    text,
  cv_tips         text[] not null default '{}',

  -- Tailored application (generated on request)
  email_subject   text,
  cover_letter    text,

  -- Tracker
  status          text not null default 'saved'
                  check (status in ('saved', 'applied', 'interview', 'rejected', 'offer')),
  applied_at      timestamptz,
  follow_up_at    timestamptz,

  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Added after the first release, so older databases get it too.
alter table public.applications add column if not exists sent_at timestamptz;  -- sent from JobMate via Gmail

create index if not exists applications_user_created_idx
  on public.applications (user_id, created_at desc);

-- A user's connected Gmail account, used to send applications with the CV attached.
-- The Google refresh token is encrypted by the website (AES-256-GCM, key in
-- GMAIL_TOKEN_KEY) before it is stored, so the database never holds it in plain text.
create table if not exists public.gmail_connections (
  user_id           uuid primary key references auth.users (id) on delete cascade,
  gmail_address     text not null,
  refresh_token_enc text not null,
  connected_at      timestamptz not null default now()
);

-- =============================================================
-- 2. ACCESS (who may touch which table through the API)
-- =============================================================
-- anon = visitor who is not logged in (gets nothing),
-- authenticated = logged-in user (limited further by Row Level Security below).

revoke all on public.profiles, public.applications, public.gmail_connections from anon, authenticated;

-- Users may read their profile and change only these columns.
-- They can NOT change ai_calls_today / ai_calls_date, so the daily AI limit can't be reset by hand.
grant select on public.profiles to authenticated;
grant update (name, cv_path, cv_file_name, cv_text, cv_updated_at) on public.profiles to authenticated;

grant select, insert, update, delete on public.applications to authenticated;
grant select, insert, update, delete on public.gmail_connections to authenticated;
grant usage on all sequences in schema public to authenticated;

-- =============================================================
-- 3. ROW LEVEL SECURITY
-- =============================================================
-- With RLS on, a row is only visible/changeable if a policy allows it.
-- (select auth.uid()) is the id of the logged-in user making the request.

alter table public.profiles     enable row level security;
alter table public.applications enable row level security;
alter table public.gmail_connections enable row level security;

drop policy if exists "Users manage own profile" on public.profiles;
create policy "Users manage own profile" on public.profiles
  for all to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "Users manage own applications" on public.applications;
create policy "Users manage own applications" on public.applications
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own Gmail connection" on public.gmail_connections;
create policy "Users manage own Gmail connection" on public.gmail_connections
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- =============================================================
-- 4. PROFILE ON SIGN-UP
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

-- Users who signed up before this schema ran also get a profile.
insert into public.profiles (id, email, name)
select id, email, coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name')
from auth.users
on conflict (id) do nothing;

-- Keep updated_at current on every update.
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

drop trigger if exists applications_set_updated_at on public.applications;
create trigger applications_set_updated_at
  before update on public.applications
  for each row execute function public.set_updated_at();

-- =============================================================
-- 5. DAILY AI LIMIT
-- =============================================================
-- The website calls this before every AI request. It counts the call and
-- returns false once the user has used today's limit, which keeps us inside
-- the Gemini free tier. Runs as the table owner, so it can update the counter
-- columns that users themselves cannot touch.

create or replace function public.consume_ai_credit()
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
  daily_limit constant integer := 30;
  allowed boolean;
begin
  update public.profiles
  set ai_calls_today = case when ai_calls_date = current_date then ai_calls_today + 1 else 1 end,
      ai_calls_date  = current_date
  where id = (select auth.uid())
    and (ai_calls_date is distinct from current_date or ai_calls_today < daily_limit)
  returning true into allowed;

  return coalesce(allowed, false);
end;
$$;

revoke all on function public.consume_ai_credit() from public, anon;
grant execute on function public.consume_ai_credit() to authenticated;

-- =============================================================
-- 6. CV STORAGE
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
