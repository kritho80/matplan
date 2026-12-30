import { WEEKDAYS, addDays, toISO } from "@/lib/dates";
import type { DayNote } from "@/lib/types";

/** Så mange forslag ut over dagene som trenger middag, så familien har noe å velge mellom. */
export const EXTRA_SUGGESTIONS = 3;

export type WeekNeeds = {
  /** Dager som trenger middag: ikke passert, ingen middag fra før og ikke merket «trenger ikke middag» */
  open: string[];
  /** Kommende dager uten middag som er merket «trenger ikke middag» (borte, spiser ute) */
  away: string[];
  /** Antall forslag for uken: ledige dager + 3 */
  wanted: number;
};

export function weekNeeds(
  monday: Date,
  meals: { date: string }[],
  notes: Pick<DayNote, "date" | "no_dinner">[],
  today: string,
): WeekNeeds {
  const free = WEEKDAYS.map((_, i) => toISO(addDays(monday, i))).filter(
    (d) => d >= today && !meals.some((m) => m.date === d),
  );
  const isAway = (d: string) => notes.some((n) => n.date === d && n.no_dinner);
  const open = free.filter((d) => !isAway(d));
  return { open, away: free.filter(isAway), wanted: open.length ? open.length + EXTRA_SUGGESTIONS : 0 };
}
