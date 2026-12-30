import { fromISO, startOfWeek, toISO } from "@/lib/dates";

/** Det familien har bedt AI-en om forslag til: én dag, eller en hel uke (en dato i uken). */
export type AiTarget = { kind: "day" | "week"; date: string };
export type AiRequest = AiTarget & { familyId: string; at: number };

const KEY = "matplan.aiRequest";
/** Så lenge venter vi på forslagene. Etter det åpnes de ikke av seg selv. */
const MAX_AGE = 6 * 60 * 60 * 1000;

/** Husk (bare på denne enheten) at brukeren gikk til AI-en, så forslagene kan åpnes når de er klare. */
export function rememberAiRequest(familyId: string, target: AiTarget) {
  localStorage.setItem(KEY, JSON.stringify({ ...target, familyId, at: Date.now() } satisfies AiRequest));
}

export function pendingAiRequest(familyId: string): AiRequest | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? "null") as AiRequest | null;
    return r && r.familyId === familyId && Date.now() - r.at < MAX_AGE ? r : null;
  } catch {
    return null;
  }
}

export function clearAiRequest() {
  localStorage.removeItem(KEY);
}

/** Siden der forslagene vises. `forslag` gjør at uken ruller til dagen. */
export function suggestionsPath({ kind, date }: AiTarget) {
  const monday = toISO(startOfWeek(fromISO(date)));
  return kind === "week" ? `/meny/${monday}/planlegg` : `/meny/${monday}?forslag=${date}`;
}
