import type { ExerciseInput, WorkoutCreateInput } from "@/lib/types";

export const MAX_EXERCISES = 40;
export const MAX_SETS = 20;

export function isValidDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function validateWorkoutPayload(
  body: WorkoutCreateInput,
): string | null {
  if (!body.workoutDate || !isValidDate(body.workoutDate)) {
    return "Podaj poprawną datę";
  }

  if (!Array.isArray(body.exercises) || body.exercises.length === 0) {
    return "Dodaj co najmniej jedno ćwiczenie";
  }
  if (body.exercises.length > MAX_EXERCISES) {
    return `Maksymalnie ${MAX_EXERCISES} ćwiczeń na dzień treningowy`;
  }

  for (const exercise of body.exercises) {
    const name = exercise.name?.trim() ?? "";
    if (!name || name.length > 120) {
      return "Każde ćwiczenie potrzebuje nazwy (max 120 znaków)";
    }
    if (!Array.isArray(exercise.sets) || exercise.sets.length === 0) {
      return `Ćwiczenie „${name}” musi mieć serie`;
    }
    if (exercise.sets.length > MAX_SETS) {
      return `Maksymalnie ${MAX_SETS} serii na ćwiczenie`;
    }
    for (const set of exercise.sets) {
      if (!Number.isInteger(set.reps) || set.reps < 1 || set.reps > 1000) {
        return "Powtórzenia muszą być liczbą od 1 do 1000";
      }
      if (
        set.weightKg != null &&
        (typeof set.weightKg !== "number" ||
          Number.isNaN(set.weightKg) ||
          set.weightKg < 0 ||
          set.weightKg > 2000)
      ) {
        return "Ciężar musi być liczbą od 0 do 2000 kg";
      }
    }
  }

  return null;
}

export function normalizeNotes(notes: unknown): string | null {
  return typeof notes === "string" && notes.trim()
    ? notes.trim().slice(0, 500)
    : null;
}

export type ResolvedPerson =
  | { ok: true; personId: number }
  | { ok: false; error: string; status: number };

export async function resolvePersonId(
  sql: <T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ) => Promise<T[]>,
  body: Pick<WorkoutCreateInput, "personId" | "personName">,
): Promise<ResolvedPerson> {
  let personId = body.personId;
  const personName = body.personName?.trim() ?? "";

  if (personId != null) {
    const found = await sql<{ id: number }>(
      "select id from people where id = $1",
      [personId],
    );
    if (!found[0]) {
      return { ok: false, error: "Nie znaleziono osoby", status: 400 };
    }
    return { ok: true, personId };
  }

  if (!personName) {
    return { ok: false, error: "Wybierz lub dodaj osobę", status: 400 };
  }
  if (personName.length > 80) {
    return { ok: false, error: "Imię jest za długie", status: 400 };
  }

  const existing = await sql<{ id: number }>(
    "select id from people where lower(name) = lower($1) limit 1",
    [personName],
  );
  if (existing[0]) {
    return { ok: true, personId: existing[0].id };
  }

  const created = await sql<{ id: number }>(
    "insert into people (name) values ($1) returning id",
    [personName],
  );
  return { ok: true, personId: created[0].id };
}

export async function appendExercises(
  sql: <T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ) => Promise<T[]>,
  workoutId: number,
  exercises: ExerciseInput[],
  startPosition = 0,
): Promise<void> {
  for (let i = 0; i < exercises.length; i++) {
    const exercise = exercises[i];
    const inserted = await sql<{ id: number }>(
      `insert into exercises (workout_id, name, position)
       values ($1, $2, $3)
       returning id`,
      [workoutId, exercise.name.trim(), startPosition + i],
    );
    const exerciseId = inserted[0].id;
    for (let s = 0; s < exercise.sets.length; s++) {
      const set = exercise.sets[s];
      await sql(
        `insert into exercise_sets (exercise_id, set_number, reps, weight_kg)
         values ($1, $2, $3, $4)`,
        [exerciseId, s + 1, set.reps, set.weightKg],
      );
    }
  }
}

export async function replaceExercises(
  sql: <T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ) => Promise<T[]>,
  workoutId: number,
  exercises: ExerciseInput[],
): Promise<void> {
  await sql("delete from exercises where workout_id = $1", [workoutId]);
  await appendExercises(sql, workoutId, exercises, 0);
}

export async function findDayWorkoutId(
  sql: <T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ) => Promise<T[]>,
  personId: number,
  workoutDate: string,
  excludeId?: number,
): Promise<number | null> {
  const rows =
    excludeId != null
      ? await sql<{ id: number }>(
          `select id from workouts
           where person_id = $1 and workout_date = $2::date and id <> $3
           order by id asc
           limit 1`,
          [personId, workoutDate, excludeId],
        )
      : await sql<{ id: number }>(
          `select id from workouts
           where person_id = $1 and workout_date = $2::date
           order by id asc
           limit 1`,
          [personId, workoutDate],
        );
  return rows[0]?.id ?? null;
}

export async function nextExercisePosition(
  sql: <T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ) => Promise<T[]>,
  workoutId: number,
): Promise<number> {
  const rows = await sql<{ max_pos: number | string | null }>(
    "select max(position) as max_pos from exercises where workout_id = $1",
    [workoutId],
  );
  const max = rows[0]?.max_pos;
  if (max == null || max === "") return 0;
  return Number(max) + 1;
}

export async function countExercises(
  sql: <T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ) => Promise<T[]>,
  workoutId: number,
): Promise<number> {
  const rows = await sql<{ c: number }>(
    "select count(*)::int as c from exercises where workout_id = $1",
    [workoutId],
  );
  return rows[0]?.c ?? 0;
}

export async function mergeNotes(
  sql: <T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ) => Promise<T[]>,
  workoutId: number,
  incoming: string | null,
): Promise<void> {
  if (!incoming) return;
  const current = await sql<{ notes: string | null }>(
    "select notes from workouts where id = $1",
    [workoutId],
  );
  const existing = current[0]?.notes?.trim() ?? "";
  if (!existing) {
    await sql("update workouts set notes = $2 where id = $1", [
      workoutId,
      incoming,
    ]);
    return;
  }
  if (existing.includes(incoming)) return;
  const merged = `${existing}\n${incoming}`.slice(0, 500);
  await sql("update workouts set notes = $2 where id = $1", [
    workoutId,
    merged,
  ]);
}
