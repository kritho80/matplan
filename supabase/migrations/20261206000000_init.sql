-- Matplan: første versjon av databasen
-- Familie, medlemmer med preferanser, invitasjoner, meny (måltider per dato) og felles handleliste.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tabeller
-- ---------------------------------------------------------------------------

create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  default_servings int not null default 4 check (default_servings between 1 and 20),
  -- Plass til senere innstillinger (middager per uke, budsjett, maks tid på hverdager osv.)
  settings jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  -- null = profil uten egen innlogging (f.eks. barn)
  user_id uuid references auth.users (id) on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 60),
  role text not null default 'adult' check (role in ('admin', 'adult', 'child')),
  color text not null default '#16a34a',
  avatar text,
  allergies text[] not null default '{}',
  likes text[] not null default '{}',
  dislikes text[] not null default '{}',
  diet text,
  notes text,
  created_at timestamptz not null default now(),
  unique (family_id, user_id)
);
create index on public.family_members (user_id);

create table public.family_invites (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  token text not null unique default encode(gen_random_bytes(18), 'hex'),
  role text not null default 'adult' check (role in ('adult', 'child')),
  created_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null default now() + interval '14 days',
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.family_invites (family_id);

-- Ett måltid på en dato. v1 bruker bare 'dinner', men frokost/lunsj/kveldsmat er klart.
create table public.meal_entries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  date date not null,
  meal_type text not null default 'dinner' check (meal_type in ('breakfast', 'lunch', 'dinner', 'supper')),
  title text not null check (char_length(title) between 1 and 200),
  recipe_url text,
  notes text,
  servings int check (servings between 1 and 50),
  -- 'manual' i v1, 'ai' når agenten lager forslag
  source text not null default 'manual' check (source in ('manual', 'ai', 'oda', 'web')),
  external_recipe_id text,
  created_by uuid references public.family_members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.meal_entries (family_id, date);

create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  quantity text,
  category text,
  meal_entry_id uuid references public.meal_entries (id) on delete set null,
  -- needed = må kjøpes, have = har allerede, bought = handlet
  status text not null default 'needed' check (status in ('needed', 'have', 'bought')),
  -- Klar for Oda-integrasjon senere
  oda_product_id bigint,
  added_by uuid references public.family_members (id) on delete set null,
  checked_by uuid references public.family_members (id) on delete set null,
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.shopping_items (family_id, status);
create index on public.shopping_items (meal_entry_id);

-- ---------------------------------------------------------------------------
-- Hjelpefunksjoner for tilgang
-- ---------------------------------------------------------------------------

create or replace function public.is_family_member(fid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.family_members
    where family_id = fid and user_id = auth.uid()
  );
$$;

create or replace function public.family_role(fid uuid)
returns text language sql stable security definer set search_path = public as $$
  select role from public.family_members
  where family_id = fid and user_id = auth.uid()
  limit 1;
$$;

create or replace function public.is_family_admin(fid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.family_role(fid) = 'admin', false);
$$;

create or replace function public.is_family_adult(fid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.family_role(fid) in ('admin', 'adult'), false);
$$;

-- ---------------------------------------------------------------------------
-- RPC: opprette familie, se og godta invitasjon
-- ---------------------------------------------------------------------------

create or replace function public.create_family(family_name text, member_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  fid uuid;
begin
  if auth.uid() is null then
    raise exception 'Ikke innlogget';
  end if;
  insert into public.families (name, created_by) values (trim(family_name), auth.uid())
  returning id into fid;
  insert into public.family_members (family_id, user_id, display_name, role)
  values (fid, auth.uid(), trim(member_name), 'admin');
  return fid;
end;
$$;

create or replace function public.get_invite(invite_token text)
returns table (family_id uuid, family_name text, role text, valid boolean, already_member boolean)
language sql stable security definer set search_path = public as $$
  select f.id, f.name, i.role,
         (not i.revoked and i.expires_at > now()) as valid,
         public.is_family_member(f.id) as already_member
  from public.family_invites i
  join public.families f on f.id = i.family_id
  where i.token = invite_token;
$$;

-- Godtar invitasjonen. Hvis claim_member_id er satt (en profil uten innlogging,
-- f.eks. et barn som har fått egen konto), kobles brukeren til den profilen.
create or replace function public.accept_invite(invite_token text, member_name text, claim_member_id uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  inv public.family_invites;
begin
  if auth.uid() is null then
    raise exception 'Ikke innlogget';
  end if;
  select * into inv from public.family_invites where token = invite_token;
  if inv.id is null or inv.revoked or inv.expires_at < now() then
    raise exception 'Invitasjonen er ugyldig eller utløpt';
  end if;
  if public.is_family_member(inv.family_id) then
    return inv.family_id;
  end if;
  if claim_member_id is not null then
    update public.family_members
       set user_id = auth.uid()
     where id = claim_member_id and family_id = inv.family_id and user_id is null;
    if found then
      return inv.family_id;
    end if;
  end if;
  insert into public.family_members (family_id, user_id, display_name, role)
  values (inv.family_id, auth.uid(), trim(member_name), inv.role);
  return inv.family_id;
end;
$$;

-- Profiler uten innlogging i familien bak en invitasjon, så den nye kan velge "dette er meg".
create or replace function public.invite_unclaimed_members(invite_token text)
returns table (id uuid, display_name text, role text)
language sql stable security definer set search_path = public as $$
  select m.id, m.display_name, m.role
  from public.family_invites i
  join public.family_members m on m.family_id = i.family_id
  where i.token = invite_token and not i.revoked and i.expires_at > now()
    and m.user_id is null;
$$;

-- Bare admin kan endre roller, og familien må alltid ha minst én admin.
create or replace function public.guard_member_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role then
    if not public.is_family_admin(old.family_id) then
      raise exception 'Bare administrator kan endre roller';
    end if;
    if old.role = 'admin' and not exists (
      select 1 from public.family_members
      where family_id = old.family_id and role = 'admin' and id <> old.id
    ) then
      raise exception 'Familien må ha minst én administrator';
    end if;
  end if;
  if new.user_id is distinct from old.user_id and auth.uid() is not null
     and not public.is_family_admin(old.family_id) then
    raise exception 'Kan ikke endre kobling til bruker';
  end if;
  return new;
end;
$$;
create trigger family_members_guard before update on public.family_members
  for each row execute function public.guard_member_role();

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
create trigger meal_entries_touch before update on public.meal_entries
  for each row execute function public.touch_updated_at();
create trigger shopping_items_touch before update on public.shopping_items
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.family_invites enable row level security;
alter table public.meal_entries enable row level security;
alter table public.shopping_items enable row level security;

create policy "families: medlemmer leser" on public.families
  for select using (public.is_family_member(id));
create policy "families: admin endrer" on public.families
  for update using (public.is_family_admin(id)) with check (public.is_family_admin(id));
create policy "families: admin sletter" on public.families
  for delete using (public.is_family_admin(id));

create policy "members: medlemmer leser" on public.family_members
  for select using (public.is_family_member(family_id));
-- Voksne kan legge til profiler uten innlogging (barn o.l.)
create policy "members: voksne legger til profiler" on public.family_members
  for insert with check (public.is_family_adult(family_id) and user_id is null and role <> 'admin');
-- Voksne kan endre alle, alle kan endre seg selv (roller vaktes av trigger)
create policy "members: endre" on public.family_members
  for update using (public.is_family_adult(family_id) or user_id = auth.uid())
  with check (public.is_family_member(family_id));
create policy "members: admin fjerner" on public.family_members
  for delete using (public.is_family_admin(family_id) and user_id is distinct from auth.uid());

create policy "invites: admin" on public.family_invites
  for all using (public.is_family_admin(family_id)) with check (public.is_family_admin(family_id));

create policy "meals: medlemmer" on public.meal_entries
  for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

create policy "items: medlemmer" on public.shopping_items
  for all using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

grant execute on function public.create_family(text, text) to authenticated;
grant execute on function public.get_invite(text) to authenticated;
grant execute on function public.accept_invite(text, text, uuid) to authenticated;
grant execute on function public.invite_unclaimed_members(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Sanntid
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.shopping_items;
alter publication supabase_realtime add table public.meal_entries;
alter publication supabase_realtime add table public.family_members;
