-- Rettebank: familiens oppskrifter og ferdigretter med ingredienser.

create table public.dishes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  -- recipe = oppskrift, ready_meal = ferdigrett (pakke + tilbehør)
  kind text not null default 'recipe' check (kind in ('recipe', 'ready_meal')),
  url text,
  servings int check (servings between 1 and 50),
  notes text,
  tags text[] not null default '{}',
  times_used int not null default 0,
  last_used_on date,
  created_by uuid references public.family_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.dishes (family_id, name);

create table public.dish_ingredients (
  id uuid primary key default gen_random_uuid(),
  dish_id uuid not null references public.dishes (id) on delete cascade,
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  quantity text,
  -- Basisvare familien vanligvis har (havner som «Har» på handlelisten)
  pantry boolean not null default false,
  oda_product_id bigint,
  position int not null default 0
);
create index on public.dish_ingredients (dish_id, position);

alter table public.meal_entries add column dish_id uuid references public.dishes (id) on delete set null;

create trigger dishes_touch before update on public.dishes
  for each row execute function public.touch_updated_at();

-- Teller hvor ofte en rett brukes, så de mest brukte kan vises øverst
create or replace function public.track_dish_usage()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.dish_id is not null and (tg_op = 'INSERT' or new.dish_id is distinct from old.dish_id) then
    update public.dishes
       set times_used = times_used + 1,
           last_used_on = greatest(coalesce(last_used_on, new.date), new.date)
     where id = new.dish_id;
  end if;
  return new;
end;
$$;
create trigger meal_entries_dish_usage after insert or update of dish_id on public.meal_entries
  for each row execute function public.track_dish_usage();
revoke execute on function public.track_dish_usage() from public, anon, authenticated;

alter table public.dishes enable row level security;
alter table public.dish_ingredients enable row level security;

create policy "dishes: medlemmer" on public.dishes
  for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
create policy "dish_ingredients: medlemmer" on public.dish_ingredients
  for all using (public.is_family_member(family_id)) with check (
    public.is_family_member(family_id)
    and exists (select 1 from public.dishes d where d.id = dish_id and d.family_id = dish_ingredients.family_id)
  );
