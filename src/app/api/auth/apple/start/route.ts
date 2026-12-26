import { appleWebConfig } from "@/lib/auth-config";
import {
  missingConfigResponse,
  originOrError,
  startOauth,
} from "@/lib/auth-http";
import { catchRouteError } from "@/lib/api-error";
import { appleAuthorizeUrl } from "@/lib/oauth";
import { newSecret } from "@/lib/session-store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const config = appleWebConfig();
    if (!config.ok) return missingConfigResponse(config.missing);
    const origin = originOrError(request);
    if (!origin.ok) return origin.response;
    const redirectUri = `${origin.origin}/api/auth/apple/callback`;
    const nonce = newSecret();
    return await startOauth({
      request,
      provider: "apple",
      nonce,
      authorizeUrl: (state) =>
        appleAuthorizeUrl({
          servicesId: config.servicesId,
          redirectUri,
          state,
          nonce,
        }),
    });
  } catch (error) {
    return catchRouteError(error);
  }
}
