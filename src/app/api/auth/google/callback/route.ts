import { googleWebConfig } from "@/lib/auth-config";
import {
  finishLogin,
  loginFailedRedirect,
  originOrError,
} from "@/lib/auth-http";
import { exchangeGoogleCode, verifyGoogleIdToken } from "@/lib/oauth";
import { takeOauthState } from "@/lib/session-store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const config = googleWebConfig();
    if (!config.ok) {
      return loginFailedRedirect(
        `Brak konfiguracji logowania: ${config.missing.join(", ")}`,
      );
    }
    const origin = originOrError(request);
    if (!origin.ok) {
      return loginFailedRedirect("Brak konfiguracji logowania: AUTH_PUBLIC_ORIGIN");
    }

    const url = new URL(request.url);
    const error = url.searchParams.get("error");
    if (error) {
      return loginFailedRedirect("Logowanie Google zostało anulowane");
    }
    const code = url.searchParams.get("code") ?? "";
    const state = url.searchParams.get("state") ?? "";
    if (code === "" || state === "") {
      return loginFailedRedirect("Niepełna odpowiedź Google");
    }
    const stored = await takeOauthState(state, "google");
    if (!stored) {
      return loginFailedRedirect("Sesja logowania Google wygasła");
    }

    const idToken = await exchangeGoogleCode({
      code,
      redirectUri: `${origin.origin}/api/auth/google/callback`,
    });
    const identity = await verifyGoogleIdToken(idToken);
    return finishLogin({
      request,
      provider: "google",
      subject: identity.subject,
      email: identity.email,
      name: identity.name,
      redirect: true,
    });
  } catch (error) {
    console.error("google callback", error);
    return loginFailedRedirect("Logowanie Google nie powiodło się");
  }
}
