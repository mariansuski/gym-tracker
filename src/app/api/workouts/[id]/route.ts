import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError, jsonError } from "@/lib/api-error";
import { ensureCatalogEntries } from "@/lib/catalog";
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
    return jsonError("Nie znaleziono", 404);
  }

  try {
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
       where w.id = $1 and p.owner_user_id = $2`,
      [Number(id), identity.id],
    );
    if (!workouts[0]) {
      return jsonError("Nie znaleziono", 404);
    }

    const exercises = await sql<{
      id: number;
      name: string;
      category: string | null;
      position: number;
    }>(
      `select e.id, e.name,
              (
                select cat.name
                from exercise_catalog c
                join exercise_categories cat on cat.id = c.category_id
                where (c.id = e.catalog_id
                         or (e.catalog_id is null and lower(c.name) = lower(e.name)))
                  and (c.owner_user_id is null or c.owner_user_id = $2)
                order by c.owner_user_id nulls first
                limit 1
              ) as category,
              e.position
       from exercises e
       where e.workout_id = $1
       order by e.position asc, e.id asc`,
      [Number(id), identity.id],
    );

    const sets =
      exercises.length === 0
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
  } catch (error) {
    return catchRouteError(error);
  }
}

export async function PUT(request: Request, { params }: Params) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return jsonError("Nie znaleziono", 404);
  }
  const workoutId = Number(id);

  let body: WorkoutCreateInput;
  try {
    body = await request.json();
  } catch {
    return jsonError("Nieprawidłowe dane");
  }

  const validationError = validateWorkoutPayload(body);
  if (validationError) {
    return jsonError(validationError);
  }

  try {
    const existing = await sql<{ id: number }>(
      `select w.id
       from workouts w
       join people p on p.id = w.person_id
       where w.id = $1 and p.owner_user_id = $2`,
      [workoutId, identity.id],
    );
    if (!existing[0]) {
      return jsonError("Nie znaleziono", 404);
    }

    const catalogError = await ensureCatalogEntries(sql, identity.id, body.exercises);
    if (catalogError) {
      return jsonError(catalogError);
    }

    const person = await resolvePersonId(sql, identity.id, body);
    if (!person.ok) {
      return jsonError(person.error, person.status);
    }

    const notes = normalizeNotes(body.notes);
    const collisionId = await findDayWorkoutId(
      sql,
      person.personId,
      body.workoutDate,
      workoutId,
    );

    if (collisionId != null) {
      const targetCount = await countExercises(sql, collisionId);
      if (targetCount + body.exercises.length > MAX_EXERCISES) {
        return jsonError(
          `Docelowy dzień treningowy ma już ${targetCount} ćwiczeń. Łącznie max ${MAX_EXERCISES}.`,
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
  } catch (error) {
    return catchRouteError(error);
  }
}

export async function DELETE(request: Request, { params }: Params) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return jsonError("Nie znaleziono", 404);
  }

  try {
    const deleted = await sql<{ id: number }>(
      `delete from workouts w
       using people p
       where w.id = $1 and w.person_id = p.id and p.owner_user_id = $2
       returning w.id`,
      [Number(id), identity.id],
    );
    if (!deleted[0]) {
      return jsonError("Nie znaleziono", 404);
    }
    return new Response(null, { status: 204, headers: noStoreHeaders });
  } catch (error) {
    return catchRouteError(error);
  }
}
