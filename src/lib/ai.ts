import { getSupabase } from "@/lib/supabase/client";

/** Et AI-forslag til middag (fra /api/ai/suggest). */
export type AiSuggestion = {
  name: string;
  category: string;
  why: string;
  minutes: number;
  ingredients: { name: string; quantity: string }[];
};

/** Har familien lagt inn en API-nøkkel? Gir de siste tegnene, ellers null. */
export async function loadAiKeyHint(
  familyId: string,
): Promise<string | null | false> {
  const { data } = await getSupabase()
    .from("family_ai_settings")
    .select("key_hint")
    .eq("family_id", familyId)
    .maybeSingle();
  return data ? ((data.key_hint as string | null) ?? "") : false;
}

export async function fetchAiSuggestions(
  familyId: string,
  date: string,
): Promise<{ suggestions?: AiSuggestion[]; error?: string }> {
  try {
    const res = await fetch("/api/ai/suggest", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ familyId, date }),
    });
    return await res.json();
  } catch {
    return { error: "Fikk ikke kontakt med serveren." };
  }
}

export async function saveAiKey(
  familyId: string,
  apiKey: string | null,
): Promise<{ hint?: string | null; error?: string }> {
  try {
    const res = await fetch("/api/ai/key", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ familyId, apiKey }),
    });
    return await res.json();
  } catch {
    return { error: "Fikk ikke kontakt med serveren." };
  }
}
