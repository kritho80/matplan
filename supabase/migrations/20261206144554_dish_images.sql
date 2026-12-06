-- Bilde av retten: lagres i Storage-bucketen dish-images under <family_id>/<fil>.

alter table public.dishes add column image_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dish-images', 'dish-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Første mappe i stien er familien som eier bildet.
create or replace function public.storage_family_id(object_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when (storage.foldername(object_name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then ((storage.foldername(object_name))[1])::uuid
  end
$$;
revoke execute on function public.storage_family_id(text) from public, anon;
grant execute on function public.storage_family_id(text) to authenticated;

create policy "dish-images: familien laster opp" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'dish-images' and public.is_family_member(public.storage_family_id(name)));
create policy "dish-images: familien endrer" on storage.objects
  for update to authenticated
  using (bucket_id = 'dish-images' and public.is_family_member(public.storage_family_id(name)));
create policy "dish-images: familien eller app-admin sletter" on storage.objects
  for delete to authenticated
  using (bucket_id = 'dish-images' and (public.is_family_member(public.storage_family_id(name)) or public.is_app_admin()));
