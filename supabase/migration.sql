create table if not exists public.tracker_data (
  user_id uuid primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.tracker_data enable row level security;
revoke all on public.tracker_data from anon;
grant select, insert, update on public.tracker_data to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'tracker_data'
    )
  then
    alter publication supabase_realtime add table public.tracker_data;
  end if;
end
$$;

create policy "Users can read their own tracker data"
  on public.tracker_data for select
  using (auth.uid() = user_id);

create policy "Users can insert their own tracker data"
  on public.tracker_data for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own tracker data"
  on public.tracker_data for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
