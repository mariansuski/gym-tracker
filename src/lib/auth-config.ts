export type AuthProvider = "google" | "apple";

function env(name: string): string {
  return process.env[name]?.trim() ?? "";
}

export function isPublishedApp(): boolean {
  return env("CURSOR_APP_ID") !== "";
}

export function googleWebConfig():
  | { ok: true; clientId: string; clientSecret: string }
  | { ok: false; missing: string[] } {
  const clientId = env("GOOGLE_CLIENT_ID");
  const clientSecret = env("GOOGLE_CLIENT_SECRET");
  const missing = [
    clientId === "" ? "GOOGLE_CLIENT_ID" : null,
    clientSecret === "" ? "GOOGLE_CLIENT_SECRET" : null,
  ].filter((name): name is string => name !== null);
  if (missing.length > 0) return { ok: false, missing };
  return { ok: true, clientId, clientSecret };
}

export function googleIosClientId(): string {
  return env("GOOGLE_IOS_CLIENT_ID");
}

export function googleAudiences(): string[] {
  const web = env("GOOGLE_CLIENT_ID");
  const ios = env("GOOGLE_IOS_CLIENT_ID");
  return [web, ios].filter((value) => value !== "");
}

export function appleWebConfig():
  | {
      ok: true;
      servicesId: string;
      teamId: string;
      keyId: string;
      privateKey: string;
    }
  | { ok: false; missing: string[] } {
  const servicesId = env("APPLE_SERVICES_ID");
  const teamId = env("APPLE_TEAM_ID");
  const keyId = env("APPLE_KEY_ID");
  const privateKey = env("APPLE_PRIVATE_KEY");
  const missing = [
    servicesId === "" ? "APPLE_SERVICES_ID" : null,
    teamId === "" ? "APPLE_TEAM_ID" : null,
    keyId === "" ? "APPLE_KEY_ID" : null,
    privateKey === "" ? "APPLE_PRIVATE_KEY" : null,
  ].filter((name): name is string => name !== null);
  if (missing.length > 0) return { ok: false, missing };
  return { ok: true, servicesId, teamId, keyId, privateKey };
}

export function appleNativeConfig():
  | { ok: true; bundleId: string }
  | { ok: false; missing: string[] } {
  const bundleId = env("APPLE_BUNDLE_ID");
  if (bundleId === "") return { ok: false, missing: ["APPLE_BUNDLE_ID"] };
  return { ok: true, bundleId };
}

export function appleAudiences(): string[] {
  const servicesId = env("APPLE_SERVICES_ID");
  const bundleId = env("APPLE_BUNDLE_ID");
  return [servicesId, bundleId].filter((value) => value !== "");
}

export function applePrivateKeyPem(): string {
  return env("APPLE_PRIVATE_KEY").replace(/\\n/g, "\n");
}

export function publicOrigin(request: Request):
  | { ok: true; origin: string }
  | { ok: false; missing: string[] } {
  const configured = env("AUTH_PUBLIC_ORIGIN").replace(/\/$/, "");
  if (configured !== "") return { ok: true, origin: configured };
  if (isPublishedApp()) {
    return { ok: false, missing: ["AUTH_PUBLIC_ORIGIN"] };
  }
  return { ok: true, origin: new URL(request.url).origin };
}

export function missingAuthMessage(missing: string[]): string {
  return `Brak konfiguracji logowania: ${missing.join(", ")}`;
}
