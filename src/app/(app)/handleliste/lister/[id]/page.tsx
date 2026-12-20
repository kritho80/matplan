"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { PageHeader } from "@/components/page-header";
import { Sheet } from "@/components/sheet";
import { ProductThumb } from "@/components/product-thumb";
import { ProductSuggestions } from "@/components/product-picker";
import { ProductForm } from "@/components/product-form";
import { ListToShop, LIST_EMOJIS, listTitle, useFamilyLists } from "@/components/family-lists";
import {
  addFamilyListItem,
  addListItemsToShopping,
  deleteFamilyList,
  neededKeys,
  removeFamilyListItem,
  updateFamilyList,
  updateFamilyListItem,
} from "@/lib/family-lists";
import { parseItemLine } from "@/lib/items";
import { loadProductPrefs, type ProductPrefs } from "@/lib/week-sync";
import type { FamilyListItem, Product, ShoppingItem } from "@/lib/types";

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
  const [shopOpen, setShopOpen] = useState(false);
  const [shopping, setShopping] = useState<Pick<ShoppingItem, "status" | "product_id" | "name">[]>([]);
  const [prefs, setPrefs] = useState<ProductPrefs>({});
  const [toast, setToast] = useState<string | null>(null);

  const loadShopping = useCallback(async () => {
    const { data } = await getSupabase()
      .from("shopping_items")
      .select("status, product_id, name")
      .eq("family_id", family.id)
      .eq("status", "needed");
    setShopping((data as Pick<ShoppingItem, "status" | "product_id" | "name">[]) ?? []);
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

  async function saveQuantity(i: FamilyListItem, quantity: string) {
    const q = quantity.trim() || null;
    if (q === (i.quantity ?? null)) return;
    setLists((prev) =>
      prev.map((l) => (l.id === i.list_id ? { ...l, items: l.items.map((x) => (x.id === i.id ? { ...x, quantity: q } : x)) } : l)),
    );
    const err = await updateFamilyListItem(i.id, { quantity: q });
    if (err) setError(err);
  }

  async function addToShopping(items: FamilyListItem[]) {
    const rows = await addListItemsToShopping(family.id, me.id, items, prefs);
    setShopping((prev) => [...prev, ...rows]);
    setToast(rows.length === 1 ? `${rows[0].name} er lagt i handlelisten` : `${rows.length} varer er lagt i handlelisten`);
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
            ← Til faste lister
          </Link>
        </div>
      </>
    );

  const inList = neededKeys(shopping);

  return (
    <>
      <PageHeader
        title={listTitle(list)}
        subtitle={`${list.items.length} ${list.items.length === 1 ? "vare" : "varer"}`}
        action={
          <Link href="/handleliste/lister" className="btn-ghost shrink-0">
            ← Lister
          </Link>
        }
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
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <button type="button" className="btn-primary" disabled={!list.items.length} onClick={() => setShopOpen(true)}>
              🛒 Legg i handlelisten
            </button>
            <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>
              ✏️ Navn
            </button>
          </div>
        )}
        {toast && (
          <p className="rounded-xl bg-brand-50 px-3 py-2 text-sm text-brand-700" role="status">
            ✓ {toast}.{" "}
            <Link href="/handleliste" className="font-medium underline">
              Se handlelisten
            </Link>
          </p>
        )}

        {list.items.length ? (
          <ul className="card divide-y divide-stone-100">
            {list.items.map((i) => (
              <li key={i.id} className="flex items-center gap-2 pl-3">
                {i.product ? <ProductThumb product={i.product} size={36} /> : <span className="w-9 text-center text-stone-400">•</span>}
                <span className="min-w-0 flex-1 truncate py-3">{i.name}</span>
                <input
                  key={i.quantity ?? ""}
                  className="w-20 rounded-lg border border-stone-200 px-2 py-2 text-right text-sm"
                  defaultValue={i.quantity ?? ""}
                  placeholder="Antall"
                  aria-label={`Mengde for ${i.name}`}
                  onBlur={(e) => saveQuantity(i, e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                />
                <button
                  type="button"
                  className="flex h-11 w-11 shrink-0 items-center justify-center text-stone-400"
                  onClick={() => removeItem(i)}
                  aria-label={`Fjern ${i.name} fra listen`}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-500">Listen er tom. Søk etter varer under for å fylle den.</p>
        )}

        {newProductName !== null ? (
          <ProductForm initialName={newProductName} onCancel={() => setNewProductName(null)} onSaved={(p) => addItem({ name: p.name, product: p })} />
        ) : (
          <form
            className="rounded-xl border border-stone-200 bg-white"
            onSubmit={(e) => {
              e.preventDefault();
              if (typed) addItem(typed);
            }}
          >
            <input
              className="w-full rounded-xl px-3 py-3 outline-none"
              placeholder="Legg til vare, f.eks. 2 l melk"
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
                <button type="button" className="btn-primary bg-red-600" onClick={remove}>
                  Slett listen
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn-ghost w-full text-red-600" onClick={() => setConfirmDelete(true)}>
              🗑 Slett listen
            </button>
          )}
        </div>
      </div>

      <Sheet open={shopOpen} onClose={() => setShopOpen(false)} title={`🛒 ${listTitle(list)}`}>
        <ListToShop list={list} inList={inList} prefs={prefs} onAdd={addToShopping} />
      </Sheet>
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
            className={`flex h-11 w-11 items-center justify-center rounded-xl text-xl ${emoji === e ? "bg-brand-50 ring-2 ring-brand-600" : ""}`}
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
