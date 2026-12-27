"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";

type Details = {
  authorization_id: string;
  redirect_uri: string;
  client: { name?: string | null; uri?: string | null; logo_uri?: string | null };
  user: { email: string };
};

/** Godkjenningsside for OAuth: her sier brukeren ja til at f.eks. Claude får koble seg til Matplan. */
export default function ConsentPage() {
  return (
    <Suspense fallback={<p className="p-10 text-center text-stone-400">Laster …</p>}>
      <Consent />
    </Suspense>
  );
}

function Consent() {
  const params = useSearchParams();
  const id = params.get("authorization_id");
  const [details, setDetails] = useState<Details | null>(null);
  const [error, setError] = useState<string | null>(id ? null : "Mangler authorization_id i lenken.");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    getSupabase()
      .auth.oauth.getAuthorizationDetails(id)
      .then(({ data, error }: { data: Details | { redirect_url: string } | null; error: { message: string } | null }) => {
        if (error || !data) return setError(error?.message ?? "Fant ikke forespørselen.");
        // Allerede godkjent tidligere → rett tilbake til appen som spurte
        if (!("authorization_id" in data)) {
          window.location.href = data.redirect_url;
          return;
        }
        setDetails(data);
      });
  }, [id]);

  async function decide(approve: boolean) {
    if (!id) return;
    setBusy(true);
    const oauth = getSupabase().auth.oauth;
    const { data, error } = approve
      ? await oauth.approveAuthorization(id, { skipBrowserRedirect: true })
      : await oauth.denyAuthorization(id, { skipBrowserRedirect: true });
    if (error || !data) {
      setBusy(false);
      return setError(error?.message ?? "Noe gikk galt.");
    }
    window.location.href = data.redirect_url;
  }

  const name = details?.client.name || "En app";
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-12 pt-safe pb-safe">
      {error && <p className="text-center text-red-700">{error}</p>}
      {!error && !details && <p className="text-center text-stone-400">Laster …</p>}
      {details && (
        <>
          <h1 className="text-[2.125rem] leading-[1.2] font-bold tracking-[-0.022em]">Koble {name} til Matplan?</h1>
          <p className="mt-2 text-stone-600">
            {name} får tilgang til familien din i Matplan som <strong>{details.user.email}</strong>, og kan:
          </p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-stone-700">
            <li>se menyen, rettebanken, handlelisten og medlemmenes allergier og preferanser</li>
            <li>legge inn og endre middager</li>
            <li>legge varer i handlelisten</li>
          </ul>
          <p className="mt-3 text-sm text-stone-500">
            Du kan koble fra når som helst i Matplan under Familie → Tilkoblinger.
          </p>
          <div className="mt-8 space-y-3">
            <button className="btn-primary w-full" disabled={busy} onClick={() => decide(true)}>
              Godkjenn
            </button>
            <button className="btn-secondary w-full" disabled={busy} onClick={() => decide(false)}>
              Avbryt
            </button>
          </div>
        </>
      )}
    </main>
  );
}
