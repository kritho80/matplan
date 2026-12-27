"use client";

import { useState } from "react";
import { Sheet } from "@/components/sheet";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { DAY_NOTE_PRESETS } from "@/lib/day-notes";
import { WEEKDAYS, fromISO, shortDate } from "@/lib/dates";
import type { DayNote } from "@/lib/types";

/** Bunnark for dagens kommentar i ukeplanen («Borte», «Hockeytrening – rask middag» …). */
export function DayNoteSheet({
  date,
  note,
  onClose,
  onSaved,
}: {
  date: string | null;
  note: DayNote | undefined;
  onClose: () => void;
  onSaved: () => void;
}) {
  const d = date ? fromISO(date) : null;
  const title = d ? `Kommentar ${WEEKDAYS[(d.getDay() + 6) % 7].toLowerCase()} ${shortDate(d)}` : "Kommentar";
  return (
    <Sheet open={!!date} onClose={onClose} title={title}>
      {date && <DayNoteForm key={date} date={date} note={note} onSaved={onSaved} />}
    </Sheet>
  );
}

function DayNoteForm({ date, note, onSaved }: { date: string; note: DayNote | undefined; onSaved: () => void }) {
  const { family, me } = useFamily();
  const [text, setText] = useState(note?.note ?? "");
  const [noDinner, setNoDinner] = useState(note?.no_dinner ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = getSupabase();
    const value = text.trim();
    const { error } =
      !value && !noDinner
        ? await supabase.from("day_notes").delete().eq("family_id", family.id).eq("date", date)
        : await supabase.from("day_notes").upsert({
            family_id: family.id,
            date,
            note: value,
            no_dinner: noDinner,
            updated_by: me.id,
            updated_at: new Date().toISOString(),
          });
    setBusy(false);
    if (error) return setError("Kunne ikke lagre kommentaren. Prøv igjen.");
    onSaved();
  }

  async function remove() {
    setBusy(true);
    const { error } = await getSupabase().from("day_notes").delete().eq("family_id", family.id).eq("date", date);
    setBusy(false);
    if (error) return setError("Kunne ikke fjerne kommentaren. Prøv igjen.");
    onSaved();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {DAY_NOTE_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            className="chip min-h-11 px-3"
            onClick={() => {
              setText(p.note);
              setNoDinner(!!p.noDinner);
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div>
        <label className="label" htmlFor="day-note">
          Kommentar
        </label>
        <textarea
          id="day-note"
          className="input min-h-20"
          autoFocus
          maxLength={300}
          placeholder="F.eks. hockeytrening kl. 18 – noe raskt"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <p className="mt-1 text-xs text-stone-500">
          Vises på dagen i menyen, og AI-en tar hensyn til den når den foreslår middager.
        </p>
      </div>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="switch order-last ml-auto"
          checked={noDinner}
          onChange={(e) => setNoDinner(e.target.checked)}
        />
        <span>Trenger ikke middag denne dagen</span>
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-3">
        {note && (
          <button type="button" className="btn-secondary flex-1" onClick={remove} disabled={busy}>
            Fjern
          </button>
        )}
        <button type="submit" className="btn-primary flex-1" disabled={busy}>
          Lagre
        </button>
      </div>
    </form>
  );
}
