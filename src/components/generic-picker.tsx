"use client";

import { useEffect, useState } from "react";
import { searchGenericProducts } from "@/lib/products";
import type { Product } from "@/lib/types";

/** Velg hvilken generell vare (f.eks. «Lettmelk») en merkevare hører til. */
export function GenericPicker({
  value,
  onChange,
  initialQuery = "",
}: {
  value: Product | null;
  onChange: (p: Product | null) => void;
  initialQuery?: string;
}) {
  const [q, setQ] = useState(initialQuery);
  const [hits, setHits] = useState<Product[]>([]);

  useEffect(() => {
    if (value) return;
    let alive = true;
    const t = setTimeout(async () => {
      const res = await searchGenericProducts(q);
      if (alive) setHits(res);
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, value]);

  if (value)
    return (
      <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2">
        <span className="min-w-0 flex-1 truncate">{value.name}</span>
        <button
          type="button"
          className="-my-2 px-2 py-2 text-sm text-stone-500"
          onClick={() => {
            setQ(value.name);
            onChange(null);
          }}
        >
          Bytt
        </button>
      </div>
    );
  return (
    <div className="rounded-lg border border-stone-200 bg-white">
      <input
        className="w-full rounded-lg px-3 py-2.5 outline-none"
        placeholder="Søk, f.eks. lettmelk"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Generell vare"
      />
      {q.trim().length >= 2 && (
        <ul className="divide-y divide-stone-100 border-t border-stone-100">
          {hits.map((p) => (
            <li key={p.id}>
              <button type="button" className="w-full px-3 py-2.5 text-left text-sm active:bg-stone-50" onClick={() => onChange(p)}>
                {p.name}
              </button>
            </li>
          ))}
          {!hits.length && <li className="px-3 py-2.5 text-sm text-stone-500">Ingen generell vare heter det.</li>}
        </ul>
      )}
    </div>
  );
}
