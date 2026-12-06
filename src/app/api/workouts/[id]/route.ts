import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { Exercise, ExerciseSet, Workout } from "@/lib/types";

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
