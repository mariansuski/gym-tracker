"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { apiErrorMessage, todayIso } from "@/lib/format";
import { reloadIfSignedOut } from "@/lib/session";
import type { ExerciseInput, Person, Workout } from "@/lib/types";
import { CategoryPicker, resolvedCategoryName } from "./CategoryPicker";

type Category = { id: number; name: string };

type Props = {
  people: Person[];
  onPeopleChange: (people: Person[]) => void;
  onSaved: () => void;
  editing: Workout | null;
  onCancelEdit: () => void;
};

type DraftSet = { reps: string; weightKg: string };
type DraftExercise = {
  name: string;
  categoryMode: "existing" | "new";
  categoryId: number | "";
  newCategory: string;
  sets: DraftSet[];
};

const MAX_EXERCISES = 40;

function emptyExercise(): DraftExercise {
  return {
    name: "",
    categoryMode: "existing",
    categoryId: "",
    newCategory: "",
    sets: [{ reps: "8", weightKg: "" }],
  };
}

function workoutToDraft(workout: Workout): {
  workoutDate: string;
  personId: number;
  exercises: DraftExercise[];
} {
  return {
    workoutDate: workout.workout_date.slice(0, 10),
    personId: workout.person_id,
    exercises:
      workout.exercises.length === 0
        ? [emptyExercise()]
        : workout.exercises.map((ex) => ({
            name: ex.name,
            categoryMode: "new" as const,
            categoryId: "" as const,
            newCategory: ex.category ?? "",
            sets:
              ex.sets.length === 0
                ? [{ reps: "8", weightKg: "" }]
                : ex.sets.map((s) => ({
                    reps: String(s.reps),
                    weightKg:
                      s.weight_kg == null || s.weight_kg === ""
                        ? ""
                        : String(Number(s.weight_kg)),
                  })),
          })),
  };
}

export function WorkoutForm({
  people,
  onPeopleChange,
  onSaved,
  editing,
  onCancelEdit,
}: Props) {
  const [workoutDate, setWorkoutDate] = useState(todayIso);
  const [personMode, setPersonMode] = useState<"existing" | "new">(
    people.length ? "existing" : "new",
  );
  const [personId, setPersonId] = useState<number | "">(
    people[0]?.id ?? "",
  );
  const [newPersonName, setNewPersonName] = useState("");
  const [exercises, setExercises] = useState<DraftExercise[]>([emptyExercise()]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [saving, setSaving] = useState(false);
  const savingLock = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/categories");
      if (reloadIfSignedOut(res) || cancelled) return;
      if (!res.ok) return;
      const data: unknown = await res.json().catch(() => null);
      if (!cancelled && Array.isArray(data)) setCategories(data as Category[]);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!editing) return;
    const draft = workoutToDraft(editing);
    setWorkoutDate(draft.workoutDate);
    setPersonId(draft.personId);
    setPersonMode("existing");
    setNewPersonName("");
    setExercises(draft.exercises);
    setError(null);
    setOk(null);
  }, [editing]);

  function updateExercise(index: number, patch: Partial<DraftExercise>) {
    setExercises((prev) =>
      prev.map((ex, i) => (i === index ? { ...ex, ...patch } : ex)),
    );
  }

  function updateSet(
    exerciseIndex: number,
    setIndex: number,
    patch: Partial<DraftSet>,
  ) {
    setExercises((prev) =>
      prev.map((ex, i) => {
        if (i !== exerciseIndex) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s, j) => (j === setIndex ? { ...s, ...patch } : s)),
        };
      }),
    );
  }

  function addSet(exerciseIndex: number) {
    setExercises((prev) =>
      prev.map((ex, i) => {
        if (i !== exerciseIndex) return ex;
        const last = ex.sets[ex.sets.length - 1];
        return {
          ...ex,
          sets: [
            ...ex.sets,
            { reps: last?.reps ?? "8", weightKg: last?.weightKg ?? "" },
          ],
        };
      }),
    );
  }

  function removeSet(exerciseIndex: number, setIndex: number) {
    setExercises((prev) =>
      prev.map((ex, i) => {
        if (i !== exerciseIndex) return ex;
        if (ex.sets.length <= 1) return ex;
        return { ...ex, sets: ex.sets.filter((_, j) => j !== setIndex) };
      }),
    );
  }

  function resetCreateForm() {
    setExercises([emptyExercise()]);
    setWorkoutDate(todayIso());
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (savingLock.current) return;
    savingLock.current = true;
    setError(null);
    setOk(null);
    setSaving(true);

    const payloadExercises: ExerciseInput[] = exercises.map((ex) => ({
      name: ex.name.trim(),
      category:
        resolvedCategoryName(
          categories,
          ex.categoryMode,
          ex.categoryId,
          ex.newCategory,
        ) || undefined,
      sets: ex.sets.map((s) => ({
        reps: Number(s.reps),
        weightKg:
          s.weightKg.trim() === "" ? null : Number(s.weightKg.replace(",", ".")),
      })),
    }));

    if (payloadExercises.some((ex) => !ex.category)) {
      setError("Każde ćwiczenie potrzebuje kategorii");
      savingLock.current = false;
      setSaving(false);
      return;
    }

    const body =
      personMode === "existing"
        ? {
            personId: Number(personId),
            workoutDate,
            exercises: payloadExercises,
          }
        : {
            personName: newPersonName.trim(),
            workoutDate,
            exercises: payloadExercises,
          };

    try {
      const res = await fetch(
        editing ? `/api/workouts/${editing.id}` : "/api/workouts",
        {
          method: editing ? "PUT" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (reloadIfSignedOut(res)) return;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          apiErrorMessage(
            data,
            editing
              ? "Nie udało się zapisać zmian"
              : "Nie udało się zapisać treningu",
          ),
        );
        return;
      }

      if (personMode === "new" && newPersonName.trim()) {
        const peopleRes = await fetch("/api/people");
        if (peopleRes.ok) {
          const refreshed: Person[] = await peopleRes.json();
          onPeopleChange(refreshed);
          const created = refreshed.find(
            (p) =>
              p.name.toLowerCase() === newPersonName.trim().toLowerCase(),
          );
          if (created) {
            setPersonId(created.id);
            setPersonMode("existing");
          }
        }
      }

      if (editing) {
        setOk(
          data.merged
            ? "Zmiany zapisane i połączone z dniem treningowym"
            : "Dzień treningowy zaktualizowany",
        );
        onCancelEdit();
        resetCreateForm();
      } else {
        setExercises([emptyExercise()]);
        setOk(
          data.merged
            ? "Dodano ćwiczenia do istniejącego dnia treningowego"
            : "Trening zapisany",
        );
      }
      onSaved();
    } catch {
      setError("Błąd sieci — spróbuj ponownie");
    } finally {
      savingLock.current = false;
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="animate-rise space-y-8">
      {editing && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-teal/10 px-3 py-2">
          <p className="text-sm text-teal-deep">
            Edytujesz dzień treningowy z{" "}
            <span className="font-semibold">
              {editing.workout_date.slice(0, 10).split("-").reverse().join(".")}
            </span>
            {" · "}
            {editing.person_name}
          </p>
          <button
            type="button"
            className="text-xs font-semibold text-steel hover:text-ink"
            onClick={() => {
              onCancelEdit();
              resetCreateForm();
              setError(null);
              setOk(null);
            }}
          >
            Anuluj edycję
          </button>
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">
            Data
          </span>
          <input
            type="date"
            required
            className="field"
            value={workoutDate}
            onChange={(e) => setWorkoutDate(e.target.value)}
          />
        </label>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">
              Osoba
            </span>
            {!editing && (
              <button
                type="button"
                className="text-xs font-semibold text-teal hover:text-teal-deep"
                onClick={() =>
                  setPersonMode((m) => (m === "existing" ? "new" : "existing"))
                }
              >
                {personMode === "existing" ? "+ Nowa osoba" : "Wybierz z listy"}
              </button>
            )}
          </div>
          {personMode === "existing" && people.length > 0 ? (
            <select
              className="field"
              value={personId}
              required
              onChange={(e) => setPersonId(Number(e.target.value))}
            >
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          ) : (
            <input
              className="field"
              placeholder="np. Adam"
              required
              maxLength={80}
              value={newPersonName}
              onChange={(e) => setNewPersonName(e.target.value)}
            />
          )}
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl tracking-tight text-ink">
              Ćwiczenia
            </h2>
            <p className="mt-1 text-sm text-steel">
              Do {MAX_EXERCISES} ćwiczeń na dzień · każda seria: powtórzenia i
              opcjonalny ciężar (kg)
              {!editing &&
                " · kolejne zapisy tego samego dnia łączą się w jeden trening"}
            </p>
          </div>
          <span className="shrink-0 text-sm tabular-nums text-steel">
            {exercises.length}/{MAX_EXERCISES}
          </span>
        </div>

        <ul className="space-y-5">
          {exercises.map((exercise, ei) => (
            <li
              key={ei}
              className="animate-fade border-t border-steel/10 pt-5"
              style={{ animationDelay: `${Math.min(ei, 8) * 40}ms` }}
            >
              <div className="mb-3 flex items-center gap-3">
                <span className="font-display text-lg text-teal tabular-nums">
                  {String(ei + 1).padStart(2, "0")}
                </span>
                <input
                  className="field flex-1"
                  placeholder="Nazwa ćwiczenia, np. Przysiad"
                  required
                  maxLength={120}
                  value={exercise.name}
                  onChange={(e) =>
                    updateExercise(ei, { name: e.target.value })
                  }
                />
                {exercises.length > 1 && (
                  <button
                    type="button"
                    className="btn-ghost px-3 py-2 text-xs"
                    onClick={() =>
                      setExercises((prev) => prev.filter((_, i) => i !== ei))
                    }
                  >
                    Usuń
                  </button>
                )}
              </div>
              <div className="mb-3">
                <CategoryPicker
                  categories={categories}
                  mode={exercise.categoryMode}
                  categoryId={exercise.categoryId}
                  newName={exercise.newCategory}
                  onModeChange={(categoryMode) => updateExercise(ei, { categoryMode })}
                  onCategoryIdChange={(categoryId) =>
                    updateExercise(ei, { categoryId, categoryMode: "existing" })
                  }
                  onNewNameChange={(newCategory) =>
                    updateExercise(ei, { newCategory, categoryMode: "new" })
                  }
                />
              </div>

              <div className="space-y-2 pl-0 sm:pl-10">
                <div className="hidden grid-cols-[2.5rem_1fr_1fr_2.5rem] gap-2 text-[11px] font-semibold uppercase tracking-wider text-steel sm:grid">
                  <span>#</span>
                  <span>Powtórzenia</span>
                  <span>Ciężar (kg)</span>
                  <span />
                </div>
                {exercise.sets.map((set, si) => (
                  <div
                    key={si}
                    className="grid grid-cols-[2.5rem_1fr_1fr_2.5rem] gap-2"
                  >
                    <span className="flex items-center justify-center text-sm tabular-nums text-steel">
                      {si + 1}
                    </span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={1000}
                      required
                      className="field"
                      placeholder="Powt."
                      value={set.reps}
                      onChange={(e) =>
                        updateSet(ei, si, { reps: e.target.value })
                      }
                    />
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={2000}
                      step="0.5"
                      className="field"
                      placeholder="kg"
                      value={set.weightKg}
                      onChange={(e) =>
                        updateSet(ei, si, { weightKg: e.target.value })
                      }
                    />
                    <button
                      type="button"
                      aria-label="Usuń serię"
                      className="text-steel/60 hover:text-ember disabled:opacity-30"
                      disabled={exercise.sets.length <= 1}
                      onClick={() => removeSet(ei, si)}
                    >
                      ×
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn-ghost mt-1 text-xs"
                  onClick={() => addSet(ei)}
                >
                  + Seria
                </button>
              </div>
            </li>
          ))}
        </ul>

        <button
          type="button"
          className="btn-ghost w-full sm:w-auto"
          disabled={exercises.length >= MAX_EXERCISES}
          onClick={() =>
            setExercises((prev) =>
              prev.length >= MAX_EXERCISES ? prev : [...prev, emptyExercise()],
            )
          }
        >
          + Dodaj ćwiczenie
        </button>
      </div>

      {error && (
        <p className="rounded-lg bg-ember/10 px-3 py-2 text-sm text-ember" role="alert">
          {error}
        </p>
      )}
      {ok && (
        <p className="rounded-lg bg-teal/10 px-3 py-2 text-sm text-teal-deep" role="status">
          {ok}
        </p>
      )}

      <button type="submit" className="btn-primary w-full sm:w-auto" disabled={saving}>
        {saving
          ? "Zapisywanie…"
          : editing
            ? "Zapisz zmiany"
            : "Zapisz trening"}
      </button>
    </form>
  );
}
