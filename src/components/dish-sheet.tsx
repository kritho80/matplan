"use client";

import { RecipeLinkCard } from "@/components/recipe-link-card";
import { StarRating } from "@/components/star-rating";
import { hostOf, isHttpUrl } from "@/lib/link-preview";
import { useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { setDishFavorite } from "@/lib/dish-favorites";
import { useFamily } from "@/components/family-provider";
import { Sheet } from "@/components/sheet";
import { useAllergyCheck } from "@/components/allergy-name";
import { IngredientEditor } from "@/components/ingredient-editor";
import { ProductThumb } from "@/components/product-thumb";
import { DishImageInput } from "@/components/dish-image-input";
import { RecipeImportButton } from "@/components/recipe-import-button";
import { copyDishToFamily, toDraft, type IngredientDraft } from "@/lib/dishes";
import { DISH_CATEGORIES, guessDishCategory, isDishCategory, type DishCategoryId } from "@/lib/dish-categories";
import { DISH_KIND_LABEL, type Dish, type DishKind, type DishVisibility } from "@/lib/types";

export function DishSheet({
  dish,
  shared = false,
  canModerate = false,
  onClose,
  onSaved,
}: {
  dish: Dish | "new" | null;
  /** Retten tilhører en annen familie (fellesbanken) */
  shared?: boolean;
  /** App-administrator kan endre delte retter */
  canModerate?: boolean;
  onClose: () => void;
  onSaved: (dish: { id: string }) => void;
}) {
  const [editing, setEditing] = useState(false);
  const title = dish === "new" ? "Ny rett" : dish ? dish.name : "";
  const key = dish === "new" ? "new" : dish?.id;
  return (
    <Sheet
      open={!!dish}
      onClose={() => {
        setEditing(false);
        onClose();
      }}
      title={title}
    >
      {dish && dish !== "new" && shared && !editing ? (
        <SharedDishView key={key} dish={dish} canModerate={canModerate} onEdit={() => setEditing(true)} onSaved={onSaved} />
      ) : (
        dish && (
          <DishForm
            key={key}
            dish={dish === "new" ? null : dish}
            onSaved={(d) => {
              setEditing(false);
              onSaved(d);
            }}
          />
        )
      )}
    </Sheet>
  );
}

function SharedDishView({
  dish,
  canModerate,
  onEdit,
  onSaved,
}: {
  dish: Dish;
  canModerate: boolean;
  onEdit: () => void;
  onSaved: (d: { id: string }) => void;
}) {
  const { family, me } = useFamily();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ingr = dish.dish_ingredients ?? [];
  const allergyCheck = useAllergyCheck();

  async function copy() {
    setBusy(true);
    const res = await copyDishToFamily(dish, family.id, me.id);
    setBusy(false);
    if ("error" in res && res.error) setError(res.error.message);
    else if ("id" in res) onSaved({ id: res.id! });
  }

  return (
    <div className="space-y-4">
      {dish.url ? (
        <RecipeLinkCard url={dish.url} image={dish.image_url} />
      ) : (
        dish.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={dish.image_url} alt={dish.name} className="aspect-[4/3] w-full rounded-xl object-cover" />
        )
      )}
      <StarRating k={{ dishId: dish.id, url: dish.url }} />
      <div className="flex flex-wrap gap-2 text-sm">
        <span className="chip">{DISH_KIND_LABEL[dish.kind]}</span>
        <span className="chip">🌍 Fellesbanken</span>
        {dish.servings && <span className="chip">{dish.servings} porsjoner</span>}
        {dish.minutes && <span className="chip">⏱ {dish.minutes} min</span>}
        {dish.times_used > 0 && <span className="chip">Brukt {dish.times_used} ganger</span>}
      </div>
      {ingr.length > 0 && (
        <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 text-sm">
          {ingr.map((i) => (
            <li key={i.id} className="flex items-center gap-2 px-3 py-2">
              {i.product && <ProductThumb product={i.product} size={28} />}
              <span className="min-w-0 flex-1">
                {i.quantity && <span className="text-stone-500">{i.quantity}{i.product ? " ×" : ""} </span>}
                <span
                  className={allergyCheck(i.name, i.product?.allergens).bold ? "font-bold" : undefined}
                  title={allergyCheck(i.name, i.product?.allergens).title}
                >
                  {i.name}
                </span>
              </span>
              {i.pantry && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs text-sky-700">Har vanligvis</span>}
            </li>
          ))}
        </ul>
      )}
      {dish.notes && <p className="text-sm whitespace-pre-line text-stone-600">{dish.notes}</p>}
      <p className="text-xs text-stone-500">Du kan velge retten direkte i menyen, eller kopiere den til dine retter for å endre den.</p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-3">
        {canModerate && (
          <button type="button" className="btn-secondary" onClick={onEdit}>
            Moderer
          </button>
        )}
        <button className="btn-primary flex-1" onClick={copy} disabled={busy}>
          Kopier til mine retter
        </button>
      </div>
    </div>
  );
}

function DishForm({ dish, onSaved }: { dish: Dish | null; onSaved: (d: { id: string }) => void }) {
  const { family, me } = useFamily();
  const [name, setName] = useState(dish?.name ?? "");
  const [kind, setKind] = useState<DishKind>(dish?.kind ?? "recipe");
  const [url, setUrl] = useState(dish?.url ?? "");
  const [servings, setServings] = useState<number>(dish?.servings ?? family.default_servings);
  const [notes, setNotes] = useState(dish?.notes ?? "");
  const [visibility, setVisibility] = useState<DishVisibility>(dish?.visibility ?? "private");
  const [imageUrl, setImageUrl] = useState<string | null>(dish?.image_url ?? null);
  const [minutes, setMinutes] = useState<string>(dish?.minutes ? String(dish.minutes) : "");
  // Favoritt fra lenke: vi lagrer bare navn, lenke og kategori – ikke oppskriften
  const [linkOnly, setLinkOnly] = useState<boolean>(dish?.link_only ?? false);
  // Valgt kategori. Er ingenting valgt, foreslås en ut fra navnet.
  const [category, setCategory] = useState<DishCategoryId | null>(isDishCategory(dish?.category) ? dish.category : null);
  const ownerFamilyId = dish?.family_id ?? family.id;
  const [ingredients, setIngredients] = useState<IngredientDraft[]>(
    dish?.dish_ingredients?.map(toDraft) ?? [],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guessed = guessDishCategory(
    name,
    ingredients.map((i) => i.name),
  );

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = getSupabase();
    const payload = {
      name: name.trim(),
      kind,
      url: url.trim() || null,
      servings,
      notes: notes.trim() || null,
      visibility,
      image_url: imageUrl,
      category: category ?? guessed,
      minutes: !linkOnly && Number(minutes) >= 1 && Number(minutes) <= 1440 ? Math.round(Number(minutes)) : null,
      link_only: linkOnly,
      ...(linkOnly ? { kind: "recipe" as const, servings: null, image_url: null } : {}),
    };
    let id = dish?.id;
    if (dish) {
      const { error } = await supabase.from("dishes").update(payload).eq("id", dish.id);
      if (error) return fail(error.message);
      const { error: delErr } = await supabase.from("dish_ingredients").delete().eq("dish_id", dish.id);
      if (delErr) return fail(delErr.message);
    } else {
      const { data, error } = await supabase
        .from("dishes")
        .insert({ ...payload, family_id: family.id, created_by: me.id })
        .select("id")
        .single();
      if (error) return fail(error.message);
      id = data.id;
      // Ny rett fra lenke havner i forslagsbanken
      if (linkOnly) await setDishFavorite(family.id, me.id, id!, true);
    }
    const rows = (linkOnly ? [] : ingredients)
      .filter((i) => i.name.trim())
      .map((i, position) => ({
        dish_id: id,
        family_id: ownerFamilyId,
        name: i.name.trim(),
        quantity: i.quantity?.trim() || null,
        pantry: i.pantry,
        product_id: i.product_id ?? null,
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
      {dish && (
        <div className="space-y-2">
          <StarRating k={{ dishId: dish.id, url: dish.url }} />
          {dish.url && (
            <a href={dish.url} target="_blank" rel="noreferrer" className="btn-secondary w-full text-sm">
              Åpne oppskrift på {hostOf(dish.url)} ↗
            </a>
          )}
        </div>
      )}
      {!linkOnly && <div className="grid grid-cols-2 rounded-xl bg-stone-200 p-1 text-sm font-medium">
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
      </div>}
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
          <RecipeImportButton
            url={url}
            label="⭐ Hent navnet og lagre som favoritt"
            doneText={(r) => `«${r.name}» fra ${r.source} lagres som favoritt (bare navn og lenke).`}
            onImported={async (r) => {
              setKind("recipe");
              setName(r.name);
              setUrl(r.url);
              setLinkOnly(true);
              setIngredients([]);
            }}
          />
        </div>
        {!linkOnly && <div>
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
        </div>}
      </div>
      {linkOnly && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
          <p className="font-medium text-amber-900">🔗 Rett fra lenke</p>
          <p className="text-amber-900/80">
            Vi lagrer bare navnet, lenken, kategorien og stjernene deres – ikke oppskriften. Ingrediensene hentes fra
            siden hver gang dere bruker retten på en dag.
          </p>
          {isHttpUrl(url) && <RecipeLinkCard url={url.trim()} />}
          <button type="button" className="text-sm text-amber-900 underline" onClick={() => setLinkOnly(false)}>
            Skriv inn egen oppskrift i stedet
          </button>
        </div>
      )}
      {!linkOnly && <div className="w-36">
        <label className="label" htmlFor="dminutes">
          Tid (minutter)
        </label>
        <input
          id="dminutes"
          className="input"
          type="number"
          inputMode="numeric"
          min={1}
          max={1440}
          placeholder="F.eks. 30"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
        />
      </div>}
      <div>
        <span className="label">Kategori</span>
        <div className="flex flex-wrap gap-1.5">
          {DISH_CATEGORIES.map((c) => {
            const on = (category ?? guessed) === c.id;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                className={`rounded-full border px-3 py-1.5 text-sm ${
                  on ? (category ? "border-brand-600 bg-brand-600 text-white" : "border-brand-500 bg-brand-50 text-brand-800") : "border-stone-200 text-stone-700"
                }`}
                onClick={() => setCategory(category === c.id ? null : c.id)}
              >
                {c.emoji} {c.label}
              </button>
            );
          })}
        </div>
        {!category && guessed && <p className="mt-1 text-xs text-stone-500">Foreslått ut fra navnet. Trykk for å velge en annen.</p>}
      </div>
      {!linkOnly && <div>
        <span className="label">Bilde</span>
        <DishImageInput familyId={family.id} value={imageUrl} onChange={setImageUrl} recipeUrl={url} />
      </div>}
      {!linkOnly && <>
      <div>
        <span className="label">{kind === "ready_meal" ? "Pakken og det du trenger i tillegg" : "Ingredienser"}</span>
        {kind === "ready_meal" && ingredients.length === 0 && (
          <p className="mb-2 text-xs text-stone-500">Start med selve pakken (søk f.eks. «Toro lasagne»), og legg så til det som må kjøpes i tillegg.</p>
        )}
        <IngredientEditor value={ingredients} onChange={setIngredients} firstLabel={kind === "ready_meal" ? "Selve pakken" : undefined} />
      </div>
      </>}
      <div>
        <label className="label" htmlFor="dnotes">
          Notat
        </label>
        <textarea id="dnotes" className="input min-h-16" placeholder="Valgfritt, f.eks. tilberedning" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <label className="flex items-start gap-3 rounded-xl border border-stone-200 p-3">
        <input
          type="checkbox"
          className="mt-0.5 h-5 w-5 accent-brand-600"
          checked={visibility === "global"}
          onChange={(e) => setVisibility(e.target.checked ? "global" : "private")}
        />
        <span className="text-sm">
          <span className="block font-medium">🌍 Del i fellesbanken</span>
          <span className="block text-stone-500">
            Alle som bruker Matplan kan finne og bruke retten. Bare familien din kan endre den. Skriv ikke noe privat i notatet.
          </span>
        </span>
      </label>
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
