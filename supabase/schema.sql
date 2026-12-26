-- ЕлектроПанел v1 — канонична базова схема за чиста инсталация.
-- Изпълнява се еднократно в нов Supabase проект след активиране на Auth.
-- Включва само таблиците, които използва текущото приложение.

create table public.electricity_readings (
  id bigint not null,
  t1 numeric not null check (t1 >= 0),
  t2 numeric not null check (t2 >= 0),
  updated_at timestamptz not null default now(),
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  report_date date not null,
  constraint electricity_readings_pkey primary key (user_id, id),
  constraint electricity_readings_period_id_valid
    check (id between 0 and 12 or (id >= 202800 and mod(id, 100) between 0 and 12)),
  constraint electricity_readings_report_date_matches_period check (
    extract(year from report_date)::int =
      (case when id between 0 and 12 then 2027 else (id / 100)::int end)
      + case when (case when id between 0 and 12 then id else mod(id, 100) end) = 12 then 1 else 0 end
    and extract(month from report_date)::int =
      case when (case when id between 0 and 12 then id else mod(id, 100) end) = 12 then 1
           else (case when id between 0 and 12 then id else mod(id, 100) end) + 1 end
  )
);

create table public.electricity_tariffs (
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  t1_price numeric(12,6) not null check (t1_price >= 0),
  t2_price numeric(12,6) not null check (t2_price >= 0),
  updated_at timestamptz not null default now(),
  constraint electricity_tariffs_pkey primary key (user_id)
);

alter table public.electricity_readings enable row level security;
alter table public.electricity_tariffs enable row level security;

create policy "Only owner can read"
  on public.electricity_readings for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Only owner can insert"
  on public.electricity_readings for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "Only owner can update"
  on public.electricity_readings for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Only owner can delete"
  on public.electricity_readings for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "Users can manage their own electricity tariffs"
  on public.electricity_tariffs for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on table public.electricity_readings, public.electricity_tariffs
  from public, anon, authenticated;
grant select, insert, update, delete
  on table public.electricity_readings, public.electricity_tariffs
  to authenticated;
revoke create on schema public from public, anon, authenticated;

-- New public objects must not inherit client access by default.
alter default privileges for role postgres in schema public
  revoke all on tables from public, anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from public, anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated;
alter default privileges for role supabase_admin in schema public
  revoke all on tables from public, anon, authenticated;
alter default privileges for role supabase_admin in schema public
  revoke all on sequences from public, anon, authenticated;
alter default privileges for role supabase_admin in schema public
  revoke execute on functions from public, anon, authenticated;

-- Realtime is required by the app for cross-tab/device synchronization.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'electricity_readings'
    ) then
      alter publication supabase_realtime add table public.electricity_readings;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'electricity_tariffs'
    ) then
      alter publication supabase_realtime add table public.electricity_tariffs;
    end if;
  end if;
end
$$;
