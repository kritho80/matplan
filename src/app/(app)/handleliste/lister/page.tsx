"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFamily } from "@/components/family-provider";
import { PageHeader } from "@/components/page-header";
import { LIST_EMOJIS, listTitle, useFamilyLists } from "@/components/family-lists";
import { createFamilyList } from "@/lib/family-lists";

/** Familiens faste lister: se, lag nye og åpne en liste for å endre eller slette den. */
export default function FamilyListsPage() {
  const { family, me } = useFamily();
  const router = useRouter();
  const { lists, loading } = useFamilyLists();
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("📋");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    setError(null);
    const res = await createFamilyList(family.id, me.id, name, emoji);
    setSaving(false);
    if ("error" in res) return setError(res.error);
    router.push(`/handleliste/lister/${res.id}`);
  }

  return (
    <>
      <PageHeader
        title="Faste lister"
        subtitle="Varer dere kjøper ofte, klare for handlelisten"
        action={
          <Link href="/handleliste" className="btn-ghost shrink-0">
            ← Handleliste
          </Link>
        }
      />
      <div className="space-y-6 px-4 pt-4">
        {loading ? (
          <p className="text-sm text-stone-500">Laster …</p>
        ) : lists.length ? (
          <ul className="card divide-y divide-stone-100">
            {lists.map((l) => (
              <li key={l.id}>
                <Link href={`/handleliste/lister/${l.id}`} className="flex min-h-14 items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{listTitle(l)}</span>
                    <span className="block truncate text-sm text-stone-500">
                      {l.items.length
                        ? `${l.items.length} ${l.items.length === 1 ? "vare" : "varer"}: ${l.items
                            .slice(0, 4)
                            .map((i) => i.name)
                            .join(", ")}${l.items.length > 4 ? " …" : ""}`
                        : "Tom liste"}
                    </span>
                  </span>
                  <span className="text-stone-400" aria-hidden>
                    ›
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-500">
            Ingen lister ennå. Lag f.eks. «Standardvarer» med det dere kjøper hver uke, eller «Hytta» med det som må med på tur.
          </p>
        )}

        <form onSubmit={create} className="card space-y-3 p-4">
          <h2 className="font-semibold">Ny liste</h2>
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
          <input
            className="input"
            placeholder="Navn, f.eks. Standardvarer"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Navn på listen"
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button className="btn-primary w-full" disabled={!name.trim() || saving}>
            {saving ? "Lager …" : "+ Lag listen"}
          </button>
        </form>
      </div>
    </>
  );
}
