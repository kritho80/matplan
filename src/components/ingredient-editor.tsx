"use client";

import { Icon } from "@/components/icon";
import { useState } from "react";
import { parseItemLine } from "@/lib/items";
import type { IngredientDraft } from "@/lib/dishes";
import { productLabel, productSubtitle } from "@/lib/products";
import type { Product } from "@/lib/types";
import { ProductForm } from "@/components/product-form";
import { ProductThumb } from "@/components/product-thumb";
import { ProductPicker } from "@/components/product-picker";
import { SpellingHint, useRegistry } from "@/components/spelling-hint";
import { matchLine, registryName, suggestSpelling } from "@/lib/registry";
import { useAllergyCheck } from "@/components/allergy-name";

/**
 * Ingredienslinjer for en rett. Hver linje kan knyttes til et produkt i det felles produktregisteret.
 * «Legg til ingrediens» søker i registeret (og Kassalapp når det er satt opp) mens du skriver.
 */
export function IngredientEditor({
  value,
  onChange,
  firstLabel,
  isBasis,
}: {
  value: IngredientDraft[];
  onChange: (v: IngredientDraft[]) => void;
  firstLabel?: string;
  /** Er linjen en av husstandens basisvarer? Viser da en liten «Basis»-etikett. */
  isBasis?: (row: IngredientDraft) => boolean;
}) {
  const allergyCheck = useAllergyCheck();
  const registry = useRegistry();
  /** Navn brukeren har valgt å beholde selv om de ligner på noe i registeret */
  const [kept, setKept] = useState<string[]>([]);
  /** Linjen brukeren skriver i nå. Vi spør ikke om skrivefeil før hen er ferdig. */
  const [focused, setFocused] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [newProductName, setNewProductName] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulk, setBulk] = useState("");

  function update(i: number, patch: Partial<IngredientDraft>) {
    onChange(value.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));
  }

  function addProduct(p: Product) {
    onChange([
      ...value,
      {
        name: productLabel(p),
        quantity: "1",
        pantry: false,
        product_id: p.id,
        product: p,
      },
    ]);
    setPicking(false);
    setNewProductName(null);
  }

  /** «Mener du …?» for linjer uten produkt som ligner på noe i registeret. */
  function spellingOptions(row: IngredientDraft): Product[] {
    if (!registry || row.product_id || kept.includes(row.name)) return [];
    return suggestSpelling(row.name, registry);
  }

  /** Kobler linjen til den generelle varen når navnet finnes i registeret (også med annen skrivemåte). */
  function toDraft(p: { name: string; quantity: string | null }): IngredientDraft {
    const product = registry ? matchLine(p, registry) : null;
    return {
      name: registryName(p.name, product),
      quantity: p.quantity,
      pantry: false,
      product_id: product?.id ?? null,
      product,
    };
  }

  function addFreeText(text: string) {
    const parsed = parseItemLine(text);
    if (parsed)
      onChange([...value, toDraft(parsed)]);
    setPicking(false);
  }

  function addBulk() {
    const parsed = bulk
      .split("\n")
      .map(parseItemLine)
      .filter((x): x is NonNullable<typeof x> => !!x)
      .map(toDraft);
    if (parsed.length) onChange([...value, ...parsed]);
    setBulk("");
    setBulkOpen(false);
  }

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <ul className="divide-y divide-stone-100 card">
          {value.map((row, i) =>
            editing === i && row.product ? (
              <li key={i} className="p-2">
                <ProductForm
                  product={row.product}
                  onCancel={() => setEditing(null)}
                  onSaved={(p) => {
                    update(i, {
                      product: p,
                      product_id: p.id,
                      name: productLabel(p),
                    });
                    setEditing(null);
                  }}
                />
              </li>
            ) : (
              <li key={i} className="px-2 py-2">
                <div className="flex items-center gap-2">
                  <ProductThumb
                    product={
                      row.product ??
                      (row.name.trim()
                        ? { name: row.name, image_url: null }
                        : null)
                    }
                    size={36}
                  />
                  <div className="min-w-0 flex-1">
                    {row.product ? (
                      <button
                        type="button"
                        className="block w-full text-left"
                        onClick={() => setEditing(i)}
                        title="Vis eller endre produktet"
                      >
                        <span
                          className={`block truncate ${allergyCheck(row.name, row.product?.allergens).bold ? "font-bold" : ""}`}
                          title={allergyCheck(row.name, row.product?.allergens).title}
                        >
                          {row.name}
                        </span>
                      </button>
                    ) : (
                      <input
                        className={`w-full rounded-lg px-1 py-1 outline-none focus:bg-stone-50 ${allergyCheck(row.name).bold ? "font-bold" : ""}`}
                        title={allergyCheck(row.name).title}
                        placeholder={i === 0 && firstLabel ? firstLabel : "Ingrediens"}
                        value={row.name}
                        onChange={(e) => update(i, { name: e.target.value })}
                        onFocus={() => setFocused(i)}
                        onBlur={() => setFocused(null)}
                        aria-label="Ingrediens"
                      />
                    )}
                    {(row.product || isBasis?.(row)) && (
                      <div className={`flex min-w-0 items-center gap-1.5 ${row.product ? "" : "px-1"}`}>
                        {isBasis?.(row) && (
                          <span
                            className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] leading-none font-semibold text-amber-800"
                            title="Basisvare – står på husstandens basisliste"
                          >
                            Basis
                          </span>
                        )}
                        {row.product && (
                          <button
                            type="button"
                            className="min-w-0 truncate text-left text-xs text-stone-500"
                            onClick={() => setEditing(i)}
                          >
                            {[
                              productSubtitle(row.product),
                              row.product.allergens.length ? `Allergener: ${row.product.allergens.join(", ")}` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "Produkt"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <input
                    className="w-16 shrink-0 rounded-lg bg-fill px-1.5 py-2 text-center text-sm text-stone-700 outline-none focus:ring-2 focus:ring-brand-500"
                    placeholder={row.product ? "Antall" : "Mengde"}
                    value={row.quantity ?? ""}
                    onChange={(e) => update(i, { quantity: e.target.value })}
                    aria-label={row.product ? "Antall" : "Mengde"}
                  />
                  <button
                    type="button"
                    onClick={() => update(i, { pantry: !row.pantry })}
                    className={`w-14 shrink-0 rounded-full py-2 text-center text-xs font-medium whitespace-nowrap ${
                      row.pantry
                        ? "bg-brand-600 text-white"
                        : "bg-fill text-stone-600"
                    }`}
                    title="Har allerede – legges på handlelisten som «Har»"
                    aria-pressed={row.pantry}
                  >
                    {row.pantry ? "Har" : "Har"}
                  </button>
                  <button
                    type="button"
                    className="w-6 shrink-0 py-2 text-center text-stone-400"
                    onClick={() => onChange(value.filter((_, idx) => idx !== i))}
                    aria-label={`Fjern ${row.name}`}
                  >
                    <Icon name="close" size={16} />
                  </button>
                </div>
                {spellingOptions(row).length > 0 && focused !== i && (
                  <div className="mt-2">
                    <SpellingHint
                      name={row.name}
                      options={spellingOptions(row)}
                      onPick={(p) => update(i, { name: productLabel(p), product_id: p.id, product: p })}
                      onKeep={() => setKept((prev) => [...prev, row.name])}
                    />
                  </div>
                )}
              </li>
            ),
          )}
        </ul>
      )}

      {newProductName !== null ? (
        <ProductForm
          initialName={newProductName}
          onSaved={addProduct}
          onCancel={() => setNewProductName(null)}
        />
      ) : picking ? (
        <ProductPicker
          onPick={addProduct}
          onFreeText={addFreeText}
          onNewProduct={(n) => setNewProductName(n)}
          onClose={() => setPicking(false)}
        />
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            className="btn-secondary flex-1 py-2.5 text-sm"
            onClick={() => setPicking(true)}
          >
            <Icon name="plus" size={18} /> Legg til ingrediens
          </button>
          <button
            type="button"
            className="btn-ghost px-3 text-sm"
            onClick={() => setBulkOpen((o) => !o)}
          >
            Lim inn liste
          </button>
        </div>
      )}

      {bulkOpen && (
        <div className="space-y-2">
          <textarea
            className="input min-h-20"
            autoFocus
            placeholder={"Én per linje:\n400 g kjøttdeig\n100 g revet ost"}
            value={bulk}
            onChange={(e) => setBulk(e.target.value)}
          />
          <button
            type="button"
            className="btn-secondary w-full py-2 text-sm"
            onClick={addBulk}
            disabled={!bulk.trim()}
          >
            Legg til linjene
          </button>
        </div>
      )}
    </div>
  );
}
