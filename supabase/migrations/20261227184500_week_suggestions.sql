-- Middagsforslag for en hel uke (fra familiens egen AI via MCP). I motsetning til meal_suggestions hører de
-- ikke til en dag: familien velger dag for hvert forslag på /meny/[uke]/planlegg. Vi lagrer bare tittel, lenke,
-- kilde og begrunnelse, ikke noe fra selve oppskriften.

create table public.week_suggestions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  -- Mandagen i uken
  week_start date not null check (extract(isodow from week_start) = 1),
  title text not null check (char_length(title) between 1 and 200),
  recipe_url text check (char_length(recipe_url) <= 2000),
  source text check (char_length(source) <= 100),
  reason text check (char_length(reason) <= 500),
  dish_id uuid references public.dishes (id) on delete set null,
  -- Dagen forslaget passer best (f.eks. en rask rett på treningsdagen). Bare et tips i appen.
  suggested_date date check (suggested_date between week_start and week_start + 6),
  position int not null default 0,
  created_by uuid references public.family_members (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.week_suggestions (family_id, week_start);
create index on public.week_suggestions (dish_id);
create index on public.week_suggestions (created_by);

alter table public.week_suggestions enable row level security;
create policy "week_suggestions: medlemmer" on public.week_suggestions
  for all to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

grant select, insert, delete on public.week_suggestions to authenticated;

alter publication supabase_realtime add table public.week_suggestions;
