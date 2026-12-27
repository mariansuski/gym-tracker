import {
  missingAuthMessage,
  publicOrigin,
} from "@/lib/auth-config";
import { jsonError } from "@/lib/api-error";
import {
  createSession,
  newSecret,
  saveOauthState,
  sessionCookieHeader,
  upsertUser,
} from "@/lib/session-store";

export function missingConfigResponse(missing: string[]): Response {
  return jsonError(missingAuthMessage(missing), 503);
}

export function originOrError(request: Request):
  | { ok: true; origin: string }
  | { ok: false; response: Response } {
  const origin = publicOrigin(request);
  if (!origin.ok) {
    return { ok: false, response: missingConfigResponse(origin.missing) };
  }
  return origin;
}

export async function startOauth(input: {
  request: Request;
  provider: "google" | "apple" | "dev";
  nonce: string | null;
  authorizeUrl: (state: string) => string;
}): Promise<Response> {
  const state = newSecret();
  await saveOauthState({
    state,
    provider: input.provider,
    nonce: input.nonce,
  });
  return Response.redirect(input.authorizeUrl(state), 302);
}

export async function finishLogin(input: {
  request: Request;
  provider: "google" | "apple" | "dev";
  subject: string;
  email: string | null;
  name: string | null;
  redirect?: boolean;
}): Promise<Response> {
  const user = await upsertUser({
    provider: input.provider,
    subject: input.subject,
    email: input.email,
    name: input.name,
  });
  const token = await createSession(user.id);
  const headers = new Headers({
    "cache-control": "private, no-store",
    "set-cookie": sessionCookieHeader(token, input.request),
  });
  if (input.redirect) {
    headers.set("location", "/");
    return new Response(null, { status: 303, headers });
  }
  return Response.json(
    {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        provider: user.provider,
        isAdmin: user.is_admin,
      },
    },
    { headers },
  );
}

export function loginFailedRedirect(message: string): Response {
  return new Response(null, {
    status: 303,
    headers: {
      location: `/?login_error=${encodeURIComponent(message)}`,
      "cache-control": "private, no-store",
    },
  });
}
