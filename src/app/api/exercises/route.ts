import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError, jsonError } from "@/lib/api-error";
import { ensureCatalogExercise, listCatalog } from "@/lib/catalog";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Global exercise catalog. personId is ignored: every trainee sees every exercise. */
export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  try {
    const url = new URL(request.url);
    const exercises = await listCatalog(sql, {
      q: url.searchParams.get("q") ?? undefined,
      category: url.searchParams.get("category") ?? undefined,
    });
    return Response.json(exercises, { headers: noStoreHeaders });
  } catch (error) {
    return catchRouteError(error);
  }
}

export async function POST(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  let body: { name?: string; category?: string };
  try {
    body = await request.json();
  } catch {
    return jsonError("Nieprawidłowe dane");
  }

  try {
    const result = await ensureCatalogExercise(sql, body.name ?? "", body.category);
    if (!result.ok) return jsonError(result.error);
    return Response.json(result.exercise, { status: 201, headers: noStoreHeaders });
  } catch (error) {
    return catchRouteError(error);
  }
}
