-- Hovedkategori for retter (ikon i menyen og rettebanken). Tom = gjettes ut fra navnet i appen.
alter table public.dishes
  add column if not exists category text
  check (category in ('kjott', 'kylling', 'fisk', 'vegetar', 'pasta', 'pizza', 'taco', 'asiatisk', 'suppe', 'burger', 'annet'));
