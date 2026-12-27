import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError, jsonError } from "@/lib/api-error";
import { ensureCatalogExercise, listCatalog } from "@/lib/catalog";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  try {
    const url = new URL(request.url);
    const exercises = await listCatalog(sql, viewer.id, {
      q: url.searchParams.get("q") ?? undefined,
      category: url.searchParams.get("category") ?? undefined,
    });
    return Response.json(exercises, { headers: noStoreHeaders });
  } catch (error) {
    return catchRouteError(error);
  }
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  let body: { name?: string; category?: string; shared?: boolean };
  try {
    body = await request.json();
  } catch {
    return jsonError("Nieprawidłowe dane");
  }

  const shared = body.shared === true;
  if (shared && !viewer.isAdmin) {
    return jsonError("Tylko administrator może dodać wspólne ćwiczenie", 403);
  }

  try {
    const result = await ensureCatalogExercise(
      sql,
      viewer.id,
      body.name ?? "",
      body.category,
      shared,
    );
    if (!result.ok) return jsonError(result.error);
    return Response.json(result.exercise, { status: 201, headers: noStoreHeaders });
  } catch (error) {
    return catchRouteError(error);
  }
}
