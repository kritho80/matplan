-- «Handlet» per middag: varene er kjøpt, så middagen skal ikke (lenger) i handlelisten.
-- Ingrediensene på en handlet middag telles ikke i ukesynken, og varene den hadde i listen fjernes.
alter table public.meal_entries
  add column if not exists shopped_at timestamptz,
  add column if not exists shopped_by uuid references public.family_members (id) on delete set null;
