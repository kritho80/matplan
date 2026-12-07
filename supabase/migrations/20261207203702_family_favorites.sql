-- Familiens favorittvarer (ofte merkevarer), som raskt kan legges i handlelisten.
create table public.family_favorites (
  family_id uuid not null references public.families (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_by uuid references public.family_members (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (family_id, product_id)
);
create index family_favorites_product_idx on public.family_favorites (product_id);
create index family_favorites_created_by_idx on public.family_favorites (created_by);

alter table public.family_favorites enable row level security;
create policy "favorites: medlemmer" on public.family_favorites
  for all to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

alter publication supabase_realtime add table public.family_favorites;
