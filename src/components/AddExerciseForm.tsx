"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { apiErrorMessage, todayIso } from "@/lib/format";
import type { Person, Workout } from "@/lib/types";

type Props = {
  people: Person[];
  onPeopleChange: (people: Person[]) => void;
  onSaved: () => void;
};

type DraftSet = { reps: string; weightKg: string };

const MAX_SETS = 20;

function defaultSet(): DraftSet {
  return { reps: "8", weightKg: "" };
}

function copyFromPrevious(prev: DraftSet | undefined): DraftSet {
  if (!prev) return defaultSet();
  return { reps: prev.reps || "8", weightKg: prev.weightKg };
}

function parseWeight(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  return Number(trimmed.replace(",", "."));
}

function StepperField({
  label,
  value,
  onChange,
  step,
  min,
  max,
  suffix,
  allowEmpty,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  step: number;
  min: number;
  max: number;
  suffix?: string;
  allowEmpty?: boolean;
  inputMode: "numeric" | "decimal";
}) {
  function bump(delta: number) {
    const empty = value.trim() === "";
    const current = empty ? (allowEmpty ? 0 : min) : Number(value.replace(",", "."));
    if (Number.isNaN(current)) {
      onChange(String(min));
      return;
    }
    const next = Math.min(max, Math.max(min, current + delta));
    const rounded = Number.isInteger(step) ? Math.round(next) : Math.round(next * 10) / 10;
    onChange(String(rounded));
  }

  return (
    <div className="space-y-2">
      <span className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">
        {label}
      </span>
      <div className="flex items-stretch gap-2">
        <button
          type="button"
          className="stepper-btn"
          aria-label={`Zmniejsz ${label}`}
          onClick={() => bump(-step)}
        >
          −
        </button>
        <div className="relative min-w-0 flex-1">
          <input
            className="field h-full min-h-12 text-center text-lg tabular-nums"
            inputMode={inputMode}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={allowEmpty ? "—" : String(min)}
          />
          {suffix && (
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-steel">
              {suffix}
            </span>
          )}
        </div>
        <button
          type="button"
          className="stepper-btn"
          aria-label={`Zwiększ ${label}`}
          onClick={() => bump(step)}
        >
          +
        </button>
      </div>
    </div>
  );
}

export function AddExerciseForm({ people, onPeopleChange, onSaved }: Props) {
  const [workoutDate, setWorkoutDate] = useState(todayIso);
  const [personMode, setPersonMode] = useState<"existing" | "new">(
    people.length ? "existing" : "new",
  );
  const [personId, setPersonId] = useState<number | "">(people[0]?.id ?? "");
  const [newPersonName, setNewPersonName] = useState("");
  const [exerciseNames, setExerciseNames] = useState<string[]>([]);
  const [exerciseMode, setExerciseMode] = useState<"existing" | "new">("new");
  const [exerciseName, setExerciseName] = useState("");
  const [newExerciseName, setNewExerciseName] = useState("");
  const [sets, setSets] = useState<DraftSet[]>([defaultSet()]);
  const [dayWorkout, setDayWorkout] = useState<Workout | null>(null);
  const [dayStatus, setDayStatus] = useState<"loading" | "ready">("ready");
  const [saving, setSaving] = useState(false);
  const savingLock = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const resolvedExerciseName =
    exerciseMode === "existing" ? exerciseName.trim() : newExerciseName.trim();

  const existingOnDay =
    dayWorkout?.exercises.find(
      (ex) =>
        ex.name.toLowerCase() === resolvedExerciseName.toLowerCase() &&
        resolvedExerciseName.length > 0,
    ) ?? null;

  const nextSetNumber = existingOnDay
    ? Math.max(0, ...existingOnDay.sets.map((s) => s.set_number)) + 1
    : 1;

  const loadExerciseNames = useCallback(async (forPersonId?: number | "") => {
    const qs =
      typeof forPersonId === "number" ? `?personId=${forPersonId}` : "";
    const res = await fetch(`/api/exercises${qs}`);
    if (!res.ok) return;
    const data: unknown = await res.json().catch(() => null);
    if (!Array.isArray(data)) return;
    const names = data.filter((n): n is string => typeof n === "string");
    setExerciseNames(names);
    if (names.length > 0) {
      setExerciseMode((mode) => (mode === "new" && !newExerciseName ? "existing" : mode));
      setExerciseName((current) => current || names[0]);
    }
  }, [newExerciseName]);

  const loadDay = useCallback(async () => {
    if (personMode !== "existing" || personId === "") {
      setDayWorkout(null);
      setDayStatus("ready");
      return;
    }
    setDayStatus("loading");
    try {
      const res = await fetch(
        `/api/workouts/day?personId=${personId}&date=${encodeURIComponent(workoutDate)}`,
      );
      if (!res.ok) {
        setDayWorkout(null);
        return;
      }
      const data: unknown = await res.json().catch(() => null);
      setDayWorkout(data && typeof data === "object" ? (data as Workout) : null);
    } finally {
      setDayStatus("ready");
    }
  }, [personMode, personId, workoutDate]);

  useEffect(() => {
    void loadExerciseNames(personMode === "existing" ? personId : "");
  }, [loadExerciseNames, personMode, personId]);

  useEffect(() => {
    void loadDay();
  }, [loadDay]);

  // Seed defaults when person/date/exercise context changes (not on every day refresh).
  const seedKey = `${personMode}:${personId}:${workoutDate}:${resolvedExerciseName.toLowerCase()}`;
  const lastSeedKey = useRef("");
  useEffect(() => {
    if (dayStatus !== "ready" || !resolvedExerciseName) return;
    if (lastSeedKey.current === seedKey) return;
    lastSeedKey.current = seedKey;
    if (existingOnDay && existingOnDay.sets.length > 0) {
      const last = existingOnDay.sets[existingOnDay.sets.length - 1];
      setSets([
        {
          reps: String(last.reps),
          weightKg:
            last.weight_kg == null || last.weight_kg === ""
              ? ""
              : String(Number(last.weight_kg)),
        },
      ]);
      return;
    }
    setSets([defaultSet()]);
  }, [dayStatus, seedKey, resolvedExerciseName, existingOnDay]);

  function updateSet(index: number, patch: Partial<DraftSet>) {
    setSets((prev) =>
      prev.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    );
  }

  function addSet() {
    setSets((prev) => {
      if (prev.length >= MAX_SETS) return prev;
      return [...prev, copyFromPrevious(prev[prev.length - 1])];
    });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (savingLock.current) return;
    savingLock.current = true;
    setError(null);
    setOk(null);
    setSaving(true);

    const name = resolvedExerciseName;
    const payloadSets = sets.map((s) => ({
      reps: Number(s.reps),
      weightKg: parseWeight(s.weightKg),
    }));

    const body =
      personMode === "existing"
        ? {
            personId: Number(personId),
            workoutDate,
            exerciseName: name,
            sets: payloadSets,
          }
        : {
            personName: newPersonName.trim(),
            workoutDate,
            exerciseName: name,
            sets: payloadSets,
          };

    try {
      const res = await fetch("/api/workouts/append", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(apiErrorMessage(data, "Nie udało się dodać ćwiczenia"));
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

      const start = typeof data.startingSetNumber === "number" ? data.startingSetNumber : nextSetNumber;
      const count = typeof data.appendedSets === "number" ? data.appendedSets : sets.length;
      const end = start + count - 1;
      setOk(
        count === 1
          ? `Dodano serię ${start} · ${name}`
          : `Dodano serie ${start}–${end} · ${name}`,
      );
      // Keep drafting the next set from the last one just saved.
      setSets([copyFromPrevious(sets[sets.length - 1])]);
      lastSeedKey.current = seedKey;
      await loadExerciseNames(personMode === "existing" ? personId : "");
      await loadDay();
      onSaved();
    } catch {
      setError("Błąd sieci — spróbuj ponownie");
    } finally {
      savingLock.current = false;
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="animate-rise space-y-7">
      <div>
        <h2 className="font-display text-2xl tracking-tight text-ink">
          Dodaj ćwiczenie
        </h2>
        <p className="mt-1 text-sm text-steel">
          Szybki zapis na telefonie — seria po serii, ten sam dzień łączy się
          automatycznie.
        </p>
      </div>

      <label className="block space-y-1.5">
        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">
          Data
        </span>
        <input
          type="date"
          required
          className="field min-h-12 text-base"
          value={workoutDate}
          onChange={(e) => setWorkoutDate(e.target.value)}
        />
      </label>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">
            Osoba
          </span>
          <button
            type="button"
            className="min-h-10 px-1 text-xs font-semibold text-teal hover:text-teal-deep"
            onClick={() =>
              setPersonMode((m) => (m === "existing" ? "new" : "existing"))
            }
          >
            {personMode === "existing" ? "+ Nowa osoba" : "Wybierz z listy"}
          </button>
        </div>
        {personMode === "existing" && people.length > 0 ? (
          <select
            className="field min-h-12 text-base"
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
            className="field min-h-12 text-base"
            placeholder="np. Adam"
            required
            maxLength={80}
            value={newPersonName}
            onChange={(e) => setNewPersonName(e.target.value)}
          />
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">
            Ćwiczenie
          </span>
          <button
            type="button"
            className="min-h-10 px-1 text-xs font-semibold text-teal hover:text-teal-deep"
            onClick={() =>
              setExerciseMode((m) => (m === "existing" ? "new" : "existing"))
            }
          >
            {exerciseMode === "existing"
              ? "+ Nowe ćwiczenie"
              : exerciseNames.length
                ? "Wybierz z listy"
                : "+ Nowe ćwiczenie"}
          </button>
        </div>
        {exerciseMode === "existing" && exerciseNames.length > 0 ? (
          <select
            className="field min-h-12 text-base"
            value={exerciseName}
            required
            onChange={(e) => setExerciseName(e.target.value)}
          >
            {exerciseNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <input
            className="field min-h-12 text-base"
            placeholder="np. Przysiad"
            required
            maxLength={120}
            value={newExerciseName}
            onChange={(e) => setNewExerciseName(e.target.value)}
          />
        )}
        {existingOnDay && (
          <p className="text-sm text-teal-deep">
            Już dziś: {existingOnDay.sets.length}{" "}
            {existingOnDay.sets.length === 1
              ? "seria"
              : existingOnDay.sets.length < 5
                ? "serie"
                : "serii"}
            {" · "}
            następna nr {nextSetNumber}
          </p>
        )}
      </div>

      <div className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h3 className="font-display text-xl tracking-tight text-ink">
              Serie
            </h3>
            <p className="mt-1 text-sm text-steel">
              Domyślnie 8 powtórzeń bez ciężaru; kolejne serie kopiują poprzednią.
            </p>
          </div>
          <span className="shrink-0 text-sm tabular-nums text-steel">
            {sets.length}/{MAX_SETS}
          </span>
        </div>

        <ul className="space-y-5">
          {sets.map((set, index) => {
            const setNo = nextSetNumber + index;
            return (
              <li
                key={index}
                className="rounded-xl border border-steel/10 bg-white/50 p-4"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-display text-lg text-teal tabular-nums">
                    Seria {String(setNo).padStart(2, "0")}
                  </span>
                  {sets.length > 1 && (
                    <button
                      type="button"
                      className="min-h-10 text-xs font-semibold text-ember"
                      onClick={() =>
                        setSets((prev) => prev.filter((_, i) => i !== index))
                      }
                    >
                      Usuń
                    </button>
                  )}
                </div>
                <div className="grid gap-4">
                  <StepperField
                    label="Powtórzenia"
                    value={set.reps}
                    onChange={(reps) => updateSet(index, { reps })}
                    step={1}
                    min={1}
                    max={1000}
                    inputMode="numeric"
                  />
                  <StepperField
                    label="Ciężar"
                    value={set.weightKg}
                    onChange={(weightKg) => updateSet(index, { weightKg })}
                    step={1}
                    min={0}
                    max={2000}
                    suffix="kg"
                    allowEmpty
                    inputMode="decimal"
                  />
                </div>
              </li>
            );
          })}
        </ul>

        <button
          type="button"
          className="btn-ghost min-h-12 w-full text-base"
          disabled={sets.length >= MAX_SETS}
          onClick={addSet}
        >
          + Dodaj serię
        </button>
      </div>

      {error && (
        <p className="rounded-lg bg-ember/10 px-3 py-3 text-sm text-ember" role="alert">
          {error}
        </p>
      )}
      {ok && (
        <p
          className="rounded-lg bg-teal/10 px-3 py-3 text-sm text-teal-deep"
          role="status"
        >
          {ok}
        </p>
      )}

      <button
        type="submit"
        className="btn-primary min-h-14 w-full text-base"
        disabled={saving}
      >
        {saving ? "Zapisywanie…" : "Dodaj do dnia"}
      </button>
    </form>
  );
}
