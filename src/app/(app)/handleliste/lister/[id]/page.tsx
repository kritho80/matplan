"use client";

import { Icon } from "@/components/icon";
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { PageHeader } from "@/components/page-header";
import { ProductSuggestions } from "@/components/product-picker";
import { ProductForm } from "@/components/product-form";
import { ListToShop, LIST_EMOJIS, listTitle, useFamilyLists } from "@/components/family-lists";
import {
  addFamilyListItem,
  addListItemsToShopping,
  deleteFamilyList,
  removeFamilyListItem,
  removeShoppingItems,
  updateFamilyList,
  type ShoppingRef,
} from "@/lib/family-lists";
import { parseItemLine } from "@/lib/items";
import { loadProductPrefs, type ProductPrefs } from "@/lib/week-sync";
import type { FamilyListItem, Product } from "@/lib/types";

export default function FamilyListPage() {
  return (
    <Suspense>
      <FamilyListPageInner />
    </Suspense>
  );
}

function FamilyListPageInner() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { family, me } = useFamily();
  const { lists, setLists, loading, reload } = useFamilyLists();
  const list = lists.find((l) => l.id === id) ?? null;

  const [text, setText] = useState("");
  const [newProductName, setNewProductName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [shopping, setShopping] = useState<ShoppingRef[]>([]);
  const [prefs, setPrefs] = useState<ProductPrefs>({});
  const [toast, setToast] = useState<string | null>(null);

  const loadShopping = useCallback(async () => {
    const { data } = await getSupabase()
      .from("shopping_items")
      .select("id, status, product_id, name, meal_entry_id")
      .eq("family_id", family.id)
      .eq("status", "needed");
    setShopping((data as ShoppingRef[]) ?? []);
  }, [family.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadShopping();
    loadProductPrefs(family.id).then(setPrefs);
  }, [family.id, loadShopping]);

  const typed = parseItemLine(text);

  async function addItem(item: { name: string; quantity?: string | null; product?: Product | null }) {
    if (!list) return;
    setText("");
    setNewProductName(null);
    setError(null);
    const res = await addFamilyListItem(list, { ...item, quantity: item.quantity ?? typed?.quantity ?? null });
    if ("error" in res) return setError(res.error);
    setLists((prev) => prev.map((l) => (l.id === list.id ? { ...l, items: [...l.items, res] } : l)));
  }

  async function removeItem(i: FamilyListItem) {
    setLists((prev) => prev.map((l) => (l.id === i.list_id ? { ...l, items: l.items.filter((x) => x.id !== i.id) } : l)));
    const err = await removeFamilyListItem(i.id);
    if (err) {
      setError(err);
      reload();
    }
  }

  async function addToShopping(items: FamilyListItem[]) {
    const rows = await addListItemsToShopping(family.id, me.id, items, prefs);
    setShopping((prev) => [...prev, ...rows]);
    setToast(rows.length === 1 ? `${rows[0].name} er lagt i handlelisten` : `${rows.length} varer er lagt i handlelisten`);
  }

  async function removeFromShopping(ids: string[]) {
    setShopping((prev) => prev.filter((r) => !ids.includes(r.id)));
    setToast(null);
    const err = await removeShoppingItems(ids);
    if (err) {
      setError(err);
      loadShopping();
    }
  }

  async function remove() {
    if (!list) return;
    const err = await deleteFamilyList(list.id);
    if (err) return setError(err);
    router.push("/handleliste/lister");
  }

  if (loading)
    return (
      <>
        <PageHeader title="Liste" subtitle="Laster …" />
      </>
    );
  if (!list)
    return (
      <>
        <PageHeader title="Fant ikke listen" />
        <div className="px-4 pt-4">
          <Link href="/handleliste/lister" className="btn-secondary block text-center">
            <Icon name="left" size={18} /> Til faste lister
          </Link>
        </div>
      </>
    );

  return (
    <>
      <PageHeader
        title={listTitle(list)}
        subtitle={`${list.items.length} ${list.items.length === 1 ? "vare" : "varer"}`}
        back={{ href: "/handleliste/lister", label: "Lister" }}
      />
      <div className="space-y-4 px-4 pt-4">
        {editing ? (
          <ListNameForm
            name={list.name}
            emoji={list.emoji}
            onCancel={() => setEditing(false)}
            onSave={async (name, emoji) => {
              const err = await updateFamilyList(list.id, { name, emoji });
              if (err) return setError(err);
              setLists((prev) => prev.map((l) => (l.id === list.id ? { ...l, name, emoji } : l)));
              setEditing(false);
            }}
          />
        ) : (
          <button type="button" className="btn-secondary w-full" onClick={() => setEditing(true)}>
            <Icon name="pencil" size={18} /> Endre navn
          </button>
        )}
        {toast && (
          <p className="rounded-xl bg-brand-50 px-3 py-2 text-sm text-brand-700" role="status">
            {toast}.{" "}
            <Link href="/handleliste" className="font-medium underline">
              Se handlelisten
            </Link>
          </p>
        )}

        {list.items.length ? (
          <ListToShop
            list={list}
            shopping={shopping}
            prefs={prefs}
            onAdd={addToShopping}
            onRemove={removeFromShopping}
            onDelete={removeItem}
          />
        ) : (
          <p className="text-sm text-stone-500">Listen er tom. Søk etter varer under for å fylle den.</p>
        )}

        {newProductName !== null ? (
          <ProductForm initialName={newProductName} onCancel={() => setNewProductName(null)} onSaved={(p) => addItem({ name: p.name, product: p })} />
        ) : (
          <form
            className="card"
            onSubmit={(e) => {
              e.preventDefault();
              if (typed) addItem(typed);
            }}
          >
            <input
              className="w-full rounded-[1.375rem] px-4 py-3 outline-none"
              placeholder="Legg til vare, f.eks. melk"
              value={text}
              onChange={(e) => setText(e.target.value)}
              enterKeyHint="done"
              aria-label="Søk etter vare å legge på listen"
            />
            {typed && typed.name.length >= 2 && (
              <ProductSuggestions
                q={typed.name}
                onPick={(p) => addItem({ name: p.name, product: p })}
                onNewProduct={(n) => setNewProductName(n)}
                onFreeText={() => addItem(typed)}
                freeTextLabel={() => `Legg til «${text.trim()}» som tekst`}
              />
            )}
          </form>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="pt-4">
          {confirmDelete ? (
            <div className="card space-y-3 p-4">
              <p className="text-sm">
                Slette «{list.name}»? Varene i handlelisten blir stående.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className="btn-secondary" onClick={() => setConfirmDelete(false)}>
                  Avbryt
                </button>
                <button type="button" className="btn-primary bg-red-600 active:bg-red-700" onClick={remove}>
                  Slett listen
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn-ghost w-full text-red-600" onClick={() => setConfirmDelete(true)}>
              <Icon name="trash" size={18} /> Slett listen
            </button>
          )}
        </div>
      </div>

    </>
  );
}

function ListNameForm({
  name: initialName,
  emoji: initialEmoji,
  onSave,
  onCancel,
}: {
  name: string;
  emoji: string | null;
  onSave: (name: string, emoji: string | null) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [emoji, setEmoji] = useState(initialEmoji ?? "📋");
  return (
    <form
      className="card space-y-3 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSave(name.trim(), emoji);
      }}
    >
      <div className="-mx-1 flex flex-wrap gap-1">
        {LIST_EMOJIS.map((e) => (
          <button
            key={e}
            type="button"
            className={`flex h-11 w-11 items-center justify-center rounded-xl text-xl ${emoji === e ? "bg-brand-100" : ""}`}
            onClick={() => setEmoji(e)}
            aria-pressed={emoji === e}
            aria-label={`Ikon ${e}`}
          >
            {e}
          </button>
        ))}
      </div>
      <input className="input" value={name} onChange={(e) => setName(e.target.value)} aria-label="Navn på listen" />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Avbryt
        </button>
        <button className="btn-primary" disabled={!name.trim()}>
          Lagre
        </button>
      </div>
    </form>
  );
}
