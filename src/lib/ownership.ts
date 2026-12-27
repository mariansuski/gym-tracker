import { sql } from "@/lib/db";
import type { AppUser } from "@/lib/session-store";

const USER_COLUMNS =
  "id, provider, provider_subject, email, name, is_admin";

export function adminEmail(): string {
  return process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? "";
}

export function allowDevLogin(): boolean {
  return (
    (process.env.CURSOR_APP_ID?.trim() ?? "") === "" &&
    process.env.NODE_ENV !== "production"
  );
}

export async function loadUser(id: number): Promise<AppUser | null> {
  const rows = await sql<AppUser>(
    `select ${USER_COLUMNS} from app_users where id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

async function adminCount(): Promise<number> {
  const rows = await sql<{ c: number }>(
    "select count(*)::int as c from app_users where is_admin = true",
  );
  return rows[0]?.c ?? 0;
}

export async function claimLegacyPeople(adminId: number): Promise<void> {
  await sql(
    "update people set owner_user_id = $1 where owner_user_id is null",
    [adminId],
  );
}

export async function applyAdminAndClaim(user: AppUser): Promise<AppUser> {
  const configured = adminEmail();
  const email = user.email?.trim().toLowerCase() ?? "";
  let makeAdmin = user.is_admin === true;

  if (!makeAdmin && configured !== "" && email === configured) {
    makeAdmin = true;
  }
  if (!makeAdmin && configured === "" && (await adminCount()) === 0) {
    makeAdmin = true;
  }

  if (makeAdmin && !user.is_admin) {
    await sql("update app_users set is_admin = true where id = $1", [user.id]);
    user = { ...user, is_admin: true };
  }

  if (user.is_admin) {
    await claimLegacyPeople(user.id);
  }
  return user;
}

export async function personOwnedBy(
  personId: number,
  userId: number,
): Promise<boolean> {
  const rows = await sql<{ id: number }>(
    "select id from people where id = $1 and owner_user_id = $2",
    [personId, userId],
  );
  return Boolean(rows[0]);
}

export async function workoutOwnedBy(
  workoutId: number,
  userId: number,
): Promise<boolean> {
  const rows = await sql<{ id: number }>(
    `select w.id
     from workouts w
     join people p on p.id = w.person_id
     where w.id = $1 and p.owner_user_id = $2`,
    [workoutId, userId],
  );
  return Boolean(rows[0]);
}
