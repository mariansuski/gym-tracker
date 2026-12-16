import { requireViewer, noStoreHeaders } from "@/lib/auth";
import { catchRouteError, jsonError } from "@/lib/api-error";
import { ensureCategory, listCategories } from "@/lib/catalog";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;

  try {
    const categories = await listCategories(sql);
    return Response.json(categories, { headers: noStoreHeaders });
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

  try {
    const result = await ensureCategory(sql, body.name ?? "");
    if (!result.ok) return jsonError(result.error);
    return Response.json(
      { id: result.id, name: result.name },
      { status: 201, headers: noStoreHeaders },
    );
  } catch (error) {
    return catchRouteError(error);
  }
}
