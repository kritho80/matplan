@AGENTS.md

# Matplan – notater for Claude Code

Familiens middagsplanlegger (Devsmia). Eier: Thomas. All tekst i appen og kommunikasjon er på **norsk bokmål**.

## Stack
- Next.js 16 (App Router, `cacheComponents` på) + React 19 + Tailwind v4. Les `node_modules/next/dist/docs/` før du bruker API-er du er usikker på – Next 16 skiller seg fra eldre versjoner (f.eks. `proxy.ts` i stedet for `middleware.ts`, async `cookies()`/`params`, klient-hooks som `useSearchParams`/`useParams` må ligge inne i `<Suspense>`).
- Supabase: Auth (e-post OTP/magic link), Postgres med RLS, Realtime. Klient: `src/lib/supabase/client.ts` (`getSupabase()`), server: `src/lib/supabase/server.ts`.
- Deploy på Vercel.

## Arkitektur
- Sidene under `src/app/(app)/` er klientkomponenter som henter data direkte fra Supabase; tilgang styres av RLS, ikke av API-ruter.
- `FamilyProvider` (`src/components/family-provider.tsx`) laster innlogget bruker, aktiv familie og medlemmer. Bruk `useFamily()`.
- Sanntid: `postgres_changes` filtrert på `family_id`. Nye tabeller som skal oppdateres live må legges i `supabase_realtime`-publikasjonen.
- Datoer er lokale `YYYY-MM-DD`-strenger (`src/lib/dates.ts`), uker starter mandag, ISO-ukenummer.

## Database
- Skjemaendringer gjøres **alltid** som ny fil i `supabase/migrations/` (`npx supabase migration new <navn>`), aldri ved å endre en migrasjon som er kjørt.
- Hver tabell med familiedata har `family_id` og RLS via `is_family_member()` / `is_family_admin()` / `is_family_adult()`.
- Roller: `admin`, `adult`, `child`. Profiler uten innlogging har `user_id = null`.
- Rettebank: `dishes` (kind `recipe` | `ready_meal`) + `dish_ingredients` (`pantry` = har vanligvis → status `have` på handlelisten). `meal_entries.dish_id` peker på retten; trigger teller `times_used`.
- Fellesbank: `dishes.visibility` = `private` | `global`. Delte retter kan leses av alle innloggede, men bare endres av eierfamilien eller app-admin (`app_admins`-tabellen, `is_app_admin()`). Kopier lagres med `copied_from`.
- Produktregister: `products` er **globalt** (ingen `family_id`). Alle innloggede leser og legger til, den som la inn eller app-admin endrer, bare app-admin sletter. `dish_ingredients.product_id` og `shopping_items.product_id` peker hit. Unik `ean`.
- `products.kind`: `generic` = vare uten merke/leverandør (f.eks. «Lettmelk»), som vi eier dataene til selv; `branded` = merkevare (ofte fra Kassalapp). Generelle varer er seedet i migrasjonen `generic_products` (created_by null → bare app-admin endrer). Søk viser generelle først.
- Merkevarer og familiens valg: `products.generic_id` kobler en merkevare til en generell vare. `family_product_prefs` (family_id, generic_id → product_id) er familiens faste merke. Retter bruker generelle varer; `shoppingProduct()`/`computeWeek(..., prefs)` i `week-sync.ts` bytter til familiens valg i handlelisten, og en vare som er byttet manuelt til en variant av samme generelle vare får stå. «Bytt»/«+ Merke» i handlelisten (`BrandSheet`), Familie → Våre merkevarer (`ProductPrefsEditor`). Uten valg brukes den generelle varen (ingen prisdata ennå).
- Favorittvarer: `family_favorites` (family_id, product_id). ⭐ i handlelisten og i `BrandSheet`, favorittlisten (`FavoritesSheet`/`useFavorites` i `src/components/favorites-sheet.tsx`) legger varer raskt i handlelisten.
- Thomas 2026-12-07 (siste ord): bruk Kassalapp så mye som mulig, foreløpig privat med hobbynøkkel. Butikksøket er på (`NEXT_PUBLIC_STORE_SEARCH=false` slår det av). «Bytt» søker i butikken på den generelle varens navn, og treffet lagres koblet til den generelle varen (`saveExternalProduct(p, genericId)`).
- Priser lagres ikke (Thomas: de endrer seg). `fetchLivePrices()` → `/api/products/prices` (Kassalapp prices-bulk, 30 min mellomlager i minnet) viser dagens pris og «Billigst nå» i «Bytt». Delte Kassalapp-hjelpere i `src/lib/server/kassalapp.ts`.
- Uten familiens faste merke legger handlelisten inn den generelle varen (Thomas 2026-12-20). Den automatiske «billigste merke»-velgeren er fjernet; merke velges med «Bytt» (som viser «Billigst nå»).
- Kassalapp-søk går via `src/app/api/products/search/route.ts` med `KASSALAPP_API_KEY` (bare på serveren). Uten nøkkel søkes det bare i eget register. Valgt treff lagres i `products` (gjenbrukes på EAN).
- Butikkategorier: `src/lib/categories.ts` (id-er i butikkrekkefølge). `products.category` og `shopping_items.category` lagrer kategori-id-en. I handlelisten bestemmer vareregisteret (Thomas 2026-12-26): `registryCategory()` i `src/lib/registry.ts` bruker produktets kategori, ellers en generell vare med samme navn, ellers «Annet». `guessCategory()` (stikkord) brukes bare for nye produkter, butikksøk og ikoner.
- Skrivefeil (Thomas 2026-12-26): `findExact()` kobler automatisk når bare skrivemåten skiller («cherry tomat», «brokoli»). `suggestSpelling()` gir alternativer som vises med «Mener du …?» (`SpellingHint`), og brukeren velger eller beholder teksten. Ukjente varer kan alltid legges inn.
- Basisvarer: `family_staples` per husstand. Global standardliste = `products.staple_default` (generelle varer). `ensure_family_staples(fid)` kopierer standardlisten inn første gang (flagg i `families.settings.staples_initialized`). Ingredienser som matcher (`isStaple()` i `src/lib/staples.ts`) merkes «Har» når de legges på en middag.
- Skjeer → gram (Thomas 2026-12-20): `convertForPack()` i `src/lib/amounts.ts` regner «1,5 ss smør» om til 22,5 g i handlelisten når varen har pakning i gram (tetthet per vare i `DENSITY`) eller ml. Ukjente varer blir stående som tekst.
- Handlelistestatus: `needed` | `have` (har allerede) | `bought` (handlet).
- «Handlet» per middag/uke (Thomas 2026-12-20): `meal_entries.shopped_at`/`shopped_by`. `setMealsShopped()` i `week-sync.ts` merker middager og sletter varene deres fra handlelisten; `computeWeek()` hopper over ingrediensene til handlede middager (ikke «mangler», ikke ute av synk). Knapper: i middagsarket, «✓ Merk hele uken som handlet» i ukepanelet, og «✓ Handlet» per middag i handlelisten (gruppert per middag). Angre gjør middagen vanlig igjen. MCP `saveDinner()` nullstiller flagget når dagens middag byttes.
- Faste lister (Thomas 2026-12-20): `family_lists` + `family_list_items` (product_id valgfri, ellers tekst). Egen side `/handleliste/lister` (lage, se) og `/handleliste/lister/[id]` (varer, navn, slette; ingen antall – hver vare har en bryter «+ Legg til» / «✓ I handlelisten» som tar ut varer lagt inn for hånd). «📋 Faste lister» i handlelisten (`FamilyListsSheet` i `src/components/family-lists.tsx`) legger én eller alle varer i handlelisten; `addListItemsToShopping()` bytter generelle varer til familiens faste merke.
- Stjerner: `dish_ratings` (1–5 per medlem) på `dish_id` eller `recipe_url` (middager fra lenke). `summarize()` i `src/lib/ratings.ts` slår sammen rett + lenken dens. Brukes i forslag (`suggest.ts`) og MCP-konteksten. `StarRating`/`RatingBadge`/`useRatings` i `src/components/star-rating.tsx`.
- Forslagsbanken (Thomas 2026-12-20): `family_dish_favorites` (family_id, dish_id) – retter og lenker familien vil huske (♥ «Husk denne»). En lenke som ikke er en rett fra før lagres som `link_only`-rett (`dishForLink()`), og nye `link_only`-retter legges i banken automatisk. `useDishFavorites()`/`HeartButton`/`RememberButton` i `src/components/dish-favorites.tsx`. Vises som hurtigvalg øverst i middagsskjemaet, som fane «♥ Forslag» i Retter, med «Husk denne» på AI-forslagskort, løftes i ✨-forslagene, og som `in_suggestion_bank` + verktøyet `remember_dinner` i MCP.
- Finn oppskrift på en rett (Thomas 2026-12-20, «pinnekjøtt lørdag»): `RecipeSearch` (`src/components/recipe-search.tsx`) i middagsskjemaet når tittelen er skrevet. Åpner Google-søk begrenset til matprat/godt/tine/meny (vi leser ikke søkeresultatene selv), «📋 Lim inn lenken» henter oppskriften, eller AI-en finner 3 forslag (`dishPrompt()`). «🛒 Legg varene i handlelisten nå» på middagen og «Velg» på forslagskort bruker `syncMeal()` i `week-sync.ts` (bare den ene middagen).
- Flere retter på en dag (Thomas 2026-12-20, pinnekjøtt + kålrotstappe): én `meal_entries`-rad per rett, hver med egen lenke og egne ingredienser. «+ Legg til tilbehør eller en rett til» i `/meny/[uke]` (`MealSheet extra`), MCP `add_dinner` med `also: true`. Lenke limt inn i navne- eller lenkefeltet hentes automatisk (`importLink()`).
- Merkenavn i oppskrifter (Thomas 2026-12-20): `stripBrand()` i `src/lib/brands.ts` tar bort merket («Kremfløte fra Q» → «Kremfløte»), og `canonicalName()` gir grunnvarens navn («TINE® Meierismør» → «Smør») i `parseRecipeLine()` og i MCP `saveDinner()`. `matchGenericProducts()` kobler så til generelle varer, med synonymer (meierismør → Smør) og uten «18 %». Nye merker legges i `BRANDS`.
- Ikoner for varer (`src/lib/product-icons.ts`): emoji per generell vare, entallsformer i `ALIASES` («gulrot» → Gulrøtter), og ord inni navnet («Gulrot, revet»). Varer i handlelisten uten `product_id` får ikon ut fra navnet. Thomas 2026-12-20: ikke Unsplash/Pexels; ikon er standard, AI-genererte fotobilder kan komme senere. `products.image_source`/`image_credit`/`image_credit_url` finnes i databasen, men brukes ikke.
- Bilde/kilde fra lenke: `RecipeLinkCard` og `DishThumb` (`src/components/recipe-link-card.tsx`) henter forhåndsvisning live via `useLinkPreview()`.

## Tilkobling for egen Claude (MCP)
- `src/app/api/mcp/route.ts`: MCP-server (Streamable HTTP, uten tilstand) med verktøyene i `src/lib/server/mcp.ts`. Hver forespørsel kjører med brukerens OAuth-token mot Supabase, så RLS gjelder som i appen.
- Innlogging: Supabase Auth sin OAuth 2.1-server (slås på i dashboardet, Authentication → OAuth Server, godkjenningssti `/oauth/consent`). Metadata: `/.well-known/oauth-protected-resource`. Godkjenningssiden er `src/app/oauth/consent/page.tsx`.
- Familie → Tilkoblinger viser adressen og tilkoblede apper (`listGrants`/`revokeGrant`).
- AI-forslag for én dag: verktøyet `suggest_dinners` lagrer i `meal_suggestions` bare tittel, lenke, kilde, begrunnelse og ev. `dish_id`. Appen viser kort på tomme dager i `/meny/[uke]` (`DaySuggestions`); bilde/tid hentes live via `/api/recipes/preview` (lagres ikke). «Velg» henter ingrediensene (rettebanken eller lenken), lager middagen og sletter dagens forslag (`src/lib/meal-suggestions.ts`).
- Kategori for dagsforslag (Thomas 2026-12-30): `DayAiPanel` i `src/components/ai-plan.tsx` lar familien velge en kategori (eller «Ingen» = AI-en velger fritt) før de spør AI-en om én dag. Valget står i teksten til AI-en og lagres ikke. Hvilke kategorier som vises, slås av og på i Familie → Planlegging (`SuggestCategoriesEditor`, `families.settings.suggestion_categories`, admin endrer). Listen og standardvalget ligger i `src/lib/suggest-categories.ts`. Felt i `families.settings` lagres med `saveFamilySetting()`, så de ikke skriver over hverandre.
- Forslagene åpnes av seg selv (Thomas 2026-12-30): `AiPlanPanel` husker i `localStorage` hva familien ba AI-en om (`src/lib/ai-request.ts`), og `AiSuggestionsWatcher` (i app-layouten) åpner siden når forslagene er lagret: `/meny/[uke]?forslag=<dato>` for én dag, `/meny/[uke]/planlegg` for en uke. Er brukeren midt i noe annet, vises en knapp i stedet. `suggest_dinners`/`suggest_week_dinners` svarer med `open_url`, som AI-en avslutter med.
- Restemiddag (Thomas 2026-12-30): `DayAiPanel` har to valg, «Ny middag» (kategori) og «Bruk rester», der familien skriver hva de har igjen. Restene står i teksten til AI-en og lagres ikke.
- Til overs (Thomas 2026-12-30): `/meny/[uke]/til-overs` viser det familien må kjøpe, men ikke får brukt opp: hele pakker (eller hele stykk) minus det ukens middager bruker. `computeLeftovers()` i `src/lib/leftovers.ts` regner per generell vare på tvers av middagene, og ingenting lagres. Varer familien «har» er ikke med. Varer uten pakningsstørrelse eller lesbar mengde gjettes ikke på, men vises under «Ikke regnet med». `PIECE_GRAMS` gjør «8 stk potet» om til gram («ca.»). Knappen lager restetekst til AI-en (`leftoversPrompt()`) for en ledig dag.
- Planlegg hele uken (Thomas 2026-12-27): `/meny/[uke]/planlegg` viser like mange forslag som dager som trenger middag + 3, og familien velger dag for hvert forslag og legger inn alle på én gang. `weekNeeds()` i `src/lib/week-plan.ts` bestemmer dagene (ikke `no_dinner`, ikke planlagt, ikke passert) for siden, AI-teksten og MCP. AI-en lagrer med `suggest_week_dinners` i `week_suggestions` (uten dag, ev. `suggested_date` som tips); mangler det forslag, fylles det på med egne retter (`suggestWeekDishes()`). `save_week_plan` hopper over `no_dinner`-dager.
- Retter fra lenke lagres som favoritt: `dishes.link_only = true`, bare navn, lenke, kategori (og stjerner) – ingen `dish_ingredients`. Ingrediensene hentes fra siden når retten velges (meal-sheet `pick()`, `chooseSuggestion()`, MCP `saveDinner()`).
- Prinsipp (Thomas): lagre minst mulig fra oppskriftssider. Aldri fremgangsmåte/tekst, og bilder fra lenker kopieres ikke til Storage – de vises fra kildesiden. Ingredienslinjer som varer er greit.
- Dagskommentar: `day_notes` (family_id, date → note, `no_dinner`). 📝 på dagen i `/meny/[uke]` (`DayNoteSheet`), hurtigvalg og `wantsQuick()` i `src/lib/day-notes.ts`. `no_dinner`-dager telles ikke som ledige; «trening/rask/lite tid» løfter raske retter i ✨-forslagene. MCP: `day_notes` i konteksten og verktøyet `set_day_note`.
- Familiens faste regler for planlegging: fritekst i `families.settings.planning_notes` (Familie → Planlegging, admin endrer). `planningNotes()`/`fixedDays()` i `src/lib/planning-notes.ts`. Brukes i MCP-konteksten, i promptteksten («Planlegg med AI») og i ✨-forslagene («taco hver fredag»).
- Send til Oda (Thomas 2026-12-20): Matplan er MCP-*klient* mot Odas offisielle MCP (`https://oda.com/mcp`, `src/lib/server/oda.ts`). Hver bruker kobler egen Oda-konto med OAuth (`/api/oda/connect` → `/api/oda/callback`, PKCE i kapsler), tokenene lagres AES-GCM-kryptert med `ODA_TOKEN_KEY` i `oda_connections`. Appens OAuth-klient registreres dynamisk første gang (`oda_oauth_client`) eller settes med `ODA_CLIENT_ID`. `/api/oda/send` søker hver linje med `product_search` og legger beste treff i handlekurven med `manipulate_cart` (antall er et tillegg, ikke et mål). Oda-vilkårene for MCP-utviklere: ikke lagre katalog/priser, tokens bare på serveren, slett ved frakobling, «fungerer med Oda» i ren tekst, ikke «Oda» i appnavnet, personvernerklæring kreves. Knappen «🛒 Send til Oda» (`OdaSend`) vises bare når `ODA_TOKEN_KEY` er satt.
- Personvernerklæring: `/personvern` (offentlig, `src/app/personvern/page.tsx`), lenket fra innlogging, Familie → Konto og Oda-arket. Kontaktadresse fra `NEXT_PUBLIC_PRIVACY_EMAIL`. Oppdater siden når appen begynner å lagre nye typer opplysninger eller dele med nye tjenester.
- Nye verktøy legges i `createMatplanServer()`. Handlelisten fylles ikke av seg selv: `add_week_to_shopping_list` bruker `syncWeek()`.

## Mobil først
- Design for 375 px bredde først. Store trykkflater (min. 44 px), bunnmeny, bunnark (`Sheet`) i stedet for modaler.
- Respekter safe-area (`pt-safe`, `pb-safe`).

## Utseende (Thomas 2026-12-27: «litt mer Apple-look»)
- iOS-stil: grå systembakgrunn, hvite `.card`-grupper uten ramme, runde knapper, systemfonten (San Francisco på Apple, Geist ellers). Fargene settes i `@theme` i `globals.css`; `stone-*` er overstyrt til Apples gråtoner og `brand-600` er grønnfargen.
- Én `.btn-primary` per visning. Nest viktigst er `.btn-tinted`, ellers `.btn-secondary`/`.btn-ghost`. Av/på-valg er `<input type="checkbox" className="switch">`, flervalg er `.check`.
- `PageHeader` har stor tittel som krymper til en topplinje (`back` for tilbakelenke, `PrevNext` for uker). `Segmented` brukes for alle segmentvelgere.
- Ikoner i knapper og lenker kommer fra `src/components/icon.tsx`. Emoji brukes bare for mat, varer og familiens egne lister.

## Veikart
1. v1 (nå): familie, invitasjon, meny med manuell middag, felles handleliste.
2. AI-agent som foreslår ukesplan ut fra allergier/preferanser og antall dager.
3. Frokost/lunsj (`meal_type`), handlekurv per uke.
4. Oda-integrasjon: «Send til Oda» er bygget (handlekurv per bruker via Oda MCP).

## Før du er ferdig
`npm run lint && npm run build` skal gå uten feil.
