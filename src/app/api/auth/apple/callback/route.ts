import { appleWebConfig } from "@/lib/auth-config";
import {
  clearBrowserFlow,
  consumeBrowserFlow,
  finishLogin,
  loginFailedRedirect,
  originOrError,
} from "@/lib/auth-http";
import { catchRouteError } from "@/lib/api-error";
import {
  exchangeAppleCode,
  parseAppleUserName,
  verifyAppleIdToken,
} from "@/lib/oauth";

export const dynamic = "force-dynamic";

async function readAppleCallback(request: Request): Promise<{
  code: string;
  state: string;
  idToken: string;
  user: string | null;
  error: string | null;
}> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const form = await request.formData();
    return {
      code: String(form.get("code") ?? ""),
      state: String(form.get("state") ?? ""),
      idToken: String(form.get("id_token") ?? ""),
      user: form.get("user") ? String(form.get("user")) : null,
      error: form.get("error") ? String(form.get("error")) : null,
    };
  }
  const url = new URL(request.url);
  return {
    code: url.searchParams.get("code") ?? "",
    state: url.searchParams.get("state") ?? "",
    idToken: url.searchParams.get("id_token") ?? "",
    user: url.searchParams.get("user"),
    error: url.searchParams.get("error"),
  };
}

async function handle(request: Request): Promise<Response> {
  const config = appleWebConfig();
  if (!config.ok) {
    return loginFailedRedirect(
      `Brak konfiguracji logowania: ${config.missing.join(", ")}`,
    );
  }
  const origin = originOrError(request);
  if (!origin.ok) {
    return loginFailedRedirect("Brak konfiguracji logowania: AUTH_PUBLIC_ORIGIN");
  }

  const payload = await readAppleCallback(request);
  if (payload.error) {
    return loginFailedRedirect("Logowanie Apple zostało anulowane");
  }
  if (payload.state === "") {
    return loginFailedRedirect("Niepełna odpowiedź Apple");
  }
  const stored = await consumeBrowserFlow(request, "apple", payload.state);
  if (!stored) {
    return loginFailedRedirect("Sesja logowania Apple wygasła");
  }

  try {
    let idToken = payload.idToken;
    if (payload.code !== "") {
      idToken = await exchangeAppleCode({
        code: payload.code,
        redirectUri: `${origin.origin}/api/auth/apple/callback`,
      });
    }
    if (idToken === "") {
      return clearBrowserFlow(
        loginFailedRedirect("Apple nie zwrócił tokenu tożsamości"),
        request,
        "apple",
        payload.state,
      );
    }

    const identity = await verifyAppleIdToken(idToken, stored.nonce);
    const response = await finishLogin({
      request,
      provider: "apple",
      subject: identity.subject,
      email: identity.email,
      emailVerified: identity.emailVerified,
      name: parseAppleUserName(payload.user),
      redirect: true,
    });
    return clearBrowserFlow(response, request, "apple", payload.state);
  } catch (error) {
    console.error("apple callback", error);
    return clearBrowserFlow(
      loginFailedRedirect("Logowanie Apple nie powiodło się"),
      request,
      "apple",
      payload.state,
    );
  }
}

export async function POST(request: Request) {
  try {
    return await handle(request);
  } catch (error) {
    console.error("apple callback", error);
    return loginFailedRedirect("Logowanie Apple nie powiodło się");
  }
}

export async function GET(request: Request) {
  try {
    return await handle(request);
  } catch (error) {
    console.error("apple callback", error);
    return loginFailedRedirect("Logowanie Apple nie powiodło się");
  }
}
