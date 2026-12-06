-- Felles produktregister for alle familier, brukt av ingredienser og handleliste.

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  brand text,
  vendor text,
  -- Pakningsstørrelse, f.eks. 200 g eller 1,75 l
  amount numeric check (amount > 0),
  unit text check (unit in ('g', 'kg', 'ml', 'cl', 'dl', 'l', 'stk')),
  category text,
  image_url text,
  ean text,
  allergens text[] not null default '{}',
  may_contain text[] not null default '{}',
  ingredients text,
  description text,
  source text not null default 'manual' check (source in ('manual', 'kassalapp', 'openfoodfacts')),
  external_id text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index products_ean_key on public.products (ean) where ean is not null;
create index products_name_idx on public.products (lower(name));

create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

alter table public.products enable row level security;

create policy "products: alle innloggede leser" on public.products
  for select to authenticated using (true);
create policy "products: alle innloggede legger til" on public.products
  for insert to authenticated with check (created_by = auth.uid());
create policy "products: den som la til eller app-admin endrer" on public.products
  for update to authenticated
  using (created_by = auth.uid() or public.is_app_admin())
  with check (created_by = auth.uid() or public.is_app_admin());
create policy "products: app-admin sletter" on public.products
  for delete to authenticated using (public.is_app_admin());

alter table public.dish_ingredients add column product_id uuid references public.products (id) on delete set null;
alter table public.shopping_items add column product_id uuid references public.products (id) on delete set null;
create index on public.dish_ingredients (product_id);
