"use client";

import { Icon } from "@/components/icon";
import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { dishForLink, loadDishFavorites, setDishFavorite } from "@/lib/dish-favorites";
import type { Dish } from "@/lib/types";

/** Familiens forslagsbank (♥-retter og -lenker). Oppdateres live. */
export function useDishFavorites() {
  const { family, me } = useFamily();
  const [favorites, setFavorites] = useState<Dish[]>([]);
  const [loaded, setLoaded] = useState(false);
  const reload = useCallback(async () => {
    setFavorites(await loadDishFavorites(family.id));
    setLoaded(true);
  }, [family.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    const supabase = getSupabase();
    const channel = supabase
      .channel(`dish-favorites:${family.id}:${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "family_dish_favorites", filter: `family_id=eq.${family.id}` },
        () => reload(),
      )
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "family_dish_favorites" }, () => reload())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [family.id, reload]);

  const toggle = useCallback(
    async (dish: Dish | string, on: boolean) => {
      const id = typeof dish === "string" ? dish : dish.id;
      setFavorites((prev) =>
        on
          ? prev.some((d) => d.id === id) || typeof dish === "string"
            ? prev
            : [dish, ...prev]
          : prev.filter((d) => d.id !== id),
      );
      const err = await setDishFavorite(family.id, me.id, id, on);
      reload();
      return err;
    },
    [family.id, me.id, reload],
  );

  /** «Husk denne» for en oppskriftslenke: kobles til retten med samme lenke, eller lagres som ny rett fra lenke. */
  const rememberLink = useCallback(
    async (link: { title: string; url: string; category?: string | null }) => {
      const res = await dishForLink(family.id, me.id, link);
      if ("error" in res) return res.error;
      const err = await setDishFavorite(family.id, me.id, res.id, true);
      reload();
      return err;
    },
    [family.id, me.id, reload],
  );

  const forgetLink = useCallback(
    async (url: string) => {
      const hits = favorites.filter((d) => d.url === url.trim());
      setFavorites((prev) => prev.filter((d) => d.url !== url.trim()));
      for (const d of hits) await setDishFavorite(family.id, me.id, d.id, false);
      reload();
    },
    [favorites, family.id, me.id, reload],
  );

  return {
    favorites,
    loaded,
    reload,
    toggle,
    rememberLink,
    forgetLink,
    isFavorite: (id: string | null | undefined) => !!id && favorites.some((d) => d.id === id),
    isLinkFavorite: (url: string | null | undefined) => !!url?.trim() && favorites.some((d) => d.url === url.trim()),
  };
}

/** ♥-knapp: legg i eller fjern fra forslagsbanken. */
export function HeartButton({
  on,
  onToggle,
  label,
  className = "h-11 w-11",
}: {
  on: boolean;
  onToggle: () => void;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`flex shrink-0 items-center justify-center text-xl ${on ? "text-rose-500" : "text-stone-300"} ${className}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-pressed={on}
      aria-label={on ? `Fjern ${label} fra forslagsbanken` : `Husk ${label} i forslagsbanken`}
      title={on ? "I forslagsbanken" : "Husk denne"}
    >
      <Icon name="heart" size={22} filled={on} />
    </button>
  );
}

/** «♡ Husk denne» med tekst, til kort og skjema. */
export function RememberButton({ on, busy, onToggle }: { on: boolean; busy?: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      disabled={busy}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 py-1 text-sm font-medium ${
        on ? "bg-rose-100 text-rose-700" : "bg-fill text-stone-700"
      } active:bg-rose-50`}
      aria-pressed={on}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      <Icon name="heart" size={16} filled={on} />
      {on ? "Husket" : "Husk denne"}
    </button>
  );
}
