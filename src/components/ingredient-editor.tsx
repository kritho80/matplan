"use client";

import { useState } from "react";
import { parseItemLine } from "@/lib/items";
import type { IngredientDraft } from "@/lib/dishes";
import { productLabel, productSubtitle } from "@/lib/products";
import type { Product } from "@/lib/types";
import { ProductForm } from "@/components/product-form";
import { ProductThumb } from "@/components/product-thumb";
import { ProductPicker } from "@/components/product-picker";
import { useAllergyCheck } from "@/components/allergy-name";

/**
 * Ingredienslinjer for en rett. Hver linje kan knyttes til et produkt i det felles produktregisteret.
 * «+ Legg til ingrediens» søker i registeret (og Kassalapp når det er satt opp) mens du skriver.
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

  function addFreeText(text: string) {
    const parsed = parseItemLine(text);
    if (parsed)
      onChange([
        ...value,
        {
          name: parsed.name,
          quantity: parsed.quantity,
          pantry: false,
          product_id: null,
          product: null,
        },
      ]);
    setPicking(false);
  }

  function addBulk() {
    const parsed = bulk
      .split("\n")
      .map(parseItemLine)
      .filter((x): x is NonNullable<typeof x> => !!x)
      .map((p) => ({
        name: p.name,
        quantity: p.quantity,
        pantry: false,
        product_id: null,
        product: null,
      }));
    if (parsed.length) onChange([...value, ...parsed]);
    setBulk("");
    setBulkOpen(false);
  }

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200">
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
              <li key={i} className="flex items-center gap-2 px-2 py-2">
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
                      aria-label="Ingrediens"
                    />
                  )}
                  {(row.product || isBasis?.(row)) && (
                    <div className={`flex min-w-0 items-center gap-1.5 ${row.product ? "" : "px-1"}`}>
                      {isBasis?.(row) && (
                        <span
                          className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-amber-800 uppercase"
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
                            row.product.allergens.length ? `⚠️ ${row.product.allergens.join(", ")}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Produkt"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <input
                  className="w-16 shrink-0 rounded-lg border border-stone-200 px-1.5 py-1.5 text-center text-sm text-stone-700 outline-none focus:border-brand-500"
                  placeholder={row.product ? "Antall" : "Mengde"}
                  value={row.quantity ?? ""}
                  onChange={(e) => update(i, { quantity: e.target.value })}
                  aria-label={row.product ? "Antall" : "Mengde"}
                />
                <button
                  type="button"
                  onClick={() => update(i, { pantry: !row.pantry })}
                  className={`w-14 shrink-0 rounded-full border py-1 text-center text-xs font-medium whitespace-nowrap ${
                    row.pantry
                      ? "border-sky-500 bg-sky-500 text-white"
                      : "border-stone-200 text-stone-400"
                  }`}
                  title="Har allerede – legges på handlelisten som «Har»"
                  aria-pressed={row.pantry}
                >
                  {row.pantry ? "✓ Har" : "Har"}
                </button>
                <button
                  type="button"
                  className="w-6 shrink-0 py-2 text-center text-stone-400"
                  onClick={() => onChange(value.filter((_, idx) => idx !== i))}
                  aria-label={`Fjern ${row.name}`}
                >
                  ✕
                </button>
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
            + Legg til ingrediens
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
