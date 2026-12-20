"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { PageHeader } from "@/components/page-header";
import { MemberSheet } from "@/components/member-sheet";
import { SetPin } from "@/components/set-pin";
import { QRCodeSVG } from "qrcode.react";
import { StaplesEditor } from "@/components/staples-editor";
import { ProductPrefsEditor } from "@/components/product-prefs-editor";
import { GenericPhotosEditor, PhotoCredits } from "@/components/generic-photos";
import { isAppAdmin } from "@/lib/dishes";
import { planningNotes } from "@/lib/planning-notes";
import { Connections } from "@/components/connections";
import { FavoritesTab, HistoryTab } from "@/components/family-history";
import { ROLE_LABEL, type Member } from "@/lib/types";

type Invite = { id: string; token: string; role: string; expires_at: string };

export default function FamilyPage() {
  return (
    <Suspense>
      <FamilyPageInner />
    </Suspense>
  );
}

function FamilyPageInner() {
  const { family, members, me, isAdmin, isAdult, email, reload } = useFamily();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isNew = searchParams.get("ny") === "1";
  const newPin = searchParams.get("ny-pin") === "1";
  const [qrFor, setQrFor] = useState<string | null>(null);
  const [tab, setTab] = useState<"familie" | "favoritter" | "historikk">(
    searchParams.get("fane") === "favoritter" ? "favoritter" : searchParams.get("fane") === "historikk" ? "historikk" : "familie",
  );
  useEffect(() => {
    if (newPin) document.getElementById("ny-pin")?.scrollIntoView({ block: "center" });
  }, [newPin]);
  const [editing, setEditing] = useState<Member | "new" | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [familyName, setFamilyName] = useState(family.name);
  const [servings, setServings] = useState(family.default_servings);
  const [notes, setNotes] = useState(planningNotes(family));
  const [notesSaved, setNotesSaved] = useState(false);
  const [appAdmin, setAppAdmin] = useState(false);
  useEffect(() => {
    isAppAdmin().then(setAppAdmin);
  }, []);
  const [copied, setCopied] = useState<string | null>(null);

  const loadInvites = useCallback(async () => {
    if (!isAdmin) return;
    const { data } = await getSupabase()
      .from("family_invites")
      .select("id,token,role,expires_at")
      .eq("family_id", family.id)
      .eq("revoked", false)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });
    setInvites((data as Invite[]) ?? []);
  }, [family.id, isAdmin]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadInvites();
  }, [loadInvites]);

  async function saveFamily() {
    if (familyName.trim() === family.name && servings === family.default_servings) return;
    await getSupabase().from("families").update({ name: familyName.trim(), default_servings: servings }).eq("id", family.id);
    reload();
  }

  async function saveNotes() {
    if (notes.trim() === planningNotes(family)) return;
    await getSupabase()
      .from("families")
      .update({ settings: { ...family.settings, planning_notes: notes.trim() } })
      .eq("id", family.id);
    setNotesSaved(true);
    setTimeout(() => setNotesSaved(false), 2000);
    reload();
  }

  function inviteUrl(inv: Invite) {
    return `${location.origin}/bli-med/${inv.token}`;
  }

  async function createInvite(qr: boolean) {
    if (qr && invites[0]) return setQrFor(invites[0].id);
    const { data } = await getSupabase().from("family_invites").insert({ family_id: family.id, created_by: me.user_id }).select("id,token,role,expires_at").single();
    if (data) {
      setInvites((prev) => [data as Invite, ...prev]);
      if (qr) setQrFor((data as Invite).id);
      else share(data as Invite);
    }
  }

  async function share(inv: Invite) {
    const url = inviteUrl(inv);
    const text = `Bli med i ${family.name} på Matplan`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Matplan", text, url });
        return;
      } catch {
        /* avbrutt, fall tilbake til kopiering */
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(inv.id);
    setTimeout(() => setCopied(null), 2000);
  }

  async function revoke(inv: Invite) {
    await getSupabase().from("family_invites").update({ revoked: true }).eq("id", inv.id);
    setInvites((prev) => prev.filter((i) => i.id !== inv.id));
  }

  async function logout() {
    await getSupabase().auth.signOut();
    localStorage.removeItem("matplan.familyId");
    router.replace("/logg-inn");
  }

  return (
    <>
      <PageHeader title="Familie" subtitle={family.name} />
      <div className="px-4 pt-3">
        <div className="grid grid-cols-3 rounded-xl bg-stone-200 p-1 text-sm font-medium" role="tablist">
          {(
            [
              ["familie", "Familie"],
              ["favoritter", "Favoritter"],
              ["historikk", "Historikk"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              className={`min-h-10 rounded-lg ${tab === k ? "bg-white shadow-sm" : "text-stone-600"}`}
              onClick={() => setTab(k)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === "favoritter" && (
        <div className="px-4 pt-4 pb-6">
          <FavoritesTab />
        </div>
      )}
      {tab === "historikk" && (
        <div className="px-4 pt-4 pb-6">
          <HistoryTab />
        </div>
      )}
      <div className={`space-y-6 px-4 pt-4 ${tab === "familie" ? "" : "hidden"}`}>
        {isNew && (
          <div className="rounded-2xl bg-brand-50 p-4 text-sm text-brand-700">
            <strong>Familien er opprettet!</strong> Legg til allergier og preferanser, og inviter resten av familien med en lenke.
          </div>
        )}

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">Medlemmer</h2>
            {isAdult && (
              <button className="btn-ghost text-brand-700" onClick={() => setEditing("new")}>
                + Legg til profil
              </button>
            )}
          </div>
          <ul className="card divide-y divide-stone-100">
            {members.map((m) => (
              <li key={m.id}>
                <button className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-stone-50" onClick={() => setEditing(m)}>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg font-semibold text-white" style={{ background: m.color }}>
                    {m.avatar || m.display_name.charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">
                      {m.display_name} {m.id === me.id && <span className="text-sm font-normal text-stone-400">(deg)</span>}
                    </span>
                    <span className="block truncate text-sm text-stone-500">
                      {ROLE_LABEL[m.role]}
                      {!m.user_id && " · uten innlogging"}
                      {m.allergies.length > 0 && <span className="text-red-600"> · Allergi: {m.allergies.join(", ")}</span>}
                    </span>
                  </span>
                  <span className="text-stone-300">›</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        {isAdmin && (
          <section>
            <h2 className="mb-1 font-semibold">Inviter</h2>
            <p className="mb-3 text-sm text-stone-500">
              Vis QR-koden til den som skal bli med, eller del lenken. De skanner, skriver e-post og velger PIN. Invitasjonen varer i 14 dager.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-primary" onClick={() => createInvite(true)}>
                Vis QR-kode
              </button>
              <button className="btn-secondary" onClick={() => createInvite(false)}>
                Del lenke
              </button>
            </div>
            {invites.length > 0 && (
              <ul className="card mt-3 divide-y divide-stone-100 text-sm">
                {invites.map((inv) => (
                  <li key={inv.id} className="px-4 py-2">
                    <div className="flex items-center justify-between gap-2">
                    <span className="text-stone-500">Gyldig til {new Date(inv.expires_at).toLocaleDateString("nb-NO")}</span>
                    <span className="flex gap-1">
                      <button className="btn-ghost py-1 text-brand-700" onClick={() => setQrFor(qrFor === inv.id ? null : inv.id)}>
                        QR
                      </button>
                      <button className="btn-ghost py-1 text-brand-700" onClick={() => share(inv)}>
                        {copied === inv.id ? "Kopiert!" : "Del"}
                      </button>
                      <button className="btn-ghost py-1 text-red-600" onClick={() => revoke(inv)}>
                        Trekk tilbake
                      </button>
                    </span>
                    </div>
                    {qrFor === inv.id && (
                      <div className="flex flex-col items-center gap-2 py-4">
                        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200">
                          <QRCodeSVG value={inviteUrl(inv)} size={220} marginSize={0} />
                        </div>
                        <p className="text-center text-xs text-stone-500">Skann med kameraet på mobilen for å bli med i {family.name}.</p>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section>
          <h2 className="mb-2 font-semibold">Innstillinger</h2>
          <div className="card space-y-4 p-4">
            <div>
              <label className="label" htmlFor="fname">
                Navn på familien
              </label>
              <input id="fname" className="input" disabled={!isAdmin} value={familyName} onChange={(e) => setFamilyName(e.target.value)} onBlur={saveFamily} />
            </div>
            <div>
              <label className="label" htmlFor="servings">
                Vanlig antall porsjoner
              </label>
              <input
                id="servings"
                type="number"
                min={1}
                max={20}
                className="input"
                disabled={!isAdmin}
                value={servings}
                onChange={(e) => setServings(Number(e.target.value))}
                onBlur={saveFamily}
              />
            </div>
          </div>
        </section>

        <section id="planlegging">
          <h2 className="mb-2 font-semibold">Planlegging</h2>
          <div className="card space-y-2 p-4">
            <label className="label" htmlFor="pnotes">
              Faste regler og ønsker for hele familien
            </label>
            <textarea
              id="pnotes"
              className="input min-h-28"
              disabled={!isAdmin}
              placeholder={"F.eks.\nTaco hver fredag\nFisk 2 ganger i uken\nRaske middager på hverdager (under 30 min)"}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={saveNotes}
              maxLength={2000}
            />
            <p className="text-xs text-stone-500">
              {notesSaved
                ? "Lagret ✓"
                : "Brukes når AI-en planlegger middager, og i ✨-forslagene (f.eks. «taco hver fredag»)."}
              {!isAdmin && " Bare administrator kan endre."}
            </p>
          </div>
        </section>

        <section>
          <h2 className="mb-2 font-semibold">Basisvarer</h2>
          <StaplesEditor />
        </section>

        <section id="varer">
          <h2 className="mb-2 font-semibold">Våre merkevarer</h2>
          <ProductPrefsEditor />
        </section>

        {appAdmin && (
          <section id="varebilder">
            <h2 className="mb-2 font-semibold">Bilder av generelle varer</h2>
            <GenericPhotosEditor />
          </section>
        )}

        <section id="tilkoblinger">
          <h2 className="mb-2 font-semibold">Tilkoblinger</h2>
          <Connections />
        </section>

        <PhotoCredits />

        <section className="pb-6">
          <h2 className="mb-2 font-semibold">Konto</h2>
          <div className="card">
            <div className="flex items-center justify-between p-4 text-sm">
              <span className="truncate text-stone-500">{email}</span>
              <button className="btn-ghost text-red-600" onClick={logout}>
                Logg ut
              </button>
            </div>
            <div id="ny-pin">
              <SetPin initialOpen={newPin} />
            </div>
          </div>
        </section>
      </div>

      <MemberSheet member={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />
    </>
  );
}
