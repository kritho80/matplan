"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { loadRegistry, type Registry } from "@/lib/registry";
import type { Product } from "@/lib/types";

/** De generelle varene i registeret, eller null mens de lastes. */
export function useRegistry(): Registry | null {
  const [registry, setRegistry] = useState<Registry | null>(null);
  useEffect(() => {
    let active = true;
    loadRegistry(getSupabase()).then((r) => active && setRegistry(r));
    return () => {
      active = false;
    };
  }, []);
  return registry;
}

/** «Mener du …?» med alternativer fra registeret, og valget om å beholde det som ble skrevet. */
export function SpellingHint({
  name,
  options,
  onPick,
  onKeep,
}: {
  name: string;
  options: Product[];
  onPick: (p: Product) => void;
  onKeep: () => void;
}) {
  return (
    <div className="rounded-xl bg-amber-50 px-3 py-2" role="group" aria-label={`Skrivefeil i ${name}?`}>
      <p className="text-sm text-amber-900">«{name}» finnes ikke i vareregisteret. Mener du:</p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {options.map((p) => (
          <button
            key={p.id}
            type="button"
            className="min-h-11 rounded-full border border-brand-600 bg-white px-4 text-sm font-medium text-brand-800"
            onClick={() => onPick(p)}
          >
            {p.name}
          </button>
        ))}
        <button type="button" className="min-h-11 px-2 text-sm text-stone-600" onClick={onKeep}>
          Behold «{name}»
        </button>
      </div>
    </div>
  );
}
