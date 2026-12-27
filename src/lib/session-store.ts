import { createHash, randomBytes } from "node:crypto";
import { sql } from "@/lib/db";
import { applyAdminAndClaim } from "@/lib/ownership";

export const SESSION_COOKIE = "sila_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

export type AppUser = {
  id: number;
  provider: string;
  provider_subject: string;
  email: string | null;
  name: string | null;
  is_admin: boolean;
};

const USER_COLUMNS =
  "id, provider, provider_subject, email, name, is_admin";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newSecret(): string {
  return randomBytes(32).toString("base64url");
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    if (trimmed.slice(0, eq) === name) {
      return decodeURIComponent(trimmed.slice(eq + 1));
    }
  }
  return null;
}

export function sessionCookieHeader(
  token: string,
  request: Request,
  maxAge = SESSION_TTL_SECONDS,
): string {
  const secure = cookieSecure(request);
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

export function clearSessionCookieHeader(request: Request): string {
  const secure = cookieSecure(request);
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}

function cookieSecure(request: Request): boolean {
  if (process.env.NODE_ENV === "production") return true;
  const origin = process.env.AUTH_PUBLIC_ORIGIN?.trim() ?? "";
  if (origin.startsWith("https://")) return true;
  return new URL(request.url).protocol === "https:";
}

export async function upsertUser(input: {
  provider: string;
  subject: string;
  email: string | null;
  name: string | null;
}): Promise<AppUser> {
  const existing = await sql<AppUser>(
    `select ${USER_COLUMNS}
     from app_users
     where provider = $1 and provider_subject = $2
     limit 1`,
    [input.provider, input.subject],
  );
  if (existing[0]) {
    const nextEmail = input.email ?? existing[0].email;
    const nextName = input.name ?? existing[0].name;
    if (nextEmail !== existing[0].email || nextName !== existing[0].name) {
      const updated = await sql<AppUser>(
        `update app_users
         set email = $2, name = $3
         where id = $1
         returning ${USER_COLUMNS}`,
        [existing[0].id, nextEmail, nextName],
      );
      return applyAdminAndClaim(updated[0] ?? existing[0]);
    }
    return applyAdminAndClaim(existing[0]);
  }

  const created = await sql<AppUser>(
    `insert into app_users (provider, provider_subject, email, name)
     values ($1, $2, $3, $4)
     returning ${USER_COLUMNS}`,
    [input.provider, input.subject, input.email, input.name],
  );
  const row = created[0];
  if (!row) {
    throw new Error("Nie udało się utworzyć konta");
  }
  return applyAdminAndClaim(row);
}

export async function createSession(userId: number): Promise<string> {
  const token = newSecret();
  const expires = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  await sql(
    `insert into app_sessions (user_id, token_hash, expires_at)
     values ($1, $2, $3::timestamptz)`,
    [userId, hashToken(token), expires],
  );
  return token;
}

export async function getUserBySessionToken(
  token: string,
): Promise<AppUser | null> {
  const rows = await sql<AppUser>(
    `select u.id, u.provider, u.provider_subject, u.email, u.name, u.is_admin
     from app_sessions s
     join app_users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now()
     limit 1`,
    [hashToken(token)],
  );
  const user = rows[0];
  if (!user) return null;
  return applyAdminAndClaim({
    ...user,
    is_admin: user.is_admin === true,
  });
}

export async function deleteSession(token: string): Promise<void> {
  await sql("delete from app_sessions where token_hash = $1", [hashToken(token)]);
}

export async function saveOauthState(input: {
  state: string;
  provider: string;
  nonce: string | null;
}): Promise<void> {
  await sql("delete from app_oauth_states where expires_at <= now()");
  await sql(
    `insert into app_oauth_states (state, provider, nonce, expires_at)
     values ($1, $2, $3, now() + interval '10 minutes')`,
    [input.state, input.provider, input.nonce],
  );
}

export async function takeOauthState(
  state: string,
  provider: string,
): Promise<{ nonce: string | null } | null> {
  const rows = await sql<{ nonce: string | null }>(
    `delete from app_oauth_states
     where state = $1 and provider = $2 and expires_at > now()
     returning nonce`,
    [state, provider],
  );
  return rows[0] ?? null;
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}
