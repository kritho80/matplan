"use client";

import { useMemo } from "react";
import { useFamily } from "@/components/family-provider";
import { allergyHits, allergyTerms, allergyTitle } from "@/lib/allergens";

/** Ordene for familiens allergier, regnet ut én gang per medlemsliste. */
export function useAllergyTerms() {
  const { members } = useFamily();
  return useMemo(() => allergyTerms(members), [members]);
}

/** Gir `{ bold, title }` for en ingrediens/vare som kan kollidere med en allergi i familien. */
export function useAllergyCheck() {
  const terms = useAllergyTerms();
  return useMemo(
    () => (name: string, productAllergens?: string[] | null) => {
      const hits = allergyHits(name, terms, productAllergens ?? []);
      return { bold: hits.length > 0, title: allergyTitle(hits) };
    },
    [terms],
  );
}
