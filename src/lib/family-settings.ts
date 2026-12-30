import { getSupabase } from "@/lib/supabase/client";

let queue: Promise<unknown> = Promise.resolve();

/**
 * Lagrer ett felt i families.settings. Leser innstillingene på nytt først og lagrer én om gangen, så to endringer
 * rett etter hverandre ikke skriver over hverandre. Svarer med en feilmelding, eller null når det gikk bra.
 */
export function saveFamilySetting(familyId: string, key: string, value: unknown): Promise<string | null> {
  const run = async () => {
    const supabase = getSupabase();
    const { data, error } = await supabase.from("families").select("settings").eq("id", familyId).single();
    if (error) return error.message;
    const { error: e2 } = await supabase
      .from("families")
      .update({ settings: { ...(data.settings as Record<string, unknown>), [key]: value } })
      .eq("id", familyId);
    return e2?.message ?? null;
  };
  const result = queue.then(run, run);
  queue = result.catch(() => null);
  return result;
}
