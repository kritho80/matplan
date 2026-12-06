"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "@/lib/supabase/client";
import type { Family, Member } from "@/lib/types";

type FamilyContextValue = {
  userId: string;
  email: string | null;
  family: Family;
  members: Member[];
  me: Member;
  isAdmin: boolean;
  isAdult: boolean;
  reload: () => Promise<void>;
};

const FamilyContext = createContext<FamilyContextValue | null>(null);

export function useFamily() {
  const ctx = useContext(FamilyContext);
  if (!ctx) throw new Error("useFamily må brukes inne i FamilyProvider");
  return ctx;
}

const CURRENT_FAMILY_KEY = "matplan.familyId";

export function FamilyProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<Omit<FamilyContextValue, "reload" | "isAdmin" | "isAdult"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = getSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.replace("/logg-inn");
      return;
    }
    const { data: myRows, error: e1 } = await supabase
      .from("family_members")
      .select("family_id")
      .eq("user_id", user.id);
    if (e1) return setError(e1.message);
    if (!myRows || myRows.length === 0) {
      router.replace("/ny-familie");
      return;
    }
    const stored = typeof window !== "undefined" ? localStorage.getItem(CURRENT_FAMILY_KEY) : null;
    const familyId =
      myRows.find((r: { family_id: string }) => r.family_id === stored)?.family_id ?? myRows[0].family_id;
    localStorage.setItem(CURRENT_FAMILY_KEY, familyId);

    const [{ data: family, error: e2 }, { data: members, error: e3 }] = await Promise.all([
      supabase.from("families").select("*").eq("id", familyId).single(),
      supabase.from("family_members").select("*").eq("family_id", familyId).order("created_at"),
    ]);
    if (e2 || e3) return setError((e2 ?? e3)!.message);
    const me = (members as Member[]).find((m) => m.user_id === user.id)!;
    setState({ userId: user.id, email: user.email ?? null, family: family as Family, members: members as Member[], me });
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  // Hold medlemslisten oppdatert når noen endrer seg
  const familyId = state?.family.id;
  useEffect(() => {
    if (!familyId) return;
    const supabase = getSupabase();
    const channel = supabase
      .channel(`members:${familyId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "family_members", filter: `family_id=eq.${familyId}` },
        () => load(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [familyId, load]);

  const value = useMemo<FamilyContextValue | null>(() => {
    if (!state) return null;
    return {
      ...state,
      isAdmin: state.me.role === "admin",
      isAdult: state.me.role !== "child",
      reload: load,
    };
  }, [state, load]);

  if (error) {
    return (
      <div className="p-6 text-center">
        <p className="text-red-600">Noe gikk galt: {error}</p>
        <button className="btn-secondary mt-4" onClick={() => location.reload()}>
          Prøv igjen
        </button>
      </div>
    );
  }
  if (!value) {
    return <div className="flex flex-1 items-center justify-center p-10 text-stone-400">Laster …</div>;
  }
  return <FamilyContext.Provider value={value}>{children}</FamilyContext.Provider>;
}
