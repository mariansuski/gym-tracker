export type NativeAuthBridge = {
  isNative: () => boolean;
  signInGoogle: () => Promise<{ idToken: string }>;
  signInApple: () => Promise<{
    idToken: string;
    nonce?: string;
    name?: string;
  }>;
};

function capacitorAvailable(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (
    window as Window & {
      Capacitor?: { isNativePlatform?: () => boolean };
    }
  ).Capacitor;
  return cap?.isNativePlatform?.() === true;
}

export function isNativeApp(): boolean {
  return capacitorAvailable();
}

export async function nativeGoogleSignIn(webClientId: string): Promise<string> {
  const { GoogleSignIn } = await import("@capawesome/capacitor-google-sign-in");
  await GoogleSignIn.initialize({ clientId: webClientId });
  const result = await GoogleSignIn.signIn();
  if (!result.idToken) {
    throw new Error("Google nie zwrócił tokenu");
  }
  return result.idToken;
}

export async function nativeAppleSignIn(): Promise<{
  idToken: string;
  nonce: string;
  name?: string;
}> {
  const { AppleSignIn, SignInScope } = await import(
    "@capawesome/capacitor-apple-sign-in"
  );
  const response = await fetch("/api/auth/apple/native/nonce", {
    method: "POST",
    credentials: "include",
    cache: "no-store",
  });
  const challenge: unknown = await response.json().catch(() => null);
  if (
    !response.ok ||
    typeof challenge !== "object" ||
    challenge === null ||
    !("nonce" in challenge) ||
    typeof challenge.nonce !== "string" ||
    challenge.nonce === ""
  ) {
    throw new Error("Nie udało się rozpocząć logowania Apple");
  }
  const nonce = challenge.nonce;
  const hashed = await sha256Hex(nonce);
  const result = await AppleSignIn.signIn({
    scopes: [SignInScope.Email, SignInScope.FullName],
    nonce: hashed,
  });
  if (!result.idToken) {
    throw new Error("Apple nie zwrócił tokenu");
  }
  const given = result.givenName?.trim() ?? "";
  const family = result.familyName?.trim() ?? "";
  const name = [given, family].filter((part) => part !== "").join(" ");
  return {
    idToken: result.idToken,
    nonce,
    name: name === "" ? undefined : name,
  };
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
