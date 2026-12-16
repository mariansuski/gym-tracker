import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError, jsonError } from "@/lib/api-error";
import { sql } from "@/lib/db";
import type { Exercise, ExerciseSet, Workout } from "@/lib/types";
import { isValidDate } from "@/lib/workout-validation";

export const dynamic = "force-dynamic";

/** Load the single training day for a person + calendar date (or null). */
export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  try {
    const url = new URL(request.url);
    const personId = url.searchParams.get("personId");
    const date = url.searchParams.get("date");

    if (!personId || !/^\d+$/.test(personId)) {
      return jsonError("Wybierz osobę");
    }
    if (!date || !isValidDate(date)) {
      return jsonError("Podaj poprawną datę");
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
       where w.person_id = $1 and w.workout_date = $2::date
       order by w.id asc
       limit 1`,
      [Number(personId), date],
    );

    if (!workouts[0]) {
      return Response.json(null, { headers: noStoreHeaders });
    }

    const workoutId = workouts[0].id;
    const exercises = await sql<{
      id: number;
      name: string;
      category: string | null;
      position: number;
    }>(
      `select e.id, e.name, cat.name as category, e.position
       from exercises e
       left join exercise_catalog c on lower(c.name) = lower(e.name)
       left join exercise_categories cat on cat.id = c.category_id
       where e.workout_id = $1
       order by e.position asc, e.id asc`,
      [workoutId],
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
            [workoutId],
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
