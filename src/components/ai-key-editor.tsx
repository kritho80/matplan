"use client";

import { useEffect, useState } from "react";
import { useFamily } from "@/components/family-provider";
import { loadAiKeyHint, saveAiKey } from "@/lib/ai";

/** Husstandens egen Anthropic-nøkkel for AI-forslag. Nøkkelen vises aldri igjen etter lagring. */
export function AiKeyEditor() {
  const { family, isAdmin } = useFamily();
  const [hint, setHint] = useState<string | null | false | undefined>(
    undefined,
  );
  const [value, setValue] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    loadAiKeyHint(family.id).then(setHint);
  }, [family.id]);

  async function save(key: string | null) {
    setBusy(true);
    setMsg(null);
    const res = await saveAiKey(family.id, key);
    setBusy(false);
    if (res.error) return setMsg({ ok: false, text: res.error });
    setHint(key ? (res.hint ?? "") : false);
    setValue("");
    setEditing(false);
    setMsg({
      ok: true,
      text: key ? "Nøkkelen virker og er lagret." : "Nøkkelen er fjernet.",
    });
  }

  const hasKey = hint !== false && hint !== undefined;

  return (
    <div className="card space-y-3 p-4 text-sm">
      <p className="text-stone-600">
        Med en egen API-nøkkel fra Anthropic kan ✨ på en middag også gi
        AI-forslag til nye retter, med ingredienser. Bruken betales på deres
        egen Anthropic-konto (vanligvis noen øre per forslag).
      </p>
      {hint === undefined ? (
        <p className="text-stone-400">Laster …</p>
      ) : hasKey && !editing ? (
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-brand-700">
            ✓ Nøkkel lagt inn{hint ? ` (…${hint})` : ""}
          </span>
          {isAdmin && (
            <span className="flex gap-1">
              <button
                className="btn-ghost py-1 text-brand-700"
                onClick={() => setEditing(true)}
              >
                Bytt
              </button>
              <button
                className="btn-ghost py-1 text-red-600"
                onClick={() => save(null)}
                disabled={busy}
              >
                Fjern
              </button>
            </span>
          )}
        </div>
      ) : isAdmin ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim()) save(value);
          }}
        >
          <input
            className="input font-mono text-sm"
            type="password"
            autoComplete="off"
            placeholder="sk-ant-…"
            aria-label="API-nøkkel fra Anthropic"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <div className="flex gap-2">
            {editing && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setEditing(false)}
              >
                Avbryt
              </button>
            )}
            <button
              className="btn-primary flex-1"
              disabled={busy || !value.trim()}
            >
              {busy ? "Sjekker nøkkelen …" : "Lagre nøkkel"}
            </button>
          </div>
          <p className="text-xs text-stone-500">
            Lag en nøkkel på{" "}
            <a
              className="underline"
              href="https://console.anthropic.com/settings/keys"
              target="_blank"
              rel="noreferrer"
            >
              console.anthropic.com
            </a>
            . Den krypteres og lagres bare på serveren, og vises ikke igjen.
          </p>
        </form>
      ) : (
        <p className="text-stone-500">
          Ingen nøkkel er lagt inn. Familieadmin kan legge den inn her.
        </p>
      )}
      {msg && (
        <p className={msg.ok ? "text-brand-700" : "text-red-600"}>{msg.text}</p>
      )}
    </div>
  );
}
