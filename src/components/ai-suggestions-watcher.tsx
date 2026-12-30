"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { useFamily } from "@/components/family-provider";
import { getSupabase } from "@/lib/supabase/client";
import {
  clearAiRequest,
  pendingAiRequest,
  suggestionsPath,
  type AiRequest,
  type AiTarget,
} from "@/lib/ai-request";
import { useOnVisible } from "@/lib/use-on-visible";

const POLL_MS = 4000;
/** Etter dette sjekker vi bare når appen åpnes igjen. */
const POLL_FOR_MS = 20 * 60_000;
/** Klokken på mobilen kan gå litt foran serverens. */
const CLOCK_SLACK_MS = 60_000;

/** Er forslagene brukeren ba om, lagret etter at de gikk til AI-en? */
async function isReady(r: AiRequest) {
  const since = new Date(r.at - CLOCK_SLACK_MS).toISOString();
  const db = getSupabase();
  const { data } = await (r.kind === "day"
    ? db.from("meal_suggestions").select("id").eq("family_id", r.familyId).eq("date", r.date).gt("created_at", since).limit(1)
    : db.from("week_suggestions").select("id").eq("family_id", r.familyId).eq("week_start", r.date).gt("created_at", since).limit(1));
  return !!data?.length;
}

/** Brukeren skriver eller har et ark åpent som ikke handler om AI-forslag: ikke bytt side. */
function isBusy() {
  if (document.querySelector("[data-ai-plan]")) return false;
  return !!document.querySelector("[role=dialog]") || !!document.activeElement?.matches("input, textarea, select");
}

/**
 * Åpner forslagssiden når AI-en er ferdig: når brukeren kommer tilbake fra Claude eller ChatGPT,
 * eller mens Matplan står åpen. Venter bare på forslag det er bedt om fra denne enheten.
 */
export function AiSuggestionsWatcher() {
  const { family } = useFamily();
  const router = useRouter();
  const [ready, setReady] = useState<AiTarget | null>(null);

  const open = useCallback(
    (t: AiTarget) => {
      setReady(null);
      const path = suggestionsPath(t);
      // Ukesiden henter selv nye forslag, og valgene som er gjort der skal ikke forsvinne
      if (t.kind === "week" && location.pathname === path) return;
      // n: siden åpnes på nytt også når den allerede vises
      router.push(t.kind === "day" ? `${path}&n=${Date.now()}` : path);
    },
    [router],
  );

  const check = useCallback(async () => {
    const request = pendingAiRequest(family.id);
    if (!request || document.visibilityState !== "visible") return;
    if (!(await isReady(request))) return;
    // Et nytt spørsmål, eller en annen sjekk, kan ha kommet i mellomtiden
    if (pendingAiRequest(family.id)?.at !== request.at) return;
    clearAiRequest();
    if (isBusy()) setReady(request);
    else open(request);
  }, [family.id, open]);

  useOnVisible(check);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    check();
    const timer = setInterval(() => {
      const request = pendingAiRequest(family.id);
      if (request && Date.now() - request.at < POLL_FOR_MS) check();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [check, family.id]);

  if (!ready) return null;
  return (
    <div className="fixed inset-x-4 top-[calc(env(safe-area-inset-top)+0.75rem)] z-50 mx-auto flex max-w-md items-center gap-2 rounded-full bg-brand-600 py-1.5 pr-1.5 pl-5 text-white shadow-[0_8px_24px_rgb(0_0_0/0.18)]">
      <button type="button" className="min-h-11 flex-1 text-left font-semibold" onClick={() => open(ready)}>
        Forslagene er klare. Vis dem
      </button>
      <button
        type="button"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/20"
        onClick={() => setReady(null)}
        aria-label="Lukk"
      >
        <Icon name="close" />
      </button>
    </div>
  );
}
