import { appleNativeConfig } from "@/lib/auth-config";
import { finishLogin, missingConfigResponse } from "@/lib/auth-http";
import { catchRouteError, jsonError } from "@/lib/api-error";
import { verifyAppleIdToken } from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const config = appleNativeConfig();
    if (!config.ok) return missingConfigResponse(config.missing);

    let body: { idToken?: string; nonce?: string; name?: string };
    try {
      body = await request.json();
    } catch {
      return jsonError("Nieprawidłowe dane");
    }
    const idToken = body.idToken?.trim() ?? "";
    if (idToken === "") return jsonError("Brak tokenu Apple");

    const identity = await verifyAppleIdToken(idToken, body.nonce ?? null);
    const name = body.name?.trim() || identity.name;
    return finishLogin({
      request,
      provider: "apple",
      subject: identity.subject,
      email: identity.email,
      name,
    });
  } catch (error) {
    console.error("apple native", error);
    return jsonError("Logowanie Apple nie powiodło się", 401);
  }
}
