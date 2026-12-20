-- ============================================================================
-- WhiskyLog — Supabase PostgreSQL & Storage Schema
-- Run once in Supabase Dashboard -> SQL Editor (idempotent)
-- Follows Supabase RLS & Postgres best practices:
--   - RLS enabled on every public table
--   - (select auth.uid()) initplan caching
--   - Explicit TO authenticated & WITH CHECK clauses
--   - Fixed search_path on functions
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Main Whisky Tasting Records Table
create table if not exists public.whiskies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  bottle_name text not null,
  bottle_en text not null default '',
  distillery text not null default '',
  distillery_en text not null default '',
  bottler text not null default 'OB',
  distillery_city text not null default '',
  distillery_lat double precision,
  distillery_lng double precision,
  country_code text not null default 'SCOTLAND',
  region text not null default '',
  whisky_type text not null default 'Single Malt',
  age_statement integer check (age_statement is null or (age_statement >= 0 and age_statement <= 100)),
  cask_type text not null default '',
  cask_number text not null default '',
  abv numeric(4,1) check (abv is null or (abv > 0 and abv <= 85)),
  ppm integer check (ppm is null or (ppm >= 0 and ppm <= 400)),
  style_tags text[] not null default '{}',
  serving_style text not null default '',
  food_pairing text[] not null default '{}',
  distillery_story text not null default '',
  fav boolean not null default false,
  rating smallint check (rating is null or rating between 1 and 5),
  flavor_scores jsonb not null default '{"peat":2.5,"sherry":3,"oak":3,"floral":3,"spice":3,"body":3}'::jsonb,
  flavor_tags text[] not null default '{}',
  flavor_tags_en text[] not null default '{}',
  nose_notes text not null default '',
  palate_notes text not null default '',
  finish_notes text not null default '',
  note text not null default '',
  tasting_notes_en text not null default '',
  dram_with text not null default '',
  dram_place text not null default '',
  dram_quote text not null default '',
  dram_photo_url text not null default '',
  dram_photo_path text not null default '',
  photos text[] not null default '{}',
  photo_paths text[] not null default '{}',
  drank_at timestamptz not null default now(),
  drank_location text not null default '',
  drank_lat double precision,
  drank_lng double precision,
  date_source text not null default 'manual' check (date_source in ('exif', 'manual')),
  ai_raw_data jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_whiskies_user_created
  on public.whiskies (user_id, created_at desc);

create index if not exists idx_whiskies_user_drank_at
  on public.whiskies (user_id, drank_at desc);

create index if not exists idx_whiskies_user_country_region
  on public.whiskies (user_id, country_code, region);

create index if not exists idx_whiskies_style_tags
  on public.whiskies using gin (style_tags);

-- Auto-update updated_at trigger (WhiskyLog isolated function)
create or replace function public.handle_whisky_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_whiskies_updated_at on public.whiskies;
create trigger set_whiskies_updated_at
  before update on public.whiskies
  for each row
  execute function public.handle_whisky_updated_at();

-- Enable RLS on whiskies
alter table public.whiskies enable row level security;

revoke all privileges on table public.whiskies from anon;
revoke truncate, trigger, references on table public.whiskies from authenticated;

drop policy if exists "whiskies_select_own" on public.whiskies;
create policy "whiskies_select_own"
  on public.whiskies for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "whiskies_insert_own" on public.whiskies;
create policy "whiskies_insert_own"
  on public.whiskies for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "whiskies_update_own" on public.whiskies;
create policy "whiskies_update_own"
  on public.whiskies for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "whiskies_delete_own" on public.whiskies;
create policy "whiskies_delete_own"
  on public.whiskies for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 2. Photo Storage Bucket (whisky-photos)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'whisky-photos',
  'whisky-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "whisky_photos_public_read" on storage.objects;
create policy "whisky_photos_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'whisky-photos');

drop policy if exists "whisky_photos_insert_own" on storage.objects;
create policy "whisky_photos_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'whisky-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "whisky_photos_update_own" on storage.objects;
create policy "whisky_photos_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'whisky-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'whisky-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "whisky_photos_delete_own" on storage.objects;
create policy "whisky_photos_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'whisky-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 3. Shared Whisky Catalog Enrichment Cache
create table if not exists public.whisky_catalog_cache (
  cache_key text primary key,
  bottle_name text not null,
  distillery text not null default '',
  specs jsonb not null default '{}'::jsonb,
  grounding_sources text[] not null default '{}',
  updated_at timestamptz not null default now()
);

drop trigger if exists set_whisky_catalog_cache_updated_at on public.whisky_catalog_cache;
create trigger set_whisky_catalog_cache_updated_at
  before update on public.whisky_catalog_cache
  for each row
  execute function public.handle_whisky_updated_at();

alter table public.whisky_catalog_cache enable row level security;

revoke all privileges on table public.whisky_catalog_cache from anon;

drop policy if exists "whisky_catalog_cache_select_auth" on public.whisky_catalog_cache;
create policy "whisky_catalog_cache_select_auth"
  on public.whisky_catalog_cache for select
  to authenticated
  using (true);

drop policy if exists "whisky_catalog_cache_insert_auth" on public.whisky_catalog_cache;
create policy "whisky_catalog_cache_insert_auth"
  on public.whisky_catalog_cache for insert
  to authenticated
  with check (char_length(cache_key) >= 3);

drop policy if exists "whisky_catalog_cache_update_auth" on public.whisky_catalog_cache;
create policy "whisky_catalog_cache_update_auth"
  on public.whisky_catalog_cache for update
  to authenticated
  using (char_length(cache_key) >= 3)
  with check (char_length(cache_key) >= 3);

-- 4. WhiskyLog AI Usage Logs (isolated table name to avoid conflicts)
create table if not exists public.whisky_ai_usage_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  route text not null,
  model text not null,
  prompt_tokens integer not null default 0,
  candidates_tokens integer not null default 0,
  total_tokens integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_whisky_ai_usage_logs_user_created
  on public.whisky_ai_usage_logs (user_id, created_at desc);

alter table public.whisky_ai_usage_logs enable row level security;

revoke all privileges on table public.whisky_ai_usage_logs from anon;

drop policy if exists "whisky_ai_usage_select_own" on public.whisky_ai_usage_logs;
create policy "whisky_ai_usage_select_own"
  on public.whisky_ai_usage_logs for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "whisky_ai_usage_insert_own" on public.whisky_ai_usage_logs;
create policy "whisky_ai_usage_insert_own"
  on public.whisky_ai_usage_logs for insert
  to authenticated
  with check ((select auth.uid()) = user_id);


-- ============================================================================
-- 5. Remote Cheers (遠端乾杯) MVP — Opt-in public sharing, clinks & comments
-- ============================================================================

alter table public.whiskies
  add column if not exists is_public boolean not null default false,
  add column if not exists allow_comments boolean not null default true,
  add column if not exists public_nickname text not null default '',
  add column if not exists public_city text not null default '',
  add column if not exists public_blurb text not null default '',
  add column if not exists approx_lat double precision,
  add column if not exists approx_lng double precision;

create index if not exists idx_whiskies_public_recent
  on public.whiskies (created_at desc)
  where is_public = true;

create or replace function public.is_whisky_public(p_whisky_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.whiskies where id = p_whisky_id and is_public = true
  );
$$;

create or replace function public.is_whisky_comments_enabled(p_whisky_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.whiskies
    where id = p_whisky_id and is_public = true and allow_comments = true
  );
$$;

create or replace function public.is_whisky_owner(p_whisky_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.whiskies
    where id = p_whisky_id and user_id = (select auth.uid())
  );
$$;

create table if not exists public.whisky_cheers (
  id uuid primary key default gen_random_uuid(),
  whisky_id uuid not null references public.whiskies(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  from_user_id uuid not null references auth.users(id) on delete cascade,
  from_nickname text not null default '威士忌同好',
  from_city text not null default '',
  from_bottle_name text not null default '',
  from_distillery text not null default '',
  toast_tag text not null default '敬今晚 🥃',
  distance_km integer check (distance_km is null or (distance_km >= 0 and distance_km <= 25000)),
  created_at timestamptz not null default now(),
  unique (whisky_id, from_user_id)
);

create index if not exists idx_whisky_cheers_whisky
  on public.whisky_cheers (whisky_id, created_at desc);

create index if not exists idx_whisky_cheers_recipient
  on public.whisky_cheers (recipient_user_id, created_at desc);

alter table public.whisky_cheers enable row level security;

create table if not exists public.whisky_comments (
  id uuid primary key default gen_random_uuid(),
  whisky_id uuid not null references public.whiskies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_nickname text not null default '威士忌同好',
  author_city text not null default '',
  content text not null check (char_length(trim(content)) between 1 and 200),
  created_at timestamptz not null default now()
);

create index if not exists idx_whisky_comments_whisky
  on public.whisky_comments (whisky_id, created_at asc);

alter table public.whisky_comments enable row level security;

-- 4a. Atomic daily Gemini request quota (default 30 requests / UTC day).
create table if not exists public.whisky_ai_daily_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default (timezone('utc', now()))::date,
  used_count integer not null default 0 check (used_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);
alter table public.whisky_ai_daily_usage enable row level security;
revoke all on public.whisky_ai_daily_usage from anon, authenticated;
grant select on public.whisky_ai_daily_usage to authenticated;
drop policy if exists "whisky_ai_daily_usage_select_own" on public.whisky_ai_daily_usage;
create policy "whisky_ai_daily_usage_select_own"
  on public.whisky_ai_daily_usage for select to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.reserve_whisky_ai_daily_attempt(p_limit integer)
returns table(allowed boolean, used integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_today date := (timezone('utc', now()))::date;
  v_used integer;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if p_limit < 1 or p_limit > 30 then
    raise exception 'invalid daily limit' using errcode = '22023';
  end if;
  insert into public.whisky_ai_daily_usage as daily (user_id, usage_date, used_count, updated_at)
  values (v_user_id, v_today, 1, now())
  on conflict (user_id, usage_date) do update
    set used_count = daily.used_count + 1, updated_at = now()
    where daily.used_count < p_limit
  returning daily.used_count into v_used;
  if v_used is not null then
    return query select true, v_used;
    return;
  end if;
  select daily.used_count into v_used from public.whisky_ai_daily_usage as daily
  where daily.user_id = v_user_id and daily.usage_date = v_today;
  return query select false, coalesce(v_used, p_limit);
end;
$$;
revoke all on function public.reserve_whisky_ai_daily_attempt(integer) from public, anon;
grant execute on function public.reserve_whisky_ai_daily_attempt(integer) to authenticated;

