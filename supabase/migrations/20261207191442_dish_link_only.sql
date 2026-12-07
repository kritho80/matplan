-- Favoritter fra lenke: retten i banken er bare tittel, lenke og kategori (og stjerner).
-- Ingrediensene lagres ikke, de hentes fra oppskriftssiden hver gang retten brukes på en dag.
alter table public.dishes
  add column if not exists link_only boolean not null default false;
