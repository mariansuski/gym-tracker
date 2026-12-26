import { noStoreHeaders } from "@/lib/auth";
import {
  bearerToken,
  clearSessionCookieHeader,
  deleteSession,
  readCookie,
  SESSION_COOKIE,
} from "@/lib/session-store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const token =
    bearerToken(request) ?? readCookie(request, SESSION_COOKIE) ?? "";
  if (token !== "") {
    await deleteSession(token).catch(() => undefined);
  }
  return Response.json(
    { ok: true },
    {
      headers: {
        ...noStoreHeaders,
        "set-cookie": clearSessionCookieHeader(request),
      },
    },
  );
}
