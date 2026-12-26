-- Butikkategorien i handlelisten hentes fra vareregisteret (Thomas 2026-12-26), ukjente varer blir «Annet».
-- Legger til generelle varer som familiens retter bruker, men som manglet i registeret.
insert into public.products (name, category, allergens, kind, source, created_by)
select name, category, allergens::text[], 'generic', 'manual', null
from (values
  ('Jalapeño', 'frukt', '{}'),
  ('Sopp', 'frukt', '{}'),
  ('Spinat', 'frukt', '{}'),
  ('Brekkbønner', 'frukt', '{}'),
  ('Pinnekjøtt', 'kjott', '{}'),
  ('Vossakorv', 'kjott', '{}'),
  ('Varmrøkt laks', 'fisk', '{fisk}'),
  ('Gulost', 'ost', '{melk}'),
  ('Pasta', 'torr', '{gluten}'),
  ('Hurtigris', 'torr', '{}')
) as v(name, category, allergens)
on conflict ((lower(name))) where kind = 'generic' do nothing;

-- Tacopakke som var registrert som «Annet»
update public.products set category = 'middag'
where name = 'Santa Maria Taco Tubs Dinner Kit 298g' and category = 'annet';

-- Varer som allerede ligger feil under «Annet»: bruk kategorien fra produktet de er koblet til,
-- ellers fra den generelle varen med samme navn.
update public.shopping_items s set category = p.category
from public.products p
where s.category = 'annet' and p.id = s.product_id
  and p.category in ('frukt','brod','kjott','fisk','palegg','meieri','ost','middag','torr','krydder','bake','frys','snacks','drikke','baby','hus');

update public.shopping_items s set category = p.category
from public.products p
where s.category = 'annet' and s.product_id is null
  and p.kind = 'generic' and lower(p.name) = lower(s.name)
  and p.category <> 'annet';
