import {
  appleNativeConfig,
  appleWebConfig,
  googleIosClientId,
  googleWebConfig,
  publicOrigin,
} from "@/lib/auth-config";
import { noStoreHeaders } from "@/lib/auth";
import { allowDevLogin } from "@/lib/ownership";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const origin = publicOrigin(request);
  const google = googleWebConfig();
  const apple = appleWebConfig();
  const appleNative = appleNativeConfig();
  const iosClientId = googleIosClientId();

  return Response.json(
    {
      origin: origin.ok ? origin.origin : null,
      originMissing: origin.ok ? [] : origin.missing,
      devLogin: allowDevLogin(),
      google: {
        webReady: google.ok && origin.ok,
        nativeReady: google.ok && iosClientId !== "",
        webClientId: google.ok ? google.clientId : null,
        iosClientId: iosClientId === "" ? null : iosClientId,
        missing: [
          ...(google.ok ? [] : google.missing),
          ...(origin.ok ? [] : origin.missing),
        ],
        nativeMissing: [
          ...(google.ok ? [] : google.missing),
          ...(iosClientId === "" ? ["GOOGLE_IOS_CLIENT_ID"] : []),
        ],
      },
      apple: {
        webReady: apple.ok && origin.ok,
        nativeReady: appleNative.ok,
        servicesId: apple.ok ? apple.servicesId : null,
        bundleId: appleNative.ok ? appleNative.bundleId : null,
        missing: [
          ...(apple.ok ? [] : apple.missing),
          ...(origin.ok ? [] : origin.missing),
        ],
        nativeMissing: appleNative.ok ? [] : appleNative.missing,
      },
    },
    { headers: noStoreHeaders },
  );
}
