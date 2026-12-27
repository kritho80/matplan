"use client";

import { Icon } from "@/components/icon";
import { Segmented } from "@/components/segmented";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { useAllergyCheck } from "@/components/allergy-name";
import { BrandSheet } from "@/components/brand-sheet";
import { FavoritesSheet, useFavorites } from "@/components/favorites-sheet";
import { FamilyListsSheet } from "@/components/family-lists";
import { addListItemsToShopping, removeShoppingItems } from "@/lib/family-lists";
import { genericIdOf, setProductPref, switchItems } from "@/lib/product-prefs";
import { loadProductPrefs, shoppingProduct, type ProductPrefs } from "@/lib/week-sync";
import { PageHeader } from "@/components/page-header";
import { formatCount, parseCount, parseItemLine } from "@/lib/items";
import {
  formatAmount,
  convertForPack,
  packSize,
  packsFor,
  parseAmount,
  type Amount,
} from "@/lib/amounts";
import { WEEKDAYS, fromISO, shortDate } from "@/lib/dates";
import { isStaple, loadStaples } from "@/lib/staples";
import type {
  FamilyStaple,
  ItemStatus,
  MealEntry,
  Member,
  Product,
  ShoppingItem,
} from "@/lib/types";
import { ProductSuggestions } from "@/components/product-picker";
import { ProductForm } from "@/components/product-form";
import { ProductThumb } from "@/components/product-thumb";
import { productLabel, productSubtitle } from "@/lib/products";
import { loadRegistry, matchLine, registryCategory, registryName, suggestSpelling } from "@/lib/registry";
import { SpellingHint } from "@/components/spelling-hint";
import {
  CATEGORY_BY_ID,
  categoryOrder,
  guessCategory,
  isCategoryId,
  type StoreCategoryId,
} from "@/lib/categories";

import { setMealsShopped } from "@/lib/week-sync";
import { OdaSend } from "@/components/oda-send";
import type { OdaSendLine } from "@/lib/oda";

const ITEM_SELECT = "*, product:products(*)";

type Grouping = "all" | "store" | "meal";
const GROUPING_KEY = "matplan.grouping";
type MealInfo = Pick<MealEntry, "id" | "title" | "date">;

export default function ShoppingListPage() {
  const { family, me, members } = useFamily();
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [meals, setMeals] = useState<Record<string, MealInfo>>({});
  const [grouping, setGroupingState] = useState<Grouping>("all");
  useEffect(() => {
    // Husk valgt visning på denne enheten (leses etter første tegning for å unngå hydreringsfeil)
    const g = localStorage.getItem(GROUPING_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (g === "store" || g === "meal") setGroupingState(g);
  }, []);
  function setGrouping(g: Grouping) {
    setGroupingState(g);
    localStorage.setItem(GROUPING_KEY, g);
  }
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [showDone, setShowDone] = useState(true);
  /** Varer som er lagt inn uten treff i registeret, men som ligner på noe («Mener du …?») */
  const [spelling, setSpelling] = useState<{ item: ShoppingItem; options: Product[] }[]>([]);
  const [newProductName, setNewProductName] = useState<string | null>(null);
  const [staples, setStaples] = useState<FamilyStaple[]>([]);
  const [products, setProducts] = useState<Record<string, Product>>({});
  const productsRef = useRef(products);
  useEffect(() => {
    productsRef.current = products;
  }, [products]);

  useEffect(() => {
    loadStaples(family.id).then(setStaples);
  }, [family.id]);

  // Familiens faste merkevarer, og hvilke merkevarer som finnes for de generelle varene i listen
  const [prefs, setPrefs] = useState<ProductPrefs>({});
  const [variants, setVariants] = useState<Record<string, string[]>>({});
  const [brandItem, setBrandItem] = useState<Row | null>(null);
  const { isFavorite, toggle: toggleFavorite } = useFavorites();
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [listsOpen, setListsOpen] = useState(false);
  const reloadPrefs = useCallback(async () => {
    setPrefs(await loadProductPrefs(family.id));
  }, [family.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reloadPrefs();
    const supabase = getSupabase();
    const channel = supabase
      .channel(`prefs:${family.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "family_product_prefs", filter: `family_id=eq.${family.id}` },
        () => reloadPrefs(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [family.id, reloadPrefs]);
  const genericKey = useMemo(
    () =>
      [...new Set(Object.values(products).map(genericIdOf).filter((x): x is string => !!x))]
        .sort()
        .join(","),
    [products],
  );
  const loadVariantIds = useCallback(async (key: string) => {
    if (!key) return;
    const { data } = await getSupabase()
      .from("products")
      .select("id,generic_id")
      .in("generic_id", key.split(","));
    const map: Record<string, string[]> = {};
    for (const g of key.split(",")) map[g] = [];
    for (const r of (data as { id: string; generic_id: string }[]) ?? []) map[r.generic_id].push(r.id);
    setVariants(map);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadVariantIds(genericKey);
  }, [genericKey, loadVariantIds]);

  const membersById = useMemo(
    () => Object.fromEntries(members.map((m) => [m.id, m])),
    [members],
  );

  const loadMeals = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    const { data } = await getSupabase()
      .from("meal_entries")
      .select("id,title,date")
      .in("id", ids);
    setMeals((prev) => ({
      ...prev,
      ...Object.fromEntries(((data as MealInfo[]) ?? []).map((m) => [m.id, m])),
    }));
  }, []);

  const rememberProducts = useCallback((rows: ShoppingItem[]) => {
    const found = rows
      .filter((r) => r.product)
      .map((r) => [r.product!.id, r.product!] as const);
    if (found.length)
      setProducts((prev) => ({ ...prev, ...Object.fromEntries(found) }));
  }, []);

  // Sanntidsrader har ikke produktet med, så vi henter de vi mangler.
  const loadProducts = useCallback(async (ids: string[]) => {
    if (!ids.length) return;
    const { data } = await getSupabase()
      .from("products")
      .select("*")
      .in("id", ids);
    setProducts((prev) => ({
      ...prev,
      ...Object.fromEntries(((data as Product[]) ?? []).map((p) => [p.id, p])),
    }));
  }, []);

  const load = useCallback(async () => {
    const { data } = await getSupabase()
      .from("shopping_items")
      .select(ITEM_SELECT)
      .eq("family_id", family.id)
      .order("created_at");
    const list = (data as ShoppingItem[]) ?? [];
    rememberProducts(list);
    setItems(list);
    setLoading(false);
    await loadMeals([
      ...new Set(
        list.map((i) => i.meal_entry_id).filter((x): x is string => !!x),
      ),
    ]);
  }, [family.id, loadMeals, rememberProducts]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // Sanntid: andre familiemedlemmers endringer dukker opp med en gang
  useEffect(() => {
    const supabase = getSupabase();
    const channel = supabase
      .channel(`items:${family.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "shopping_items",
          filter: `family_id=eq.${family.id}`,
        },
        (payload: {
          eventType: string;
          new: ShoppingItem;
          old: { id: string };
        }) => {
          if (payload.eventType === "DELETE") {
            setItems((prev) => prev.filter((i) => i.id !== payload.old.id));
          } else {
            const row = payload.new;
            setItems((prev) => {
              const idx = prev.findIndex((i) => i.id === row.id);
              if (idx === -1) return [...prev, row];
              const copy = prev.slice();
              copy[idx] = row;
              return copy;
            });
            if (row.meal_entry_id) loadMeals([row.meal_entry_id]);
            if (row.product_id && !productsRef.current[row.product_id])
              loadProducts([row.product_id]);
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "meal_entries",
          filter: `family_id=eq.${family.id}`,
        },
        (payload: { new: MealInfo }) => {
          const m = payload.new;
          setMeals((prev) =>
            prev[m.id]
              ? { ...prev, [m.id]: { id: m.id, title: m.title, date: m.date } }
              : prev,
          );
        },
      )
      .subscribe((status: string) => {
        // Hent alt på nytt hvis forbindelsen kom tilbake etter brudd
        if (status === "SUBSCRIBED") load();
      });
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      supabase.removeChannel(channel);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [family.id, load, loadMeals, loadProducts]);

  function addItem(e: React.FormEvent) {
    e.preventDefault();
    addText();
  }

  async function addText() {
    const parsed = text
      .split("\n")
      .map(parseItemLine)
      .filter((x): x is NonNullable<typeof x> => !!x);
    if (!parsed.length) return;
    setText("");
    const registry = await loadRegistry(getSupabase());
    const found: Product[] = [];
    const rows = parsed.map((p) => {
      const generic = matchLine(p, registry);
      const want = shoppingProduct(
        { name: registryName(p.name, generic), product_id: generic?.id ?? null },
        prefs,
      );
      const product = want.product ?? generic;
      if (product) found.push(product);
      return {
        name: want.name,
        quantity: p.quantity,
        product_id: want.product_id,
        category: registryCategory(p.name, product, registry),
        family_id: family.id,
        added_by: me.id,
      };
    });
    if (found.length)
      setProducts((prev) => ({ ...prev, ...Object.fromEntries(found.map((p) => [p.id, p])) }));
    const { data } = await getSupabase().from("shopping_items").insert(rows).select("*");
    if (!data) return;
    const added = data as ShoppingItem[];
    setItems((prev) => mergeRows(prev, added));
    const unsure = added
      .filter((i) => !i.product_id)
      .map((item) => ({ item, options: suggestSpelling(item.name, registry) }))
      .filter((s) => s.options.length);
    if (unsure.length) setSpelling((prev) => [...prev, ...unsure]);
  }

  /** «Mener du …?»: bytter varen som ble skrevet feil med den fra registeret. */
  async function fixSpelling(item: ShoppingItem, picked: Product) {
    setSpelling((prev) => prev.filter((s) => s.item.id !== item.id));
    const p = prefs[picked.id] ?? picked;
    const registry = await loadRegistry(getSupabase());
    const patch = {
      name: productLabel(p),
      product_id: p.id,
      category: registryCategory(p.name, p, registry),
    };
    setProducts((prev) => ({ ...prev, [p.id]: p }));
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...patch } : i)));
    const { error } = await getSupabase().from("shopping_items").update(patch).eq("id", item.id);
    if (error) load();
  }

  // Det du skriver tolkes som «antall + navn», f.eks. «2 toro lasagne». Vi søker på navnet.
  const typed = text.includes("\n") ? null : parseItemLine(text);

  /** + / − på en linje: endrer manuelle ekstra-varer, aldri menyvarene */
  async function changeRow(row: Row, delta: number) {
    const { item, extras } = row;
    if (!row.summary) return changeCount(item, delta);
    if (delta > 0) {
      const countable = extras.find((x) => parseCount(x.quantity));
      if (countable) return changeCount(countable, 1);
      const { data } = await getSupabase()
        .from("shopping_items")
        .insert({
          name: item.name,
          quantity: null,
          product_id: item.product_id,
          category: categoryOf(item),
          family_id: family.id,
          added_by: me.id,
        })
        .select("*");
      if (data) setItems((prev) => mergeRows(prev, data as ShoppingItem[]));
      return;
    }
    const bigger = extras.find((x) => extraCount(x) > 1);
    if (bigger) return changeCount(bigger, -1);
    const last = extras[extras.length - 1];
    if (last) await removeItem(last);
  }
  async function addProduct(picked: Product, fixedQuantity?: string) {
    // Generell vare med fast merkevare i familien: legg inn merkevaren
    const p = (picked.kind === "generic" && prefs[picked.id]) || picked;
    const quantity = fixedQuantity ?? typed?.quantity ?? "1";
    if (!fixedQuantity) setText("");
    setNewProductName(null);
    setProducts((prev) => ({ ...prev, [p.id]: p }));
    const { data } = await getSupabase()
      .from("shopping_items")
      .insert({
        name: productLabel(p),
        quantity,
        product_id: p.id,
        category: registryCategory(p.name, p, await loadRegistry(getSupabase())),
        family_id: family.id,
        added_by: me.id,
      })
      .select("*");
    if (data) setItems((prev) => mergeRows(prev, data as ShoppingItem[]));
  }

  /** Den generelle varen for en linje, hvis den har eller kan ha merkevarer. */
  function genericOf(row: Row) {
    const p = row.item.product_id ? products[row.item.product_id] : undefined;
    const gid = genericIdOf(p);
    return gid ? (products[gid] ?? null) : null;
  }

  /** «Bytt» når det finnes merkevarer for varen, ellers «+ Merke» for generelle varer. */
  function brandProps(item: ShoppingItem, rowMembers: ShoppingItem[]) {
    const p = item.product_id ? products[item.product_id] : undefined;
    const fav =
      p && item.status === "needed"
        ? { favorite: isFavorite(p.id), onFavorite: () => toggleFavorite(p, !isFavorite(p.id)) }
        : {};
    return { ...fav, ...brandOnly(item, rowMembers, p) };
  }

  function brandOnly(item: ShoppingItem, rowMembers: ShoppingItem[], p: Product | undefined) {
    const gid = genericIdOf(p);
    if (!gid || item.status !== "needed") return {};
    const count = variants[gid]?.length ?? 0;
    if (!count && p?.kind !== "generic") return {};
    return {
      brandLabel: count ? "Bytt" : "+ Merke",
      onBrand: () =>
        openBrand({ item, members: rowMembers, extras: [], summary: null, counter: null }),
    };
  }

  async function openBrand(row: Row) {
    const p = row.item.product_id ? products[row.item.product_id] : undefined;
    const gid = genericIdOf(p);
    if (gid && !products[gid]) await loadProducts([gid]);
    setBrandItem(row);
  }

  async function chooseBrand(row: Row, generic: Product, chosen: Product, remember: boolean) {
    setProducts((prev) => ({ ...prev, [chosen.id]: chosen }));
    const err = remember
      ? await setProductPref(family.id, me.id, generic, chosen)
      : await switchItems(
          row.members.filter((m) => m.product_id !== chosen.id).map((m) => m.id),
          chosen,
        );
    if (remember && !err) {
      // Varene på denne linjen byttes uansett (også de som er krysset av)
      await switchItems(
        row.members.filter((m) => m.product_id !== chosen.id).map((m) => m.id),
        chosen,
      );
      reloadPrefs();
    }
    setVariants((prev) =>
      chosen.id === generic.id || (prev[generic.id] ?? []).includes(chosen.id)
        ? prev
        : { ...prev, [generic.id]: [...(prev[generic.id] ?? []), chosen.id] },
    );
    load();
  }

  async function setStatus(item: ShoppingItem, status: ItemStatus) {
    const patch = {
      status,
      checked_by: status === "needed" ? null : me.id,
      checked_at: status === "needed" ? null : new Date().toISOString(),
    };
    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, ...patch } : i)),
    );
    const { error } = await getSupabase()
      .from("shopping_items")
      .update(patch)
      .eq("id", item.id);
    if (error) load();
  }

  /** Butikkategorien til en vare: lagret kategori, ellers produktets. Ukjente varer er «Annet». */
  const categoryOf = useCallback(
    (i: ShoppingItem): StoreCategoryId =>
      isCategoryId(i.category)
        ? i.category
        : i.product_id && products[i.product_id]
          ? guessCategory(products[i.product_id].name, products[i.product_id].category)
          : "annet",
    [products],
  );

  /** Endrer antallet med + / − (bare for varer som telles, f.eks. «2» eller «3 stk»). */
  async function changeCount(item: ShoppingItem, delta: number) {
    const c = parseCount(item.quantity);
    if (!c) return;
    const count = Math.max(1, c.count + delta);
    if (count === c.count) return;
    // 1 uten enhet vises ikke, så vi lagrer det som tomt
    const quantity = count === 1 && !c.unit ? null : formatCount(count, c.unit);
    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, quantity } : i)),
    );
    const { error } = await getSupabase()
      .from("shopping_items")
      .update({ quantity })
      .eq("id", item.id);
    if (error) load();
  }

  async function removeItem(item: ShoppingItem) {
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    await getSupabase().from("shopping_items").delete().eq("id", item.id);
  }

  async function clearDone() {
    const ids = items.filter((i) => i.status !== "needed").map((i) => i.id);
    if (
      !ids.length ||
      !confirm(`Fjerne ${ids.length} avkryssede varer fra listen?`)
    )
      return;
    setItems((prev) => prev.filter((i) => i.status === "needed"));
    await getSupabase().from("shopping_items").delete().in("id", ids);
  }

  async function clearAll() {
    if (
      !items.length ||
      !confirm(
        `Tømme hele handlelisten? Alle ${items.length} varer fjernes for hele familien.`,
      )
    )
      return;
    setItems([]);
    const { error } = await getSupabase()
      .from("shopping_items")
      .delete()
      .eq("family_id", family.id);
    if (error) load();
  }

  // Middagen er handlet: varene fra den tas ut av listen og legges ikke inn igjen
  async function markMealShopped(mealId: string) {
    setItems((prev) => prev.filter((i) => i.meal_entry_id !== mealId));
    const err = await setMealsShopped([mealId], me.id, true);
    if (err) load();
  }

  const needed = items.filter((i) => i.status === "needed");
  const done = items.filter((i) => i.status !== "needed");

  const groupItems = useCallback(
    (list: ShoppingItem[]) => {
      const needed = list;
      if (grouping === "all")
        return [{ key: "all", title: null as string | null, items: needed }];
      if (grouping === "store") {
        const byCat = new Map<StoreCategoryId, ShoppingItem[]>();
        for (const i of needed) {
          const c = categoryOf(i);
          byCat.set(c, [...(byCat.get(c) ?? []), i]);
        }
        return [...byCat.entries()]
          .sort(([a], [b]) => categoryOrder(a) - categoryOrder(b))
          .map(([c, list]) => ({
            key: c,
            title: `${CATEGORY_BY_ID[c].emoji} ${CATEGORY_BY_ID[c].label}`,
            items: [...list].sort((x, y) => x.name.localeCompare(y.name, "nb")),
          }));
      }
      const byMeal = new Map<string, ShoppingItem[]>();
      for (const i of needed) {
        const k = i.meal_entry_id ?? "none";
        byMeal.set(k, [...(byMeal.get(k) ?? []), i]);
      }
      return [...byMeal.entries()]
        .sort(([a], [b]) => {
          if (a === "none") return 1;
          if (b === "none") return -1;
          return (meals[a]?.date ?? "").localeCompare(meals[b]?.date ?? "");
        })
        .map(([k, list]) => ({
          key: k,
          title: k === "none" ? "Andre varer" : mealLabel(meals[k]),
          items: list,
        }));
    },
    [grouping, meals, categoryOf],
  );
  const groups = useMemo(() => groupItems(needed), [groupItems, needed]);
  // «Har / handlet» grupperes på samme måte som listen over
  const doneGroups = useMemo(() => groupItems(done), [groupItems, done]);

  // Varene som mangler, slått sammen per vare, til «Send til Oda»
  const odaLines = useMemo<OdaSendLine[]>(
    () =>
      buildRows(needed, products, meals).map((row) => {
        const p = row.item.product_id ? products[row.item.product_id] : undefined;
        return {
          id: row.item.id,
          name: row.item.name,
          query: p?.name || row.item.name,
          quantity: row.summary?.count ?? row.counter?.count ?? 1,
        };
      }),
    [needed, products, meals],
  );

  const brandGeneric = brandItem ? genericOf(brandItem) : null;
  return (
    <>
      <BrandSheet
        generic={brandGeneric}
        current={brandItem?.item.product_id ? (products[brandItem.item.product_id] ?? null) : null}
        preferredId={brandGeneric ? (prefs[brandGeneric.id]?.id ?? null) : null}
        onClose={() => setBrandItem(null)}
        onChoose={(p, remember) =>
          brandItem && brandGeneric ? chooseBrand(brandItem, brandGeneric, p, remember) : undefined
        }
      />
      <PageHeader
        title="Handleliste"
        subtitle={
          loading
            ? "Laster …"
            : needed.length
              ? `${needed.length} varer igjen`
              : "Alt er handlet 🎉"
        }
      />

      <form onSubmit={addItem} className="flex gap-2 px-4 pt-3">
        <input
          className="input"
          placeholder="Legg til vare, f.eks. 2 l melk"
          value={text}
          onChange={(e) => setText(e.target.value)}
          enterKeyHint="done"
          aria-label="Legg til vare eller søk etter produkt"
        />
        <button
          className="btn-primary h-12 w-12 shrink-0 px-0"
          disabled={!text.trim()}
          aria-label="Legg til"
        >
          <Icon name="plus" size={22} />
        </button>
      </form>

      {newProductName !== null ? (
        <div className="px-4 pt-2">
          <ProductForm
            initialName={newProductName}
            onSaved={addProduct}
            onCancel={() => setNewProductName(null)}
          />
        </div>
      ) : (
        typed &&
        typed.name.trim().length >= 2 && (
          <div className="card mx-4 mt-2 overflow-hidden">
            <ProductSuggestions
              q={typed.name}
              onPick={addProduct}
              onNewProduct={(n) => setNewProductName(n)}
              onFreeText={() => addText()}
              freeTextLabel={() => `Legg til «${text.trim()}» som tekst`}
            />
          </div>
        )
      )}

      {spelling
        .filter((s) => items.some((i) => i.id === s.item.id))
        .map(({ item, options }) => (
          <div key={item.id} className="px-4 pt-2">
            <SpellingHint
              name={item.name}
              options={options}
              onPick={(p) => fixSpelling(item, p)}
              onKeep={() => setSpelling((prev) => prev.filter((s) => s.item.id !== item.id))}
            />
          </div>
        ))}

      <div className="mx-4 mt-3 grid grid-cols-2 gap-2">
        <button type="button" className="btn-secondary w-full" onClick={() => setFavoritesOpen(true)}>
          <Icon name="star" size={18} /> Favoritter
        </button>
        <button type="button" className="btn-secondary w-full" onClick={() => setListsOpen(true)}>
          <Icon name="list" size={18} /> Faste lister
        </button>
      </div>
      <div className="mx-4 mt-2 empty:hidden">
        <Suspense>
          <OdaSend lines={odaLines} ready={!loading} />
        </Suspense>
      </div>
      <FamilyListsSheet
        open={listsOpen}
        onClose={() => setListsOpen(false)}
        shopping={items}
        prefs={prefs}
        onAdd={async (list) => {
          const rows = await addListItemsToShopping(family.id, me.id, list, prefs);
          const ps = list.flatMap((i) => (i.product ? [i.product] : []));
          setProducts((prev) => ({ ...prev, ...Object.fromEntries(ps.map((p) => [p.id, p])), ...Object.fromEntries(Object.values(prefs).map((p) => [p.id, p])) }));
          setItems((prev) => mergeRows(prev, rows));
        }}
        onRemove={async (ids) => {
          setItems((prev) => prev.filter((i) => !ids.includes(i.id)));
          await removeShoppingItems(ids);
        }}
      />
      <FavoritesSheet
        open={favoritesOpen}
        onClose={() => setFavoritesOpen(false)}
        inList={new Set(items.filter((i) => i.status === "needed" && i.product_id).map((i) => i.product_id!))}
        onAdd={(p) => addProduct(p, "1")}
      />

      <Segmented
        className="mx-4 mt-3"
        options={[
          ["all", "Alle varer"],
          ["store", "I butikken"],
          ["meal", "Per middag"],
        ]}
        value={grouping}
        onChange={setGrouping}
      />

      <div className="space-y-6 px-4 pt-5">
        {groups.map((g) => (
          <section key={g.key}>
            {g.title &&
              (grouping === "meal" && g.key !== "none" ? (
                <div className="mb-1 flex items-center justify-between gap-2 px-1">
                  <h2 className="min-w-0 text-[1.0625rem] leading-snug font-semibold">
                    {g.title}
                  </h2>
                  <button
                    type="button"
                    className="btn-ghost shrink-0 text-brand-700"
                    onClick={() => markMealShopped(g.key)}
                    title="Middagen er handlet – varene tas ut av listen"
                  >
                    <Icon name="check" size={16} /> Handlet
                  </button>
                </div>
              ) : (
                <h2 className="mb-1.5 px-1 text-[1.0625rem] font-semibold">
                  {g.title}
                </h2>
              ))}
            {g.items.length > 0 ? (
              <ul className="card divide-y divide-stone-100">
                {buildRows(g.items, products, meals).map((row) => {
                  const { item, members, summary } = row;
                  return (
                    <ItemRow
                      key={item.id}
                      item={item}
                      summary={summary}
                      meal={
                        grouping === "all" && item.meal_entry_id
                          ? meals[item.meal_entry_id]
                          : undefined
                      }
                      product={
                        item.product_id ? products[item.product_id] : undefined
                      }
                      basis={isStaple(staples, item)}
                      {...brandProps(item, members)}
                      addedBy={
                        item.added_by ? membersById[item.added_by] : undefined
                      }
                      checkedBy={
                        item.checked_by
                          ? membersById[item.checked_by]
                          : undefined
                      }
                      onStatus={(st) =>
                        members.forEach((m) => setStatus(m, st))
                      }
                      onRemove={() => members.forEach((m) => removeItem(m))}
                      counter={row.counter}
                      onCount={(d) => changeRow(row, d)}
                    />
                  );
                })}
              </ul>
            ) : (
              !loading && (
                <p className="py-6 text-center text-stone-400">
                  Ingen varer på listen.
                </p>
              )
            )}
          </section>
        ))}

        {done.length > 0 && (
          <section>
            <div className="mb-1 flex items-center justify-between px-1">
              <button
                className="flex min-h-11 items-center gap-1.5 text-[1.0625rem] font-semibold"
                aria-expanded={showDone}
                onClick={() => setShowDone(!showDone)}
              >
                Har eller handlet <span className="font-normal text-stone-500">{done.length}</span>
                <Icon name="down" size={16} className={`text-stone-400 transition-transform duration-300 ease-ios ${showDone ? "" : "-rotate-90"}`} />
              </button>
              <button
                className="btn-ghost py-1 text-red-600"
                onClick={clearDone}
              >
                Tøm
              </button>
            </div>
            {showDone && (
              <div className="space-y-3">
                {doneGroups.map((g) => (
                  <div key={g.key}>
                    {g.title && (
                      <h3 className="mb-1 px-1 text-xs font-semibold text-stone-400">
                        {g.title}
                      </h3>
                    )}
                    <ul className="card divide-y divide-stone-100">
                      {buildRows(g.items, products, meals).map(
                        ({ item, members, summary }) => (
                          <ItemRow
                            key={item.id}
                            item={item}
                            summary={summary}
                            meal={
                              grouping !== "meal" && item.meal_entry_id
                                ? meals[item.meal_entry_id]
                                : undefined
                            }
                            product={
                              item.product_id
                                ? products[item.product_id]
                                : undefined
                            }
                            basis={isStaple(staples, item)}
                            {...brandProps(item, members)}
                            addedBy={
                              item.added_by
                                ? membersById[item.added_by]
                                : undefined
                            }
                            checkedBy={
                              item.checked_by
                                ? membersById[item.checked_by]
                                : undefined
                            }
                            onStatus={(st) =>
                              members.forEach((m) => setStatus(m, st))
                            }
                            onRemove={() =>
                              members.forEach((m) => removeItem(m))
                            }
                          />
                        ),
                      )}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {items.length > 0 && (
          <div className="pt-4 pb-2 text-center">
            <button
              className="btn-ghost min-h-11 px-4 text-red-600"
              onClick={clearAll}
            >
              <Icon name="trash" size={18} /> Tøm hele handlelisten
            </button>
          </div>
        )}
      </div>
    </>
  );
}

type RowSummary = {
  count: number | null;
  /** Mengden menyen trenger, f.eks. «800 g» */
  amount: string | null;
  note: string | null;
  /** Antall pakker, f.eks. «2 pk à 400 g» (vises i parentes bak mengden) */
  packs?: string | null;
  /** Én linje per rett når varen brukes i flere retter */
  perMeal: { label: string; amount: string | null }[];
};
type Counter = { count: number; unit: string | null; canDecrease: boolean };
type Row = {
  item: ShoppingItem;
  members: ShoppingItem[];
  /** Manuelt lagt til (ikke fra menyen) */
  extras: ShoppingItem[];
  summary: RowSummary | null;
  counter: Counter | null;
};

function norm(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function extraCount(i: ShoppingItem) {
  return parseCount(i.quantity)?.count ?? 1;
}

/**
 * Samme produkt (eller navn) slås sammen til én linje, både fra menyen og manuelt lagt til.
 * Varer fra menyen regnes om til antall pakker; manuelle varer telles som ekstra.
 * En manuell vare som står alene oppfører seg som før (+ / − på antallet).
 */
function buildRows(
  list: ShoppingItem[],
  products: Record<string, Product>,
  meals: Record<string, MealInfo>,
): Row[] {
  const rows: Row[] = [];
  const byKey = new Map<string, Row>();
  for (const i of list) {
    const key = i.product_id ? `p:${i.product_id}` : `n:${norm(i.name)}`;
    let row = byKey.get(key);
    if (!row) {
      row = { item: i, members: [], extras: [], summary: null, counter: null };
      byKey.set(key, row);
      rows.push(row);
    }
    row.members.push(i);
    if (!i.meal_entry_id) row.extras.push(i);
    // Linjen vises med menyvaren som hovedvare
    else if (!row.item.meal_entry_id) row.item = i;
  }
  for (const r of rows) {
    const fromMenu = r.members.filter((m) => m.meal_entry_id);
    if (!fromMenu.length && r.extras.length === 1) {
      const c = parseCount(r.item.quantity);
      r.counter = c ? { ...c, canDecrease: c.count > 1 } : null;
      continue;
    }
    const product = r.item.product_id ? products[r.item.product_id] : undefined;
    const extra = r.extras.reduce((sum, x) => sum + extraCount(x), 0);
    const menu = fromMenu.length ? summarize(fromMenu, product, meals) : null;
    const menuCount = menu ? (menu.count ?? 1) : 0;
    const count = menuCount + extra;
    const parts: string[] = [];
    if (menu && extra) parts.push(`${menuCount} fra meny + ${extra} ekstra`);
    if (menu?.note) parts.push(menu.note);
    r.summary = {
      count,
      amount: menu?.amount ?? null,
      note: parts.join(" · ") || null,
      packs: extra ? null : (menu?.packs ?? null),
      perMeal: menu?.perMeal ?? [],
    };
    r.counter = { count, unit: null, canDecrease: extra > 0 && count > 1 };
  }
  return rows;
}

function memberAmounts(members: ShoppingItem[], pack: Amount | null, name: string) {
  return members.map((m) => {
    // «1,5 ss» smør på en vare som selges i gram → 22,5 g
    const converted = convertForPack(m.quantity, pack, name || m.name);
    if (converted) return converted;
    const a = parseAmount(m.quantity);
    // «1» / «2 stk» på et produkt som selges i vekt/volum = antall pakker
    if (a && a.base === "stk" && pack && pack.base !== "stk") {
      // Bare tall uten enhet: små tall er antall pakker, store tall er g/ml (f.eks. «400» kjøttdeig = 400 g)
      if (/^\s*\d+([.,]\d+)?\s*$/.test(m.quantity ?? "") && a.value >= 10)
        return { value: a.value, base: pack.base };
      return { value: a.value * pack.value, base: pack.base };
    }
    return a;
  });
}

/** Summerer når enhetene passer sammen, ellers «1 ss + 50 g» */
function totalOf(members: ShoppingItem[], pack: Amount | null, name = "") {
  const amounts = memberAmounts(members, pack, name);
  const bases = new Set(amounts.map((a) => a?.base));
  let total: Amount | null = null;
  if (!amounts.includes(null) && bases.size === 1) {
    total = {
      value: amounts.reduce((sum, a) => sum + a!.value, 0),
      base: amounts[0]!.base,
    };
  }
  let amount: string | null = null;
  if (total) amount = formatAmount(total);
  else if (members.some((m) => m.quantity))
    amount = members.map((m) => m.quantity || "1").join(" + ");
  return { total, amount };
}

function summarize(
  members: ShoppingItem[],
  product: Product | undefined,
  meals: Record<string, MealInfo>,
): RowSummary {
  const pack = packSize(product);
  const name = product?.name ?? members[0]?.name ?? "";
  const { total, amount } = totalOf(members, pack, name);
  const count = total ? packsFor(total, pack) : null;
  const byMeal = new Map<string, ShoppingItem[]>();
  for (const m of members) {
    const k = m.meal_entry_id ?? "";
    byMeal.set(k, [...(byMeal.get(k) ?? []), m]);
  }
  const mealNames = [...byMeal.keys()]
    .map((id) => shortMeal(meals[id]))
    .filter((x): x is string => !!x);
  // Brukes varen i flere retter, får hver rett sin egen linje med mengden sin
  const perMeal =
    byMeal.size > 1
      ? [...byMeal.entries()]
          .sort(([a], [b]) =>
            (meals[a]?.date ?? "").localeCompare(meals[b]?.date ?? ""),
          )
          .map(([id, ms]) => ({
            label: shortMeal(meals[id]) ?? "Rett",
            amount: totalOf(ms, pack, name).amount,
          }))
      : [];
  const parts: string[] = [];
  const packs =
    total && pack && count && total.base !== "stk"
      ? `${count} pk à ${formatAmount(pack)}`
      : null;
  if (mealNames.length && !perMeal.length) parts.push(mealNames.join(", "));
  return { count, amount, note: parts.join(" · ") || null, packs, perMeal };
}

function shortMeal(m?: MealInfo) {
  if (!m) return null;
  const d = fromISO(m.date);
  return `${shortTitle(m.title)} (${WEEKDAYS[(d.getDay() + 6) % 7].slice(0, 3).toLowerCase()})`;
}

/** Lange rettnavn kortes ned til maks 20 tegn i handlelisten */
function shortTitle(title: string, max = 20) {
  const t = title.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function ItemRow({
  item,
  meal,
  product,
  basis,
  addedBy,
  checkedBy,
  onStatus,
  onRemove,
  onCount,
  summary,
  counter,
  brandLabel,
  onBrand,
  favorite,
  onFavorite,
}: {
  favorite?: boolean;
  onFavorite?: () => void;
  brandLabel?: string;
  onBrand?: () => void;
  item: ShoppingItem;
  meal?: MealInfo;
  product?: Product;
  basis?: boolean;
  addedBy?: Member;
  checkedBy?: Member;
  onStatus: (s: ItemStatus) => void;
  onRemove: () => void;
  onCount?: (delta: number) => void;
  summary?: RowSummary | null;
  counter?: Counter | null;
}) {
  const isDone = item.status !== "needed";
  const allergy = useAllergyCheck()(item.name, product?.allergens);
  // Antall som telles vises ved + / − i stedet for foran navnet
  const counted = !isDone && onCount ? (counter ?? null) : null;
  const showQuantityText = !summary && item.quantity && !counted;
  const packs = counted ? null : (summary?.count ?? null);
  return (
    <li className="flex items-center gap-2 py-2.5 pr-3 pl-3">
      <div
        role="button"
        tabIndex={0}
        aria-label={isDone ? `Angre ${item.name}` : `Handlet ${item.name}`}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2"
        onClick={() => onStatus(isDone ? "needed" : "bought")}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onStatus(isDone ? "needed" : "bought");
          }
        }}
      >
        <span
          aria-hidden
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
            isDone ? "bg-brand-600 text-white" : "border-[1.5px] border-stone-300"
          }`}
        >
          {isDone && <Icon name="check" size={14} />}
        </span>
        <span className={`shrink-0 ${isDone ? "opacity-40" : ""}`}>
          {/* Varer uten kobling til registeret får ikon ut fra navnet («Potet» → 🥔) */}
          <ProductThumb product={product ?? { name: item.name, category: item.category, image_url: null }} size={36} />
        </span>
        <div className="min-w-0 flex-1">
          <div
            className={`break-words ${isDone ? "text-stone-400 line-through" : ""}`}
          >
            <span
              className={allergy.bold ? "font-bold" : undefined}
              title={allergy.title}
            >
              {item.name}
            </span>
            {(summary?.amount || showQuantityText) && (
              <span className="text-stone-500">
                {" "}
                · {summary?.amount ?? item.quantity}
                {summary?.packs && ` (${summary.packs})`}
              </span>
            )}
            {!summary?.packs && packs !== null && packs >= 1 && (
              <span className="font-semibold text-stone-700">
                {" "}
                · {packs} pk
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-stone-400">
            {basis && (
              <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800">
                Basis
              </span>
            )}
            {product && productSubtitle(product) && (
              <span>{productSubtitle(product)}</span>
            )}
            {onFavorite && (
              <button
                type="button"
                className={`-my-1 px-1 py-1 text-sm ${favorite ? "text-amber-500" : "text-stone-300"}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onFavorite();
                }}
                onKeyDown={(e) => e.stopPropagation()}
                aria-pressed={favorite}
                aria-label={favorite ? `Fjern ${item.name} fra favoritter` : `Legg ${item.name} til favoritter`}
              >
                <Icon name="star" size={16} filled={favorite} />
              </button>
            )}
            {onBrand && (
              <button
                type="button"
                className="-my-1 rounded-full bg-fill px-2.5 py-1 font-medium text-stone-700 active:bg-fill-pressed"
                onClick={(e) => {
                  e.stopPropagation();
                  onBrand();
                }}
                onKeyDown={(e) => e.stopPropagation()}
              >
                {brandLabel}
              </button>
            )}
            {summary?.perMeal.length ? (
              <>
                {summary.note && (
                  <span className="w-full text-stone-500">{summary.note}</span>
                )}
                {summary.perMeal.map((m, idx) => (
                  <span
                    key={`${idx}-${m.label}`}
                    className="flex w-full gap-1 text-stone-500"
                  >
                    <span className="min-w-0 flex-1">{m.label}</span>
                    {m.amount && (
                      <span className="shrink-0 tabular-nums">{m.amount}</span>
                    )}
                  </span>
                ))}
              </>
            ) : summary?.note ? (
              <span className="w-full text-stone-500">{summary.note}</span>
            ) : (
              meal && <span>{shortMeal(meal)}</span>
            )}
            {isDone && checkedBy && (
              <span>
                {item.status === "have" ? "Har allerede" : "Handlet"} ·{" "}
                {checkedBy.display_name}
              </span>
            )}
            {!isDone && addedBy && (
              <span className="inline-flex items-center gap-1">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: addedBy.color }}
                />
                {addedBy.display_name}
              </span>
            )}
          </div>
        </div>
      </div>
      {counted && onCount && (
        <div className="flex shrink-0 items-center rounded-full bg-fill">
          {counted.canDecrease && (
            <button
              className="flex h-9 w-9 items-center justify-center rounded-full text-stone-700 active:bg-fill-pressed"
              onClick={() => onCount(-1)}
              aria-label={`Ett mindre ${item.name}`}
            >
              <Icon name="minus" size={16} />
            </button>
          )}
          {counted.count >= 1 && (
            <span
              className="min-w-5 text-center first:pl-3 text-sm font-semibold tabular-nums"
              aria-label="Antall"
            >
              {formatCount(counted.count, counted.unit)}
            </span>
          )}
          <button
            className="flex h-9 w-9 items-center justify-center rounded-full text-stone-700 active:bg-fill-pressed"
            onClick={() => onCount(1)}
            aria-label={`Ett til ${item.name}`}
          >
            <Icon name="plus" size={16} />
          </button>
        </div>
      )}
      {isDone && (
        <button
          className="btn-ghost py-1 text-stone-400"
          onClick={onRemove}
          aria-label={`Fjern ${item.name}`}
        >
          <Icon name="close" size={16} />
        </button>
      )}
    </li>
  );
}

function mealLabel(m?: MealInfo) {
  if (!m) return "Middag";
  const d = fromISO(m.date);
  return `${WEEKDAYS[(d.getDay() + 6) % 7]} ${shortDate(d)} · ${m.title}`;
}

function mergeRows(prev: ShoppingItem[], rows: ShoppingItem[]) {
  const ids = new Set(prev.map((i) => i.id));
  return [...prev, ...rows.filter((r) => !ids.has(r.id))];
}
