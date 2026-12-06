"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { ProductSuggestions } from "@/components/product-picker";
import { ProductThumb } from "@/components/product-thumb";
import { loadStaples } from "@/lib/staples";
import { productLabel } from "@/lib/products";
import type { FamilyStaple, Product } from "@/lib/types";

/** Familie-siden: husstandens basisvarer, som merkes «Har» når de dukker opp i en middag. */
export function StaplesEditor() {
  const { family, me } = useFamily();
  const [staples, setStaples] = useState<FamilyStaple[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadStaples(family.id).then(setStaples);
  }, [family.id]);

  async function add(name: string, product: Product | null) {
    setQ("");
    setError(null);
    const { data, error } = await getSupabase()
      .from("family_staples")
      .insert({ family_id: family.id, name, product_id: product?.id ?? null, created_by: me.id })
      .select("*, product:products(*)")
      .single();
    if (error) {
      setError(error.code === "23505" ? `«${name}» står allerede på listen.` : error.message);
      return;
    }
    setStaples((prev) => [...(prev ?? []), data as FamilyStaple].sort((a, b) => a.name.localeCompare(b.name, "nb")));
  }

  async function remove(s: FamilyStaple) {
    setStaples((prev) => (prev ?? []).filter((x) => x.id !== s.id));
    await getSupabase().from("family_staples").delete().eq("id", s.id);
  }

  return (
    <div className="card space-y-3 p-4">
      <p className="text-sm text-stone-500">
        Varer dere nesten alltid har hjemme. Når en middag trenger en av dem, legges den på handlelisten som «Har», så den ikke blir kjøpt
        unødvendig.
      </p>
      {staples === null ? (
        <p className="text-sm text-stone-400">Laster …</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {staples.map((s) => (
            <li key={s.id} className="flex items-center gap-1.5 rounded-full border border-stone-200 py-1 pr-1 pl-1.5 text-sm">
              <ProductThumb product={s.product ?? { name: s.name, image_url: null }} size={22} />
              <span>{s.name}</span>
              <button className="flex h-7 w-7 items-center justify-center rounded-full text-stone-400 active:bg-stone-100" onClick={() => remove(s)} aria-label={`Fjern ${s.name}`}>
                ✕
              </button>
            </li>
          ))}
          {staples.length === 0 && <li className="text-sm text-stone-400">Ingen basisvarer ennå.</li>}
        </ul>
      )}
      <div className="rounded-xl border border-stone-200">
        <input
          className="w-full rounded-xl px-3 py-3 outline-none"
          placeholder="+ Legg til basisvare, f.eks. jasminris"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && q.trim()) {
              e.preventDefault();
              add(q.trim(), null);
            }
          }}
          aria-label="Legg til basisvare"
        />
        {q.trim().length >= 2 && (
          <div className="border-t border-stone-100">
            <ProductSuggestions
              q={q}
              onPick={(p) => add(productLabel(p), p)}
              onNewProduct={(n) => add(n, null)}
              onFreeText={(t) => add(t, null)}
              freeTextLabel={(t) => `Legg til «${t}»`}
              hideNewProduct
            />
          </div>
        )}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
