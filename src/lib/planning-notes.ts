import type { Family } from "@/lib/types";

/** Familiens faste regler for planleggingen (fritekst i Familie → Planlegging), lagret i families.settings. */
export function planningNotes(family: Pick<Family, "settings"> | null | undefined): string {
  const v = family?.settings?.planning_notes;
  return typeof v === "string" ? v.trim() : "";
}

const DAYS = ["mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag", "søndag"];

/**
 * Enkle faste dager fra teksten, f.eks. «taco hver fredag» eller «fredag: pizza» → { 4: ["taco"] } (0 = mandag).
 * Brukes til å løfte fram passende retter i ✨-forslagene.
 */
export function fixedDays(notes: string): Record<number, string[]> {
  const out: Record<number, string[]> = {};
  const text = notes.toLowerCase();
  DAYS.forEach((day, i) => {
    const add = (w: string | undefined) => {
      const word = w?.trim();
      if (word && word.length >= 3) (out[i] ??= []).push(word);
    };
    for (const m of text.matchAll(new RegExp(`([\\p{L}]+)\\s+(?:hver|på|om)\\s+${day}(?:er)?`, "gu"))) add(m[1]);
    for (const m of text.matchAll(new RegExp(`${day}(?:er)?\\s*[:=-]\\s*([\\p{L}]+)`, "gu"))) add(m[1]);
  });
  return out;
}
