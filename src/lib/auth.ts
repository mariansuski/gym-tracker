import {
  bearerToken,
  getUserBySessionToken,
  readCookie,
  SESSION_COOKIE,
  type AppUser,
} from "@/lib/session-store";
import { jsonError } from "@/lib/api-error";

export const noStoreHeaders = {
  "cache-control": "private, no-store",
};

export type Viewer = {
  id: number;
  email: string;
  name: string;
  provider: string;
  isAdmin: boolean;
};

function toViewer(user: AppUser): Viewer {
  return {
    id: user.id,
    email: user.email ?? "",
    name: user.name ?? "",
    provider: user.provider,
    isAdmin: user.is_admin === true,
  };
}

export async function getViewer(request: Request): Promise<Viewer | null> {
  const token =
    bearerToken(request) ?? readCookie(request, SESSION_COOKIE) ?? "";
  if (token === "") return null;
  const user = await getUserBySessionToken(token);
  return user ? toViewer(user) : null;
}

export async function requireViewer(
  request: Request,
): Promise<Viewer | Response> {
  const viewer = await getViewer(request);
  if (!viewer) {
    return Response.json(
      { error: "unauthorized" },
      { status: 401, headers: noStoreHeaders },
    );
  }
  return viewer;
}

export async function requireAdmin(
  request: Request,
): Promise<Viewer | Response> {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  if (!viewer.isAdmin) {
    return jsonError("Tylko administrator może to zrobić", 403);
  }
  return viewer;
}
