-- Middagsforslag fra familiens egen AI (via MCP) for en dag. Brukeren velger ett i appen;
-- det valgte blir middagen og resten slettes. Vi lagrer bare lenke og metadata (tittel, bilde, tid), ikke oppskriften.

create table public.meal_suggestions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  date date not null,
  title text not null check (char_length(title) between 1 and 200),
  recipe_url text check (char_length(recipe_url) <= 2000),
  source text check (char_length(source) <= 100),
  image_url text check (char_length(image_url) <= 2000),
  minutes int check (minutes between 1 and 1440),
  servings int check (servings between 1 and 50),
  reason text check (char_length(reason) <= 500),
  -- [{ "name": "Kjøttdeig", "quantity": "400 g" }]
  ingredients jsonb not null default '[]'::jsonb check (jsonb_typeof(ingredients) = 'array'),
  dish_id uuid references public.dishes (id) on delete set null,
  position int not null default 0,
  created_by uuid references public.family_members (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.meal_suggestions (family_id, date);
create index on public.meal_suggestions (dish_id);
create index on public.meal_suggestions (created_by);

alter table public.meal_suggestions enable row level security;
create policy "meal_suggestions_select" on public.meal_suggestions for select using (public.is_family_member(family_id));
create policy "meal_suggestions_insert" on public.meal_suggestions for insert with check (public.is_family_member(family_id));
create policy "meal_suggestions_delete" on public.meal_suggestions for delete using (public.is_family_member(family_id));

grant select, insert, delete on public.meal_suggestions to authenticated;

alter publication supabase_realtime add table public.meal_suggestions;
