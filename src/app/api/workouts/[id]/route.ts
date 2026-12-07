import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { Exercise, ExerciseSet, Workout, WorkoutCreateInput } from "@/lib/types";
import {
  MAX_EXERCISES,
  appendExercises,
  countExercises,
  findDayWorkoutId,
  mergeNotes,
  nextExercisePosition,
  normalizeNotes,
  replaceExercises,
  resolvePersonId,
  validateWorkoutPayload,
} from "@/lib/workout-validation";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return Response.json({ error: "Nie znaleziono" }, { status: 404 });
  }

  const workouts = await sql<{
    id: number;
    person_id: number;
    person_name: string;
    workout_date: string;
    notes: string | null;
    created_at: string;
  }>(
    `select w.id, w.person_id, p.name as person_name, w.workout_date::text,
            w.notes, w.created_at::text
     from workouts w
     join people p on p.id = w.person_id
     where w.id = $1`,
    [Number(id)],
  );
  if (!workouts[0]) {
    return Response.json({ error: "Nie znaleziono" }, { status: 404 });
  }

  const exercises = await sql<{
    id: number;
    name: string;
    position: number;
  }>(
    `select id, name, position from exercises
     where workout_id = $1 order by position asc, id asc`,
    [Number(id)],
  );

  const exerciseIds = exercises.map((e) => e.id);
  const sets =
    exerciseIds.length === 0
      ? []
      : await sql<ExerciseSet & { exercise_id: number }>(
          `select s.id, s.exercise_id, s.set_number, s.reps, s.weight_kg
           from exercise_sets s
           join exercises e on e.id = s.exercise_id
           where e.workout_id = $1
           order by s.exercise_id asc, s.set_number asc`,
          [Number(id)],
        );

  const setsByExercise = new Map<number, ExerciseSet[]>();
  for (const set of sets) {
    const list = setsByExercise.get(set.exercise_id) ?? [];
    list.push({
      id: set.id,
      set_number: set.set_number,
      reps: set.reps,
      weight_kg: set.weight_kg,
    });
    setsByExercise.set(set.exercise_id, list);
  }

  const result: Workout = {
    ...workouts[0],
    exercises: exercises.map(
      (exercise): Exercise => ({
        ...exercise,
        sets: setsByExercise.get(exercise.id) ?? [],
      }),
    ),
  };

  return Response.json(result, { headers: noStoreHeaders });
}

export async function PUT(request: Request, { params }: Params) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return Response.json({ error: "Nie znaleziono" }, { status: 404 });
  }
  const workoutId = Number(id);

  const existing = await sql<{ id: number }>(
    "select id from workouts where id = $1",
    [workoutId],
  );
  if (!existing[0]) {
    return Response.json({ error: "Nie znaleziono" }, { status: 404 });
  }

  let body: WorkoutCreateInput;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Nieprawidłowe dane" }, { status: 400 });
  }

  const validationError = validateWorkoutPayload(body);
  if (validationError) {
    return Response.json({ error: validationError }, { status: 400 });
  }

  const person = await resolvePersonId(sql, body);
  if (!person.ok) {
    return Response.json({ error: person.error }, { status: person.status });
  }

  const notes = normalizeNotes(body.notes);
  const collisionId = await findDayWorkoutId(
    sql,
    person.personId,
    body.workoutDate,
    workoutId,
  );

  // Editing into another person's same-day workout: move content there and drop this row.
  if (collisionId != null) {
    const targetCount = await countExercises(sql, collisionId);
    if (targetCount + body.exercises.length > MAX_EXERCISES) {
      return Response.json(
        {
          error: `Docelowy dzień treningowy ma już ${targetCount} ćwiczeń. Łącznie max ${MAX_EXERCISES}.`,
        },
        { status: 400 },
      );
    }

    const startPosition = await nextExercisePosition(sql, collisionId);
    await appendExercises(sql, collisionId, body.exercises, startPosition);
    await mergeNotes(sql, collisionId, notes);
    await sql("delete from workouts where id = $1", [workoutId]);

    return Response.json(
      { id: collisionId, merged: true },
      { headers: noStoreHeaders },
    );
  }

  await sql(
    `update workouts
     set person_id = $2, workout_date = $3::date, notes = $4
     where id = $1`,
    [workoutId, person.personId, body.workoutDate, notes],
  );
  await replaceExercises(sql, workoutId, body.exercises);

  return Response.json(
    { id: workoutId, merged: false },
    { headers: noStoreHeaders },
  );
}

export async function DELETE(request: Request, { params }: Params) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return Response.json({ error: "Nie znaleziono" }, { status: 404 });
  }

  const deleted = await sql<{ id: number }>(
    "delete from workouts where id = $1 returning id",
    [Number(id)],
  );
  if (!deleted[0]) {
    return Response.json({ error: "Nie znaleziono" }, { status: 404 });
  }
  return new Response(null, { status: 204, headers: noStoreHeaders });
}
