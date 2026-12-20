-- Kommentar per dag i ukeplanen, f.eks. «Borte – ingen middag» eller «Hockeytrening – rask rett».
-- no_dinner = dagen trenger ikke middag (telles ikke som ledig, AI planlegger ikke den).
create table public.day_notes (
  family_id uuid not null references public.families (id) on delete cascade,
  date date not null,
  note text not null default '' check (char_length(note) <= 300),
  no_dinner boolean not null default false,
  updated_by uuid references public.family_members (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (family_id, date)
);
create index day_notes_updated_by_idx on public.day_notes (updated_by);

alter table public.day_notes enable row level security;
create policy "day_notes: medlemmer" on public.day_notes
  for all to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

grant select, insert, update, delete on public.day_notes to authenticated;

alter publication supabase_realtime add table public.day_notes;
