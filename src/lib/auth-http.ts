import {
  missingAuthMessage,
  publicOrigin,
} from "@/lib/auth-config";
import { jsonError } from "@/lib/api-error";
import { createHash, timingSafeEqual } from "node:crypto";
import {
  cookieSecure,
  createSession,
  newSecret,
  readCookie,
  saveOauthState,
  sessionCookieHeader,
  takeOauthState,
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

type BrowserFlow = "google" | "apple" | "apple-native";

function flowCookie(
  request: Request,
  provider: BrowserFlow,
  state: string,
  clear = false,
): string {
  const id = createHash("sha256").update(state).digest("base64url").slice(0, 22);
  const name = `sila_oauth_${provider}_${id}`;
  // Apple returns web sign-ins with a cross-site form POST.
  const crossSite = provider === "apple";
  const secure = crossSite || cookieSecure(request);
  const sameSite = crossSite ? "None" : "Lax";
  return `${name}=${clear ? "" : encodeURIComponent(state)}; Path=/api/auth; HttpOnly; SameSite=${sameSite}; Max-Age=${clear ? 0 : 600}${secure ? "; Secure" : ""}`;
}

export function browserFlowMatches(
  request: Request,
  provider: BrowserFlow,
  state: string,
): boolean {
  if (!state) return false;
  const name = flowCookie(request, provider, state).split("=")[0];
  const cookie = readCookie(request, name);
  if (!cookie) return false;
  const a = Buffer.from(cookie);
  const b = Buffer.from(state);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function consumeBrowserFlow(
  request: Request,
  provider: BrowserFlow,
  state: string,
): Promise<{ nonce: string | null } | null> {
  if (!browserFlowMatches(request, provider, state)) return null;
  return takeOauthState(state, provider);
}

export async function startOauth(input: {
  request: Request;
  provider: "google" | "apple";
  nonce: string | null;
  authorizeUrl: (state: string) => string;
}): Promise<Response> {
  const state = newSecret();
  await saveOauthState({
    state,
    provider: input.provider,
    nonce: input.nonce,
  });
  return new Response(null, {
    status: 302,
    headers: {
      location: input.authorizeUrl(state),
      "set-cookie": flowCookie(input.request, input.provider, state),
      "cache-control": "private, no-store",
    },
  });
}

export async function startNativeApple(request: Request): Promise<Response> {
  const nonce = newSecret();
  await saveOauthState({ state: nonce, provider: "apple-native", nonce });
  return Response.json(
    { nonce },
    {
      headers: {
        "set-cookie": flowCookie(request, "apple-native", nonce),
        "cache-control": "private, no-store",
      },
    },
  );
}

export function clearBrowserFlow(
  response: Response,
  request: Request,
  provider: BrowserFlow,
  state: string,
): Response {
  if (browserFlowMatches(request, provider, state)) {
    response.headers.append(
      "set-cookie",
      flowCookie(request, provider, state, true),
    );
  }
  return response;
}

export async function finishLogin(input: {
  request: Request;
  provider: "google" | "apple" | "dev";
  subject: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  redirect?: boolean;
}): Promise<Response> {
  const user = await upsertUser({
    provider: input.provider,
    subject: input.subject,
    email: input.email,
    emailVerified: input.emailVerified,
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
