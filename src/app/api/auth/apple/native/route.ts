import { appleNativeConfig } from "@/lib/auth-config";
import {
  browserFlowMatches,
  clearBrowserFlow,
  consumeBrowserFlow,
  finishLogin,
  missingConfigResponse,
} from "@/lib/auth-http";
import { jsonError } from "@/lib/api-error";
import { verifyAppleIdToken } from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const config = appleNativeConfig();
    if (!config.ok) return missingConfigResponse(config.missing);

    let body: { idToken?: unknown; nonce?: unknown; name?: unknown } | null;
    try {
      body = await request.json();
    } catch {
      return jsonError("Nieprawidłowe dane");
    }
    if (!body || typeof body !== "object") {
      return jsonError("Nieprawidłowe dane");
    }
    const idToken = typeof body.idToken === "string" ? body.idToken.trim() : "";
    if (idToken === "") return jsonError("Brak tokenu Apple");
    const nonce = typeof body.nonce === "string" ? body.nonce : "";
    if (!browserFlowMatches(request, "apple-native", nonce)) {
      return jsonError("Sesja logowania Apple wygasła", 401);
    }

    const identity = await verifyAppleIdToken(idToken, nonce);
    const stored = await consumeBrowserFlow(request, "apple-native", nonce);
    if (!stored || stored.nonce !== nonce) {
      return jsonError("Sesja logowania Apple wygasła", 401);
    }
    const name =
      (typeof body.name === "string" ? body.name.trim() : "") || identity.name;
    const response = await finishLogin({
      request,
      provider: "apple",
      subject: identity.subject,
      email: identity.email,
      emailVerified: identity.emailVerified,
      name,
    });
    return clearBrowserFlow(response, request, "apple-native", nonce);
  } catch (error) {
    console.error("apple native", error);
    return jsonError("Logowanie Apple nie powiodło się", 401);
  }
}
