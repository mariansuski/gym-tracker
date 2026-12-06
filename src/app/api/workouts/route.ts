import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { WorkoutCreateInput, WorkoutListItem } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_EXERCISES = 40;
const MAX_SETS = 20;

function isValidDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  const url = new URL(request.url);
  const personId = url.searchParams.get("personId");

  const rows =
    personId && /^\d+$/.test(personId)
      ? await sql<WorkoutListItem>(
          `select w.id, w.person_id, p.name as person_name, w.workout_date::text,
                  w.notes, count(e.id)::int as exercise_count
           from workouts w
           join people p on p.id = w.person_id
           left join exercises e on e.workout_id = w.id
           where w.person_id = $1
           group by w.id, p.name
           order by w.workout_date desc, w.id desc
           limit 100`,
          [Number(personId)],
        )
      : await sql<WorkoutListItem>(
          `select w.id, w.person_id, p.name as person_name, w.workout_date::text,
                  w.notes, count(e.id)::int as exercise_count
           from workouts w
           join people p on p.id = w.person_id
           left join exercises e on e.workout_id = w.id
           group by w.id, p.name
           order by w.workout_date desc, w.id desc
           limit 100`,
        );

  return Response.json(rows, { headers: noStoreHeaders });
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  let body: WorkoutCreateInput;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Nieprawidłowe dane" }, { status: 400 });
  }

  if (!body.workoutDate || !isValidDate(body.workoutDate)) {
    return Response.json({ error: "Podaj poprawną datę" }, { status: 400 });
  }

  if (!Array.isArray(body.exercises) || body.exercises.length === 0) {
    return Response.json(
      { error: "Dodaj co najmniej jedno ćwiczenie" },
      { status: 400 },
    );
  }
  if (body.exercises.length > MAX_EXERCISES) {
    return Response.json(
      { error: `Maksymalnie ${MAX_EXERCISES} ćwiczeń na trening` },
      { status: 400 },
    );
  }

  for (const exercise of body.exercises) {
    const name = exercise.name?.trim() ?? "";
    if (!name || name.length > 120) {
      return Response.json(
        { error: "Każde ćwiczenie potrzebuje nazwy (max 120 znaków)" },
        { status: 400 },
      );
    }
    if (!Array.isArray(exercise.sets) || exercise.sets.length === 0) {
      return Response.json(
        { error: `Ćwiczenie „${name}” musi mieć serie` },
        { status: 400 },
      );
    }
    if (exercise.sets.length > MAX_SETS) {
      return Response.json(
        { error: `Maksymalnie ${MAX_SETS} serii na ćwiczenie` },
        { status: 400 },
      );
    }
    for (const set of exercise.sets) {
      if (!Number.isInteger(set.reps) || set.reps < 1 || set.reps > 1000) {
        return Response.json(
          { error: "Powtórzenia muszą być liczbą od 1 do 1000" },
          { status: 400 },
        );
      }
      if (
        set.weightKg != null &&
        (typeof set.weightKg !== "number" ||
          Number.isNaN(set.weightKg) ||
          set.weightKg < 0 ||
          set.weightKg > 2000)
      ) {
        return Response.json(
          { error: "Ciężar musi być liczbą od 0 do 2000 kg" },
          { status: 400 },
        );
      }
    }
  }

  let personId = body.personId;
  const personName = body.personName?.trim() ?? "";

  if (personId != null) {
    const found = await sql<{ id: number }>(
      "select id from people where id = $1",
      [personId],
    );
    if (!found[0]) {
      return Response.json({ error: "Nie znaleziono osoby" }, { status: 400 });
    }
  } else if (personName) {
    if (personName.length > 80) {
      return Response.json({ error: "Imię jest za długie" }, { status: 400 });
    }
    const existing = await sql<{ id: number }>(
      "select id from people where lower(name) = lower($1) limit 1",
      [personName],
    );
    if (existing[0]) {
      personId = existing[0].id;
    } else {
      const created = await sql<{ id: number }>(
        "insert into people (name) values ($1) returning id",
        [personName],
      );
      personId = created[0].id;
    }
  } else {
    return Response.json(
      { error: "Wybierz lub dodaj osobę" },
      { status: 400 },
    );
  }

  const notes =
    typeof body.notes === "string" && body.notes.trim()
      ? body.notes.trim().slice(0, 500)
      : null;

  const workout = await sql<{ id: number }>(
    `insert into workouts (person_id, workout_date, notes)
     values ($1, $2::date, $3)
     returning id`,
    [personId, body.workoutDate, notes],
  );
  const workoutId = workout[0].id;

  for (let i = 0; i < body.exercises.length; i++) {
    const exercise = body.exercises[i];
    const inserted = await sql<{ id: number }>(
      `insert into exercises (workout_id, name, position)
       values ($1, $2, $3)
       returning id`,
      [workoutId, exercise.name.trim(), i],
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

  return Response.json({ id: workoutId }, { status: 201, headers: noStoreHeaders });
}
