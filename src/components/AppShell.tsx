"use client";

import { useCallback, useEffect, useState } from "react";
import type { Person, Workout, WorkoutListItem } from "@/lib/types";
import { AddExerciseForm } from "./AddExerciseForm";
import { SummaryView } from "./SummaryView";
import { WorkoutForm } from "./WorkoutForm";
import { WorkoutList } from "./WorkoutList";

type Tab = "cwiczenie" | "trening" | "podsumowanie";

export function AppShell() {
  const [tab, setTab] = useState<Tab>("cwiczenie");
  const [people, setPeople] = useState<Person[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutListItem[]>([]);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState<Workout | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [peopleRes, workoutsRes] = await Promise.all([
        fetch("/api/people"),
        fetch("/api/workouts"),
      ]);
      if (peopleRes.ok) {
        const peopleJson: unknown = await peopleRes.json().catch(() => null);
        if (Array.isArray(peopleJson)) setPeople(peopleJson as Person[]);
      }
      if (workoutsRes.ok) {
        const workoutsJson: unknown = await workoutsRes.json().catch(() => null);
        if (Array.isArray(workoutsJson)) {
          setWorkouts(workoutsJson as WorkoutListItem[]);
        }
      }
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
      <header className="animate-rise mb-10">
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.28em] text-teal">
          Trening · postęp · ciężar
        </p>
        <h1 className="font-display text-[clamp(3rem,12vw,5.5rem)] leading-[0.9] tracking-tight text-ink">
          SIŁA
        </h1>
        <p className="mt-4 max-w-md text-base text-steel sm:text-lg">
          Loguj treningi, serie i kilogramy — śledź, jak rośnie siła w czasie.
        </p>
      </header>

      <nav
        className="animate-rise mb-8 flex gap-4 overflow-x-auto border-b border-steel/15 pb-px sm:gap-6"
        style={{ animationDelay: "80ms" }}
        aria-label="Sekcje"
      >
        <button
          type="button"
          className="tab-btn shrink-0"
          data-active={tab === "cwiczenie"}
          onClick={() => setTab("cwiczenie")}
        >
          Ćwiczenie
        </button>
        <button
          type="button"
          className="tab-btn shrink-0"
          data-active={tab === "trening"}
          onClick={() => setTab("trening")}
        >
          Dzień
        </button>
        <button
          type="button"
          className="tab-btn shrink-0"
          data-active={tab === "podsumowanie"}
          onClick={() => setTab("podsumowanie")}
        >
          Podsumowanie
        </button>
      </nav>

      {!ready ? (
        <p className="animate-pulse-soft text-sm text-steel">Ładowanie…</p>
      ) : tab === "cwiczenie" ? (
        <AddExerciseForm
          people={people}
          onPeopleChange={setPeople}
          onSaved={refresh}
        />
      ) : tab === "trening" ? (
        <div className="space-y-12">
          <section>
            <WorkoutForm
              people={people}
              onPeopleChange={setPeople}
              onSaved={refresh}
              editing={editing}
              onCancelEdit={() => setEditing(null)}
            />
          </section>
          <section>
            <h2 className="mb-4 font-display text-2xl tracking-tight text-ink">
              Dni treningowe
            </h2>
            <WorkoutList
              workouts={workouts}
              onChanged={refresh}
              editingId={editing?.id ?? null}
              onEdit={(workout) => {
                setEditing(workout);
                setTab("trening");
              }}
            />
          </section>
        </div>
      ) : (
        <SummaryView people={people} />
      )}
    </div>
  );
}
