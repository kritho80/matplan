-- Vanlige pakningsstørrelser på generelle varer, så handlelisten kan regne om mengde til antall pakker.
-- Kan endres av app-admin i produktskjemaet.
update public.products p
set amount = v.amount, unit = v.unit
from (values
  ('Kjøttdeig', 400, 'g'), ('Karbonadedeig', 400, 'g'), ('Kyllingkjøttdeig', 400, 'g'),
  ('Kyllingfilet', 400, 'g'), ('Kyllinglår', 1, 'kg'), ('Bacon', 140, 'g'), ('Svinefilet', 500, 'g'),
  ('Grillpølser', 600, 'g'), ('Wienerpølser', 600, 'g'), ('Kjøttboller', 500, 'g'), ('Kjøttkaker', 600, 'g'),
  ('Laksefilet', 500, 'g'), ('Torskefilet', 400, 'g'), ('Seifilet', 400, 'g'), ('Ørretfilet', 500, 'g'),
  ('Fiskekaker', 500, 'g'), ('Fiskepinner', 450, 'g'), ('Tunfisk på boks', 185, 'g'),
  ('Lettmelk', 1, 'l'), ('Helmelk', 1, 'l'), ('Skummet melk', 1, 'l'), ('Kulturmelk', 1, 'l'),
  ('Matfløte', 3, 'dl'), ('Kremfløte', 3, 'dl'), ('Rømme', 3, 'dl'), ('Lettrømme', 3, 'dl'), ('Crème fraîche', 3, 'dl'),
  ('Yoghurt naturell', 1, 'l'), ('Gresk yoghurt', 500, 'g'), ('Kesam', 250, 'g'), ('Smør', 250, 'g'), ('Egg', 12, 'stk'),
  ('Revet ost', 200, 'g'), ('Mozzarella', 125, 'g'), ('Fetaost', 200, 'g'), ('Parmesan', 100, 'g'), ('Kremost', 200, 'g'),
  ('Spaghetti', 500, 'g'), ('Makaroni', 500, 'g'), ('Penne', 500, 'g'), ('Fusilli', 500, 'g'), ('Tagliatelle', 500, 'g'),
  ('Lasagneplater', 250, 'g'), ('Eggnudler', 250, 'g'), ('Couscous', 500, 'g'),
  ('Jasminris', 1, 'kg'), ('Basmatiris', 1, 'kg'), ('Fullkornsris', 1, 'kg'), ('Quinoa', 400, 'g'),
  ('Hakkede tomater', 400, 'g'), ('Tomatpuré', 140, 'g'), ('Passata', 500, 'g'), ('Kokosmelk', 400, 'ml'),
  ('Kidneybønner', 410, 'g'), ('Kikerter', 410, 'g'), ('Mais på boks', 340, 'g'), ('Røde linser', 500, 'g'),
  ('Tacosaus', 230, 'g'), ('Tacoskjell', 12, 'stk'), ('Tortillalefser', 8, 'stk'), ('Pitabrød', 6, 'stk'),
  ('Hamburgerbrød', 4, 'stk'), ('Pølsebrød', 10, 'stk'),
  ('Hvetemel', 1, 'kg'), ('Sukker', 1, 'kg'), ('Havregryn', 1, 'kg'),
  ('Gulrøtter', 1, 'kg'), ('Poteter', 2, 'kg'), ('Gul løk', 1, 'kg'), ('Babyspinat', 65, 'g'), ('Cherrytomater', 250, 'g'),
  ('Frosne erter', 500, 'g'), ('Pommes frites', 750, 'g')
) as v(name, amount, unit)
where p.kind = 'generic' and p.name = v.name and p.amount is null;
