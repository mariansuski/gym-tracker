import { googleWebConfig } from "@/lib/auth-config";
import {
  missingConfigResponse,
  originOrError,
  startOauth,
} from "@/lib/auth-http";
import { catchRouteError } from "@/lib/api-error";
import { googleAuthorizeUrl } from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const config = googleWebConfig();
    if (!config.ok) return missingConfigResponse(config.missing);
    const origin = originOrError(request);
    if (!origin.ok) return origin.response;
    const redirectUri = `${origin.origin}/api/auth/google/callback`;
    return await startOauth({
      request,
      provider: "google",
      nonce: null,
      authorizeUrl: (state) =>
        googleAuthorizeUrl({
          clientId: config.clientId,
          redirectUri,
          state,
        }),
    });
  } catch (error) {
    return catchRouteError(error);
  }
}
