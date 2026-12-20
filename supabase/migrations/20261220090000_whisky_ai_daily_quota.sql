-- WhiskyLog atomic daily AI request quota (UTC day, default application limit 30).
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
    set used_count = daily.used_count + 1,
        updated_at = now()
    where daily.used_count < p_limit
  returning daily.used_count into v_used;

  if v_used is not null then
    return query select true, v_used;
    return;
  end if;

  select daily.used_count into v_used
  from public.whisky_ai_daily_usage as daily
  where daily.user_id = v_user_id and daily.usage_date = v_today;

  return query select false, coalesce(v_used, p_limit);
end;
$$;

revoke all on function public.reserve_whisky_ai_daily_attempt(integer) from public, anon;
grant execute on function public.reserve_whisky_ai_daily_attempt(integer) to authenticated;

-- Ensure authenticated users can read and append only their own token-usage rows.
alter table public.whisky_ai_usage_logs enable row level security;
revoke all on public.whisky_ai_usage_logs from anon;
grant select, insert on public.whisky_ai_usage_logs to authenticated;
drop policy if exists "whisky_ai_usage_select_own" on public.whisky_ai_usage_logs;
create policy "whisky_ai_usage_select_own"
  on public.whisky_ai_usage_logs for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "whisky_ai_usage_insert_own" on public.whisky_ai_usage_logs;
create policy "whisky_ai_usage_insert_own"
  on public.whisky_ai_usage_logs for insert to authenticated
  with check ((select auth.uid()) = user_id);
create index if not exists idx_whisky_ai_usage_logs_user_created
  on public.whisky_ai_usage_logs (user_id, created_at desc);

