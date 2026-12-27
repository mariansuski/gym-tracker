import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl =
  process.env.DATABASE_URL_UNPOOLED?.trim() ||
  process.env.DATABASE_URL?.trim() ||
  "";

let pool: pg.Pool | undefined;
let schemaReady: Promise<void> | undefined;

type GlobalDb = typeof globalThis & {
  __gymTrackerPglite?: Promise<PGlite>;
};

function isMissingRelation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "42P01"
  );
}

async function applyPendingMigrations(client: pg.PoolClient): Promise<void> {
  let locked = false;
  try {
    await client.query("select pg_advisory_lock(7272741)");
    locked = true;
  } catch {
    // Transaction poolers may reject session advisory locks; continue without.
  }
  try {
    await client.query(
      "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const done = new Set(
      (
        await client.query<{ name: string }>("select name from schema_migrations")
      ).rows.map((r) => r.name),
    );
    const files = (await readdir("migrations").catch(() => []))
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of files.filter((f) => !done.has(f))) {
      await client.query("begin");
      try {
        await client.query(await readFile(`migrations/${file}`, "utf8"));
        await client.query("insert into schema_migrations (name) values ($1)", [
          file,
        ]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
    }
  } finally {
    if (locked) {
      await client.query("select pg_advisory_unlock(7272741)").catch(() => {});
    }
  }
}

async function ensurePostgresSchema(activePool: pg.Pool): Promise<void> {
  const client = await activePool.connect();
  try {
    await applyPendingMigrations(client);
  } finally {
    client.release();
  }
}

async function getPool(): Promise<pg.Pool> {
  pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
  schemaReady ??= ensurePostgresSchema(pool).catch((error: unknown) => {
    schemaReady = undefined;
    throw error;
  });
  await schemaReady;
  return pool;
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    const active = await getPool();
    try {
      return (await active.query(text, params)).rows as T[];
    } catch (error) {
      // Cold app / skipped build migrate: repair once, then retry.
      if (isMissingRelation(error)) {
        schemaReady = undefined;
        const repaired = await getPool();
        return (await repaired.query(text, params)).rows as T[];
      }
      throw error;
    }
  }

  const g = globalThis as GlobalDb;
  g.__gymTrackerPglite ??= startLocal().catch((error: unknown) => {
    g.__gymTrackerPglite = undefined;
    throw error;
  });
  return (await (await g.__gymTrackerPglite).query<T>(text, params)).rows;
}

export async function transaction<T>(
  fn: (db: typeof sql) => Promise<T>,
): Promise<T> {
  if (databaseUrl !== "") {
    const active = await getPool();
    const client = await active.connect();
    let releaseError: Error | undefined;
    try {
      await client.query("begin");
      try {
        const result = await fn(async <R = Record<string, unknown>>(
          text: string,
          params: unknown[] = [],
        ) => (await client.query(text, params)).rows as R[]);
        await client.query("commit");
        return result;
      } catch (error) {
        try {
          await client.query("rollback");
        } catch (rollbackError) {
          releaseError =
            rollbackError instanceof Error
              ? rollbackError
              : new Error("Database rollback failed");
        }
        throw error;
      }
    } finally {
      client.release(releaseError);
    }
  }

  const g = globalThis as GlobalDb;
  g.__gymTrackerPglite ??= startLocal().catch((error: unknown) => {
    g.__gymTrackerPglite = undefined;
    throw error;
  });
  const db = await g.__gymTrackerPglite;
  return db.transaction(async (tx) =>
    fn(async <R = Record<string, unknown>>(
      text: string,
      params: unknown[] = [],
    ) => (await tx.query<R>(text, params)).rows),
  );
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

export function publicDbErrorMessage(error: unknown): string {
  if (isUniqueViolation(error)) {
    return "Konflikt zapisu — odśwież listę i spróbuj ponownie";
  }
  if (isMissingRelation(error)) {
    return "Baza nie jest gotowa — spróbuj ponownie za chwilę";
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "ECONNREFUSED"
  ) {
    return "Brak połączenia z bazą danych";
  }
  return "Błąd zapisu w bazie danych";
}

async function startLocal(): Promise<PGlite> {
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}
