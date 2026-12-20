-- Familiens faste lister (f.eks. «Standardvarer», «Hytta»), som varer kan legges fra i handlelisten.
create table public.family_lists (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  emoji text,
  created_by uuid references public.family_members (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, family_id)
);
create index family_lists_family_idx on public.family_lists (family_id);
create index family_lists_created_by_idx on public.family_lists (created_by);

-- Varene på en liste. product_id er valgfri: en linje kan være ren tekst.
create table public.family_list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null,
  family_id uuid not null,
  product_id uuid references public.products (id) on delete set null,
  name text not null check (length(btrim(name)) > 0),
  quantity text,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  foreign key (list_id, family_id) references public.family_lists (id, family_id) on delete cascade
);
create index family_list_items_list_idx on public.family_list_items (list_id, family_id);
create index family_list_items_family_idx on public.family_list_items (family_id);
create index family_list_items_product_idx on public.family_list_items (product_id);

alter table public.family_lists enable row level security;
create policy "family_lists: medlemmer" on public.family_lists
  for all to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

alter table public.family_list_items enable row level security;
create policy "family_list_items: medlemmer" on public.family_list_items
  for all to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

alter publication supabase_realtime add table public.family_lists;
alter publication supabase_realtime add table public.family_list_items;
