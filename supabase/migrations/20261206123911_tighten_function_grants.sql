-- Strammer inn hvem som kan kalle funksjonene (fra Supabase security advisor).

alter function public.touch_updated_at() set search_path = public;

-- Ingen funksjoner skal kunne kalles uten innlogging
revoke execute on all functions in schema public from public, anon;

-- Triggerfunksjoner skal ikke kunne kalles via API-et
revoke execute on function public.guard_member_role() from authenticated;
revoke execute on function public.touch_updated_at() from authenticated;

-- Hjelpefunksjonene brukes i RLS-policyene og må derfor kunne kjøres av innloggede brukere
grant execute on function public.is_family_member(uuid) to authenticated;
grant execute on function public.family_role(uuid) to authenticated;
grant execute on function public.is_family_admin(uuid) to authenticated;
grant execute on function public.is_family_adult(uuid) to authenticated;
grant execute on function public.create_family(text, text) to authenticated;
grant execute on function public.get_invite(text) to authenticated;
grant execute on function public.accept_invite(text, text, uuid) to authenticated;
grant execute on function public.invite_unclaimed_members(text) to authenticated;

-- Nye funksjoner skal ikke automatisk være åpne for anon
alter default privileges in schema public revoke execute on functions from public, anon;
