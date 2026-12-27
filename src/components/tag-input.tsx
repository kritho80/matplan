"use client";

import { Icon } from "@/components/icon";
import { useState } from "react";

/** Enkel tagg-input: skriv og trykk Enter eller komma for å legge til. */
export function TagInput({
  id,
  value,
  onChange,
  placeholder,
  tone = "stone",
}: {
  id: string;
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  tone?: "stone" | "red" | "green";
}) {
  const [draft, setDraft] = useState("");
  const toneClass = { stone: "bg-stone-100 text-stone-700", red: "bg-red-50 text-red-700", green: "bg-brand-50 text-brand-700" }[tone];

  function commit(text: string = draft) {
    const parts = text
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .filter((s) => !value.some((v) => v.toLowerCase() === s.toLowerCase()));
    if (parts.length) onChange([...value, ...parts]);
    setDraft("");
  }

  return (
    <div className="rounded-xl bg-white p-2 focus-within:ring-2 focus-within:ring-brand-500">
      {value.length > 0 && (
        <div className="mb-1 flex flex-wrap gap-1.5">
          {value.map((v) => (
            <span key={v} className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm ${toneClass}`}>
              {v}
              <button type="button" className="-mr-1 px-1 opacity-60" onClick={() => onChange(value.filter((x) => x !== v))} aria-label={`Fjern ${v}`}>
                <Icon name="close" size={16} />
              </button>
            </span>
          ))}
        </div>
      )}
      <input
        id={id}
        className="w-full px-2 py-1.5 text-base outline-none"
        placeholder={placeholder}
        value={draft}
        enterKeyHint="enter"
        onChange={(e) => {
          if (e.target.value.includes(",")) commit(e.target.value);
          else setDraft(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "Backspace" && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => commit()}
      />
    </div>
  );
}
