import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { WorkoutCreateInput, WorkoutListItem } from "@/lib/types";
import {
  MAX_EXERCISES,
  appendExercises,
  countExercises,
  findDayWorkoutId,
  mergeNotes,
  nextExercisePosition,
  normalizeNotes,
  resolvePersonId,
  validateWorkoutPayload,
} from "@/lib/workout-validation";

export const dynamic = "force-dynamic";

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

  const validationError = validateWorkoutPayload(body);
  if (validationError) {
    return Response.json({ error: validationError }, { status: 400 });
  }

  const person = await resolvePersonId(sql, body);
  if (!person.ok) {
    return Response.json({ error: person.error }, { status: person.status });
  }

  const notes = normalizeNotes(body.notes);
  const existingId = await findDayWorkoutId(
    sql,
    person.personId,
    body.workoutDate,
  );

  if (existingId != null) {
    const currentCount = await countExercises(sql, existingId);
    if (currentCount + body.exercises.length > MAX_EXERCISES) {
      return Response.json(
        {
          error: `Ten dzień treningowy ma już ${currentCount} ćwiczeń. Łącznie max ${MAX_EXERCISES}.`,
        },
        { status: 400 },
      );
    }

    const startPosition = await nextExercisePosition(sql, existingId);
    await appendExercises(sql, existingId, body.exercises, startPosition);
    await mergeNotes(sql, existingId, notes);

    return Response.json(
      { id: existingId, merged: true },
      { status: 200, headers: noStoreHeaders },
    );
  }

  const workout = await sql<{ id: number }>(
    `insert into workouts (person_id, workout_date, notes)
     values ($1, $2::date, $3)
     returning id`,
    [person.personId, body.workoutDate, notes],
  );
  const workoutId = workout[0].id;
  await appendExercises(sql, workoutId, body.exercises, 0);

  return Response.json(
    { id: workoutId, merged: false },
    { status: 201, headers: noStoreHeaders },
  );
}
