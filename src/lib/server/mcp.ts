import "server-only";

import { planningNotes } from "@/lib/planning-notes";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { WEEKDAYS, addDays, fromISO, isoWeek, startOfWeek, toISO } from "@/lib/dates";
import { wantsQuick } from "@/lib/day-notes";
import { DISH_CATEGORIES, guessDishCategory } from "@/lib/dish-categories";
import { parseRecipeLine } from "@/lib/items";
import { canonicalName, stripBrand } from "@/lib/brands";
import { matchGenericProducts } from "@/lib/match-products";
import { loadRegistry, registryCategory } from "@/lib/registry";
import { isStaple } from "@/lib/staples";
import { fetchRecipe } from "@/lib/server/recipe-page";
import { computeWeek, loadProductPrefs, loadWeekData, shoppingProduct, syncWeek, WEEK_STATE_LABEL } from "@/lib/week-sync";
import type { DayNote, Dish, DishRating, FamilyStaple, Member, ShoppingItem } from "@/lib/types";
import { suggestionsPath, type AiTarget } from "@/lib/ai-request";
import { EXTRA_SUGGESTIONS, weekNeeds } from "@/lib/week-plan";
import { loadRatings, setRating, summarize } from "@/lib/ratings";

/**
 * Matplan som MCP-server: familien kobler sin egen Claude til appen.
 * Claude logger inn via Supabase sin OAuth-tjeneste, og alle spørringer går med brukerens
 * token, så RLS bestemmer hva Claude kan se og endre (samme som i appen).
 */

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export type McpUser = { id: string; email: string | null };

/** Supabase-klient som kjører som brukeren bak OAuth-tokenet. */
export function userClient(token: string): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function verifyToken(token: string): Promise<{ db: SupabaseClient; user: McpUser } | null> {
  const db = userClient(token);
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  return { db, user: { id: data.user.id, email: data.user.email ?? null } };
}

const INSTRUCTIONS = `Matplan er familiens middagsplanlegger: en meny med middager per dag og en felles handleliste.
Snakk norsk (bokmål) med brukeren med mindre de skriver på et annet språk.

Slik fungerer det:
- Middagene ligger i menyen med ingredienser. Handlelisten fylles IKKE automatisk: når uken er klar, legger man den i handlelisten (add_week_to_shopping_list), eller brukeren trykker «Legg i handlelisten» i appen.
- Ingredienser familien vanligvis har (basisvarer som salt, pepper, olje, ris) merkes «har» og havner ikke som noe å kjøpe.

Planlegge middager:
1. Kall get_planning_context først. Den har familiens faste regler (family.planning_notes), medlemmenes allergier, diett, liker og liker ikke, middager som er planlagt og spist nylig, familiens rettebank og basisvarer.
2. Harde regler: aldri noe som strider mot en allergi eller diett. Allergiene kan være de 14 merkepliktige allergenene (gluten, skalldyr, egg, fisk, peanøtter, soya, melk, nøtter, selleri, sennep, sesam, sulfitt, lupin, bløtdyr) – tenk også på ingredienser som inneholder dem (melk → fløte, ost, smør; gluten → hvete, pasta, brød) og på kryssallergier som står i fritekst. Når noen i familien har allergier: minn brukeren kort på å sjekke ingrediensene og varedeklarasjonen selv. Unngå det noen ikke liker. Ikke gjenta middager fra de siste to ukene.
   Følg familiens faste regler i family.planning_notes (f.eks. «taco hver fredag», «fisk 2 ganger i uken») – de gjelder alle planer og forslag.
   Les dagskommentarene i day_notes: dager med no_dinner = true (f.eks. «Borte») skal ikke ha middag. Står det trening, lite tid e.l., foreslå noe raskt (ferdigrett eller maks 30 min). Gjester → litt større porsjoner. Nevn kommentaren i begrunnelsen.
   Familien gir retter 1–5 stjerner (stars i konteksten). Ikke foreslå retter med snitt under 2,5. Ta gjerne med en eller to favoritter (4 eller mer) i uka når de ikke er servert de siste to ukene.
   Forslagsbanken: retter familien har valgt å huske (in_suggestion_bank: true i dish_bank). Bruk dem gjerne i planer og forslag når de ikke er servert nylig. Når brukeren sier «husk denne» eller «lagre som favoritt», bruk remember_dinner.
3. Varier hovedingrediens (kjøtt, kylling, fisk, vegetar, pasta …) og ikke samme kategori to dager på rad. Bruk gjerne retter fra rettebanken (dish_id) som familien har laget før, og finn nye oppskrifter på norske oppskriftssider (matprat.no, godt.no, tine.no, meny.no). Les en oppskrift med get_web_recipe før du legger den inn.
4. Vis forslaget som en kort liste (ukedag og dato – middag – kilde – hvorfor) og spør om endringer før du lagrer.
5. Lagre med save_week_plan (eller add_dinner for én middag). Ingrediensene skrives som «navn» + «mengde», f.eks. name «Kjøttdeig», quantity «400 g».
   For en oppskrift fra nettet holder det å sende recipe_url uten ingredients – da hentes ingrediensene fra siden. Retter i rettebanken merket favorite_link_only har ingen lagrede ingredienser; de hentes også fra lenken.
6. Spør om uken skal legges i handlelisten, og bruk add_week_to_shopping_list.

Forslag til en hel uke («foreslå middager for uke 12», «lagre som ukesforslag»):
- week_planning i konteksten viser hvilke dager som trenger middag (days_needing_dinner), hvilke som ikke gjør det (no_dinner_days, f.eks. borte) og hvor mange forslag som trengs (suggestions_wanted = dagene + 3 ekstra). Er uken ikke med, hent konteksten på nytt med from og to.
- Lagre forslagene med suggest_week_dinners med en gang, uten å spørre først: brukeren velger selv hvilken dag hver rett skal på i appen. Ikke bruk save_week_plan da.
- Sett suggested_date bare når en rett passer spesielt til en dag (rask rett på treningsdagen, faste regler som taco på fredag).
- Bruk save_week_plan når brukeren vil bli enig om hele planen i samtalen i stedet. Dager med no_dinner skal aldri få middag.

Kommentar per dag: sier brukeren at de skal bort, har trening e.l. en dag, lagre det med set_day_note så det vises i appen.

Forslag til én dag («foreslå middag til tirsdag»):
- Finn 3 varierte forslag (helst minst ett fra rettebanken og ett fra en oppskriftsside) og lagre dem med suggest_dinners. Da vises de som kort på dagen i appen, med bilde, kilde og tid, og familien velger der. Ikke legg inn middagen selv med add_dinner når brukeren ber om forslag.
- Ber brukeren om en kategori («3 middager med fisk til tirsdag»), skal alle forslagene være i den kategorien, også de fra rettebanken. Varier heller tilberedning og smak. Kategorien går foran variasjon mellom dager og faste regler for dagen, men aldri foran allergier og diett.
- Vil brukeren bruke opp rester («vi har igjen kokt ris og en halv kylling»), skal alle forslagene bruke mest mulig av restene og trenge minst mulig nytt. Skriv i begrunnelsen (reason) hvilke rester retten bruker. Restene går foran variasjon og faste regler for dagen, men aldri foran allergier og diett.
- Vet familien hvilken rett de vil ha («finn oppskrifter på pinnekjøtt til lørdag»): finn 3 ulike oppskrifter på den retten (gjerne fra forskjellige oppskriftssider, les dem med get_web_recipe) og lagre dem med suggest_dinners. Når de trykker «Velg» i appen, kan varene legges rett i handlelisten.
- En dag kan ha flere retter med hver sin oppskrift (pinnekjøtt + kålrotstappe). Legg tilbehøret inn med add_dinner og also: true.

Datoer er YYYY-MM-DD. Uker starter mandag.`;

type Ctx = {
  db: SupabaseClient;
  user: McpUser;
  member: Member;
  familyId: string;
};

const ingredientSchema = z.object({
  name: z.string().min(1).max(120).describe("Varenavn, f.eks. «Kjøttdeig»"),
  quantity: z.string().max(40).nullish().describe("Mengde, f.eks. «400 g», «2 stk», «1 boks»"),
  pantry: z
    .boolean()
    .optional()
    .describe("true = noe familien vanligvis har (blir merket «har»). Basisvarer merkes automatisk."),
});

const dinnerSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Dato, YYYY-MM-DD"),
  title: z.string().min(1).max(200).describe("Navn på middagen"),
  dish_id: z
    .string()
    .uuid()
    .optional()
    .describe("Rett fra rettebanken. Uten ingredients brukes rettens ingredienser."),
  recipe_url: z.string().url().optional().describe("Lenke til oppskriften"),
  servings: z.number().int().min(1).max(50).optional().describe("Antall porsjoner"),
  notes: z.string().max(1000).optional(),
  ingredients: z.array(ingredientSchema).max(60).optional(),
});

const suggestionSchema = z.object({
  title: z.string().min(1).max(200),
  recipe_url: z.string().url().optional().describe("Lenke til oppskriften (påkrevd hvis ikke dish_id)"),
  dish_id: z.string().uuid().optional().describe("Rett fra rettebanken"),
  reason: z.string().max(300).optional().describe("Kort om hvorfor, f.eks. «Rask, og Emma liker laks»"),
});

type DinnerInput = z.infer<typeof dinnerSchema>;

function text(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

function fail(message: string) {
  return { ...text(message), isError: true };
}

async function loadContext(db: SupabaseClient, user: McpUser): Promise<Ctx | string> {
  const { data, error } = await db
    .from("family_members")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at")
    .limit(1);
  if (error) return error.message;
  const member = (data as Member[] | null)?.[0];
  if (!member) return "Brukeren er ikke med i noen familie i Matplan ennå.";
  return { db, user, member, familyId: member.family_id };
}

function today() {
  // Familien bor i Norge; serveren kjører i UTC
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Oslo" });
}

async function loadStaples(ctx: Ctx): Promise<FamilyStaple[]> {
  await ctx.db.rpc("ensure_family_staples", { fid: ctx.familyId });
  const { data } = await ctx.db
    .from("family_staples")
    .select("*")
    .eq("family_id", ctx.familyId)
    .order("name");
  return (data as FamilyStaple[]) ?? [];
}

/** Koble varenavn til generelle varer (f.eks. «Gul paprika» → Paprika), så handlelisten kan regne pakker. */
async function matchProducts(ctx: Ctx, lines: { name: string; quantity?: string | null }[]) {
  const matches = await matchGenericProducts(ctx.db, lines);
  const map = new Map<string, { id: string; name: string; category: string | null }>();
  lines.forEach((l, i) => {
    const p = matches[i];
    if (p) map.set(l.name.trim().toLowerCase(), { id: p.id, name: p.name, category: p.category });
  });
  return map;
}

/** replace: bytt ut det som står på dagen · "also": legg retten til i tillegg (f.eks. tilbehør) */
async function saveDinner(ctx: Ctx, input: DinnerInput, replace: boolean | "also", staples: FamilyStaple[]) {
  const { db, familyId } = ctx;
  let lines = input.ingredients?.map((i) => ({
    name: canonicalName(stripBrand(i.name.trim())),
    quantity: i.quantity?.trim() || null,
    pantry: i.pantry ?? false,
    product_id: null as string | null,
  }));
  let dishId: string | null = null;
  let recipeUrl = input.recipe_url ?? null;
  let servings = input.servings ?? null;

  if (input.dish_id) {
    const { data: dish } = await db
      .from("dishes")
      .select("id,family_id,name,url,servings,link_only,dish_ingredients(name,quantity,pantry,product_id,position)")
      .eq("id", input.dish_id)
      .maybeSingle();
    if (!dish) return { date: input.date, error: "Fant ikke retten i rettebanken." };
    // Retter fra fellesbanken kan brukes, men middagen kobles bare til egne retter
    if (dish.family_id === familyId) dishId = dish.id;
    recipeUrl ??= dish.url;
    servings ??= dish.servings;
    if (!lines)
      lines = (
        (dish.dish_ingredients as {
          name: string;
          quantity: string | null;
          pantry: boolean;
          product_id: string | null;
          position: number;
        }[]) ?? []
      )
        .sort((a, b) => a.position - b.position)
        .map((i) => ({ name: i.name, quantity: i.quantity, pantry: i.pantry, product_id: i.product_id }));
  }
  // Favoritt fra lenke eller ny oppskrift fra nettet uten ingredienser: hent dem fra siden nå
  if (!lines?.length && recipeUrl && !input.ingredients) {
    const r = await fetchRecipe(recipeUrl);
    if (!("error" in r)) {
      servings ??= r.servings;
      lines = r.ingredients
        .map((line) => parseRecipeLine(line))
        .filter((x): x is { name: string; quantity: string | null } => !!x)
        .map((x) => ({ name: x.name, quantity: x.quantity, pantry: false, product_id: null }));
    }
  }
  lines ??= [];

  const { data: existing } = await db
    .from("meal_entries")
    .select("id,title")
    .eq("family_id", familyId)
    .eq("meal_type", "dinner")
    .eq("date", input.date);
  const onDay = (existing as { id: string; title: string }[] | null) ?? [];
  const current = replace === "also" ? [] : onDay;
  if (current.length && !replace)
    return {
      date: input.date,
      error: `Det står allerede «${current.map((m) => m.title).join(", ")}» på denne dagen. Spør brukeren om middagen skal byttes ut (replace: true), eller om retten skal legges til i tillegg (also: true).`,
    };

  const products = await matchProducts(
    ctx,
    lines.filter((l) => !l.product_id),
  );

  const payload = {
    family_id: familyId,
    date: input.date,
    meal_type: "dinner",
    title: input.title.trim(),
    recipe_url: recipeUrl,
    servings,
    notes: input.notes?.trim() || null,
    source: "ai",
    dish_id: dishId,
  };

  let mealId: string;
  if (current.length) {
    mealId = current[0].id;
    // Ny middag på dagen: ingrediensene er ikke handlet ennå
    const { error } = await db
      .from("meal_entries")
      .update({ ...payload, shopped_at: null, shopped_by: null })
      .eq("id", mealId);
    if (error) return { date: input.date, error: error.message };
    // Varer fra den gamle middagen som ikke er handlet, tas ut av handlelisten
    await db.from("shopping_items").delete().eq("meal_entry_id", mealId).neq("status", "bought");
    await db.from("meal_ingredients").delete().eq("meal_entry_id", mealId);
    for (const extra of current.slice(1)) {
      await db.from("shopping_items").delete().eq("meal_entry_id", extra.id).neq("status", "bought");
      await db.from("meal_entries").delete().eq("id", extra.id);
    }
  } else {
    const { data, error } = await db
      .from("meal_entries")
      .insert({ ...payload, created_by: ctx.member.id })
      .select("id")
      .single();
    if (error) return { date: input.date, error: error.message };
    mealId = data.id;
  }

  if (lines.length) {
    const { error } = await db.from("meal_ingredients").insert(
      lines.map((l, position) => {
        const product_id = l.product_id ?? products.get(l.name.trim().toLowerCase())?.id ?? null;
        return {
          family_id: familyId,
          meal_entry_id: mealId,
          name: l.name,
          quantity: l.quantity,
          product_id,
          pantry: l.pantry || isStaple(staples, { name: l.name, product_id }),
          position,
        };
      }),
    );
    if (error) return { date: input.date, id: mealId, error: `Middagen er lagret, men ikke ingrediensene: ${error.message}` };
  }
  return {
    date: input.date,
    id: mealId,
    title: payload.title,
    replaced: current.length > 0,
    ingredients: lines.length,
  };
}

/** Forslag klare til lagring (bare tittel, lenke, kilde og begrunnelse), eller en feilmelding. */
async function suggestionRows(c: Ctx, suggestions: z.infer<typeof suggestionSchema>[]) {
  const rows = [];
  for (const [position, sg] of suggestions.entries()) {
    let url = sg.recipe_url ?? null;
    let source: string | null = null;
    if (sg.dish_id) {
      const { data: dish } = await c.db.from("dishes").select("id,url").eq("id", sg.dish_id).maybeSingle();
      if (!dish) return `Fant ikke retten «${sg.title}» i rettebanken.`;
      url ??= dish.url;
      source = "Rettebanken";
    } else if (!url) {
      return `«${sg.title}» mangler lenke til oppskriften (eller dish_id fra rettebanken).`;
    }
    if (!source && url) source = new URL(url).hostname.replace(/^www\./, "");
    rows.push({
      family_id: c.familyId,
      title: sg.title.trim(),
      recipe_url: url,
      source,
      reason: sg.reason?.trim() || null,
      dish_id: sg.dish_id ?? null,
      position,
      created_by: c.member.id,
    });
  }
  return rows;
}

/** Dagene i uken som trenger middag (ikke «borte», ikke planlagt, ikke passert). */
async function loadWeekNeeds(c: Ctx, monday: Date) {
  const from = toISO(monday);
  const to = toISO(addDays(monday, 6));
  const [{ data: meals, error }, { data: notes, error: e2 }] = await Promise.all([
    c.db
      .from("meal_entries")
      .select("date")
      .eq("family_id", c.familyId)
      .eq("meal_type", "dinner")
      .gte("date", from)
      .lte("date", to),
    c.db.from("day_notes").select("date,no_dinner").eq("family_id", c.familyId).gte("date", from).lte("date", to),
  ]);
  if (error || e2) return (error ?? e2)!.message;
  return weekNeeds(monday, meals ?? [], notes ?? [], today());
}

function summarizeDish(d: Dish, ratings: DishRating[] = [], bank?: Set<string>) {
  const r = summarize(ratings, { dishId: d.id, url: d.url });
  return {
    in_suggestion_bank: bank?.has(d.id) || undefined,
    stars: r.avg !== null ? { average: Math.round(r.avg * 10) / 10, votes: r.count } : null,
    id: d.id,
    name: d.name,
    kind: d.kind,
    category: d.category,
    favorite_link_only: d.link_only || undefined,
    shared: d.visibility === "global",
    times_used: d.times_used,
    last_used_on: d.last_used_on,
    url: d.url,
    servings: d.servings,
    minutes: d.minutes,
    ingredients: (d.dish_ingredients ?? [])
      .sort((a, b) => a.position - b.position)
      .map((i) => ({ name: i.name, quantity: i.quantity, pantry: i.pantry })),
  };
}

export function createMatplanServer(db: SupabaseClient, user: McpUser, origin: string) {
  /** Lenken AI-en avslutter svaret med, så brukeren kommer rett til forslagene. */
  const suggestionsLink = (target: AiTarget) => {
    const open_url = origin + suggestionsPath(target);
    return {
      open_url,
      reply_with: `Avslutt svaret med lenken [Åpne forslagene i Matplan](${open_url}), så brukeren kommer rett til dem.`,
    };
  };
  const server = new McpServer(
    { name: "matplan", version: "1.0.0" },
    { instructions: INSTRUCTIONS },
  );

  let ctxPromise: Promise<Ctx | string> | null = null;
  const ctx = () => (ctxPromise ??= loadContext(db, user));

  server.registerTool(
    "get_planning_context",
    {
      title: "Hent planleggingsgrunnlag",
      description:
        "Familien, medlemmenes allergier/diett/liker/liker ikke, dagskommentarer (day_notes, f.eks. «borte» eller «hockeytrening – rask middag»), middager i perioden (standard: 14 dager bakover til 21 dager frem), rettebanken, basisvarer, ukestatus for handlelisten og hvilke dager som trenger middag per uke (week_planning). Kall denne før du foreslår middager.",
      inputSchema: {
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Fra dato, YYYY-MM-DD"),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Til dato, YYYY-MM-DD"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ from, to }) => {
      const c = await ctx();
      if (typeof c === "string") return fail(c);
      const t = today();
      const start = from ?? toISO(addDays(fromISO(t), -14));
      // Hele uker, så «dager som trenger middag» stemmer også for den siste
      const end = to ?? toISO(addDays(startOfWeek(addDays(fromISO(t), 21)), 6));
      const [{ data: family }, { data: members }, { data: meals }, { data: dishes }, staples, week, ratings, { data: notes }, { data: favs }] =
        await Promise.all([
          c.db.from("families").select("id,name,default_servings,settings").eq("id", c.familyId).single(),
          c.db.from("family_members").select("*").eq("family_id", c.familyId).order("created_at"),
          c.db
            .from("meal_entries")
            .select("id,date,title,recipe_url,servings,source,dish:dishes(id,category),meal_ingredients(name,quantity,pantry)")
            .eq("family_id", c.familyId)
            .eq("meal_type", "dinner")
            .gte("date", start)
            .lte("date", end)
            .order("date"),
          c.db
            .from("dishes")
            .select("*, dish_ingredients(*)")
            .eq("family_id", c.familyId)
            .order("times_used", { ascending: false })
            .limit(200),
          loadStaples(c),
          loadWeekData(c.familyId, toISO(startOfWeek(fromISO(start))), end, c.db),
          loadRatings(c.familyId, c.db),
          c.db
            .from("day_notes")
            .select("date,note,no_dinner")
            .eq("family_id", c.familyId)
            .gte("date", t)
            .lte("date", end)
            .order("date"),
          c.db.from("family_dish_favorites").select("dish:dishes(*, dish_ingredients(*))").eq("family_id", c.familyId),
        ]);
      const favDishes = ((favs as unknown as { dish: Dish | null }[]) ?? []).map((f) => f.dish).filter((d): d is Dish => !!d);
      const bank = new Set(favDishes.map((d) => d.id));
      const own = (dishes as Dish[]) ?? [];
      // Husket fra fellesbanken (eller utenfor de 200 mest brukte) tas også med
      const allDishes = [...own, ...favDishes.filter((d) => !own.some((o) => o.id === d.id))];

      const weeks: Record<string, unknown>[] = [];
      for (let m = startOfWeek(fromISO(start)); toISO(m) <= end; m = addDays(m, 7)) {
        const ws = toISO(m);
        const we = toISO(addDays(m, 6));
        const wm = week.meals.filter((x) => x.date >= ws && x.date <= we);
        if (!wm.length) continue;
        const s = computeWeek(wm, week.ingredients, week.items, week.ordered[ws] ?? null, week.prefs);
        weeks.push({
          week: isoWeek(m),
          week_start: ws,
          dinners: wm.length,
          shopping_list: WEEK_STATE_LABEL[s.state].label,
          state: s.state,
          not_in_list: s.missing.length,
          dinners_marked_shopped: s.shoppedMealIds.length,
        });
      }

      const planning: Record<string, unknown>[] = [];
      for (let m = startOfWeek(fromISO(start > t ? start : t)); toISO(addDays(m, 6)) <= end; m = addDays(m, 7)) {
        if (toISO(m) < start && start > t) continue;
        const n = weekNeeds(m, week.meals, (notes as Pick<DayNote, "date" | "no_dinner">[]) ?? [], t);
        planning.push({
          week: isoWeek(m),
          week_start: toISO(m),
          days_needing_dinner: n.open,
          no_dinner_days: n.away,
          suggestions_wanted: n.wanted,
        });
      }

      return text({
        today: t,
        me: { id: c.member.id, name: c.member.display_name },
        family: family
          ? {
              id: family.id,
              name: family.name,
              default_servings: family.default_servings,
              planning_notes: planningNotes(family) || null,
            }
          : null,
        members: ((members as Member[]) ?? []).map((m) => ({
          name: m.display_name,
          role: m.role,
          allergies: m.allergies,
          diet: m.diet,
          likes: m.likes,
          dislikes: m.dislikes,
          notes: m.notes,
        })),
        dinners: ((meals as unknown as { recipe_url: string | null; dish: { id: string } | null }[]) ?? []).map((m) => {
          const r = summarize(ratings, { dishId: m.dish?.id, url: m.recipe_url });
          return { ...m, stars: r.avg !== null ? Math.round(r.avg * 10) / 10 : null };
        }),
        day_notes: ((notes as { date: string; note: string; no_dinner: boolean }[]) ?? []).map((n) => ({
          date: n.date,
          weekday: WEEKDAYS[(fromISO(n.date).getDay() + 6) % 7].toLowerCase(),
          note: n.note || null,
          no_dinner: n.no_dinner,
          quick: wantsQuick(n.note),
        })),
        weeks,
        week_planning: planning,
        dish_categories: DISH_CATEGORIES.map((d) => d.id),
        dish_bank: allDishes.map((d) => ({ ...summarizeDish(d, ratings, bank), own: d.family_id === c.familyId })),
        rated_recipe_links: Object.values(
          ratings
            .filter((r) => !r.dish_id && r.recipe_url)
            .reduce<Record<string, { url: string; sum: number; votes: number }>>((acc, r) => {
              const a = (acc[r.recipe_url!] ??= { url: r.recipe_url!, sum: 0, votes: 0 });
              a.sum += r.rating;
              a.votes += 1;
              return acc;
            }, {}),
        ).map((a) => ({ url: a.url, average: Math.round((a.sum / a.votes) * 10) / 10, votes: a.votes })),
        staples_usually_have: staples.map((s) => s.name),
      });
    },
  );

  server.registerTool(
    "search_dishes",
    {
      title: "Søk i rettebanken",
      description:
        "Søk i familiens rettebank og fellesbanken (retter andre familier har delt). Gir ingredienser og dish_id som kan brukes i add_dinner/save_week_plan.",
      inputSchema: {
        query: z.string().max(100).optional().describe("Søkeord i navn eller ingredienser. Tomt = alle."),
        category: z.string().optional().describe("Hovedkategori, f.eks. fisk, kylling, vegetar"),
        include_shared: z.boolean().optional().describe("Ta med fellesbanken (standard: true)"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ query, category, include_shared }) => {
      const c = await ctx();
      if (typeof c === "string") return fail(c);
      let q = c.db.from("dishes").select("*, dish_ingredients(*)").limit(300);
      q =
        include_shared === false
          ? q.eq("family_id", c.familyId)
          : q.or(`family_id.eq.${c.familyId},visibility.eq.global`);
      if (category) q = q.eq("category", category);
      const [{ data, error }, ratings] = await Promise.all([q, loadRatings(c.familyId, c.db)]);
      if (error) return fail(error.message);
      const needle = query?.trim().toLowerCase();
      const list = ((data as Dish[]) ?? [])
        .filter(
          (d) =>
            !needle ||
            d.name.toLowerCase().includes(needle) ||
            (d.dish_ingredients ?? []).some((i) => i.name.toLowerCase().includes(needle)),
        )
        .sort(
          (a, b) =>
            Number(b.family_id === c.familyId) - Number(a.family_id === c.familyId) ||
            b.times_used - a.times_used,
        )
        .slice(0, 40)
        .map((d) => ({ ...summarizeDish(d, ratings), own: d.family_id === c.familyId }));
      return text(list.length ? list : "Ingen retter funnet.");
    },
  );

  server.registerTool(
    "get_web_recipe",
    {
      title: "Les oppskrift fra lenke",
      description:
        "Leser en oppskrift fra en nettside (matprat.no, godt.no, tine.no, meny.no og andre med schema.org/Recipe): navn, porsjoner, tid og ingredienslinjer tolket til navn + mengde.",
      inputSchema: { url: z.string().url() },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ url }) => {
      const r = await fetchRecipe(url);
      if ("error" in r) return fail(r.error);
      return text({
        ...r,
        parsed_ingredients: r.ingredients
          .map((line) => parseRecipeLine(line))
          .filter((p): p is { name: string; quantity: string | null } => !!p),
      });
    },
  );

  server.registerTool(
    "add_dinner",
    {
      title: "Legg til middag",
      description:
        "Legger én middag (eller én rett) i menyen på en dato, med ingredienser. En dag kan ha flere retter, f.eks. pinnekjøtt og kålrotstappe med hver sin oppskrift: bruk also: true for å legge til en rett i tillegg. Står det noe der fra før, feiler kallet ellers med mindre replace er true. Handlelisten oppdateres ikke – bruk add_week_to_shopping_list etterpå.",
      inputSchema: {
        ...dinnerSchema.shape,
        replace: z.boolean().optional().describe("Bytt ut middagen som står på dagen fra før"),
        also: z
          .boolean()
          .optional()
          .describe("Legg retten til i tillegg til det som står på dagen (tilbehør, dessert, en rett til)"),
      },
    },
    async ({ replace, also, ...input }) => {
      const c = await ctx();
      if (typeof c === "string") return fail(c);
      const staples = await loadStaples(c);
      const r = await saveDinner(c, input, also ? "also" : (replace ?? false), staples);
      return "error" in r && r.error ? fail(r.error) : text(r);
    },
  );

  server.registerTool(
    "save_week_plan",
    {
      title: "Lagre ukesplan",
      description:
        "Lagrer flere middager i menyen på én gang (én per dato). Dager som allerede har middag hoppes over med mindre replace er true, og dager merket «trenger ikke middag» (no_dinner) hoppes alltid over. Handlelisten oppdateres ikke – bruk add_week_to_shopping_list etterpå.",
      inputSchema: {
        meals: z.array(dinnerSchema).min(1).max(21),
        replace: z.boolean().optional().describe("Bytt ut middager som står på dagene fra før"),
      },
    },
    async ({ meals, replace }) => {
      const c = await ctx();
      if (typeof c === "string") return fail(c);
      const staples = await loadStaples(c);
      const { data: away, error } = await c.db
        .from("day_notes")
        .select("date,note")
        .eq("family_id", c.familyId)
        .eq("no_dinner", true)
        .in("date", meals.map((m) => m.date));
      if (error) return fail(error.message);
      const results = [];
      for (const m of meals) {
        const skip = (away as { date: string; note: string }[]).find((n) => n.date === m.date);
        results.push(
          skip
            ? {
                date: m.date,
                error: `Dagen er merket «${skip.note || "Trenger ikke middag"}» og ble hoppet over. Vil brukeren ha middag likevel, bruk add_dinner.`,
              }
            : await saveDinner(c, m, replace ?? false, staples),
        );
      }
      return text(results);
    },
  );

  server.registerTool(
    "remove_dinner",
    {
      title: "Fjern middag",
      description:
        "Fjerner middagen på en dato fra menyen. Varer fra middagen som ikke er handlet, tas ut av handlelisten.",
      inputSchema: { date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) },
      annotations: { destructiveHint: true },
    },
    async ({ date }) => {
      const c = await ctx();
      if (typeof c === "string") return fail(c);
      const { data } = await c.db
        .from("meal_entries")
        .select("id,title")
        .eq("family_id", c.familyId)
        .eq("meal_type", "dinner")
        .eq("date", date);
      const meals = (data as { id: string; title: string }[]) ?? [];
      if (!meals.length) return fail("Ingen middag på den datoen.");
      for (const m of meals) {
        await c.db.from("shopping_items").delete().eq("meal_entry_id", m.id).neq("status", "bought");
        const { error } = await c.db.from("meal_entries").delete().eq("id", m.id);
        if (error) return fail(error.message);
      }
      return text({ removed: meals.map((m) => m.title), date });
    },
  );

  server.registerTool(
    "get_shopping_list",
    {
      title: "Hent handlelisten",
      description:
        "Handlelisten: varer å kjøpe (needed), varer familien har (have) og handlede varer siste uke (bought), med hvilken middag de hører til.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const c = await ctx();
      if (typeof c === "string") return fail(c);
      const since = new Date(Date.now() - 7 * 86400000).toISOString();
      const { data, error } = await c.db
        .from("shopping_items")
        .select("name,quantity,status,category,checked_at,meal:meal_entries(date,title)")
        .eq("family_id", c.familyId)
        .or(`status.neq.bought,checked_at.gte."${since}"`)
        .order("created_at");
      if (error) return fail(error.message);
      type Row = Pick<ShoppingItem, "name" | "quantity" | "status" | "category"> & {
        meal: { date: string; title: string } | null;
      };
      const rows = (data as unknown as Row[]) ?? [];
      const pick = (s: string) =>
        rows
          .filter((r) => r.status === s)
          .map((r) => ({
            name: r.name,
            quantity: r.quantity,
            category: r.category,
            for_dinner: r.meal ? `${r.meal.title} (${r.meal.date})` : null,
          }));
      return text({ needed: pick("needed"), have: pick("have"), bought_last_week: pick("bought") });
    },
  );

  server.registerTool(
    "add_to_shopping_list",
    {
      title: "Legg til i handlelisten",
      description:
        "Legger varer i handlelisten (utenom middagene), f.eks. melk, frukt eller pålegg. Varer til middagene legges inn med add_week_to_shopping_list.",
      inputSchema: {
        items: z
          .array(
            z.object({
              name: z.string().min(1).max(120),
              quantity: z.string().max(40).nullish().describe("F.eks. «2», «1 l», «500 g»"),
            }),
          )
          .min(1)
          .max(50),
      },
    },
    async ({ items }) => {
      const c = await ctx();
      if (typeof c === "string") return fail(c);
      const products = await matchProducts(c, items);
      const [prefs, registry] = await Promise.all([loadProductPrefs(c.familyId, c.db), loadRegistry(c.db)]);
      const { error } = await c.db.from("shopping_items").insert(
        items.map((i) => {
          // Familiens faste merkevare for den generelle varen, hvis den er valgt
          const p = shoppingProduct(
            { name: i.name.trim(), product_id: products.get(i.name.trim().toLowerCase())?.id ?? null },
            prefs,
          );
          const prod = p.product ?? products.get(i.name.trim().toLowerCase());
          return {
            family_id: c.familyId,
            name: p.name,
            quantity: i.quantity?.trim() || null,
            product_id: p.product_id,
            category: registryCategory(i.name, prod, registry),
            status: "needed",
            added_by: c.member.id,
          };
        }),
      );
      if (error) return fail(error.message);
      return text({ added: items.map((i) => i.name) });
    },
  );

  server.registerTool(
    "add_week_to_shopping_list",
    {
      title: "Legg uken i handlelisten",
      description:
        "Legger ingrediensene til ukens middager i handlelisten (samme som knappen «Legg i handlelisten» i appen). Nye varer legges inn, endrede oppdateres og varer fra middager som er fjernet tas ut.",
      inputSchema: {
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .describe("En dato i uken (YYYY-MM-DD)"),
      },
    },
    async ({ date }) => {
      const c = await ctx();
      if (typeof c === "string") return fail(c);
      const monday = startOfWeek(fromISO(date));
      const ws = toISO(monday);
      const data = await loadWeekData(c.familyId, ws, toISO(addDays(monday, 6)), c.db);
      const s = computeWeek(data.meals, data.ingredients, data.items, data.ordered[ws] ?? null, data.prefs);
      if (s.state === "empty") return fail("Ingen middager med ingredienser denne uken.");
      if (!s.missing.length && !s.changed.length && !s.removed.length)
        return text({ week: isoWeek(monday), status: WEEK_STATE_LABEL[s.state].label, changes: 0 });
      const err = await syncWeek(c.familyId, c.member.id, s, c.db);
      if (err) return fail(err);
      // Endringer etter at uken var bestilt: ikke lenger «bestilt»
      if (data.ordered[ws])
        await c.db
          .from("week_status")
          .update({ ordered_at: null, ordered_by: null, updated_at: new Date().toISOString() })
          .eq("family_id", c.familyId)
          .eq("week_start", ws);
      return text({
        week: isoWeek(monday),
        added: s.missing.map((m) => m.name),
        updated: s.changed.map((m) => m.ing.name),
        removed: s.removed.map((m) => m.item.name),
      });
    },
  );

  server.registerTool(
    "suggest_dinners",
    {
      title: "Lagre middagsforslag for en dag",
      description:
        "Lagrer 2–4 middagsforslag på en dato. De vises som kort i Matplan (bilde og tid hentes fra lenken når kortet vises), og familien velger ett med «Velg». Da blir det middagen og ingrediensene hentes fra oppskriften eller rettebanken; resten forsvinner. Svaret har en lenke til forslagene (open_url): avslutt med den. Tidligere forslag for datoen erstattes. Ber brukeren om en kategori (f.eks. fisk, kylling eller pasta), skal alle forslagene være i den, men aldri i strid med allergier eller diett. Oppgir brukeren rester de har igjen, skal alle forslagene bruke mest mulig av dem, og reason skal si hvilke rester retten bruker. Vi lagrer bare tittel, lenke, kilde og en kort begrunnelse – ikke ingredienser eller tekst fra oppskriften.",
      inputSchema: {
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Dato, YYYY-MM-DD"),
        suggestions: z
          .array(suggestionSchema)
          .min(1)
          .max(4),
      },
    },
    async ({ date, suggestions }) => {
      const c = await ctx();
      if (typeof c === "string") return fail(c);
      const base = await suggestionRows(c, suggestions);
      if (typeof base === "string") return fail(base);
      const rows = base.map((r) => ({ ...r, date }));
      await c.db.from("meal_suggestions").delete().eq("family_id", c.familyId).eq("date", date);
      const { error } = await c.db.from("meal_suggestions").insert(rows);
      if (error) return fail(error.message);
      const { data: existing } = await c.db
        .from("meal_entries")
        .select("title")
        .eq("family_id", c.familyId)
        .eq("meal_type", "dinner")
        .eq("date", date);
      const taken = ((existing as { title: string }[]) ?? []).map((m) => m.title);
      return text({
        date,
        ...(taken.length
          ? {
              warning: `Det står allerede «${taken.join(", ")}» på dagen. Forslagene vises i appen først når den middagen er fjernet (remove_dinner, hvis brukeren vil).`,
            }
          : {}),
        saved: rows.map((r) => ({ title: r.title, source: r.source })),
        note: "Forslagene vises nå på dagen i Matplan (Meny). Brukeren velger der.",
        ...suggestionsLink({ kind: "day", date }),
      });
    },
  );

  server.registerTool(
    "suggest_week_dinners",
    {
      title: "Lagre middagsforslag for en uke",
      description:
        "Lagrer middagsforslag for en hel uke uten å låse dem til dager. De vises på siden «Planlegg uken» i Matplan, der familien velger dag for hvert forslag. Lagre like mange forslag som dager som trenger middag, pluss 3 ekstra (suggestions_wanted i week_planning fra get_planning_context). Svaret har en lenke til forslagene (open_url): avslutt med den. Tidligere ukesforslag for uken erstattes. Vi lagrer bare tittel, lenke, kilde og en kort begrunnelse.",
      inputSchema: {
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("En dato i uken, YYYY-MM-DD"),
        suggestions: z
          .array(
            suggestionSchema.extend({
              suggested_date: z
                .string()
                .regex(/^\d{4}-\d{2}-\d{2}$/)
                .optional()
                .describe(
                  "Dagen retten passer best, når det er en grunn (rask rett på treningsdagen, taco på fredag). Bare et tips til brukeren.",
                ),
            }),
          )
          .min(1)
          .max(7 + EXTRA_SUGGESTIONS),
      },
    },
    async ({ date, suggestions }) => {
      const c = await ctx();
      if (typeof c === "string") return fail(c);
      const monday = startOfWeek(fromISO(date));
      const ws = toISO(monday);
      const needs = await loadWeekNeeds(c, monday);
      if (typeof needs === "string") return fail(needs);
      if (!needs.open.length)
        return fail(`Ingen dager i uke ${isoWeek(monday)} trenger middag: de er planlagt, passert eller merket «trenger ikke middag».`);
      const base = await suggestionRows(c, suggestions);
      if (typeof base === "string") return fail(base);
      const rows = base.map((r, i) => {
        const day = suggestions[i].suggested_date;
        return { ...r, week_start: ws, suggested_date: day && needs.open.includes(day) ? day : null };
      });
      const { error: e1 } = await c.db.from("week_suggestions").delete().eq("family_id", c.familyId).eq("week_start", ws);
      if (e1) return fail(e1.message);
      const { error } = await c.db.from("week_suggestions").insert(rows);
      if (error) return fail(error.message);
      return text({
        week: isoWeek(monday),
        week_start: ws,
        days_needing_dinner: needs.open,
        no_dinner_days: needs.away,
        saved: rows.map((r) => ({ title: r.title, source: r.source, suggested_date: r.suggested_date })),
        ...(rows.length < needs.wanted
          ? { warning: `Uken trenger ${needs.wanted} forslag (${needs.open.length} dager + ${EXTRA_SUGGESTIONS}), men bare ${rows.length} er lagret. Kall verktøyet på nytt med hele listen.` }
          : {}),
        note: "Forslagene vises nå i Matplan (Meny → uken → Planlegg med AI). Brukeren velger dag der.",
        ...suggestionsLink({ kind: "week", date: ws }),
      });
    },
  );

  server.registerTool(
    "set_day_note",
    {
      title: "Kommentar for en dag",
      description:
        "Setter en kommentar på en dag i ukeplanen, f.eks. «Borte – trenger ikke middag» eller «Hockeytrening – rask middag». Vises på dagen i Matplan. Tom note og no_dinner false fjerner kommentaren.",
      inputSchema: {
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Dato, YYYY-MM-DD"),
        note: z.string().max(300).optional().describe("Kort kommentar"),
        no_dinner: z.boolean().optional().describe("true = dagen trenger ikke middag (f.eks. borte)"),
      },
    },
    async ({ date, note, no_dinner }) => {
      const c = await ctx();
      if (typeof c === "string") return fail(c);
      const value = note?.trim() ?? "";
      const skip = no_dinner ?? false;
      const { error } =
        !value && !skip
          ? await c.db.from("day_notes").delete().eq("family_id", c.familyId).eq("date", date)
          : await c.db.from("day_notes").upsert({
              family_id: c.familyId,
              date,
              note: value,
              no_dinner: skip,
              updated_by: c.member.id,
              updated_at: new Date().toISOString(),
            });
      if (error) return fail(error.message);
      return text(value || skip ? { date, note: value || null, no_dinner: skip } : { date, removed: true });
    },
  );

  server.registerTool(
    "rate_dinner",
    {
      title: "Gi stjerner",
      description:
        "Gir 1–5 stjerner på en middag fra brukeren (den innloggede). Angi datoen til middagen, eller dish_id / recipe_url direkte.",
      inputSchema: {
        stars: z.number().int().min(1).max(5),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Datoen middagen ble servert"),
        dish_id: z.string().uuid().optional(),
        recipe_url: z.string().url().optional(),
      },
    },
    async ({ stars, date, dish_id, recipe_url }) => {
      const c = await ctx();
      if (typeof c === "string") return fail(c);
      let key = { dishId: dish_id ?? null, url: recipe_url ?? null };
      let title: string | null = null;
      if (date && !dish_id && !recipe_url) {
        const { data } = await c.db
          .from("meal_entries")
          .select("title,dish_id,recipe_url")
          .eq("family_id", c.familyId)
          .eq("meal_type", "dinner")
          .eq("date", date)
          .limit(1);
        const m = (data as { title: string; dish_id: string | null; recipe_url: string | null }[] | null)?.[0];
        if (!m) return fail("Ingen middag på den datoen.");
        key = { dishId: m.dish_id, url: m.recipe_url };
        title = m.title;
      }
      const err = await setRating(c.familyId, c.member.id, key, stars, c.db);
      if (err) return fail(err);
      return text({ rated: title ?? key.dishId ?? key.url, stars, by: c.member.display_name });
    },
  );

  server.registerTool(
    "remember_dinner",
    {
      title: "Husk i forslagsbanken",
      description:
        "Legger en rett eller oppskriftslenke i familiens forslagsbank («husk denne», favoritt), så den raskt kan velges i appen senere. Angi dish_id fra rettebanken, eller title + recipe_url for en oppskrift fra nettet (lagres som rett fra lenke uten ingredienser). forget: true fjerner den fra forslagsbanken.",
      inputSchema: {
        dish_id: z.string().uuid().optional(),
        title: z.string().min(1).max(200).optional().describe("Navnet på retten (for recipe_url)"),
        recipe_url: z.string().url().optional(),
        category: z.string().optional().describe("Hovedkategori, se dish_categories"),
        forget: z.boolean().optional(),
      },
    },
    async ({ dish_id, title, recipe_url, category, forget }) => {
      const c = await ctx();
      if (typeof c === "string") return fail(c);
      let id = dish_id ?? null;
      let name = title ?? null;
      if (!id && recipe_url) {
        const { data: existing } = await c.db
          .from("dishes")
          .select("id,name")
          .eq("family_id", c.familyId)
          .eq("url", recipe_url)
          .limit(1)
          .maybeSingle();
        if (existing) {
          id = existing.id;
          name = existing.name;
        } else if (forget) {
          return fail("Fant ikke lenken i forslagsbanken.");
        } else {
          if (!title) return fail("Angi title sammen med recipe_url.");
          const cat = DISH_CATEGORIES.some((d) => d.id === category) ? category : guessDishCategory(title, []);
          const { data, error } = await c.db
            .from("dishes")
            .insert({
              family_id: c.familyId,
              name: title.trim(),
              kind: "recipe",
              link_only: true,
              url: recipe_url,
              category: cat,
              created_by: c.member.id,
            })
            .select("id")
            .single();
          if (error) return fail(error.message);
          id = data.id;
        }
      }
      if (!id) return fail("Angi dish_id eller recipe_url.");
      const db = c.db.from("family_dish_favorites");
      const { error } = forget
        ? await db.delete().eq("family_id", c.familyId).eq("dish_id", id)
        : await db.upsert(
            { family_id: c.familyId, dish_id: id, created_by: c.member.id },
            { onConflict: "family_id,dish_id", ignoreDuplicates: true },
          );
      if (error) return fail(error.message);
      return text({ dish_id: id, title: name, in_suggestion_bank: !forget });
    },
  );

  return server;
}

