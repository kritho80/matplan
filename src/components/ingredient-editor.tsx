"use client";

import { useEffect, useRef, useState } from "react";
import { parseItemLine } from "@/lib/items";
import type { IngredientDraft } from "@/lib/dishes";
import { productSubtitle, saveExternalProduct, searchExternalProducts, searchProducts, type ExternalProduct } from "@/lib/products";
import type { Product } from "@/lib/types";
import { ProductForm } from "@/components/product-form";
import { ProductThumb } from "@/components/product-thumb";

/** Navnet som vises i handlelisten: merke + navn, uten å gjenta merket. */
export function productLabel(p: Pick<Product, "name" | "brand">) {
  if (!p.brand || p.name.toLowerCase().includes(p.brand.toLowerCase())) return p.name;
  return `${p.brand} ${p.name}`;
}

/**
 * Ingredienslinjer for en rett. Hver linje kan knyttes til et produkt i det felles produktregisteret.
 * «+ Legg til ingrediens» søker i registeret (og Kassalapp når det er satt opp) mens du skriver.
 */
export function IngredientEditor({
  value,
  onChange,
  firstLabel,
}: {
  value: IngredientDraft[];
  onChange: (v: IngredientDraft[]) => void;
  firstLabel?: string;
}) {
  const [picking, setPicking] = useState(false);
  const [newProductName, setNewProductName] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulk, setBulk] = useState("");

  function update(i: number, patch: Partial<IngredientDraft>) {
    onChange(value.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));
  }

  function addProduct(p: Product) {
    onChange([...value, { name: productLabel(p), quantity: "1", pantry: false, product_id: p.id, product: p }]);
    setPicking(false);
    setNewProductName(null);
  }

  function addFreeText(text: string) {
    const parsed = parseItemLine(text);
    if (parsed) onChange([...value, { name: parsed.name, quantity: parsed.quantity, pantry: false, product_id: null, product: null }]);
    setPicking(false);
  }

  function addBulk() {
    const parsed = bulk
      .split("\n")
      .map(parseItemLine)
      .filter((x): x is NonNullable<typeof x> => !!x)
      .map((p) => ({ name: p.name, quantity: p.quantity, pantry: false, product_id: null, product: null }));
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
                    update(i, { product: p, product_id: p.id, name: productLabel(p) });
                    setEditing(null);
                  }}
                />
              </li>
            ) : (
              <li key={i} className="flex items-center gap-2 px-2 py-2">
                <ProductThumb product={row.product} size={36} />
                <div className="min-w-0 flex-1">
                  {row.product ? (
                    <button type="button" className="block w-full text-left" onClick={() => setEditing(i)} title="Vis eller endre produktet">
                      <span className="block truncate">{row.name}</span>
                      <span className="block truncate text-xs text-stone-500">
                        {[productSubtitle(row.product), row.product.allergens.length ? `⚠️ ${row.product.allergens.join(", ")}` : null]
                          .filter(Boolean)
                          .join(" · ") || "Produkt"}
                      </span>
                    </button>
                  ) : (
                    <input
                      className="w-full rounded-lg px-1 py-1.5 outline-none focus:bg-stone-50"
                      placeholder={i === 0 && firstLabel ? firstLabel : "Ingrediens"}
                      value={row.name}
                      onChange={(e) => update(i, { name: e.target.value })}
                      aria-label="Ingrediens"
                    />
                  )}
                </div>
                <input
                  className="w-14 shrink-0 rounded-lg border border-stone-200 px-1.5 py-1.5 text-center text-sm text-stone-700 outline-none focus:border-brand-500"
                  placeholder={row.product ? "Antall" : "Mengde"}
                  value={row.quantity ?? ""}
                  onChange={(e) => update(i, { quantity: e.target.value })}
                  aria-label={row.product ? "Antall" : "Mengde"}
                />
                <button
                  type="button"
                  onClick={() => update(i, { pantry: !row.pantry })}
                  className={`shrink-0 rounded-full border px-2 py-1 text-xs font-medium ${
                    row.pantry ? "border-sky-500 bg-sky-50 text-sky-700" : "border-stone-200 text-stone-400"
                  }`}
                  title="Har vanligvis – legges på handlelisten som «Har»"
                  aria-pressed={row.pantry}
                >
                  Har
                </button>
                <button
                  type="button"
                  className="shrink-0 px-1 py-2 text-stone-400"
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
        <ProductForm initialName={newProductName} onSaved={addProduct} onCancel={() => setNewProductName(null)} />
      ) : picking ? (
        <ProductPicker onPick={addProduct} onFreeText={addFreeText} onNewProduct={(n) => setNewProductName(n)} onClose={() => setPicking(false)} />
      ) : (
        <div className="flex gap-2">
          <button type="button" className="btn-secondary flex-1 py-2.5 text-sm" onClick={() => setPicking(true)}>
            + Legg til ingrediens
          </button>
          <button type="button" className="btn-ghost px-3 text-sm" onClick={() => setBulkOpen((o) => !o)}>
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
          <button type="button" className="btn-secondary w-full py-2 text-sm" onClick={addBulk} disabled={!bulk.trim()}>
            Legg til linjene
          </button>
        </div>
      )}
    </div>
  );
}

/** Søkefelt med forslag fra produktregisteret og Kassalapp. */
function ProductPicker({
  onPick,
  onFreeText,
  onNewProduct,
  onClose,
}: {
  onPick: (p: Product) => void;
  onFreeText: (text: string) => void;
  onNewProduct: (name: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [local, setLocal] = useState<Product[]>([]);
  const [external, setExternal] = useState<ExternalProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [storeNote, setStoreNote] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    const id = ++seq.current;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      if (term.length < 2) {
        setLocal([]);
        setExternal([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      const [l, e] = await Promise.all([searchProducts(term), searchExternalProducts(term, ctrl.signal)]);
      // Butikksøket (Kassalapp) har en grense på 60 kall i minuttet: vi venter til du har stoppet å skrive.
      if (id !== seq.current) return;
      const known = new Set(l.map((p) => p.ean).filter(Boolean));
      setLocal(l);
      setExternal(e.products.filter((p) => !p.ean || !known.has(p.ean)));
      setStoreNote(e.error ?? (e.enabled ? null : "Butikksøk er ikke satt opp – søker bare i eget register."));
      setLoading(false);
    }, 450);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  async function pickExternal(p: ExternalProduct) {
    setSaving(p.ean ?? p.name);
    setError(null);
    const res = await saveExternalProduct(p);
    setSaving(null);
    if ("error" in res) setError(res.error);
    else onPick(res);
  }

  const term = q.trim();
  return (
    <div className="rounded-xl border border-brand-300 bg-white">
      <div className="flex items-center gap-2 border-b border-stone-100 px-3">
        <span aria-hidden>🔎</span>
        <input
          className="min-w-0 flex-1 py-3 outline-none"
          autoFocus
          placeholder="Søk etter produkt eller ingrediens"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "Enter") {
              e.preventDefault();
              if (local[0]) onPick(local[0]);
              else if (term) onFreeText(term);
            }
          }}
          aria-label="Søk etter produkt"
        />
        <button type="button" className="px-1 py-2 text-sm text-stone-500" onClick={onClose}>
          Avbryt
        </button>
      </div>
      <ul className="max-h-80 divide-y divide-stone-100 overflow-y-auto">
        {local.map((p) => (
          <li key={p.id}>
            <button type="button" className="flex w-full items-center gap-3 px-3 py-2 text-left active:bg-stone-50" onClick={() => onPick(p)}>
              <ProductThumb product={p} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{productLabel(p)}</span>
                <span className="block truncate text-xs text-stone-500">{productSubtitle(p) || p.category || "Produkt"}</span>
              </span>
            </button>
          </li>
        ))}
        {external.map((p) => (
          <li key={`x-${p.ean ?? p.external_id ?? p.name}`}>
            <button
              type="button"
              className="flex w-full items-center gap-3 px-3 py-2 text-left active:bg-stone-50 disabled:opacity-50"
              disabled={!!saving}
              onClick={() => pickExternal(p)}
            >
              <ProductThumb product={{ image_url: p.image_url, name: p.name }} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{productLabel(p)}</span>
                <span className="block truncate text-xs text-stone-500">
                  {[productSubtitle(p), p.price ? `${p.price.toFixed(2).replace(".", ",")} kr` : null].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="shrink-0 text-xs text-stone-400">{saving === (p.ean ?? p.name) ? "Lagrer …" : "Fra butikk"}</span>
            </button>
          </li>
        ))}
        {term.length >= 2 && loading && local.length === 0 && external.length === 0 && (
          <li className="px-3 py-3 text-sm text-stone-500">Søker …</li>
        )}
        {term && (
          <>
            <li>
              <button type="button" className="w-full px-3 py-3 text-left text-sm font-medium text-brand-700" onClick={() => onNewProduct(term)}>
                + Legg til «{term}» som nytt produkt
              </button>
            </li>
            <li>
              <button type="button" className="w-full px-3 py-3 text-left text-sm text-stone-600" onClick={() => onFreeText(term)}>
                Bruk «{term}» som tekst uten produkt
              </button>
            </li>
          </>
        )}
      </ul>
      {term.length >= 2 && storeNote && !loading && <p className="px-3 pb-2 text-xs text-stone-500">{storeNote}</p>}
      {error && <p className="px-3 pb-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}
