"use client";

import { useEffect, useMemo, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { computeLeftovers } from "@/lib/leftovers";
import { loadRegistry, type Registry } from "@/lib/registry";
import type { loadWeekData } from "@/lib/week-sync";

/** Det som blir til overs av ukens innkjøp, eller null mens uken og vareregisteret hentes. */
export function useLeftovers(data: Awaited<ReturnType<typeof loadWeekData>> | null) {
  const [registry, setRegistry] = useState<Registry | null>(null);
  useEffect(() => {
    loadRegistry(getSupabase()).then(setRegistry);
  }, []);
  return useMemo(
    () =>
      data && registry
        ? computeLeftovers(data.meals, data.ingredients, data.items, data.prefs, registry)
        : null,
    [data, registry],
  );
}
