import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError, jsonError } from "@/lib/api-error";
import { ensureCategory, listCategories } from "@/lib/catalog";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  try {
    const categories = await listCategories(sql, viewer.id);
    return Response.json(categories, { headers: noStoreHeaders });
  } catch (error) {
    return catchRouteError(error);
  }
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;

  let body: { name?: string; shared?: boolean };
  try {
    body = await request.json();
  } catch {
    return jsonError("Nieprawidłowe dane");
  }

  const shared = body.shared === true;
  if (shared && !viewer.isAdmin) {
    return jsonError("Tylko administrator może dodać wspólną kategorię", 403);
  }

  try {
    const result = await ensureCategory(
      sql,
      body.name ?? "",
      shared ? null : viewer.id,
    );
    if (!result.ok) return jsonError(result.error);
    return Response.json(
      { id: result.id, name: result.name, shared },
      { status: 201, headers: noStoreHeaders },
    );
  } catch (error) {
    return catchRouteError(error);
  }
}
