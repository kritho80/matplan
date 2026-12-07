-- Stjerner (1–5) fra hvert familiemedlem på en rett. Retten er enten en rett i rettebanken (dish_id)
-- eller en oppskriftslenke (recipe_url) for middager som ikke ligger i banken.

create table public.dish_ratings (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  member_id uuid not null references public.family_members (id) on delete cascade,
  dish_id uuid references public.dishes (id) on delete cascade,
  recipe_url text check (char_length(recipe_url) <= 2000),
  rating int not null check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (dish_id is not null or recipe_url is not null)
);
create unique index dish_ratings_member_dish on public.dish_ratings (member_id, dish_id) where dish_id is not null;
create unique index dish_ratings_member_url on public.dish_ratings (member_id, recipe_url) where dish_id is null;
create index on public.dish_ratings (family_id);
create index on public.dish_ratings (dish_id);

alter table public.dish_ratings enable row level security;
create policy "dish_ratings_select" on public.dish_ratings for select using (public.is_family_member(family_id));
create policy "dish_ratings_insert" on public.dish_ratings for insert with check (
  public.is_family_member(family_id)
  and exists (select 1 from public.family_members m where m.id = member_id and m.family_id = dish_ratings.family_id)
);
create policy "dish_ratings_update" on public.dish_ratings for update using (public.is_family_member(family_id))
  with check (
    public.is_family_member(family_id)
    and exists (select 1 from public.family_members m where m.id = member_id and m.family_id = dish_ratings.family_id)
  );
create policy "dish_ratings_delete" on public.dish_ratings for delete using (public.is_family_member(family_id));

grant select, insert, update, delete on public.dish_ratings to authenticated;

alter publication supabase_realtime add table public.dish_ratings;
