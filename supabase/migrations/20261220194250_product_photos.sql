-- Bilder til generelle varer fra Unsplash/Pexels.
-- Bildet vises direkte fra kilden (image_url, hotlinking som lisensen krever), og vi lagrer
-- fotografen og lenken til bildet så de kan krediteres.
alter table public.products
  add column image_source text check (image_source in ('unsplash', 'pexels')),
  add column image_credit text,
  add column image_credit_url text;
