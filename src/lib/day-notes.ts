import type { DayNote } from "@/lib/types";

/** Hurtigvalg i dagskommentaren. */
export const DAY_NOTE_PRESETS: { label: string; note: string; noDinner?: boolean }[] = [
  { label: "✈️ Borte", note: "Borte – trenger ikke middag", noDinner: true },
  { label: "🏒 Trening", note: "Trening – rask middag" },
  { label: "⏱️ Lite tid", note: "Lite tid – rask middag" },
  { label: "🎉 Gjester", note: "Gjester til middag" },
  { label: "🍕 Spiser ute", note: "Spiser ute", noDinner: true },
];

/** Tyder kommentaren på at middagen må gå fort? («trening», «rask», «lite tid» …) */
export function wantsQuick(note: string | null | undefined): boolean {
  return /\b(rask|raskt|kjapp|kjapt|lite tid|dårlig tid|trening|hockey|fotball|håndball|kamp|turn|svømming)/iu.test(
    note ?? "",
  );
}

/** Raske retter: ferdigrett, eller 30 minutter eller mindre. */
export const QUICK_MINUTES = 30;

export function noteFor(notes: DayNote[], date: string): DayNote | undefined {
  return notes.find((n) => n.date === date);
}
