"use client";

import { Icon } from "@/components/icon";
import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { useFamily } from "@/components/family-provider";
import { Sheet } from "@/components/sheet";
import { useAllergyCheck } from "@/components/allergy-name";
import { WEEKDAYS, fromISO } from "@/lib/dates";
import {
  WEEK_STATE_LABEL,
  loadWeekData,
  setMealsShopped,
  setWeekOrdered,
  syncWeek,
  type ProductPrefs,
  type WeekMeal,
  type WeekSync,
} from "@/lib/week-sync";
import type { MealIngredient, ShoppingItem } from "@/lib/types";

/** Middager, ingredienser og handlelistevarer i perioden, oppdatert i sanntid. */
export function useWeekData(from: string, to: string) {
  const { family } = useFamily();
  const [data, setData] = useState<{
    meals: WeekMeal[];
    ingredients: MealIngredient[];
    items: ShoppingItem[];
    ordered: Record<string, string>;
    prefs: ProductPrefs;
  } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(async () => {
    setData(await loadWeekData(family.id, from, to));
  }, [family.id, from, to]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, [reload]);

  useEffect(() => {
    const supabase = getSupabase();
    const soon = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(reload, 300);
    };
    const filter = `family_id=eq.${family.id}`;
    const channel = supabase
      .channel(`week-sync:${family.id}:${from}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "meal_entries", filter },
        soon,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "meal_ingredients", filter },
        soon,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "shopping_items", filter },
        soon,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "week_status", filter },
        soon,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "family_product_prefs", filter },
        soon,
      )
      // Slettinger kan ikke filtreres på familie
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "meal_ingredients" },
        soon,
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "shopping_items" },
        soon,
      )
      .subscribe();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      supabase.removeChannel(channel);
    };
  }, [family.id, from, reload]);

  return { data, reload };
}

export function WeekStateChip({ sync }: { sync: WeekSync }) {
  const s = WEEK_STATE_LABEL[sync.state];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${s.chip}`}
    >
      <span className={`h-2 w-2 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

/** Status for uken mot handlelisten, med knapp for å legge inn / oppdatere. */
export function WeekSyncPanel({
  sync,
  weekStart,
  onDone,
  compact = false,
}: {
  sync: WeekSync;
  weekStart: string;
  onDone?: () => void;
  compact?: boolean;
}) {
  const { family, me } = useFamily();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [confirmShopped, setConfirmShopped] = useState(false);

  const pending =
    sync.missing.length + sync.changed.length + sync.removed.length;
  const canSync = sync.state === "not_added" || sync.state === "out_of_sync";

  async function run() {
    setBusy(true);
    setError(null);
    // En bestilt uke som endres, må bestilles på nytt
    const err =
      (await syncWeek(family.id, me.id, sync)) ??
      (sync.orderedAt
        ? await setWeekOrdered(family.id, weekStart, me.id, false)
        : null);
    setBusy(false);
    if (err) setError(err);
    else {
      setDetails(false);
      onDone?.();
    }
  }

  async function order(ordered: boolean) {
    setBusy(true);
    setError(null);
    const err = await setWeekOrdered(family.id, weekStart, me.id, ordered);
    setBusy(false);
    if (err) setError(err);
    else onDone?.();
  }

  async function shopped(value: boolean) {
    setBusy(true);
    setError(null);
    const err = await setMealsShopped(
      value ? sync.openMealIds : sync.shoppedMealIds,
      me.id,
      value,
    );
    setBusy(false);
    if (err) setError(err);
    else {
      setConfirmShopped(false);
      onDone?.();
    }
  }

  const allShopped = !sync.openMealIds.length && sync.shoppedMealIds.length > 0;
  // Varer fra de åpne middagene som ligger i handlelisten nå (fjernes når uken merkes handlet)
  const inList = sync.linkedCount + sync.removed.length;

  if (sync.state === "empty")
    return compact ? null : (
      <p className="text-sm text-stone-400">
        Legg varer på middagene for å lage handleliste.
      </p>
    );

  return (
    <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
      {!compact && (
        <div className="flex items-center justify-between gap-2">
          <WeekStateChip sync={sync} />
          {sync.state === "out_of_sync" && (
            <button
              type="button"
              className="min-h-11 text-sm font-medium text-amber-800"
              onClick={() => setDetails(true)}
            >
              Se endringer ({pending})
            </button>
          )}
        </div>
      )}
      {compact && sync.state === "out_of_sync" && (
        <button
          type="button"
          className="min-h-11 text-sm font-medium text-amber-800"
          onClick={() => setDetails(true)}
        >
          {pending} {pending === 1 ? "endring" : "endringer"} – se hva
        </button>
      )}
      {canSync && (
        <button
          type="button"
          className="btn-primary flex w-full items-center justify-center gap-2"
          onClick={run}
          disabled={busy}
        >
          <Icon name="cart" size={20} />
          {busy
            ? "Legger inn …"
            : sync.state === "not_added"
              ? `Legg i handlelisten (${sync.ingredientCount} varer)`
              : "Oppdater handlelisten"}
        </button>
      )}
      {(sync.state === "in_list" || sync.state === "done") && !allShopped && (
        <button
          type="button"
          className="btn-secondary w-full"
          onClick={() => order(true)}
          disabled={busy}
        >
          Merk som bestilt
        </button>
      )}
      {sync.state === "ordered" && (
        <button
          type="button"
          className="btn-ghost w-full text-sm text-stone-500"
          onClick={() => order(false)}
          disabled={busy}
        >
          Angre «bestilt»
        </button>
      )}
      {sync.openMealIds.length > 0 && (
        <button
          type="button"
          className="btn-ghost w-full text-sm text-stone-600"
          onClick={() => setConfirmShopped(true)}
          disabled={busy}
        >
          Merk hele uken som handlet
        </button>
      )}
      {allShopped && (
        <button
          type="button"
          className="btn-ghost w-full text-sm text-stone-500"
          onClick={() => shopped(false)}
          disabled={busy}
        >
          Angre «handlet» for uken
        </button>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}

      <Sheet
        open={confirmShopped}
        onClose={() => setConfirmShopped(false)}
        title="Merke uken som handlet?"
      >
        <div className="space-y-4 text-sm">
          <p className="text-stone-600">
            Middagene denne uken regnes som handlet, og ingrediensene legges
            ikke i handlelisten.
            {inList > 0 &&
              ` ${inList} ${inList === 1 ? "vare" : "varer"} fra uken tas ut av handlelisten.`}
          </p>
          {error && <p className="text-red-600">{error}</p>}
          <div className="flex gap-3">
            <button
              type="button"
              className="btn-secondary flex-1"
              onClick={() => setConfirmShopped(false)}
            >
              Avbryt
            </button>
            <button
              type="button"
              className="btn-primary flex-1"
              onClick={() => shopped(true)}
              disabled={busy}
            >
              {busy ? "Merker …" : "Merk som handlet"}
            </button>
          </div>
          <p className="text-center text-xs text-stone-400">
            Du kan angre senere, da kan uken legges i handlelisten igjen.
          </p>
        </div>
      </Sheet>

      <Sheet
        open={details}
        onClose={() => setDetails(false)}
        title="Ute av synk"
      >
        <div className="space-y-5 text-sm">
          {sync.missing.length > 0 && (
            <DiffList
              title="Mangler i handlelisten"
              rows={sync.missing.map(({ ing, meal, name }) => ({
                key: ing.id,
                name,
                quantity: ing.quantity,
                meal,
              }))}
            />
          )}
          {sync.changed.length > 0 && (
            <DiffList
              title="Endret på menyen"
              rows={sync.changed.map(({ ing, item, meal, patch }) => ({
                key: ing.id,
                name: ing.name,
                quantity: ing.quantity,
                meal,
                note:
                  patch.quantity !== undefined
                    ? `${item.quantity || "1"} → ${ing.quantity || "1"}`
                    : patch.status
                      ? patch.status === "have"
                        ? "Merket «Har»"
                        : "Ikke lenger «Har»"
                      : patch.name
                        ? `Var «${item.name}»`
                        : "Endret",
              }))}
            />
          )}
          {sync.removed.length > 0 && (
            <DiffList
              title="Fjernet fra menyen (tas ut av handlelisten)"
              rows={sync.removed.map(({ item, meal }) => ({
                key: item.id,
                name: item.name,
                quantity: item.quantity,
                meal,
              }))}
            />
          )}
          {error && <p className="text-red-600">{error}</p>}
          <button
            type="button"
            className="btn-primary w-full"
            onClick={run}
            disabled={busy}
          >
            {busy ? "Oppdaterer …" : "Oppdater handlelisten"}
          </button>
          <p className="text-center text-xs text-stone-400">
            Varer som allerede er handlet, får stå.
          </p>
        </div>
      </Sheet>
    </div>
  );
}

function DiffList({
  title,
  rows,
}: {
  title: string;
  rows: {
    key: string;
    name: string;
    quantity: string | null;
    meal?: WeekMeal;
    note?: string;
  }[];
}) {
  const allergyCheck = useAllergyCheck();
  return (
    <section>
      <h3 className="mb-1.5 px-1 font-semibold">{title}</h3>
      <ul className="card divide-y divide-stone-100">
        {rows.map((r) => (
          <li
            key={r.key}
            className="flex items-baseline justify-between gap-3 px-4 py-2"
          >
            <span className="min-w-0">
              <span
                className={allergyCheck(r.name).bold ? "font-bold" : undefined}
                title={allergyCheck(r.name).title}
              >
                {r.name}
              </span>
              {r.quantity && (
                <span className="text-stone-500"> · {r.quantity}</span>
              )}
              {r.note && (
                <span className="block text-xs text-amber-700">{r.note}</span>
              )}
            </span>
            {r.meal && (
              <span className="shrink-0 text-xs text-stone-400">
                {mealLabel(r.meal)}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function mealLabel(m: WeekMeal) {
  const d = fromISO(m.date);
  return `${m.title} (${WEEKDAYS[(d.getDay() + 6) % 7].slice(0, 3).toLowerCase()})`;
}
