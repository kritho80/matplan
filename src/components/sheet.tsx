"use client";

import { Icon } from "@/components/icon";
import { useEffect } from "react";

/** Bunnark for mobil: glir opp fra bunnen, lukkes ved trykk utenfor. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex animate-dim items-end justify-center bg-black/35" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className="pb-safe max-h-[92dvh] w-full max-w-lg animate-sheet overflow-y-auto rounded-t-[2rem] bg-stone-50"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="glass sticky top-0 z-20 flex items-center justify-between gap-3 px-5 pt-5 pb-3">
          <span className="absolute top-1.5 left-1/2 h-[5px] w-9 -translate-x-1/2 rounded-full bg-stone-300" aria-hidden />
          <h2 className="min-w-0 truncate text-xl font-bold tracking-[-0.015em]">{title}</h2>
          <button
            type="button"
            className="-mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-fill text-stone-600 active:bg-fill-pressed"
            onClick={onClose}
            aria-label="Lukk"
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="px-5 pt-2 pb-6">{children}</div>
      </div>
    </div>
  );
}
