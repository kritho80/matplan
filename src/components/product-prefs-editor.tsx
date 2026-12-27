"use client";

import { Icon } from "@/components/icon";
import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { BrandSheet } from "@/components/brand-sheet";
import { GenericPicker } from "@/components/generic-picker";
import { ProductThumb } from "@/components/product-thumb";
import { productLabel, productSubtitle } from "@/lib/products";
import { setProductPref } from "@/lib/product-prefs";
import type { Product } from "@/lib/types";

type PrefRow = { generic: Product; product: Product };

/**
 * Familie-siden: familiens faste merkevarer per generell vare (f.eks. Lettmelk → Tine Ekstra lett 1,75 l).
 * Tom liste = handlelisten bruker den generelle varen.
 */
export function ProductPrefsEditor() {
  const { family, me } = useFamily();
  const [rows, setRows] = useState<PrefRow[] | null>(null);
  const [open, setOpen] = useState<Product | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await getSupabase()
      .from("family_product_prefs")
      .select(
        "generic:products!family_product_prefs_generic_id_fkey(*), product:products!family_product_prefs_product_id_fkey(*)",
      )
      .eq("family_id", family.id);
    const list = ((data as unknown as PrefRow[]) ?? []).filter((r) => r.generic && r.product);
    list.sort((a, b) => a.generic.name.localeCompare(b.generic.name, "nb"));
    setRows(list);
  }, [family.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function choose(generic: Product, p: Product) {
    setError(null);
    const err = await setProductPref(family.id, me.id, generic, p);
    if (err) setError(err);
    load();
  }

  async function remove(generic: Product) {
    setRows((prev) => prev?.filter((r) => r.generic.id !== generic.id) ?? null);
    await getSupabase().from("family_product_prefs").delete().eq("family_id", family.id).eq("generic_id", generic.id);
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-stone-500">
        Retter bruker generelle varer som «Lettmelk». Her velger dere hvilket merke det blir i handlelisten. Står en vare
        ikke her, brukes den generelle varen.
      </p>
      {rows && rows.length > 0 && (
        <ul className="card divide-y divide-stone-100">
          {rows.map((r) => (
            <li key={r.generic.id} className="flex items-center gap-3 px-3 py-2">
              <ProductThumb product={r.product} size={36} />
              <button type="button" className="min-w-0 flex-1 py-1 text-left" onClick={() => setOpen(r.generic)}>
                <span className="block truncate text-xs text-stone-500">{r.generic.name}</span>
                <span className="block truncate">{productLabel(r.product)}</span>
                <span className="block truncate text-xs text-stone-400">{productSubtitle(r.product)}</span>
              </button>
              <button type="button" className="btn-ghost text-sm text-stone-500" onClick={() => remove(r.generic)} aria-label={`Fjern valget for ${r.generic.name}`}>
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <GenericPicker
          value={null}
          onChange={(g) => {
            if (!g) return;
            setAdding(false);
            setOpen(g);
          }}
        />
      ) : (
        <button type="button" className="btn-secondary w-full" onClick={() => setAdding(true)}>
          + Velg merke for en vare
        </button>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <BrandSheet
        generic={open}
        current={open ? (rows?.find((r) => r.generic.id === open.id)?.product ?? open) : null}
        preferredId={open ? (rows?.find((r) => r.generic.id === open.id)?.product.id ?? null) : null}
        alwaysRemember
        onClose={() => setOpen(null)}
        onChoose={(p) => (open ? choose(open, p) : undefined)}
      />
    </div>
  );
}
