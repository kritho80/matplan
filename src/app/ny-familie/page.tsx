"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";

export default function NewFamilyPage() {
  const router = useRouter();
  const [familyName, setFamilyName] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error } = await getSupabase().rpc("create_family", { family_name: familyName, member_name: name });
    setBusy(false);
    if (error) return setError(error.message);
    localStorage.setItem("matplan.familyId", data as string);
    router.replace("/familie?ny=1");
  }

  async function logout() {
    await getSupabase().auth.signOut();
    router.replace("/logg-inn");
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-12">
      <h1 className="text-[2.125rem] leading-[1.2] font-bold tracking-[-0.022em]">Opprett familien</h1>
      <p className="mt-1 mb-6 text-stone-500">
        Du blir administrator og kan invitere resten av familien etterpå. Har du fått en invitasjon, åpner du lenken du fikk i stedet.
      </p>
      <form onSubmit={create} className="space-y-4">
        <div>
          <label className="label" htmlFor="family">
            Navn på familien
          </label>
          <input id="family" className="input" required placeholder="Familien Hansen" value={familyName} onChange={(e) => setFamilyName(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="name">
            Ditt navn
          </label>
          <input id="name" className="input" required placeholder="Kari" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>
          Opprett familie
        </button>
      </form>
      <button className="btn-ghost mt-6" onClick={logout}>
        Logg ut
      </button>
    </main>
  );
}
