-- Tidsbruk på retter (minutter), hentet fra oppskriftslenken eller skrevet inn selv
alter table public.dishes
  add column if not exists minutes int check (minutes between 1 and 1440);
