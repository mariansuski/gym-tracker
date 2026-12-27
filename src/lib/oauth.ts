import { createHash } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, SignJWT, importPKCS8 } from "jose";
import {
  appleAudiences,
  applePrivateKeyPem,
  appleWebConfig,
  googleAudiences,
  googleWebConfig,
} from "@/lib/auth-config";

const googleJwks = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const appleJwks = createRemoteJWKSet(
  new URL("https://appleid.apple.com/auth/keys"),
);

export type VerifiedIdentity = {
  subject: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
};

function isVerifiedEmail(value: unknown): boolean {
  return value === true || value === "true";
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

export async function verifyGoogleIdToken(
  idToken: string,
): Promise<VerifiedIdentity> {
  const audiences = googleAudiences();
  if (audiences.length === 0) {
    throw new Error("Brak GOOGLE_CLIENT_ID");
  }
  const { payload } = await jwtVerify(idToken, googleJwks, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: audiences,
    requiredClaims: ["exp", "sub"],
  });
  const subject = asString(payload.sub);
  if (!subject) throw new Error("Token Google nie zawiera identyfikatora");
  return {
    subject,
    email: asString(payload.email),
    emailVerified: isVerifiedEmail(payload.email_verified),
    name: asString(payload.name),
  };
}

export async function verifyAppleIdToken(
  idToken: string,
  nonce: string | null,
): Promise<VerifiedIdentity> {
  const audiences = appleAudiences();
  if (audiences.length === 0) {
    throw new Error("Brak APPLE_SERVICES_ID lub APPLE_BUNDLE_ID");
  }
  const { payload } = await jwtVerify(idToken, appleJwks, {
    issuer: "https://appleid.apple.com",
    audience: audiences,
    requiredClaims: ["exp", "sub"],
  });
  const subject = asString(payload.sub);
  if (!subject) throw new Error("Token Apple nie zawiera identyfikatora");
  if (!nonce) throw new Error("Brak nonce Apple");
  const hashed = createHash("sha256").update(nonce).digest("hex");
  if (payload.nonce !== hashed) {
    throw new Error("Nieprawidłowy nonce Apple");
  }
  return {
    subject,
    email: asString(payload.email),
    emailVerified: isVerifiedEmail(payload.email_verified),
    name: null,
  };
}

export async function exchangeGoogleCode(input: {
  code: string;
  redirectUri: string;
}): Promise<string> {
  const config = googleWebConfig();
  if (!config.ok) {
    throw new Error(`Brak konfiguracji logowania: ${config.missing.join(", ")}`);
  }
  const body = new URLSearchParams({
    code: input.code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: input.redirectUri,
    grant_type: "authorization_code",
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok || typeof json !== "object" || json === null) {
    throw new Error("Google odrzucił kod logowania");
  }
  const idToken = asString((json as { id_token?: unknown }).id_token);
  if (!idToken) throw new Error("Google nie zwrócił tokenu tożsamości");
  return idToken;
}

async function appleClientSecret(): Promise<string> {
  const config = appleWebConfig();
  if (!config.ok) {
    throw new Error(`Brak konfiguracji logowania: ${config.missing.join(", ")}`);
  }
  const key = await importPKCS8(applePrivateKeyPem(), "ES256");
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: config.keyId })
    .setIssuer(config.teamId)
    .setIssuedAt(now)
    .setExpirationTime(now + 60 * 5)
    .setAudience("https://appleid.apple.com")
    .setSubject(config.servicesId)
    .sign(key);
}

export async function exchangeAppleCode(input: {
  code: string;
  redirectUri: string;
}): Promise<string> {
  const config = appleWebConfig();
  if (!config.ok) {
    throw new Error(`Brak konfiguracji logowania: ${config.missing.join(", ")}`);
  }
  const body = new URLSearchParams({
    code: input.code,
    client_id: config.servicesId,
    client_secret: await appleClientSecret(),
    redirect_uri: input.redirectUri,
    grant_type: "authorization_code",
  });
  const response = await fetch("https://appleid.apple.com/auth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok || typeof json !== "object" || json === null) {
    throw new Error("Apple odrzucił kod logowania");
  }
  const idToken = asString((json as { id_token?: unknown }).id_token);
  if (!idToken) throw new Error("Apple nie zwrócił tokenu tożsamości");
  return idToken;
}

export function googleAuthorizeUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", input.state);
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export function appleAuthorizeUrl(input: {
  servicesId: string;
  redirectUri: string;
  state: string;
  nonce: string;
}): string {
  const url = new URL("https://appleid.apple.com/auth/authorize");
  url.searchParams.set("client_id", input.servicesId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("response_type", "code id_token");
  url.searchParams.set("response_mode", "form_post");
  url.searchParams.set("scope", "name email");
  url.searchParams.set("state", input.state);
  url.searchParams.set("nonce", createHash("sha256").update(input.nonce).digest("hex"));
  return url.toString();
}

export function parseAppleUserName(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const name = (parsed as { name?: { firstName?: string; lastName?: string } })
      .name;
    const parts = [name?.firstName, name?.lastName]
      .map((part) => part?.trim() ?? "")
      .filter((part) => part !== "");
    return parts.length > 0 ? parts.join(" ") : null;
  } catch {
    return null;
  }
}
