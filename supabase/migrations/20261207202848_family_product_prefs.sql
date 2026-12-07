-- Merkevarer kobles til en generell vare (f.eks. «Tine Ekstra lett 1,75 l» → «Lettmelk»),
-- og hver familie kan velge sin faste merkevare per generell vare. Retter bruker fortsatt generelle
-- varer; handlelisten bytter til familiens valg.

alter table public.products
  add column generic_id uuid references public.products (id) on delete set null;
create index products_generic_id_idx on public.products (generic_id) where generic_id is not null;

create table public.family_product_prefs (
  family_id uuid not null references public.families (id) on delete cascade,
  generic_id uuid not null references public.products (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  updated_by uuid references public.family_members (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (family_id, generic_id)
);
create index family_product_prefs_product_idx on public.family_product_prefs (product_id);
create index family_product_prefs_generic_idx on public.family_product_prefs (generic_id);

alter table public.family_product_prefs enable row level security;
create policy "product_prefs: medlemmer" on public.family_product_prefs
  for all to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

alter publication supabase_realtime add table public.family_product_prefs;
