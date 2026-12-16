"use client";

import { useMemo, useState } from "react";
import type { Person, Workout, WorkoutListItem } from "@/lib/types";
import { WorkoutForm } from "./WorkoutForm";
import { WorkoutList } from "./WorkoutList";

type Props = {
  people: Person[];
  workouts: WorkoutListItem[];
  onPeopleChange: (people: Person[]) => void;
  onChanged: () => void;
  editing: Workout | null;
  onEdit: (workout: Workout) => void;
  onCancelEdit: () => void;
};

function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

function dateKey(iso: string): string {
  return iso.slice(0, 10);
}

export function DaysView({
  people,
  workouts,
  onPeopleChange,
  onChanged,
  editing,
  onEdit,
  onCancelEdit,
}: Props) {
  const [personFilter, setPersonFilter] = useState<number | "all">("all");
  const [dateFilter, setDateFilter] = useState<string | "all">("all");

  const enteredDates = useMemo(() => {
    const set = new Set<string>();
    for (const w of workouts) set.add(dateKey(w.workout_date));
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [workouts]);

  const peopleInList = useMemo(() => {
    const ids = new Set(workouts.map((w) => w.person_id));
    return people.filter((p) => ids.has(p.id));
  }, [people, workouts]);

  const filtered = useMemo(() => {
    return workouts.filter((w) => {
      if (personFilter !== "all" && w.person_id !== personFilter) return false;
      if (dateFilter !== "all" && dateKey(w.workout_date) !== dateFilter) return false;
      return true;
    });
  }, [workouts, personFilter, dateFilter]);

  const filtersActive = personFilter !== "all" || dateFilter !== "all";

  function clearFilters() {
    setPersonFilter("all");
    setDateFilter("all");
  }

  return (
    <div className="animate-rise space-y-8">
      {editing && (
        <section className="space-y-3">
          <WorkoutForm
            people={people}
            onPeopleChange={onPeopleChange}
            onSaved={onChanged}
            editing={editing}
            onCancelEdit={onCancelEdit}
          />
        </section>
      )}

      <section className="space-y-5">
        <div>
          <h2 className="font-display text-2xl tracking-tight text-ink">
            Dni treningowe
          </h2>
          <p className="mt-1 text-sm text-steel">
            Spis wszystkich zapisanych dni. Filtruj po osobie i jednym dniu z historii.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">
              Osoba
            </span>
            <select
              className="field min-h-12 text-base"
              value={personFilter === "all" ? "all" : String(personFilter)}
              onChange={(e) => {
                const v = e.target.value;
                setPersonFilter(v === "all" ? "all" : Number(v));
              }}
            >
              <option value="all">Wszystkie osoby</option>
              {peopleInList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">
              Dzień
            </span>
            <select
              className="field min-h-12 text-base"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
            >
              <option value="all">Wszystkie dni</option>
              {enteredDates.map((d) => (
                <option key={d} value={d}>
                  {formatDate(d)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm tabular-nums text-steel">
            {filtered.length}{" "}
            {filtered.length === 1
              ? "dzień"
              : filtered.length < 5
                ? "dni"
                : "dni"}
            {filtersActive ? " (filtrowane)" : ""}
          </p>
          {filtersActive && (
            <button
              type="button"
              className="min-h-11 text-sm font-semibold text-teal hover:text-teal-deep"
              onClick={clearFilters}
            >
              Wyczyść filtry
            </button>
          )}
        </div>

        <WorkoutList
          workouts={filtered}
          onChanged={onChanged}
          editingId={editing?.id ?? null}
          onEdit={onEdit}
          emptyHint={
            workouts.length === 0
              ? "Brak zapisanych treningów. Dodaj pierwszy w zakładce Ćwiczenie."
              : "Brak dni dla wybranych filtrów."
          }
        />
      </section>
    </div>
  );
}
