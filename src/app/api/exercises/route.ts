import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError } from "@/lib/api-error";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Distinct exercise names already logged (optionally for one person). */
export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  try {
    const url = new URL(request.url);
    const personId = url.searchParams.get("personId");

    // GROUP BY avoids DISTINCT + ORDER BY lower(name) issues on Postgres/PGlite.
    const rows =
      personId && /^\d+$/.test(personId)
        ? await sql<{ name: string }>(
            `select e.name
             from exercises e
             join workouts w on w.id = e.workout_id
             where w.person_id = $1
             group by e.name
             order by lower(e.name) asc
             limit 300`,
            [Number(personId)],
          )
        : await sql<{ name: string }>(
            `select name
             from exercises
             group by name
             order by lower(name) asc
             limit 300`,
          );

    return Response.json(
      rows.map((r) => r.name),
      { headers: noStoreHeaders },
    );
  } catch (error) {
    return catchRouteError(error);
  }
}
