"use client";

import { Icon } from "@/components/icon";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Sheet } from "@/components/sheet";
import type { OdaSendLine, OdaSendResult } from "@/lib/oda";

type Status = { enabled: boolean; connected: boolean };

/**
 * «Send til Oda»: legger varene som mangler i brukerens egen Oda-handlekurv.
 * Første gang kobles Oda-kontoen til (innlogging hos Oda), så sendes listen automatisk.
 * Matplan er ikke laget av Oda; betaling og levering skjer på oda.com.
 */
export function OdaSend({ lines, ready }: { lines: OdaSendLine[]; ready: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [status, setStatus] = useState<Status | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<OdaSendResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const autoSent = useRef(false);

  useEffect(() => {
    fetch("/api/oda/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => setStatus(s))
      .catch(() => setStatus(null));
  }, []);

  const send = useCallback(async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/oda/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lines }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.needsConnect) {
        // API-rute som sender videre til Oda: full navigering, ikke klientruting
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/api/oda/connect");
        return;
      }
      if (!res.ok) throw new Error(data.error || "Oda svarer ikke");
      setResult(data as OdaSendResult);
      setStatus((s) => (s ? { ...s, connected: true } : s));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Noe gikk galt");
    } finally {
      setBusy(false);
    }
  }, [lines]);

  // Tilbake fra innlogging hos Oda
  const oda = params.get("oda");
  useEffect(() => {
    if (!oda || autoSent.current || !ready) return;
    const melding = params.get("melding");
    const t = setTimeout(() => {
      autoSent.current = true;
      router.replace("/handleliste");
      setOpen(true);
      if (oda === "send" && lines.length) send();
      else if (oda === "feil") setError(melding || "Fikk ikke koblet til Oda");
    }, 0);
    return () => clearTimeout(t);
  }, [oda, ready, lines.length, params, router, send]);

  async function disconnect() {
    await fetch("/api/oda/status", { method: "DELETE" });
    setStatus((s) => (s ? { ...s, connected: false } : s));
    setResult(null);
    setOpen(false);
  }

  if (!status?.enabled) return null;
  return (
    <>
      <button
        type="button"
        className="btn-secondary w-full"
        disabled={!lines.length}
        onClick={() => {
          setResult(null);
          setError(null);
          setOpen(true);
        }}
      >
        <Icon name="cart" size={18} /> Send til Oda
      </button>
      <Sheet open={open} onClose={() => !busy && setOpen(false)} title="Send til Oda">
        {busy ? (
          <p className="py-6 text-center text-stone-500">Finner varene hos Oda …</p>
        ) : result ? (
          <div className="space-y-4">
            <p className="font-medium">
              {result.added.length
                ? `${result.added.length} varer er lagt i handlekurven din hos Oda.`
                : "Fant ingen av varene hos Oda."}
            </p>
            {result.url && (
              <a href={result.url} target="_blank" rel="noreferrer" className="btn-primary block w-full text-center">
                Åpne handlekurven i Oda
              </a>
            )}
            {result.missing.length > 0 && (
              <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">Fant ikke hos Oda ({result.missing.length}):</p>
                <p>{result.missing.map((m) => m.name).join(", ")}</p>
                <p className="mt-1 text-amber-800">Legg dem til selv i Oda, eller gi dem et mer vanlig navn.</p>
              </div>
            )}
            {result.added.length > 0 && (
              <ul className="card divide-y divide-stone-100 px-4 text-sm">
                {result.added.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 py-2">
                    {a.thumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={a.thumbnail} alt="" className="h-10 w-10 shrink-0 rounded-lg object-contain" />
                    ) : (
                      <span className="h-10 w-10 shrink-0 rounded-lg bg-stone-100" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{a.oda}</p>
                      <p className="truncate text-xs text-stone-500">
                        {a.quantity} stk · for «{a.name}»{a.price ? ` · ${a.price}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-stone-500">Sjekk varene i handlekurven før du betaler. Sender du igjen, legges varene til én gang til.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
            <p>
              Legger {lines.length} {lines.length === 1 ? "vare" : "varer"} fra handlelisten i handlekurven din hos Oda. Vi
              finner den beste varen hos Oda for hver linje. Varer merket «Har» eller «Handlet» sendes ikke.
            </p>
            {!status.connected && (
              <p className="text-sm text-stone-500">
                Første gang logger du inn hos Oda og godkjenner at Matplan kan bruke handlekurven din. Du betaler og velger
                levering på oda.com.
              </p>
            )}
            <button type="button" className="btn-primary w-full" disabled={!lines.length} onClick={send}>
              {status.connected ? "Send til handlekurven" : "Koble til Oda og send"}
            </button>
            {status.connected && (
              <button type="button" className="btn-ghost w-full text-sm" onClick={disconnect}>
                Koble fra Oda-kontoen
              </button>
            )}
            <p className="text-xs text-stone-400">
              Matplan fungerer med Oda, men er ikke laget av Oda.{" "}
              <Link href="/personvern" className="underline">
                Personvern
              </Link>
            </p>
          </div>
        )}
      </Sheet>
    </>
  );
}
