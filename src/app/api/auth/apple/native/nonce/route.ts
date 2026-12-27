import { appleNativeConfig } from "@/lib/auth-config";
import { missingConfigResponse, startNativeApple } from "@/lib/auth-http";
import { catchRouteError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const config = appleNativeConfig();
    if (!config.ok) return missingConfigResponse(config.missing);
    return await startNativeApple(request);
  } catch (error) {
    return catchRouteError(error);
  }
}
