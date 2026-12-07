import { publicDbErrorMessage } from "@/lib/db";

export function jsonError(error: string, status = 400): Response {
  return Response.json(
    { error },
    { status, headers: { "cache-control": "private, no-store" } },
  );
}

export function catchRouteError(error: unknown): Response {
  console.error("api error", error);
  return jsonError(publicDbErrorMessage(error), 500);
}
