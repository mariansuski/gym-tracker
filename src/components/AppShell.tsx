"use client";

import { useCallback, useEffect, useState } from "react";
import { reloadIfSignedOut } from "@/lib/session";
import type { Person, Workout, WorkoutListItem } from "@/lib/types";
import { AddExerciseForm } from "./AddExerciseForm";
import { AdminView } from "./AdminView";
import { DaysView } from "./DaysView";
import { ExercisesView } from "./ExercisesView";
import { SummaryView } from "./SummaryView";

type Tab = "cwiczenie" | "cwiczenia" | "trening" | "podsumowanie" | "admin";

type Viewer = {
  id: number;
  email: string;
  name: string;
  provider: string;
  isAdmin: boolean;
};

export function AppShell({
  user,
  onSignedOut,
}: {
  user: Viewer;
  onSignedOut: () => void;
}) {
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
      if (reloadIfSignedOut(peopleRes) || reloadIfSignedOut(workoutsRes)) return;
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
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  return (
    <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-3xl flex-col safe-shell">
      <header className="animate-rise mb-10">
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.28em] text-teal">
          Trening · postęp · ciężar
        </p>
        <h1 className="font-display text-[clamp(3rem,12vw,5.5rem)] leading-[0.9] tracking-tight text-ink">
          SIŁA
        </h1>
        <p className="mt-4 max-w-md text-base text-steel sm:text-lg">
          Loguj treningi, serie i kilogramy — widzisz tylko swoje dane.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-steel">
          <span>
            {user.name || user.email || "Zalogowano"}
            {user.isAdmin ? " · administrator" : ""}
          </span>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              void fetch("/api/auth/logout", {
                method: "POST",
                credentials: "include",
              }).finally(onSignedOut);
            }}
          >
            Wyloguj
          </button>
        </div>
      </header>

      <nav
        className="animate-rise mb-8 flex flex-wrap gap-x-4 gap-y-2 border-b border-steel/15 pb-px sm:gap-x-6"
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
          data-active={tab === "cwiczenia"}
          onClick={() => setTab("cwiczenia")}
        >
          Ćwiczenia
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
        {user.isAdmin ? (
          <button
            type="button"
            className="tab-btn shrink-0"
            data-active={tab === "admin"}
            onClick={() => setTab("admin")}
          >
            Admin
          </button>
        ) : null}
      </nav>

      {!ready ? (
        <p className="animate-pulse-soft text-sm text-steel">Ładowanie…</p>
      ) : tab === "cwiczenie" ? (
        <AddExerciseForm
          people={people}
          onPeopleChange={setPeople}
          onSaved={refresh}
        />
      ) : tab === "cwiczenia" ? (
        <ExercisesView onChanged={refresh} />
      ) : tab === "trening" ? (
        <DaysView
          people={people}
          workouts={workouts}
          onPeopleChange={setPeople}
          onChanged={refresh}
          editing={editing}
          onEdit={(workout) => {
            setEditing(workout);
            setTab("trening");
          }}
          onCancelEdit={() => setEditing(null)}
        />
      ) : tab === "podsumowanie" ? (
        <SummaryView people={people} />
      ) : (
        <AdminView onChanged={refresh} />
      )}
    </div>
  );
}
