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

-- Auto-update updated_at trigger
create or replace function public.handle_updated_at()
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
  execute function public.handle_updated_at();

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
  bottler text not null default 'OB',
  country_code text not null default 'SCOTLAND',
  region text not null default '',
  whisky_type text not null default 'Single Malt',
  age_statement integer check (age_statement is null or (age_statement >= 0 and age_statement <= 100)),
  cask_type text not null default '',
  abv numeric(4,1) check (abv is null or (abv > 0 and abv <= 85)),
  ppm integer check (ppm is null or (ppm >= 0 and ppm <= 400)),
  style_tags text[] not null default '{}',
  distillery_story text not null default '',
  sources text[] not null default '{}',
  updated_at timestamptz not null default now()
);

drop trigger if exists set_whisky_catalog_cache_updated_at on public.whisky_catalog_cache;
create trigger set_whisky_catalog_cache_updated_at
  before update on public.whisky_catalog_cache
  for each row
  execute function public.handle_updated_at();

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

-- 4. AI Usage Logs (Daily quota & observability)
create table if not exists public.ai_usage_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  model text not null,
  status_code integer not null default 200,
  prompt_tokens integer not null default 0,
  output_tokens integer not null default 0,
  total_tokens integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_usage_logs_user_created
  on public.ai_usage_logs (user_id, created_at desc);

alter table public.ai_usage_logs enable row level security;

revoke all privileges on table public.ai_usage_logs from anon;

drop policy if exists "ai_usage_select_own" on public.ai_usage_logs;
create policy "ai_usage_select_own"
  on public.ai_usage_logs for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "ai_usage_insert_own" on public.ai_usage_logs;
create policy "ai_usage_insert_own"
  on public.ai_usage_logs for insert
  to authenticated
  with check ((select auth.uid()) = user_id);
