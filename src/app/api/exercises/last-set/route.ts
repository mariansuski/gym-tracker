import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError, jsonError } from "@/lib/api-error";
import { lastSetForPerson } from "@/lib/catalog";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Last logged set of one exercise for one person, across all their training days. */
export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  try {
    const url = new URL(request.url);
    const personId = url.searchParams.get("personId");
    const name = url.searchParams.get("name") ?? "";
    if (!personId || !/^\d+$/.test(personId)) {
      return jsonError("Wybierz osobę");
    }
    if (!name.trim()) {
      return jsonError("Podaj nazwę ćwiczenia");
    }

    const last = await lastSetForPerson(sql, identity.id, Number(personId), name);
    return Response.json(last, { headers: noStoreHeaders });
  } catch (error) {
    return catchRouteError(error);
  }
}
