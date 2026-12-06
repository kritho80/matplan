"use client";

import { useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { Sheet } from "@/components/sheet";
import { IngredientEditor } from "@/components/ingredient-editor";
import type { IngredientDraft } from "@/lib/dishes";
import { DISH_KIND_LABEL, type Dish, type DishKind } from "@/lib/types";

export function DishSheet({
  dish,
  onClose,
  onSaved,
}: {
  dish: Dish | "new" | null;
  onClose: () => void;
  onSaved: (dish: { id: string }) => void;
}) {
  const title = dish === "new" ? "Ny rett" : dish ? dish.name : "";
  return (
    <Sheet open={!!dish} onClose={onClose} title={title}>
      {dish && <DishForm key={dish === "new" ? "new" : dish.id} dish={dish === "new" ? null : dish} onSaved={onSaved} />}
    </Sheet>
  );
}

function DishForm({ dish, onSaved }: { dish: Dish | null; onSaved: (d: { id: string }) => void }) {
  const { family, me } = useFamily();
  const [name, setName] = useState(dish?.name ?? "");
  const [kind, setKind] = useState<DishKind>(dish?.kind ?? "recipe");
  const [url, setUrl] = useState(dish?.url ?? "");
  const [servings, setServings] = useState<number>(dish?.servings ?? family.default_servings);
  const [notes, setNotes] = useState(dish?.notes ?? "");
  const [ingredients, setIngredients] = useState<IngredientDraft[]>(
    dish?.dish_ingredients?.map((i) => ({ name: i.name, quantity: i.quantity, pantry: i.pantry })) ?? [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = getSupabase();
    const payload = {
      family_id: family.id,
      name: name.trim(),
      kind,
      url: url.trim() || null,
      servings,
      notes: notes.trim() || null,
    };
    let id = dish?.id;
    if (dish) {
      const { error } = await supabase.from("dishes").update(payload).eq("id", dish.id);
      if (error) return fail(error.message);
      await supabase.from("dish_ingredients").delete().eq("dish_id", dish.id);
    } else {
      const { data, error } = await supabase.from("dishes").insert({ ...payload, created_by: me.id }).select("id").single();
      if (error) return fail(error.message);
      id = data.id;
    }
    const rows = ingredients
      .filter((i) => i.name.trim())
      .map((i, position) => ({
        dish_id: id,
        family_id: family.id,
        name: i.name.trim(),
        quantity: i.quantity?.trim() || null,
        pantry: i.pantry,
        position,
      }));
    if (rows.length) {
      const { error } = await supabase.from("dish_ingredients").insert(rows);
      if (error) return fail(error.message);
    }
    setBusy(false);
    onSaved({ id: id! });
  }

  function fail(msg: string) {
    setBusy(false);
    setError(msg);
  }

  async function remove() {
    if (!dish || !confirm(`Slette «${dish.name}» fra rettene? Middager som allerede er planlagt blir stående.`)) return;
    setBusy(true);
    const { error } = await getSupabase().from("dishes").delete().eq("id", dish.id);
    if (error) return fail(error.message);
    setBusy(false);
    onSaved({ id: dish.id });
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid grid-cols-2 rounded-xl bg-stone-200 p-1 text-sm font-medium">
        {(["recipe", "ready_meal"] as const).map((k) => (
          <button
            key={k}
            type="button"
            className={`rounded-lg py-2 ${kind === k ? "bg-white shadow-sm" : "text-stone-600"}`}
            onClick={() => setKind(k)}
          >
            {DISH_KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <div>
        <label className="label" htmlFor="dname">
          Navn
        </label>
        <input
          id="dname"
          className="input"
          required
          autoFocus={!dish}
          placeholder={kind === "ready_meal" ? "F.eks. Toro Lasagne" : "F.eks. Kyllinggryte med ris"}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <div>
          <label className="label" htmlFor="durl">
            Lenke
          </label>
          <input id="durl" className="input" type="url" inputMode="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="dservings">
            Porsjoner
          </label>
          <input
            id="dservings"
            className="input"
            type="number"
            min={1}
            max={50}
            value={servings}
            onChange={(e) => setServings(Number(e.target.value))}
          />
        </div>
      </div>
      <div>
        <span className="label">{kind === "ready_meal" ? "Pakken og det du trenger i tillegg" : "Ingredienser"}</span>
        {kind === "ready_meal" && ingredients.length === 0 && (
          <p className="mb-2 text-xs text-stone-500">Start med selve pakken (f.eks. «1 pk Toro Lasagne»), og legg så til det som må kjøpes i tillegg.</p>
        )}
        <IngredientEditor value={ingredients} onChange={setIngredients} firstLabel={kind === "ready_meal" ? "Selve pakken" : undefined} />
      </div>
      <div>
        <label className="label" htmlFor="dnotes">
          Notat
        </label>
        <textarea id="dnotes" className="input min-h-16" placeholder="Valgfritt, f.eks. tilberedning" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-3">
        {dish && (
          <button type="button" className="btn-secondary text-red-600" onClick={remove} disabled={busy}>
            Slett
          </button>
        )}
        <button className="btn-primary flex-1" disabled={busy || !name.trim()}>
          {dish ? "Lagre" : "Legg til rett"}
        </button>
      </div>
    </form>
  );
}
