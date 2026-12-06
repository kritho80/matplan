"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(params.get("feil") ? "Innloggingslenken var ugyldig eller utløpt. Prøv igjen." : null);

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) setError("Koden stemmer ikke eller er utløpt.");
    else {
      router.replace(next);
      router.refresh();
    }
  }

  if (sent) {
    return (
      <form onSubmit={verifyCode} className="space-y-4">
        <div className="card p-4 text-sm text-stone-600">
          Vi har sendt en e-post til <strong>{email}</strong>. Trykk på lenken i e-posten, eller skriv inn koden her.
          <p className="mt-2 text-stone-500">Bruker du appen fra hjemskjermen, er koden enklest.</p>
        </div>
        <div>
          <label className="label" htmlFor="code">
            Kode fra e-posten
          </label>
          <input
            id="code"
            className="input text-center text-2xl tracking-[0.4em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full" disabled={busy || code.length < 6}>
          Logg inn
        </button>
        <button type="button" className="btn-ghost w-full" onClick={() => setSent(false)}>
          Bruk en annen e-post
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={sendLink} className="space-y-4">
      <div>
        <label className="label" htmlFor="email">
          E-post
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          className="input"
          placeholder="navn@eksempel.no"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn-primary w-full" disabled={busy}>
        {busy ? "Sender …" : "Send meg innloggingslenke"}
      </button>
      <p className="text-center text-xs text-stone-500">Ingen passord. Du får en lenke og en kode på e-post.</p>
    </form>
  );
}

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}
