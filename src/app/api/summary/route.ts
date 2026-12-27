import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError, jsonError } from "@/lib/api-error";
import { sql } from "@/lib/db";
import type { SummaryExercise, SummaryPoint } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  const url = new URL(request.url);
  const personId = url.searchParams.get("personId");
  if (!personId || !/^\d+$/.test(personId)) {
    return jsonError("Wybierz osobę");
  }

  try {
    const rows = await sql<{
      exercise_name: string;
      workout_date: string;
      set_number: number;
      reps: number;
      weight_kg: string | number | null;
    }>(
      `select e.name as exercise_name, w.workout_date::text, s.set_number, s.reps, s.weight_kg
       from exercise_sets s
       join exercises e on e.id = s.exercise_id
       join workouts w on w.id = e.workout_id
       join people p on p.id = w.person_id
       where w.person_id = $1 and p.owner_user_id = $2
       order by lower(e.name), w.workout_date asc, s.set_number asc`,
      [Number(personId), identity.id],
    );

    const byName = new Map<string, SummaryPoint[]>();
    for (const row of rows) {
      const key = row.exercise_name.trim();
      const points = byName.get(key) ?? [];
      points.push({
        workout_date: row.workout_date,
        set_number: row.set_number,
        reps: row.reps,
        weight_kg:
          row.weight_kg == null || row.weight_kg === ""
            ? null
            : Number(row.weight_kg),
      });
      byName.set(key, points);
    }

    const exercises: SummaryExercise[] = [...byName.entries()].map(
      ([name, points]) => ({ name, points }),
    );

    return Response.json({ exercises }, { headers: noStoreHeaders });
  } catch (error) {
    return catchRouteError(error);
  }
}
