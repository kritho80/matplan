"use client";

import { useEffect } from "react";

/** Hent på nytt når appen åpnes igjen: sanntid stopper når mobilen legger appen i bakgrunnen. */
export function useOnVisible(fn: () => void) {
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") fn();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [fn]);
}
