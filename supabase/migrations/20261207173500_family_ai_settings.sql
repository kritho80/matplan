-- Husstandens egen API-nøkkel for AI-forslag. Nøkkelen er kryptert på serveren (AES-256-GCM med AI_KEY_SECRET),
-- så det som ligger her er verdiløst uten serverhemmeligheten. Bare voksne-admin kan endre den.
create table public.family_ai_settings (
  family_id uuid primary key references public.families (id) on delete cascade,
  provider text not null default 'anthropic' check (provider in ('anthropic')),
  key_ciphertext text not null,
  -- De siste tegnene i nøkkelen, så man ser hvilken som er lagret
  key_hint text check (char_length(key_hint) <= 8),
  updated_by uuid references public.family_members (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.family_ai_settings enable row level security;
create policy "family_ai_settings_select" on public.family_ai_settings for select using (public.is_family_member(family_id));
create policy "family_ai_settings_insert" on public.family_ai_settings for insert with check (public.is_family_admin(family_id));
create policy "family_ai_settings_update" on public.family_ai_settings for update using (public.is_family_admin(family_id))
  with check (public.is_family_admin(family_id));
create policy "family_ai_settings_delete" on public.family_ai_settings for delete using (public.is_family_admin(family_id));
grant select, insert, update, delete on public.family_ai_settings to authenticated;
