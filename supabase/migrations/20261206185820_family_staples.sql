-- Basisvarer per husstand (salt, pepper, olje …). Ingredienser som er basisvarer merkes «Har» automatisk.
-- Global standardliste: products.staple_default på generelle varer (bare app-admin kan endre).
-- Første gang familien åpner listen, kopieres standardlisten inn (ensure_family_staples).

alter table public.products add column staple_default boolean not null default false;

update public.products set staple_default = true
where kind = 'generic' and name in (
  'Salt', 'Pepper', 'Olivenolje', 'Rapsolje', 'Smør', 'Sukker', 'Melis', 'Brunt sukker', 'Hvetemel', 'Potetmel',
  'Eddik', 'Soyasaus', 'Ketchup', 'Sennep', 'Majones', 'Buljongterninger', 'Paprikapulver', 'Karri', 'Kanel', 'Oregano',
  'Timian', 'Spisskummen', 'Chiliflak', 'Hvitløkspulver', 'Muskat', 'Laurbærblad', 'Bakepulver', 'Natron', 'Tørrgjær',
  'Vaniljesukker', 'Kakao', 'Sirup', 'Honning'
);

create table public.family_staples (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  product_id uuid references public.products (id) on delete set null,
  created_by uuid references public.family_members (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index family_staples_name_key on public.family_staples (family_id, lower(name));

alter table public.family_staples enable row level security;
create policy "staples: medlemmer" on public.family_staples
  for all to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

alter publication supabase_realtime add table public.family_staples;

-- Fyller familiens liste fra standardlisten én gang (flagget i families.settings).
create or replace function public.ensure_family_staples(fid uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_family_member(fid) then
    raise exception 'Ikke medlem av familien';
  end if;
  if coalesce((select (settings ->> 'staples_initialized')::boolean from public.families where id = fid), false) then
    return;
  end if;
  insert into public.family_staples (family_id, name, product_id)
  select fid, p.name, p.id from public.products p where p.staple_default
  on conflict (family_id, lower(name)) do nothing;
  update public.families set settings = settings || '{"staples_initialized": true}'::jsonb where id = fid;
end
$$;
revoke execute on function public.ensure_family_staples(uuid) from public, anon;
grant execute on function public.ensure_family_staples(uuid) to authenticated;
