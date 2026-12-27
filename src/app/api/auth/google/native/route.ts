import {
  googleAudiences,
  googleIosClientId,
  googleWebConfig,
} from "@/lib/auth-config";
import { finishLogin, missingConfigResponse } from "@/lib/auth-http";
import { jsonError } from "@/lib/api-error";
import { verifyGoogleIdToken } from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const web = googleWebConfig();
    const missing = [
      ...(web.ok ? [] : web.missing),
      ...(googleIosClientId() === "" ? ["GOOGLE_IOS_CLIENT_ID"] : []),
    ];
    if (googleAudiences().length === 0 || missing.length > 0) {
      return missingConfigResponse(
        missing.length > 0 ? missing : ["GOOGLE_CLIENT_ID"],
      );
    }

    let body: { idToken?: string };
    try {
      body = await request.json();
    } catch {
      return jsonError("Nieprawidłowe dane");
    }
    const idToken = body.idToken?.trim() ?? "";
    if (idToken === "") return jsonError("Brak tokenu Google");

    const identity = await verifyGoogleIdToken(idToken);
    return finishLogin({
      request,
      provider: "google",
      subject: identity.subject,
      email: identity.email,
      emailVerified: identity.emailVerified,
      name: identity.name,
    });
  } catch (error) {
    console.error("google native", error);
    return jsonError("Logowanie Google nie powiodło się", 401);
  }
}
