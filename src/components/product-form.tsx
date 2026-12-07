"use client";

import { useEffect, useState } from "react";
import { GenericPicker } from "@/components/generic-picker";
import { getSupabase } from "@/lib/supabase/client";
import { ALLERGENS, UNITS } from "@/lib/products";
import { STORE_CATEGORIES, guessCategory } from "@/lib/categories";
import type { Product, ProductUnit } from "@/lib/types";

/** Skjema for nytt (eller endret) produkt i det felles produktregisteret. */
export function ProductForm({
  initialName = "",
  product,
  generic: initialGeneric = null,
  onSaved,
  onCancel,
}: {
  initialName?: string;
  product?: Product | null;
  /** Ny merkevare av denne generelle varen (f.eks. fra «Velg merke» i handlelisten). */
  generic?: Product | null;
  onSaved: (p: Product) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(product?.name ?? initialName);
  const [brand, setBrand] = useState(product?.brand ?? "");
  const [vendor, setVendor] = useState(product?.vendor ?? "");
  const [amount, setAmount] = useState(product?.amount ? String(product.amount).replace(".", ",") : "");
  const [unit, setUnit] = useState<ProductUnit>(product?.unit ?? "g");
  const [category, setCategory] = useState<string>(product ? guessCategory(product.name, product.category) : "");
  const [imageUrl, setImageUrl] = useState(product?.image_url ?? "");
  const [ean, setEan] = useState(product?.ean ?? "");
  const [allergens, setAllergens] = useState<string[]>(product?.allergens ?? []);
  const [ingredients, setIngredients] = useState(product?.ingredients ?? "");
  const [more, setMore] = useState(!!product);
  const [generic, setGeneric] = useState<Product | null>(initialGeneric);
  const [genericLoaded, setGenericLoaded] = useState(!product?.generic_id);
  useEffect(() => {
    if (!product?.generic_id) return;
    getSupabase()
      .from("products")
      .select("*")
      .eq("id", product.generic_id)
      .maybeSingle()
      .then(({ data }: { data: unknown }) => {
        setGeneric((data as Product) ?? null);
        setGenericLoaded(true);
      });
  }, [product?.generic_id]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleAllergen(a: string) {
    setAllergens((cur) => (cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a]));
  }

  async function save() {
    if (!name.trim()) return setError("Produktet må ha et navn.");
    const amt = Number(amount.replace(",", "."));
    const row = {
      name: name.trim(),
      brand: brand.trim() || null,
      vendor: vendor.trim() || null,
      amount: amount.trim() && amt > 0 ? amt : null,
      unit: amount.trim() && amt > 0 ? unit : null,
      category: category || guessCategory(name),
      image_url: imageUrl.trim() || null,
      ean: ean.replace(/\D/g, "") || null,
      allergens,
      ingredients: ingredients.trim() || null,
    };
    // Uten merke, leverandør og strekkode er det en generell vare (f.eks. «Lettmelk»)
    const kind = row.brand || row.vendor || row.ean ? "branded" : "generic";
    const withGeneric = {
      ...row,
      generic_id: kind === "branded" && genericLoaded ? (generic?.id ?? null) : (product?.generic_id ?? null),
    };
    setBusy(true);
    setError(null);
    const supabase = getSupabase();
    const q = product ? supabase.from("products").update(withGeneric).eq("id", product.id) : supabase.from("products").insert({ ...withGeneric, kind });
    const { data, error } = await q.select("*").single();
    setBusy(false);
    if (error?.code === "23505" && kind === "generic" && !product) {
      // Finnes allerede som generell vare: bruk den
      const { data: existing } = await supabase.from("products").select("*").eq("kind", "generic").ilike("name", row.name).maybeSingle();
      if (existing) return onSaved(existing as Product);
    }
    if (error) {
      setError(error.code === "23505" ? "Et produkt med denne strekkoden finnes allerede. Søk etter det i stedet." : error.message);
      return;
    }
    onSaved(data as Product);
  }

  // Ikke et <form>: skjemaet ligger inne i rett-skjemaet, og nestede skjemaer er ikke lov.
  return (
    <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/40 p-3">
      <p className="text-sm font-semibold">{product ? "Endre produkt" : "Nytt produkt i fellesregisteret"}</p>
      <div>
        <label className="label" htmlFor="pname">
          Navn
        </label>
        <input id="pname" className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="F.eks. Lasagne" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="pbrand">
            Merke
          </label>
          <input id="pbrand" className="input" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="F.eks. Toro" />
        </div>
        <div>
          <label className="label" htmlFor="pamount">
            Vekt / mengde
          </label>
          <div className="flex gap-1">
            <input
              id="pamount"
              className="input min-w-0 px-3"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="400"
            />
            <select className="input w-auto px-2" value={unit} onChange={(e) => setUnit(e.target.value as ProductUnit)} aria-label="Enhet">
              {UNITS.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </div>
        </div>
      </div>
      {(brand.trim() || generic || product?.kind === "branded") && (
        <div>
          <span className="label">Variant av generell vare</span>
          <GenericPicker value={generic} onChange={setGeneric} />
          <p className="mt-1 text-xs text-stone-500">
            Kobler merkevaren til f.eks. «Lettmelk», så den kan brukes i stedet når oppskrifter legges i handlelisten.
          </p>
        </div>
      )}
      <div>
        <label className="label" htmlFor="pcat">
          Kategori
        </label>
        <select id="pcat" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Velg automatisk ut fra navnet</option>
          {STORE_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.emoji} {c.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <span className="label">Inneholder allergener</span>
        <div className="flex flex-wrap gap-1.5">
          {ALLERGENS.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => toggleAllergen(a)}
              className={`rounded-full border px-3 py-1.5 text-sm ${
                allergens.includes(a) ? "border-amber-500 bg-amber-50 text-amber-800" : "border-stone-200 text-stone-500"
              }`}
            >
              {a}
            </button>
          ))}
        </div>
      </div>
      {!more ? (
        <button type="button" className="text-sm font-medium text-brand-700" onClick={() => setMore(true)}>
          + Leverandør, strekkode, bilde og ingrediensliste
        </button>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="pvendor">
                Leverandør
              </label>
              <input id="pvendor" className="input" value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="F.eks. Orkla" />
            </div>
            <div>
              <label className="label" htmlFor="pean">
                Strekkode (EAN)
              </label>
              <input id="pean" className="input" inputMode="numeric" value={ean} onChange={(e) => setEan(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="pimg">
              Bilde (lenke)
            </label>
            <input id="pimg" className="input" type="url" inputMode="url" placeholder="https://" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="pingr">
              Ingrediensliste
            </label>
            <textarea id="pingr" className="input min-h-20" value={ingredients} onChange={(e) => setIngredients(e.target.value)} />
          </div>
        </>
      )}
      <p className="text-xs text-stone-500">Produktet blir synlig for alle familier, så andre kan bruke det også.</p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn-secondary flex-1 py-2.5" onClick={onCancel}>
          Avbryt
        </button>
        <button type="button" className="btn-primary flex-1 py-2.5" onClick={save} disabled={busy}>
          {busy ? "Lagrer …" : "Lagre produkt"}
        </button>
      </div>
    </div>
  );
}
