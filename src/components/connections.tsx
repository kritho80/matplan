"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { getSupabase } from "@/lib/supabase/client";

type Grant = { client: { id: string; name: string }; granted_at: string };

/** Familie → Tilkoblinger: koble egen Claude (eller annen MCP-klient) til Matplan. */
export function Connections() {
  const url = useSyncExternalStore(
    () => () => {},
    () => `${location.origin}/api/mcp`,
    () => "",
  );
  const [copied, setCopied] = useState(false);
  const [grants, setGrants] = useState<Grant[] | null>(null);

  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    getSupabase()
      .auth.oauth.listGrants()
      .then(({ data, error }: { data: Grant[] | null; error: unknown }) => {
        if (alive) setGrants(error ? [] : (data ?? []));
      });
    return () => {
      alive = false;
    };
  }, [version]);

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function revoke(clientId: string) {
    await getSupabase().auth.oauth.revokeGrant({ clientId });
    setVersion((v) => v + 1);
  }

  return (
    <div className="card space-y-3 p-4 text-sm">
      <p className="text-stone-600">
        Har du Claude eller ChatGPT, kan du koble den til Matplan. Da kan AI-en foreslå ukesmeny ut fra allergier og
        preferanser, legge middager i menyen og fylle handlelisten.
      </p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg bg-stone-100 px-3 py-2.5">{url}</code>
        <button className="btn-secondary min-h-11 shrink-0" onClick={copy}>
          {copied ? "Kopiert ✓" : "Kopier"}
        </button>
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-stone-600">
        <li>Åpne Claude (claude.ai eller appen) → Innstillinger → Connectors.</li>
        <li>Velg «Add custom connector», gi den navnet Matplan og lim inn adressen over.</li>
        <li>Trykk «Connect» og logg inn med e-post og PIN. Godkjenn tilgangen.</li>
        <li>Spør Claude: «Planlegg middagene neste uke i Matplan».</li>
      </ol>
      <p className="text-stone-600">
        <strong>ChatGPT</strong> (Plus/Pro): Innstillinger → Apper og connectors → Avansert → slå på utviklermodus.
        Lag så en ny connector med samme adresse og logg inn på samme måte.
      </p>
      <p className="text-xs text-stone-500">
        Hver voksen kobler sin egen AI. Claude ser det samme som du ser i appen.
      </p>
      {grants && grants.length > 0 && (
        <div className="border-t border-stone-100 pt-3">
          <p className="mb-2 font-medium">Tilkoblet</p>
          <ul className="space-y-2">
            {grants.map((g) => (
              <li key={g.client.id} className="flex items-center justify-between gap-2">
                <span className="truncate">
                  {g.client.name || "Ukjent app"}
                  <span className="ml-2 text-xs text-stone-400">
                    {new Date(g.granted_at).toLocaleDateString("nb-NO")}
                  </span>
                </span>
                <button className="btn-ghost text-red-600" onClick={() => revoke(g.client.id)}>
                  Koble fra
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
