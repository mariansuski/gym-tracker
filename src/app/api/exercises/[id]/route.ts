import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError, jsonError } from "@/lib/api-error";
import { updateCatalogExercise } from "@/lib/catalog";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  const { id } = await params;
  if (!/^\d+$/.test(id)) {
    return jsonError("Nie znaleziono", 404);
  }

  let body: { name?: string; category?: string };
  try {
    body = await request.json();
  } catch {
    return jsonError("Nieprawidłowe dane");
  }

  try {
    const result = await updateCatalogExercise(
      sql,
      viewer.id,
      viewer.isAdmin,
      Number(id),
      body.name ?? "",
      body.category ?? "",
    );
    if (!result.ok) return jsonError(result.error, result.status);
    return Response.json(result.exercise, { headers: noStoreHeaders });
  } catch (error) {
    return catchRouteError(error);
  }
}
