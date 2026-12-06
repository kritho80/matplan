"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";

// PIN-innlogging er på inntil videre (mens e-post via egen SMTP ikke er satt opp).
// Slå av med NEXT_PUBLIC_PIN_LOGIN=false.
const PIN_LOGIN = process.env.NEXT_PUBLIC_PIN_LOGIN !== "false";

export function LoginForm() {
  const [mode, setMode] = useState<"pin" | "email">(PIN_LOGIN ? "pin" : "email");
  return (
    <div className="space-y-5">
      {PIN_LOGIN && (
        <div className="grid grid-cols-2 rounded-xl bg-stone-200 p-1 text-sm font-medium">
          {(["pin", "email"] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`rounded-lg py-2 ${mode === m ? "bg-white shadow-sm" : "text-stone-600"}`}
              onClick={() => setMode(m)}
            >
              {m === "pin" ? "E-post og PIN" : "Kode på e-post"}
            </button>
          ))}
        </div>
      )}
      {mode === "pin" ? <PinLoginForm /> : <EmailLoginForm />}
    </div>
  );
}

function PinLoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = getSupabase();
    const credentials = { email: email.trim(), password: pin };
    const { data, error } = creating ? await supabase.auth.signUp(credentials) : await supabase.auth.signInWithPassword(credentials);
    setBusy(false);
    if (error) {
      if (error.message.includes("Invalid login credentials")) setError("Feil e-post eller PIN. Er du ny? Velg «Ny bruker».");
      else if (error.message.includes("already registered")) setError("E-posten er allerede i bruk. Logg inn i stedet.");
      else if (error.message.includes("Email not confirmed")) setError("E-posten er ikke bekreftet. Slå av «Confirm email» i Supabase mens vi utvikler.");
      else setError(error.message);
      return;
    }
    if (creating && !data.session) {
      setError("Brukeren er opprettet, men må bekreftes på e-post. Slå av «Confirm email» i Supabase mens vi utvikler.");
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="label" htmlFor="pin-email">
          E-post
        </label>
        <input
          id="pin-email"
          type="email"
          required
          autoComplete="email"
          className="input"
          placeholder="navn@eksempel.no"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div>
        <label className="label" htmlFor="pin">
          {creating ? "Velg en PIN (minst 6 siffer)" : "PIN"}
        </label>
        <input
          id="pin"
          type="password"
          required
          inputMode="numeric"
          pattern="[0-9]{6,}"
          minLength={6}
          autoComplete={creating ? "new-password" : "current-password"}
          className="input tracking-[0.3em]"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
        />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn-primary w-full" disabled={busy || pin.length < 6}>
        {busy ? "Et øyeblikk …" : creating ? "Opprett bruker" : "Logg inn"}
      </button>
      <button type="button" className="btn-ghost w-full" onClick={() => setCreating(!creating)}>
        {creating ? "Har du bruker? Logg inn" : "Ny bruker? Opprett med e-post og PIN"}
      </button>
    </form>
  );
}

function EmailLoginForm() {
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
