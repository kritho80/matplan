-- Ørret som generell vare (Thomas 2026-12-06)
insert into public.products (name, category, allergens, kind, source, created_by)
values ('Ørret', 'fisk', '{fisk}', 'generic', 'manual', null)
on conflict ((lower(name))) where kind = 'generic' do nothing;
