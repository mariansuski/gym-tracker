import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError, jsonError } from "@/lib/api-error";
import { ensureCatalogEntries } from "@/lib/catalog";
import { isUniqueViolation, sql } from "@/lib/db";
import type { WorkoutCreateInput, WorkoutListItem } from "@/lib/types";
import {
  appendExercises,
  findDayWorkoutId,
  mergeNotes,
  normalizeNotes,
  resolvePersonId,
  upsertExercisesOntoDay,
  validateWorkoutPayload,
} from "@/lib/workout-validation";

export const dynamic = "force-dynamic";

async function appendToDay(
  workoutId: number,
  exercises: WorkoutCreateInput["exercises"],
  notes: string | null,
): Promise<Response> {
  const result = await upsertExercisesOntoDay(sql, workoutId, exercises);
  if (!result.ok) {
    return jsonError(result.error);
  }
  await mergeNotes(sql, workoutId, notes);

  return Response.json(
    { id: workoutId, merged: true },
    { status: 200, headers: noStoreHeaders },
  );
}

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  try {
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
             where p.owner_user_id = $1 and w.person_id = $2
             group by w.id, p.name
             order by w.workout_date desc, w.id desc
             limit 100`,
            [identity.id, Number(personId)],
          )
        : await sql<WorkoutListItem>(
            `select w.id, w.person_id, p.name as person_name, w.workout_date::text,
                    w.notes, count(e.id)::int as exercise_count
             from workouts w
             join people p on p.id = w.person_id
             left join exercises e on e.workout_id = w.id
             where p.owner_user_id = $1
             group by w.id, p.name
             order by w.workout_date desc, w.id desc
             limit 100`,
            [identity.id],
          );

    return Response.json(rows, { headers: noStoreHeaders });
  } catch (error) {
    return catchRouteError(error);
  }
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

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
    const catalogError = await ensureCatalogEntries(sql, identity.id, body.exercises);
    if (catalogError) {
      return jsonError(catalogError);
    }

    const person = await resolvePersonId(sql, identity.id, body);
    if (!person.ok) {
      return jsonError(person.error, person.status);
    }

    const notes = normalizeNotes(body.notes);
    const existingId = await findDayWorkoutId(
      sql,
      person.personId,
      body.workoutDate,
    );

    if (existingId != null) {
      return appendToDay(existingId, body.exercises, notes);
    }

    try {
      const workout = await sql<{ id: number }>(
        `insert into workouts (person_id, workout_date, notes)
         values ($1, $2::date, $3)
         returning id`,
        [person.personId, body.workoutDate, notes],
      );
      const row = workout[0];
      if (!row?.id) {
        return jsonError("Nie udało się utworzyć dnia treningowego", 500);
      }
      await appendExercises(sql, row.id, body.exercises, 0);
      return Response.json(
        { id: row.id, merged: false },
        { status: 201, headers: noStoreHeaders },
      );
    } catch (error) {
      // Concurrent same-day save: unique (person_id, workout_date) → merge instead.
      if (!isUniqueViolation(error)) throw error;
      const mergedId = await findDayWorkoutId(
        sql,
        person.personId,
        body.workoutDate,
      );
      if (mergedId == null) throw error;
      return appendToDay(mergedId, body.exercises, notes);
    }
  } catch (error) {
    return catchRouteError(error);
  }
}
