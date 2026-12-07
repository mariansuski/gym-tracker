import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError, jsonError } from "@/lib/api-error";
import { isUniqueViolation, sql } from "@/lib/db";
import type { Person } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  try {
    const people = await sql<Person>(
      "select id, name, created_at::text from people order by name asc",
    );
    return Response.json(people, { headers: noStoreHeaders });
  } catch (error) {
    return catchRouteError(error);
  }
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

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
      "select id, name, created_at::text from people where lower(name) = lower($1) limit 1",
      [name],
    );
    if (existing[0]) {
      return Response.json(existing[0], { headers: noStoreHeaders });
    }

    try {
      const created = await sql<Person>(
        "insert into people (name) values ($1) returning id, name, created_at::text",
        [name],
      );
      return Response.json(created[0], { status: 201, headers: noStoreHeaders });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const again = await sql<Person>(
        "select id, name, created_at::text from people where lower(name) = lower($1) limit 1",
        [name],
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
