# Matplan

Familiens middagsplan og felles handleliste. Laget av Devsmia.

Mobil først (PWA – legg den på hjemskjermen). Next.js + Tailwind på Vercel, Supabase for innlogging, database og sanntid.

## Funksjoner i v1

- **Logg inn** med e-post og PIN (inntil videre, slås av med `NEXT_PUBLIC_PIN_LOGIN=false`), eller med lenke/sekssifret kode på e-post. PIN-innlogging krever at «Confirm email» er slått av i Supabase (Authentication → Sign In / Providers → Email).
- **Familie:** den som oppretter familien blir administrator og deler en invitasjonslenke. Medlemmer har allergier, liker, liker ikke, kosthold og notater. Barn kan legges inn som profiler uten egen innlogging og senere «ta over» profilen via en invitasjon.
- **Meny:** uke for uke (mandag–søndag), én middag per dag lagt inn manuelt, med oppskriftslenke, porsjoner, notat og ingredienser som går rett i handlelisten.
- **Retter:** familiens rettebank med *oppskrifter* og *ferdigretter* (f.eks. Toro Lasagne: pakken + det du trenger i tillegg). Velg en rett i menyen, så havner ingrediensene på handlelisten. Ingredienser merket «Har vanligvis» legges inn som «Har». Retter kan deles i **fellesbanken** så alle familier kan bruke dem; bare eierfamilien (og app-admin) kan endre dem.
- **Handleliste:** felles for hele familien, oppdateres i sanntid. Vis alle varer eller gruppert per middag. Kryss av som *handlet* eller *har allerede*.

Datamodellen er klar for senere versjoner: `meal_entries.meal_type` (frokost/lunsj/middag/kveldsmat), `meal_entries.source` (manuell/AI), `shopping_items.oda_product_id` og `families.settings`.

## Kom i gang lokalt (Mac)

Krav: Node 20+ og npm. For lokal database også Docker Desktop (eller OrbStack).

```bash
git clone git@github.com:kritho80/matplan.git
cd matplan
npm install
cp .env.example .env.local
```

### Alternativ A: Lokal Supabase (anbefalt for utvikling)

```bash
npx supabase start          # starter Postgres, Auth, Realtime og Mailpit i Docker
npx supabase status         # vis URL og publishable/anon-nøkkel
```

Lim inn `API URL` og `Publishable key` (eller `anon key`) i `.env.local`. Migrasjonene i `supabase/migrations` kjøres automatisk. E-poster med innloggingslenke/kode havner i Mailpit: http://127.0.0.1:54324.

Nullstill databasen: `npx supabase db reset`.

### Produktsøk (valgfritt)

Sett `KASSALAPP_API_KEY` i `.env.local` (og i Vercel) for å få forslag fra norske butikker når du legger til ingredienser. Nøkkel lages på https://kassal.app/api. Uten nøkkel søker appen bare i det felles produktregisteret (`products`).

### Alternativ B: Supabase i skyen

Produksjonsprosjektet heter `matplan` i organisasjonen Devsmia (ref `ohqlplqvxfofearwworm`, eu-north-1). Migrasjonene er allerede kjørt der.

1. Legg URL og publishable key i `.env.local` (de samme som i Vercel).
2. Kjør nye migrasjoner:
   ```bash
   npx supabase login
   npx supabase link --project-ref <prosjekt-ref>
   npx supabase db push
   ```
3. I dashboardet under **Authentication → URL Configuration**: sett *Site URL* til produksjons-URL-en og legg til `http://localhost:3000/**` og `https://<vercel-domene>/**` under *Redirect URLs*.
4. Under **Authentication → Emails → Templates**: lim inn `supabase/templates/magic_link.html` i både *Magic link* og *Confirm signup*, så e-posten inneholder koden (`{{ .Token }}`). Koden trengs når appen kjører fra hjemskjermen på iPhone, fordi lenken åpnes i Safari.

### Start appen

```bash
npm run dev
```

Åpne http://localhost:3000. For å teste på mobil på samme nett: `npm run dev -- -H 0.0.0.0` og åpne `http://<mac-ens-ip>:3000` (legg da også den adressen til i redirect-URL-ene).

## Kommandoer

| Kommando | Hva |
| --- | --- |
| `npm run dev` | Utviklingsserver |
| `npm run build` | Produksjonsbygg (sjekker også typer) |
| `npm run lint` | ESLint |
| `npx supabase migration new <navn>` | Ny databasemigrasjon |
| `npx supabase db push` | Kjør migrasjoner mot skyprosjektet |

## Struktur

```
src/
  app/
    (app)/meny          Ukesmeny
    (app)/retter        Rettebank (oppskrifter og ferdigretter)
    (app)/handleliste   Felles handleliste
    (app)/familie       Medlemmer, invitasjoner, innstillinger
    logg-inn            E-post + kode
    ny-familie          Opprett familie (første gang)
    bli-med/[token]     Godta invitasjon
    auth/callback       Tar imot innloggingslenken
  components/           Delte komponenter (FamilyProvider, Sheet, TagInput …)
  lib/                  Supabase-klienter, typer, datohjelpere
  proxy.ts              Sender ikke-innloggede til /logg-inn
supabase/
  migrations/           Databaseskjema, RLS og RPC-er
  templates/            E-postmaler
```

## Deploy

Vercel: importer repoet, legg inn `NEXT_PUBLIC_SUPABASE_URL` og `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` som miljøvariabler. Hver push til `main` deployes.
