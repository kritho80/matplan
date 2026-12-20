-- Forslagsbanken: retter og oppskriftslenker familien vil huske («Husk denne» / favoritt),
-- så de raskt kan velges som hurtigvalg senere. Kan peke på egne retter og retter i fellesbanken.
-- En lenke som ikke er i rettebanken fra før lagres som rett med link_only = true (bare navn, lenke og kategori).
create table public.family_dish_favorites (
  family_id uuid not null references public.families (id) on delete cascade,
  dish_id uuid not null references public.dishes (id) on delete cascade,
  created_by uuid references public.family_members (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (family_id, dish_id)
);
create index family_dish_favorites_dish_idx on public.family_dish_favorites (dish_id);
create index family_dish_favorites_created_by_idx on public.family_dish_favorites (created_by);

alter table public.family_dish_favorites enable row level security;
create policy "dish favorites: medlemmer" on public.family_dish_favorites
  for all to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

grant select, insert, delete on public.family_dish_favorites to authenticated;

-- Retter som allerede er lagret som «favoritt fra lenke» havner i forslagsbanken
insert into public.family_dish_favorites (family_id, dish_id, created_by)
select family_id, id, created_by from public.dishes where link_only
on conflict do nothing;

alter publication supabase_realtime add table public.family_dish_favorites;
