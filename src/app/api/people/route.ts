import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError, jsonError } from "@/lib/api-error";
import { isUniqueViolation, sql } from "@/lib/db";
import type { Person } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  try {
    const people = await sql<Person>(
      `select id, name, created_at::text
       from people
       where owner_user_id = $1
       order by name asc`,
      [viewer.id],
    );
    return Response.json(people, { headers: noStoreHeaders });
  } catch (error) {
    return catchRouteError(error);
  }
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  let body: { name?: string };
  try {
    body = await request.json();
  } catch {
    return jsonError("Nieprawidłowe dane");
  }

  const name = body.name?.trim() ?? "";
  if (name.length < 1 || name.length > 80) {
    return jsonError("Imię musi mieć od 1 do 80 znaków");
  }

  try {
    const existing = await sql<Person>(
      `select id, name, created_at::text
       from people
       where owner_user_id = $1 and lower(name) = lower($2)
       limit 1`,
      [viewer.id, name],
    );
    if (existing[0]) {
      return Response.json(existing[0], { headers: noStoreHeaders });
    }

    try {
      const created = await sql<Person>(
        `insert into people (name, owner_user_id)
         values ($1, $2)
         returning id, name, created_at::text`,
        [name, viewer.id],
      );
      return Response.json(created[0], { status: 201, headers: noStoreHeaders });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const again = await sql<Person>(
        `select id, name, created_at::text
         from people
         where owner_user_id = $1 and lower(name) = lower($2)
         limit 1`,
        [viewer.id, name],
      );
      if (again[0]) {
        return Response.json(again[0], { headers: noStoreHeaders });
      }
      throw error;
    }
  } catch (error) {
    return catchRouteError(error);
  }
}
