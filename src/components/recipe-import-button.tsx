"use client";

import { useState } from "react";
import { importRecipe, type ImportedRecipe } from "@/lib/recipes";

/** «Hent oppskriften» for en lenke: leser navn, porsjoner, bilde og ingredienser fra siden. */
export function RecipeImportButton({
  url,
  onImported,
  label = "📥 Hent navn og ingredienser fra lenken",
  doneText,
}: {
  url: string;
  onImported: (r: ImportedRecipe) => void | Promise<void>;
  label?: string;
  doneText?: (r: ImportedRecipe) => string;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const valid = /^https?:\/\/\S+\.\S+/.test(url.trim());
  if (!valid) return null;

  async function run() {
    setBusy(true);
    setMsg(null);
    const r = await importRecipe(url.trim());
    if ("error" in r) {
      setBusy(false);
      setMsg({ ok: false, text: r.error });
      return;
    }
    await onImported(r);
    setBusy(false);
    setMsg({
      ok: true,
      text: doneText
        ? doneText(r)
        : `Hentet «${r.name}» fra ${r.source}: ${r.ingredients.length} ingredienser${r.servings ? `, ${r.servings} porsjoner` : ""}.`,
    });
  }

  return (
    <div className="mt-1">
      <button
        type="button"
        className="btn-ghost -ml-3 text-sm text-brand-700"
        onClick={run}
        disabled={busy}
      >
        {busy
          ? "Henter oppskriften …"
          : label}
      </button>
      {msg && (
        <p className={`text-xs ${msg.ok ? "text-brand-700" : "text-red-600"}`}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
