-- Ingrediensene hører til middagen, ikke direkte til handlelisten.
-- En uke legges i handlelisten med en knapp; shopping_items.meal_ingredient_id viser hvilken ingrediens varen kom fra,
-- så appen kan se hva som mangler eller er endret (ute av synk).

create table public.meal_ingredients (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  meal_entry_id uuid not null references public.meal_entries (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  quantity text check (char_length(quantity) <= 60),
  product_id uuid references public.products (id) on delete set null,
  -- «Har» på middagen (f.eks. basisvarer): legges i handlelisten som «har allerede»
  pantry boolean not null default false,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index on public.meal_ingredients (meal_entry_id);
create index on public.meal_ingredients (family_id);
create index on public.meal_ingredients (product_id);

alter table public.meal_ingredients enable row level security;

create policy "meal_ingredients_select" on public.meal_ingredients
  for select using (public.is_family_member(family_id));
create policy "meal_ingredients_insert" on public.meal_ingredients
  for insert with check (
    public.is_family_member(family_id)
    and exists (select 1 from public.meal_entries m where m.id = meal_entry_id and m.family_id = meal_ingredients.family_id)
  );
create policy "meal_ingredients_update" on public.meal_ingredients
  for update using (public.is_family_member(family_id))
  with check (
    public.is_family_member(family_id)
    and exists (select 1 from public.meal_entries m where m.id = meal_entry_id and m.family_id = meal_ingredients.family_id)
  );
create policy "meal_ingredients_delete" on public.meal_ingredients
  for delete using (public.is_family_member(family_id));

alter table public.shopping_items
  add column if not exists meal_ingredient_id uuid references public.meal_ingredients (id) on delete set null;
create index if not exists shopping_items_meal_ingredient_id_idx on public.shopping_items (meal_ingredient_id);

-- Bestilt-flagg per uke (mandag). Settes med knapp nå, og av Oda-integrasjonen senere.
create table public.week_status (
  family_id uuid not null references public.families (id) on delete cascade,
  week_start date not null,
  ordered_at timestamptz,
  ordered_by uuid references public.family_members (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (family_id, week_start)
);
alter table public.week_status enable row level security;
create policy "week_status_select" on public.week_status for select using (public.is_family_member(family_id));
create policy "week_status_insert" on public.week_status for insert with check (public.is_family_member(family_id));
create policy "week_status_update" on public.week_status for update using (public.is_family_member(family_id))
  with check (public.is_family_member(family_id));
create policy "week_status_delete" on public.week_status for delete using (public.is_family_member(family_id));

grant select, insert, update, delete on public.meal_ingredients to authenticated;
grant select, insert, update, delete on public.week_status to authenticated;

alter publication supabase_realtime add table public.meal_ingredients;
alter publication supabase_realtime add table public.week_status;

-- Flytt varene som ligger på middagene i dag over til middagen, og knytt handlelistevarene til dem
with src as materialized (
  select s.id as item_id, gen_random_uuid() as ing_id, s.family_id, s.meal_entry_id, s.name, s.quantity, s.product_id,
         s.status = 'have' as pantry,
         row_number() over (partition by s.meal_entry_id order by s.created_at) - 1 as position
  from public.shopping_items s
  where s.meal_entry_id is not null
),
ins as (
  insert into public.meal_ingredients (id, family_id, meal_entry_id, name, quantity, product_id, pantry, position)
  select ing_id, family_id, meal_entry_id, name, left(quantity, 60), product_id, pantry, position from src
  returning id
)
update public.shopping_items s
set meal_ingredient_id = src.ing_id
from src
where s.id = src.item_id and exists (select 1 from ins where ins.id = src.ing_id);
