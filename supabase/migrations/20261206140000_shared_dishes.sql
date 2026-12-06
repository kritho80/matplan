-- Fellesbank: retter kan deles med alle familier (visibility = 'global').
-- Bare familien som eier retten kan endre den; app-administratorer kan moderere delte retter.

alter table public.dishes
  add column visibility text not null default 'private' check (visibility in ('private', 'global')),
  add column shared_at timestamptz,
  -- Kopi av en delt rett peker tilbake på originalen
  add column copied_from uuid references public.dishes (id) on delete set null;
create index on public.dishes (visibility) where visibility = 'global';

create table public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
-- Ingen policyer: tabellen administreres i Supabase-dashboardet / via SQL.

create or replace function public.is_app_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid());
$$;
revoke execute on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

create or replace function public.set_shared_at()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.visibility = 'global' and (tg_op = 'INSERT' or old.visibility is distinct from 'global') then
    new.shared_at = now();
  elsif new.visibility = 'private' then
    new.shared_at = null;
  end if;
  return new;
end;
$$;
revoke execute on function public.set_shared_at() from public, anon, authenticated;
create trigger dishes_shared_at before insert or update of visibility on public.dishes
  for each row execute function public.set_shared_at();

-- Erstatter «for all»-policyene med egne per operasjon
drop policy "dishes: medlemmer" on public.dishes;
drop policy "dish_ingredients: medlemmer" on public.dish_ingredients;

create policy "dishes: les egne og delte" on public.dishes
  for select to authenticated using (visibility = 'global' or public.is_family_member(family_id));
create policy "dishes: familien legger til" on public.dishes
  for insert to authenticated with check (public.is_family_member(family_id));
create policy "dishes: familien eller app-admin endrer" on public.dishes
  for update to authenticated
  using (public.is_family_member(family_id) or (visibility = 'global' and public.is_app_admin()))
  with check (public.is_family_member(family_id) or public.is_app_admin());
create policy "dishes: familien eller app-admin sletter" on public.dishes
  for delete to authenticated
  using (public.is_family_member(family_id) or (visibility = 'global' and public.is_app_admin()));

create policy "ingredients: les egne og delte" on public.dish_ingredients
  for select to authenticated using (
    public.is_family_member(family_id)
    or exists (select 1 from public.dishes d where d.id = dish_id and d.visibility = 'global')
  );
create policy "ingredients: familien eller app-admin skriver" on public.dish_ingredients
  for all to authenticated
  using (
    public.is_family_member(family_id)
    or (public.is_app_admin() and exists (select 1 from public.dishes d where d.id = dish_id and d.visibility = 'global'))
  )
  with check (
    exists (
      select 1 from public.dishes d
      where d.id = dish_id and d.family_id = dish_ingredients.family_id
        and (public.is_family_member(d.family_id) or (d.visibility = 'global' and public.is_app_admin()))
    )
  );
