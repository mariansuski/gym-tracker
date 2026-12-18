"use client";

import { useState } from "react";
import { reloadIfSignedOut } from "@/lib/session";
import type { Workout, WorkoutListItem } from "@/lib/types";

type Props = {
  workouts: WorkoutListItem[];
  onChanged: () => void;
  onEdit: (workout: Workout) => void;
  editingId: number | null;
  emptyHint?: string;
};

function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

export function WorkoutList({
  workouts,
  onChanged,
  onEdit,
  editingId,
  emptyHint = "Brak zapisanych treningów. Dodaj pierwszy w zakładce Ćwiczenie.",
}: Props) {
  const [openId, setOpenId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Workout | null>(null);
  const [loadingId, setLoadingId] = useState<number | null>(null);

  async function toggle(id: number) {
    if (openId === id) {
      setOpenId(null);
      setDetail(null);
      return;
    }
    setOpenId(id);
    setLoadingId(id);
    try {
      const res = await fetch(`/api/workouts/${id}`);
      if (reloadIfSignedOut(res)) return;
      if (res.ok) {
        setDetail(await res.json());
      }
    } finally {
      setLoadingId(null);
    }
  }

  async function loadForEdit(id: number) {
    setLoadingId(id);
    try {
      const res = await fetch(`/api/workouts/${id}`);
      if (reloadIfSignedOut(res)) return;
      if (res.ok) {
        const workout: Workout = await res.json();
        onEdit(workout);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } finally {
      setLoadingId(null);
    }
  }

  async function remove(id: number) {
    if (!confirm("Usunąć ten dzień treningowy?")) return;
    const res = await fetch(`/api/workouts/${id}`, { method: "DELETE" });
    if (reloadIfSignedOut(res)) return;
    if (res.ok || res.status === 204) {
      if (openId === id) {
        setOpenId(null);
        setDetail(null);
      }
      onChanged();
    }
  }

  if (workouts.length === 0) {
    return (
      <p className="animate-fade text-sm text-steel">{emptyHint}</p>
    );
  }

  return (
    <ul className="animate-rise space-y-1">
      {workouts.map((w) => (
        <li key={w.id} className="border-b border-steel/10">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 py-3.5 text-left transition hover:bg-white/40"
            onClick={() => toggle(w.id)}
          >
            <div>
              <p className="font-semibold text-ink">
                {formatDate(w.workout_date)}
                <span className="mx-2 text-steel/40">·</span>
                <span className="font-normal text-steel">{w.person_name}</span>
                {editingId === w.id && (
                  <span className="ml-2 text-xs font-semibold text-teal">
                    (edycja)
                  </span>
                )}
              </p>
              <p className="text-xs text-steel">
                {w.exercise_count}{" "}
                {w.exercise_count === 1
                  ? "ćwiczenie"
                  : w.exercise_count < 5
                    ? "ćwiczenia"
                    : "ćwiczeń"}
              </p>
            </div>
            <span className="text-teal" aria-hidden>
              {openId === w.id ? "−" : "+"}
            </span>
          </button>

          {openId === w.id && (
            <div className="animate-fade pb-4 pl-1">
              {loadingId === w.id || !detail || detail.id !== w.id ? (
                <p className="text-sm text-steel">Ładowanie…</p>
              ) : (
                <div className="space-y-4">
                  {detail.exercises.map((ex) => (
                    <div key={ex.id}>
                      <p className="text-sm font-semibold text-ink">
                        {ex.name}
                        {ex.category ? (
                          <span className="ml-2 font-normal text-steel">· {ex.category}</span>
                        ) : null}
                      </p>
                      <ul className="mt-1 space-y-0.5 text-sm text-steel">
                        {ex.sets.map((s) => (
                          <li key={s.id} className="tabular-nums">
                            Seria {s.set_number}: {s.reps} powt.
                            {s.weight_kg != null && s.weight_kg !== ""
                              ? ` · ${Number(s.weight_kg)} kg`
                              : ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-4">
                    <button
                      type="button"
                      className="text-xs font-semibold text-teal hover:underline"
                      onClick={() => loadForEdit(w.id)}
                    >
                      Edytuj dzień
                    </button>
                    <button
                      type="button"
                      className="text-xs font-semibold text-ember hover:underline"
                      onClick={() => remove(w.id)}
                    >
                      Usuń dzień
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
