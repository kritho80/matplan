-- Vanlige pakningsstørrelser på flere generelle varer, så handlelisten kan regne antall pakker
-- og «Til overs» kan vise hva som ikke blir brukt opp. Fyller bare tomme felt.
-- Kan endres av app-admin i produktskjemaet.
update public.products p
set amount = v.amount, unit = v.unit
from (values
  ('Champignon', 250, 'g'), ('Sopp', 250, 'g'), ('Spinat', 200, 'g'), ('Ruccola', 65, 'g'), ('Salatmiks', 150, 'g'),
  ('Sukkererter', 150, 'g'), ('Brekkbønner', 200, 'g'), ('Mandelpoteter', 1, 'kg'),
  ('Jordbær', 400, 'g'), ('Bringebær', 125, 'g'), ('Blåbær', 125, 'g'), ('Druer', 500, 'g'),
  ('Hyse', 400, 'g'), ('Indrefilet av svin', 500, 'g'), ('Kalkunfilet', 400, 'g'),
  ('Halloumi', 200, 'g'), ('Ricotta', 250, 'g'), ('Cottage cheese', 200, 'g'), ('Gulost', 500, 'g'), ('Norvegia', 500, 'g'),
  ('Pasta', 500, 'g'), ('Bulgur', 500, 'g'), ('Hurtigris', 800, 'g'), ('Soltørkede tomater', 280, 'g'),
  ('Pesto', 190, 'g'), ('Salsa', 230, 'g'), ('Frosne wokgrønnsaker', 500, 'g'), ('Frossen spinat', 400, 'g')
) as v(name, amount, unit)
where p.kind = 'generic' and p.name = v.name and p.amount is null;
