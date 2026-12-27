"use client";

/** Segmentvelger som på iOS: den hvite brikken glir til valget. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  tabs = false,
  className = "",
}: {
  options: readonly (readonly [T, React.ReactNode])[];
  value: T;
  onChange: (value: T) => void;
  /** Valget bytter fane (tablist) og ikke bare filter */
  tabs?: boolean;
  className?: string;
}) {
  const index = options.findIndex(([k]) => k === value);
  return (
    <div
      role={tabs ? "tablist" : "group"}
      className={`relative grid rounded-full bg-fill p-0.5 text-sm font-medium ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {index >= 0 && (
        <span
          aria-hidden
          className="absolute inset-y-0.5 left-0.5 rounded-full bg-white shadow-[0_1px_4px_rgb(0_0_0/0.12)] transition-transform duration-300 ease-ios"
          style={{ width: `calc((100% - 4px) / ${options.length})`, transform: `translateX(${index * 100}%)` }}
        />
      )}
      {options.map(([k, label]) => (
        <button
          key={k}
          type="button"
          {...(tabs ? { role: "tab", "aria-selected": value === k } : { "aria-pressed": value === k })}
          className={`relative flex min-h-10 items-center justify-center gap-1.5 rounded-full px-2 ${value === k ? "font-semibold" : "text-stone-600"}`}
          onClick={() => onChange(k)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
