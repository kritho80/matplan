"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";

type Invite = { family_id: string; family_name: string; role: string; valid: boolean; already_member: boolean };
type Unclaimed = { id: string; display_name: string; role: string };

export default function JoinPage() {
  return (
    <Suspense fallback={<p className="p-10 text-center text-stone-400">Laster …</p>}>
      <JoinPageInner />
    </Suspense>
  );
}

function JoinPageInner() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const [invite, setInvite] = useState<Invite | null | undefined>(undefined);
  const [unclaimed, setUnclaimed] = useState<Unclaimed[]>([]);
  const [claim, setClaim] = useState<string>("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    (async () => {
      const [{ data }, { data: un }] = await Promise.all([
        supabase.rpc("get_invite", { invite_token: token }),
        supabase.rpc("invite_unclaimed_members", { invite_token: token }),
      ]);
      const inv = (data as Invite[] | null)?.[0] ?? null;
      setInvite(inv);
      setUnclaimed((un as Unclaimed[]) ?? []);
      if (inv?.already_member) {
        localStorage.setItem("matplan.familyId", inv.family_id);
        router.replace("/meny");
      }
    })();
  }, [token, router]);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error } = await getSupabase().rpc("accept_invite", {
      invite_token: token,
      member_name: name || "Ukjent",
      claim_member_id: claim || null,
    });
    setBusy(false);
    if (error) return setError(error.message);
    localStorage.setItem("matplan.familyId", data as string);
    router.replace("/meny");
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-12">
      {invite === undefined && <p className="text-center text-stone-400">Laster …</p>}
      {invite === null && <p className="text-center">Fant ikke invitasjonen. Be om en ny lenke.</p>}
      {invite && !invite.valid && <p className="text-center">Invitasjonen har utløpt. Be om en ny lenke.</p>}
      {invite && invite.valid && !invite.already_member && (
        <>
          <h1 className="text-[2.125rem] leading-[1.2] font-bold tracking-[-0.022em]">Bli med i {invite.family_name}</h1>
          <p className="mt-1 mb-6 text-stone-500">Du får tilgang til menyen og handlelisten til familien.</p>
          <form onSubmit={join} className="space-y-4">
            {unclaimed.length > 0 && (
              <div>
                <span className="label">Er du allerede lagt inn?</span>
                <div className="space-y-2">
                  {unclaimed.map((u) => (
                    <label key={u.id} className="card flex items-center gap-3 p-3">
                      <input type="radio" name="claim" checked={claim === u.id} onChange={() => setClaim(u.id)} />
                      {u.display_name}
                    </label>
                  ))}
                  <label className="card flex items-center gap-3 p-3">
                    <input type="radio" name="claim" checked={claim === ""} onChange={() => setClaim("")} />
                    Nei, jeg er ny
                  </label>
                </div>
              </div>
            )}
            {claim === "" && (
              <div>
                <label className="label" htmlFor="name">
                  Ditt navn
                </label>
                <input id="name" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
              </div>
            )}
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button className="btn-primary w-full" disabled={busy}>
              Bli med
            </button>
          </form>
        </>
      )}
    </main>
  );
}
