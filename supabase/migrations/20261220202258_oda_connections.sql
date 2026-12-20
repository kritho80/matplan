-- Send handlelisten til Oda (Oda MCP, https://oda.com/mcp).
-- Hver voksen kobler sin egen Oda-konto med OAuth. Tokenene krypteres på serveren
-- (AES-GCM med ODA_TOKEN_KEY) før de lagres, så klienten ser bare chiffertekst.
-- Raden slettes når brukeren kobler fra (Oda-vilkårene: slett innen 30 dager).
create table public.oda_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  tokens text not null,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.oda_connections enable row level security;
create policy "oda: egen tilkobling" on public.oda_connections
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Appens OAuth-klient hos Oda (én klient for hele appen, registrert dynamisk første gang).
-- Offentlig klient med PKCE, uten hemmelighet, så client_id kan leses av innloggede.
create table public.oda_oauth_client (
  id boolean primary key default true check (id),
  redirect_uri text not null,
  info jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.oda_oauth_client enable row level security;
create policy "oda-klient: les" on public.oda_oauth_client
  for select to authenticated using (true);
-- Første registrering kan gjøres av hvem som helst innlogget (bare én rad tillates);
-- senere endringer bare av app-admin.
create policy "oda-klient: første registrering" on public.oda_oauth_client
  for insert to authenticated with check (true);
create policy "oda-klient: app-admin endrer" on public.oda_oauth_client
  for update to authenticated using (public.is_app_admin()) with check (public.is_app_admin());
create policy "oda-klient: app-admin sletter" on public.oda_oauth_client
  for delete to authenticated using (public.is_app_admin());
