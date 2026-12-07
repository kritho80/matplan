import { NextResponse, type NextRequest } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { createSupabaseServer } from "@/lib/supabase/server";
import { open } from "@/lib/server/secret-box";
import { DISH_CATEGORIES } from "@/lib/dish-categories";
import { WEEKDAYS, addDays, fromISO, toISO } from "@/lib/dates";
import type { Member } from "@/lib/types";

/**
 * AI-forslag til middag for én dag, med husstandens egen Anthropic-nøkkel.
 * Nøkkelen dekrypteres bare her på serveren.
 */

const CATEGORY_IDS = DISH_CATEGORIES.map((c) => c.id) as [string, ...string[]];

const SuggestionSchema = z.object({
  suggestions: z
    .array(
      z.object({
        name: z.string().describe("Navnet på retten, kort, på norsk"),
        category: z.enum(CATEGORY_IDS),
        why: z
          .string()
          .describe(
            "Én kort setning om hvorfor den passer akkurat denne dagen",
          ),
        minutes: z
          .number()
          .int()
          .describe("Omtrentlig tid fra start til bord, i minutter"),
        ingredients: z
          .array(
            z.object({
              name: z
                .string()
                .describe(
                  "Vare slik den heter i norsk butikk, f.eks. «Kjøttdeig», «Lettmelk»",
                ),
              quantity: z
                .string()
                .describe(
                  "Mengde for hele husstanden, f.eks. «400 g», «2 stk», «1 boks». Tom hvis uviktig.",
                ),
            }),
          )
          .describe("Varene som trengs, også basisvarer som salt og olje"),
      }),
    )
    .describe("Nøyaktig tre ulike forslag"),
});

const SYSTEM = `Du er middagsplanleggeren i appen Matplan for en norsk familie.
Du foreslår tre ulike middager for én bestemt dag. Svar alltid på norsk bokmål.

Regler:
- Allergier er absolutte: foreslå aldri noe som inneholder et allergen noen i familien har, heller ikke spor av det.
- Unngå det noen ikke liker, og følg diett (f.eks. vegetar) for hele måltidet når den er oppgitt.
- Ikke foreslå noe som er servert de siste to ukene, og ikke samme hovedråvare (kategori) som dagen før eller etter.
- De tre forslagene skal være ulike: forskjellig kategori og gjerne ulikt kjøkken.
- Hverdager (mandag–torsdag) bør være raske (under 40 minutter). Fredag til søndag kan være mer kos eller ta lengre tid.
- Bruk vanlige varer fra norske dagligvarebutikker. Oppgi mengder for antall porsjoner som er oppgitt.
- Familiens egne retter er nevnt for å vise smaken deres. Du kan foreslå én av dem hvis den passer godt, men minst to forslag skal være nye.`;

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: "Ikke innlogget" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    familyId?: string;
    date?: string;
  } | null;
  const familyId = body?.familyId;
  const date = body?.date;
  if (!familyId || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    return NextResponse.json(
      { error: "Mangler familie eller dato" },
      { status: 400 },
    );

  // RLS: bare medlemmer ser innstillingene
  const { data: settings } = await supabase
    .from("family_ai_settings")
    .select("key_ciphertext")
    .eq("family_id", familyId)
    .maybeSingle();
  if (!settings)
    return NextResponse.json(
      { error: "Ingen API-nøkkel er lagt inn for familien." },
      { status: 400 },
    );
  let apiKey: string;
  try {
    apiKey = open(settings.key_ciphertext as string);
  } catch {
    return NextResponse.json(
      {
        error: "Kunne ikke lese nøkkelen. Legg den inn på nytt under Familie.",
      },
      { status: 500 },
    );
  }

  const d0 = fromISO(date);
  const [
    { data: family },
    { data: members },
    { data: meals },
    { data: dishes },
  ] = await Promise.all([
    supabase
      .from("families")
      .select("name,default_servings")
      .eq("id", familyId)
      .single(),
    supabase
      .from("family_members")
      .select("display_name,role,allergies,likes,dislikes,diet")
      .eq("family_id", familyId),
    supabase
      .from("meal_entries")
      .select("date,title")
      .eq("family_id", familyId)
      .eq("meal_type", "dinner")
      .gte("date", toISO(addDays(d0, -14)))
      .lte("date", toISO(addDays(d0, 14)))
      .order("date"),
    supabase
      .from("dishes")
      .select("name,times_used")
      .eq("family_id", familyId)
      .order("times_used", { ascending: false })
      .limit(40),
  ]);

  const weekday = WEEKDAYS[(d0.getDay() + 6) % 7];
  const people = ((members as Partial<Member>[]) ?? [])
    .map((m) => {
      const parts = [
        m.role === "child" ? "barn" : "voksen",
        m.allergies?.length ? `allergier: ${m.allergies.join(", ")}` : null,
        m.diet ? `diett: ${m.diet}` : null,
        m.likes?.length ? `liker: ${m.likes.join(", ")}` : null,
        m.dislikes?.length ? `liker ikke: ${m.dislikes.join(", ")}` : null,
      ].filter(Boolean);
      return `- ${m.display_name} (${parts.join("; ")})`;
    })
    .join("\n");
  const plan = ((meals as { date: string; title: string }[]) ?? [])
    .filter((m) => m.date !== date)
    .map((m) => {
      const d = fromISO(m.date);
      return `- ${WEEKDAYS[(d.getDay() + 6) % 7]} ${m.date}: ${m.title}`;
    })
    .join("\n");
  const bank = ((dishes as { name: string }[]) ?? [])
    .map((d) => d.name)
    .join(", ");

  const prompt = `Foreslå middag for ${weekday} ${date}.
Porsjoner: ${family?.default_servings ?? 4}

Familien:
${people || "- (ingen opplysninger)"}

Middager to uker før og etter:
${plan || "- (ingen)"}

Familiens egne retter:
${bank || "(ingen ennå)"}`;

  const client = new Anthropic({ apiKey });
  try {
    const response = await client.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      output_config: {
        effort: "low",
        format: zodOutputFormat(SuggestionSchema),
      },
      system: SYSTEM,
      messages: [{ role: "user", content: prompt }],
    });
    if (response.stop_reason === "refusal")
      return NextResponse.json(
        { error: "AI-en ville ikke svare på denne. Prøv igjen." },
        { status: 502 },
      );
    const out = response.parsed_output;
    if (!out)
      return NextResponse.json(
        { error: "Fikk et uventet svar fra AI-en. Prøv igjen." },
        { status: 502 },
      );
    return NextResponse.json({ suggestions: out.suggestions.slice(0, 3) });
  } catch (e) {
    if (
      e instanceof Anthropic.AuthenticationError ||
      e instanceof Anthropic.PermissionDeniedError
    )
      return NextResponse.json(
        {
          error:
            "API-nøkkelen virker ikke lenger. Legg inn en ny under Familie.",
        },
        { status: 400 },
      );
    if (e instanceof Anthropic.RateLimitError)
      return NextResponse.json(
        { error: "For mange forespørsler akkurat nå. Prøv igjen om litt." },
        { status: 429 },
      );
    if (e instanceof Anthropic.BadRequestError) {
      console.error("[ai] bad request", e.message);
      return NextResponse.json(
        {
          error:
            "AI-tjenesten avviste forespørselen (sjekk kreditt på kontoen).",
        },
        { status: 502 },
      );
    }
    if (e instanceof Anthropic.APIError)
      return NextResponse.json(
        { error: `AI-tjenesten svarte ${e.status}. Prøv igjen.` },
        { status: 502 },
      );
    console.error("[ai]", e);
    return NextResponse.json(
      { error: "Fikk ikke kontakt med AI-tjenesten." },
      { status: 502 },
    );
  }
}
