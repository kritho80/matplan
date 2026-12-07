"use client";

import { useState } from "react";
import { getSupabase } from "@/lib/supabase/client";

/** Sett eller bytt PIN (passord) for innlogging med e-post og PIN. */
export function SetPin({ initialOpen = false }: { initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await getSupabase().auth.updateUser({ password: pin });
    setBusy(false);
    if (error) setMsg({ ok: false, text: error.message });
    else {
      setMsg({ ok: true, text: "PIN er lagret. Du kan nå logge inn med e-post og PIN." });
      setPin("");
      setOpen(false);
    }
  }

  return (
    <div className="border-t border-stone-100 p-4">
      {!open ? (
        <button className="btn-ghost -ml-3 text-brand-700" onClick={() => { setOpen(true); setMsg(null); }}>
          Sett eller bytt PIN
        </button>
      ) : (
        <form onSubmit={save} className="space-y-2">
          {initialOpen && <p className="text-sm text-stone-600">Velg en ny PIN for å logge inn.</p>}
          <div className="flex gap-2">
          <input
            className="input tracking-[0.3em]"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            placeholder="Minst 6 siffer"
            aria-label="Ny PIN"
            autoFocus={initialOpen}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          />
          <button className="btn-primary" disabled={busy || pin.length < 6}>
            Lagre
          </button>
          </div>
        </form>
      )}
      {msg && <p className={`mt-2 text-sm ${msg.ok ? "text-brand-700" : "text-red-600"}`}>{msg.text}</p>}
    </div>
  );
}
