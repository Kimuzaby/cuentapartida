create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  restaurant_name text default 'Cuenta compartida',
  tip_percent integer default 10,
  currency text default '$',
  created_at timestamptz default now()
);

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms(id) on delete cascade,
  name text not null,
  price numeric(10, 2) not null,
  created_at timestamptz default now()
);

create table if not exists public.claims (
  id uuid primary key default gen_random_uuid(),
  item_id uuid references public.items(id) on delete cascade,
  participant_name text not null,
  created_at timestamptz default now(),
  constraint claims_item_participant_unique unique (item_id, participant_name)
);

alter table public.rooms enable row level security;
alter table public.items enable row level security;
alter table public.claims enable row level security;

grant select, insert, update, delete on table
  public.rooms,
  public.items,
  public.claims
to anon, authenticated;

drop policy if exists rooms_select_public on public.rooms;
create policy rooms_select_public on public.rooms
  for select to anon, authenticated using (true);
drop policy if exists rooms_insert_public on public.rooms;
create policy rooms_insert_public on public.rooms
  for insert to anon, authenticated with check (true);
drop policy if exists rooms_update_public on public.rooms;
create policy rooms_update_public on public.rooms
  for update to anon, authenticated using (true) with check (true);
drop policy if exists rooms_delete_public on public.rooms;
create policy rooms_delete_public on public.rooms
  for delete to anon, authenticated using (true);

drop policy if exists items_select_public on public.items;
create policy items_select_public on public.items
  for select to anon, authenticated using (true);
drop policy if exists items_insert_public on public.items;
create policy items_insert_public on public.items
  for insert to anon, authenticated with check (true);
drop policy if exists items_update_public on public.items;
create policy items_update_public on public.items
  for update to anon, authenticated using (true) with check (true);
drop policy if exists items_delete_public on public.items;
create policy items_delete_public on public.items
  for delete to anon, authenticated using (true);

drop policy if exists claims_select_public on public.claims;
create policy claims_select_public on public.claims
  for select to anon, authenticated using (true);
drop policy if exists claims_insert_public on public.claims;
create policy claims_insert_public on public.claims
  for insert to anon, authenticated with check (true);
drop policy if exists claims_update_public on public.claims;
create policy claims_update_public on public.claims
  for update to anon, authenticated using (true) with check (true);
drop policy if exists claims_delete_public on public.claims;
create policy claims_delete_public on public.claims
  for delete to anon, authenticated using (true);

-- Add each table only if it is not already in the Realtime publication.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'rooms'
  ) then
    execute 'alter publication supabase_realtime add table public.rooms';
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'items'
  ) then
    execute 'alter publication supabase_realtime add table public.items';
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'claims'
  ) then
    execute 'alter publication supabase_realtime add table public.claims';
  end if;
end
$$;
