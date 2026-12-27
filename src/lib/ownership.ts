import { sql, transaction } from "@/lib/db";
import type { AppUser } from "@/lib/session-store";

const USER_COLUMNS =
  "id, provider, provider_subject, email, name, is_admin, email_verified";

export function adminEmail(): string {
  return process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? "";
}

export function allowDevLogin(): boolean {
  return (
    process.env.ALLOW_DEV_LOGIN === "1" &&
    (process.env.CURSOR_APP_ID?.trim() ?? "") === "" &&
    (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test")
  );
}

export async function loadUser(id: number): Promise<AppUser | null> {
  const rows = await sql<AppUser>(
    `select ${USER_COLUMNS} from app_users where id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

async function claimLegacyPeople(db: typeof sql, adminId: number): Promise<void> {
  const claimed = await db<{ id: number }>(
    `insert into app_legacy_claims (id, user_id)
     values (1, $1)
     on conflict (id) do nothing
     returning id`,
    [adminId],
  );
  if (claimed.length === 0) return;

  const legacy = await db<{ id: number; name: string }>(
    "select id, name from people where owner_user_id is null order by id for update",
  );
  for (const person of legacy) {
    let name = person.name;
    let suffix = 0;
    while (true) {
      const clash = await db<{ id: number }>(
        "select id from people where owner_user_id = $1 and lower(name) = lower($2) limit 1",
        [adminId, name],
      );
      if (clash.length === 0) break;
      suffix += 1;
      const ending = suffix === 1 ? " (wcześniejsze)" : ` (wcześniejsze ${suffix})`;
      name = person.name.slice(0, 80 - ending.length) + ending;
    }
    await db(
      "update people set owner_user_id = $1, name = $2 where id = $3 and owner_user_id is null",
      [adminId, name, person.id],
    );
  }
}

function matchesConfiguredAdmin(user: AppUser, configured: string): boolean {
  const email = user.email?.trim().toLowerCase() ?? "";
  return (
    configured !== "" &&
    user.email_verified === true &&
    email === configured &&
    (user.provider !== "dev" || allowDevLogin())
  );
}

export async function applyAdminAndClaim(
  user: AppUser,
  options: { login?: boolean } = {},
): Promise<AppUser> {
  const configured = adminEmail();
  const localFallback = configured === "" && allowDevLogin();

  if (!localFallback) {
    const desired = matchesConfiguredAdmin(user, configured);
    if (
      desired === (user.is_admin === true) &&
      !(options.login && desired)
    ) {
      return user;
    }
  } else if (
    user.is_admin === true &&
    user.email_verified === true &&
    !options.login
  ) {
    return user;
  }

  if (localFallback && user.is_admin !== true) {
    if (user.email_verified !== true) return user;
    const admins = await sql<{ id: number }>(
      "select id from app_users where is_admin = true limit 1",
    );
    if (admins.length > 0) return user;
  }

  return transaction(async (db) => {
    await db("select pg_advisory_xact_lock(7272742)");
    const rows = await db<AppUser>(
      `select ${USER_COLUMNS} from app_users where id = $1 for update`,
      [user.id],
    );
    const current = rows[0];
    if (!current) throw new Error("Nie znaleziono konta");

    let desired = matchesConfiguredAdmin(current, configured);
    if (
      localFallback &&
      current.email_verified === true &&
      (current.provider !== "dev" || allowDevLogin())
    ) {
      const others = await db<{ id: number }>(
        "select id from app_users where is_admin = true and id <> $1 limit 1",
        [current.id],
      );
      desired = others.length === 0;
    }

    if (desired !== (current.is_admin === true)) {
      await db("update app_users set is_admin = $2 where id = $1", [
        current.id,
        desired,
      ]);
    }
    if (desired) {
      await claimLegacyPeople(db, current.id);
    }
    return { ...current, is_admin: desired };
  });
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
