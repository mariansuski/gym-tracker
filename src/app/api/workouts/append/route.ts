import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError, jsonError } from "@/lib/api-error";
import { ensureCatalogExercise } from "@/lib/catalog";
import { isUniqueViolation, sql } from "@/lib/db";
import type { AppendExerciseInput, AppendExerciseResult } from "@/lib/types";
import {
  findDayWorkoutId,
  resolvePersonId,
  upsertExerciseOntoDay,
  validateAppendExercisePayload,
} from "@/lib/workout-validation";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  let body: AppendExerciseInput;
  try {
    body = await request.json();
  } catch {
    return jsonError("Nieprawidłowe dane");
  }

  const validationError = validateAppendExercisePayload(body);
  if (validationError) {
    return jsonError(validationError);
  }

  try {
    const catalog = await ensureCatalogExercise(
      sql,
      identity.id,
      body.exerciseName,
      body.category,
    );
    if (!catalog.ok) {
      return jsonError(catalog.error);
    }

    const person = await resolvePersonId(sql, identity.id, body);
    if (!person.ok) {
      return jsonError(person.error, person.status);
    }

    const exercise = {
      name: catalog.exercise.name,
      sets: body.sets,
    };

    let workoutId = await findDayWorkoutId(
      sql,
      person.personId,
      body.workoutDate,
    );
    let createdDay = false;

    if (workoutId == null) {
      try {
        const created = await sql<{ id: number }>(
          `insert into workouts (person_id, workout_date, notes)
           values ($1, $2::date, null)
           returning id`,
          [person.personId, body.workoutDate],
        );
        if (!created[0]?.id) {
          return jsonError("Nie udało się utworzyć dnia treningowego", 500);
        }
        workoutId = created[0].id;
        createdDay = true;
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        const raced = await findDayWorkoutId(
          sql,
          person.personId,
          body.workoutDate,
        );
        if (raced == null) throw error;
        workoutId = raced;
      }
    }

    const result = await upsertExerciseOntoDay(sql, workoutId, exercise);
    if (!result.ok) {
      return jsonError(result.error);
    }

    const payload: AppendExerciseResult = {
      id: workoutId,
      merged: !createdDay,
      exerciseId: result.exerciseId,
      startingSetNumber: result.startingSetNumber,
      appendedSets: body.sets.length,
    };

    return Response.json(payload, {
      status: createdDay ? 201 : 200,
      headers: noStoreHeaders,
    });
  } catch (error) {
    return catchRouteError(error);
  }
}
