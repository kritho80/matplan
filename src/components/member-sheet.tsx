"use client";

import { ALLERGEN_LIST, ALLERGY_DISCLAIMER, allergenOf, isCheckboxEntry } from "@/lib/allergens";
import { useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { Sheet } from "@/components/sheet";
import { TagInput } from "@/components/tag-input";
import { ROLE_LABEL, type Member, type Role } from "@/lib/types";

const COLORS = ["#16a34a", "#0ea5e9", "#f97316", "#a855f7", "#ec4899", "#eab308", "#ef4444", "#64748b"];

export function MemberSheet({ member, onClose, onSaved }: { member: Member | "new" | null; onClose: () => void; onSaved: () => void }) {
  const title = member === "new" ? "Ny profil" : member ? member.display_name : "";
  return (
    <Sheet open={!!member} onClose={onClose} title={title}>
      {member && <MemberForm key={member === "new" ? "new" : member.id} member={member === "new" ? null : member} onSaved={onSaved} />}
    </Sheet>
  );
}

function MemberForm({ member, onSaved }: { member: Member | null; onSaved: () => void }) {
  const { family, me, members, isAdmin, isAdult } = useFamily();
  const canEdit = isAdult || member?.id === me.id;
  const [name, setName] = useState(member?.display_name ?? "");
  const [role, setRole] = useState<Role>(member?.role ?? "child");
  const [color, setColor] = useState(member?.color ?? COLORS[members.length % COLORS.length]);
  const [allergies, setAllergies] = useState<string[]>(member?.allergies ?? []);
  // Allergier er bare aktuelt for noen: åpen hvis personen har noen
  const [allergyOpen, setAllergyOpen] = useState((member?.allergies ?? []).length > 0);
  const [likes, setLikes] = useState<string[]>(member?.likes ?? []);
  const [dislikes, setDislikes] = useState<string[]>(member?.dislikes ?? []);
  const [diet, setDiet] = useState(member?.diet ?? "");
  const [notes, setNotes] = useState(member?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const payload = {
      display_name: name.trim(),
      color,
      allergies,
      likes,
      dislikes,
      diet: diet.trim() || null,
      notes: notes.trim() || null,
    };
    const supabase = getSupabase();
    const { error } = member
      ? await supabase
          .from("family_members")
          .update(isAdmin ? { ...payload, role } : payload)
          .eq("id", member.id)
      : await supabase.from("family_members").insert({ ...payload, role: role === "admin" ? "adult" : role, family_id: family.id });
    setBusy(false);
    if (error) setError(error.message);
    else onSaved();
  }

  async function remove() {
    if (!member || !confirm(`Fjerne ${member.display_name} fra familien?`)) return;
    setBusy(true);
    const { error } = await getSupabase().from("family_members").delete().eq("id", member.id);
    setBusy(false);
    if (error) setError(error.message);
    else onSaved();
  }

  const roleOptions: Role[] = member?.user_id ? ["admin", "adult", "child"] : ["adult", "child"];

  return (
    <form onSubmit={save} className="space-y-4">
      <fieldset disabled={!canEdit} className="space-y-4">
        <div>
          <label className="label" htmlFor="mname">
            Navn
          </label>
          <input id="mname" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
        </div>

        {(isAdmin || !member) && member?.id !== me.id && (
          <div>
            <span className="label">Rolle</span>
            <div className="flex gap-2">
              {roleOptions.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`flex-1 rounded-xl border px-3 py-2 text-sm ${role === r ? "border-brand-600 bg-brand-50 font-semibold text-brand-700" : "border-stone-300"}`}
                  onClick={() => setRole(r)}
                >
                  {ROLE_LABEL[r]}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <span className="label">Farge</span>
          <div className="flex gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Farge ${c}`}
                className={`h-8 w-8 rounded-full ${color === c ? "ring-2 ring-stone-900 ring-offset-2" : ""}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-stone-200">
          <button
            type="button"
            className="flex min-h-12 w-full items-center gap-3 px-3 text-left"
            aria-expanded={allergyOpen}
            onClick={() => setAllergyOpen((o) => !o)}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">Allergier og hensyn</span>
              <span className={`block truncate text-xs ${allergies.length ? "text-red-700" : "text-stone-500"}`}>
                {allergies.length
                  ? allergies
                      .map((x) => ALLERGEN_LIST.find((a) => a.id === allergenOf(x) && isCheckboxEntry(x))?.label ?? x)
                      .join(", ")
                  : "Ingen – trykk for å legge til"}
              </span>
            </span>
            <span className="text-stone-400" aria-hidden>
              {allergyOpen ? "▲" : "▼"}
            </span>
          </button>
          {allergyOpen && (
        <div className="space-y-2 border-t border-stone-100 p-3">
          <div className="grid grid-cols-2 gap-1.5">
            {ALLERGEN_LIST.map((a) => {
              const on = allergies.some((x) => allergenOf(x) === a.id);
              return (
                <label
                  key={a.id}
                  className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm ${
                    on ? "border-red-300 bg-red-50 text-red-800" : "border-stone-200"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-red-600"
                    checked={on}
                    onChange={() =>
                      setAllergies((prev) =>
                        on ? prev.filter((x) => allergenOf(x) !== a.id) : [...prev, a.id],
                      )
                    }
                  />
                  {a.label}
                </label>
              );
            })}
          </div>
          <label className="label mt-3" htmlFor="allergies">
            Andre allergier og hensyn
          </label>
          <p className="-mt-1 text-xs text-stone-500">
            Presiseringer, kryssallergier, cøliaki, halal eller annet vi må ta hensyn til.
          </p>
          <TagInput
            id="allergies"
            tone="red"
            value={allergies.filter((x) => !isCheckboxEntry(x))}
            onChange={(free) => setAllergies((prev) => [...prev.filter(isCheckboxEntry), ...free])}
            placeholder="F.eks. cøliaki, halal, erter, kiwi"
          />
          <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">⚠️ {ALLERGY_DISCLAIMER}</p>
        </div>
          )}
        </div>
        <div>
          <label className="label" htmlFor="likes">
            Liker
          </label>
          <TagInput id="likes" tone="green" value={likes} onChange={setLikes} placeholder="F.eks. taco, pasta" />
        </div>
        <div>
          <label className="label" htmlFor="dislikes">
            Liker ikke
          </label>
          <TagInput id="dislikes" value={dislikes} onChange={setDislikes} placeholder="F.eks. fiskeboller" />
        </div>
        <div>
          <label className="label" htmlFor="diet">
            Kosthold
          </label>
          <input id="diet" className="input" placeholder="F.eks. vegetar, laktosefri" value={diet} onChange={(e) => setDiet(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="mnotes">
            Notater
          </label>
          <textarea id="mnotes" className="input min-h-20" placeholder="F.eks. «kan inneholde spor av» går bra" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </fieldset>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {canEdit && (
        <div className="flex gap-3">
          {member && isAdmin && member.id !== me.id && (
            <button type="button" className="btn-secondary text-red-600" onClick={remove} disabled={busy}>
              Fjern
            </button>
          )}
          <button className="btn-primary flex-1" disabled={busy}>
            {member ? "Lagre" : "Legg til"}
          </button>
        </div>
      )}
    </form>
  );
}
