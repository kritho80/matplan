import { getSupabase } from "@/lib/supabase/client";
import type { FamilyStaple } from "@/lib/types";

/** Henter husstandens basisvarer. Første gang fylles listen fra den globale standardlisten. */
export async function loadStaples(familyId: string): Promise<FamilyStaple[]> {
  const supabase = getSupabase();
  await supabase.rpc("ensure_family_staples", { fid: familyId });
  const { data } = await supabase.from("family_staples").select("*, product:products(*)").eq("family_id", familyId).order("name");
  return (data as FamilyStaple[]) ?? [];
}

function norm(s: string) {
  return s
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Er ingrediensen en basisvare? Treff på samme produkt, samme navn,
 * eller at basisvaren står som eget ord i navnet (f.eks. «Grovt salt» → «Salt», men ikke «Saltstenger»).
 */
export function isStaple(staples: FamilyStaple[], line: { name: string; product_id?: string | null }) {
  const name = ` ${norm(line.name)} `;
  return staples.some((s) => {
    if (line.product_id && s.product_id === line.product_id) return true;
    const n = norm(s.name);
    return n.length >= 3 && name.includes(` ${n} `);
  });
}
