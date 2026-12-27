import { isUniqueViolation, sql } from "@/lib/db";

export const DEFAULT_CATEGORY = "Bez kategorii";
export const MAX_CATEGORY_NAME = 80;
export const MAX_EXERCISE_NAME = 120;

export type CatalogExercise = {
  id: number;
  name: string;
  category: string;
  shared: boolean;
};

export type Category = {
  id: number;
  name: string;
  shared: boolean;
};

type Sql = typeof sql;

function cleanName(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (!name || name.length > max) return null;
  return name;
}

export function normalizeExerciseName(value: unknown): string | null {
  return cleanName(value, MAX_EXERCISE_NAME);
}

export function normalizeCategoryName(value: unknown): string | null {
  return cleanName(value, MAX_CATEGORY_NAME);
}

export async function listCategories(
  db: Sql = sql,
  userId: number,
): Promise<Category[]> {
  return db<Category>(
    `select id, name, (owner_user_id is null) as shared
     from exercise_categories
     where owner_user_id is null or owner_user_id = $1
     order by lower(name) asc`,
    [userId],
  );
}

export async function listCatalog(
  db: Sql = sql,
  userId: number,
  filters: { q?: string; category?: string } = {},
): Promise<CatalogExercise[]> {
  const q = filters.q?.trim() ?? "";
  const category = filters.category?.trim() ?? "";
  const params: unknown[] = [userId];
  const where: string[] = [
    "(c.owner_user_id is null or c.owner_user_id = $1)",
  ];

  if (q) {
    params.push(`%${q.toLowerCase()}%`);
    where.push(`lower(c.name) like $${params.length}`);
  }
  if (category) {
    params.push(category.toLowerCase());
    where.push(`lower(cat.name) = $${params.length}`);
  }

  return db<CatalogExercise>(
    `select c.id, c.name, cat.name as category, (c.owner_user_id is null) as shared
     from exercise_catalog c
     join exercise_categories cat on cat.id = c.category_id
     where ${where.join(" and ")}
     order by lower(c.name) asc
     limit 1000`,
    params,
  );
}

async function findCategory(
  db: Sql,
  name: string,
  ownerUserId: number | null,
): Promise<{ id: number; name: string } | null> {
  const rows =
    ownerUserId == null
      ? await db<{ id: number; name: string }>(
          `select id, name from exercise_categories
           where owner_user_id is null and lower(name) = lower($1)
           limit 1`,
          [name],
        )
      : await db<{ id: number; name: string }>(
          `select id, name from exercise_categories
           where owner_user_id = $1 and lower(name) = lower($2)
           limit 1`,
          [ownerUserId, name],
        );
  return rows[0] ?? null;
}

export async function ensureCategory(
  db: Sql,
  rawName: string,
  ownerUserId: number | null,
): Promise<{ ok: true; id: number; name: string } | { ok: false; error: string }> {
  const name = normalizeCategoryName(rawName);
  if (!name) {
    return {
      ok: false,
      error: `Kategoria musi mieć od 1 do ${MAX_CATEGORY_NAME} znaków`,
    };
  }

  if (ownerUserId != null) {
    const shared = await findCategory(db, name, null);
    if (shared) return { ok: true, id: shared.id, name: shared.name };
  }

  const existing = await findCategory(db, name, ownerUserId);
  if (existing) return { ok: true, id: existing.id, name: existing.name };

  try {
    const created = await db<{ id: number; name: string }>(
      `insert into exercise_categories (name, owner_user_id)
       values ($1, $2)
       returning id, name`,
      [name, ownerUserId],
    );
    return { ok: true, id: created[0].id, name: created[0].name };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await findCategory(db, name, ownerUserId);
    if (!raced) throw error;
    return { ok: true, id: raced.id, name: raced.name };
  }
}

async function findVisibleCatalog(
  db: Sql,
  userId: number,
  name: string,
): Promise<CatalogExercise | null> {
  const rows = await db<CatalogExercise>(
    `select c.id, c.name, cat.name as category, (c.owner_user_id is null) as shared
     from exercise_catalog c
     join exercise_categories cat on cat.id = c.category_id
     where lower(c.name) = lower($1)
       and (c.owner_user_id is null or c.owner_user_id = $2)
     order by c.owner_user_id nulls first
     limit 1`,
    [name, userId],
  );
  return rows[0] ?? null;
}

async function findOwnedCatalog(
  db: Sql,
  name: string,
  ownerUserId: number | null,
): Promise<CatalogExercise | null> {
  const rows =
    ownerUserId == null
      ? await db<CatalogExercise>(
          `select c.id, c.name, cat.name as category, true as shared
           from exercise_catalog c
           join exercise_categories cat on cat.id = c.category_id
           where c.owner_user_id is null and lower(c.name) = lower($1)
           limit 1`,
          [name],
        )
      : await db<CatalogExercise>(
          `select c.id, c.name, cat.name as category, false as shared
           from exercise_catalog c
           join exercise_categories cat on cat.id = c.category_id
           where c.owner_user_id = $1 and lower(c.name) = lower($2)
           limit 1`,
          [ownerUserId, name],
        );
  return rows[0] ?? null;
}

export async function ensureCatalogExercise(
  db: Sql,
  userId: number,
  rawName: string,
  rawCategory?: string | null,
  shared = false,
): Promise<
  | { ok: true; exercise: CatalogExercise }
  | { ok: false; error: string }
> {
  const name = normalizeExerciseName(rawName);
  if (!name) {
    return {
      ok: false,
      error: `Ćwiczenie musi mieć nazwę (max ${MAX_EXERCISE_NAME} znaków)`,
    };
  }

  const ownerUserId = shared ? null : userId;
  const categoryInput =
    typeof rawCategory === "string" ? rawCategory.trim() : "";
  const existing = shared
    ? await findOwnedCatalog(db, name, null)
    : await findVisibleCatalog(db, userId, name);

  if (existing) {
    if (
      !categoryInput ||
      categoryInput.toLowerCase() === existing.category.toLowerCase()
    ) {
      return { ok: true, exercise: existing };
    }
    if (existing.shared && !shared) {
      return { ok: true, exercise: existing };
    }
    const category = await ensureCategory(db, categoryInput, ownerUserId);
    if (!category.ok) return category;
    await db(`update exercise_catalog set category_id = $2 where id = $1`, [
      existing.id,
      category.id,
    ]);
    return {
      ok: true,
      exercise: {
        id: existing.id,
        name: existing.name,
        category: category.name,
        shared: existing.shared,
      },
    };
  }

  if (!categoryInput) {
    return { ok: false, error: `Wybierz lub dodaj kategorię dla „${name}”` };
  }
  const category = await ensureCategory(db, categoryInput, ownerUserId);
  if (!category.ok) return category;

  try {
    const created = await db<{ id: number; name: string }>(
      `insert into exercise_catalog (name, category_id, owner_user_id)
       values ($1, $2, $3)
       returning id, name`,
      [name, category.id, ownerUserId],
    );
    return {
      ok: true,
      exercise: {
        id: created[0].id,
        name: created[0].name,
        category: category.name,
        shared,
      },
    };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = shared
      ? await findOwnedCatalog(db, name, null)
      : await findVisibleCatalog(db, userId, name);
    if (!raced) throw error;
    return { ok: true, exercise: raced };
  }
}

export async function updateCatalogExercise(
  db: Sql,
  userId: number,
  isAdmin: boolean,
  id: number,
  rawName: string,
  rawCategory: string,
): Promise<
  | { ok: true; exercise: CatalogExercise }
  | { ok: false; error: string; status: number }
> {
  const current = await db<{
    id: number;
    name: string;
    owner_user_id: number | null;
  }>(`select id, name, owner_user_id from exercise_catalog where id = $1`, [id]);
  if (!current[0]) {
    return { ok: false, error: "Nie znaleziono ćwiczenia", status: 404 };
  }

  const owner = current[0].owner_user_id;
  if (owner == null && !isAdmin) {
    return {
      ok: false,
      error: "Tylko administrator może edytować wspólne ćwiczenia",
      status: 403,
    };
  }
  if (owner != null && owner !== userId) {
    return { ok: false, error: "Nie znaleziono ćwiczenia", status: 404 };
  }

  const name = normalizeExerciseName(rawName);
  if (!name) {
    return {
      ok: false,
      error: `Ćwiczenie musi mieć nazwę (max ${MAX_EXERCISE_NAME} znaków)`,
      status: 400,
    };
  }
  const categoryName = normalizeCategoryName(rawCategory);
  if (!categoryName) {
    return {
      ok: false,
      error: `Kategoria musi mieć od 1 do ${MAX_CATEGORY_NAME} znaków`,
      status: 400,
    };
  }

  const clash = await findOwnedCatalog(db, name, owner);
  if (clash && clash.id !== id) {
    return {
      ok: false,
      error: `Ćwiczenie „${name}” już jest na liście`,
      status: 409,
    };
  }

  const category = await ensureCategory(db, categoryName, owner);
  if (!category.ok) {
    return { ok: false, error: category.error, status: 400 };
  }

  const oldName = current[0].name;
  try {
    await db(
      `update exercise_catalog set name = $2, category_id = $3 where id = $1`,
      [id, name, category.id],
    );
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return {
      ok: false,
      error: `Ćwiczenie „${name}” już jest na liście`,
      status: 409,
    };
  }

  if (oldName.toLowerCase() !== name.toLowerCase() || oldName !== name) {
    if (owner == null) {
      await db(`update exercises set name = $2 where lower(name) = lower($1)`, [
        oldName,
        name,
      ]);
    } else {
      await db(
        `update exercises e
         set name = $2
         from workouts w
         join people p on p.id = w.person_id
         where e.workout_id = w.id
           and p.owner_user_id = $3
           and lower(e.name) = lower($1)`,
        [oldName, name, owner],
      );
    }
  }

  return {
    ok: true,
    exercise: { id, name, category: category.name, shared: owner == null },
  };
}

export async function ensureCatalogEntries(
  db: Sql,
  userId: number,
  exercises: { name: string; category?: string | null }[],
): Promise<string | null> {
  for (const exercise of exercises) {
    const result = await ensureCatalogExercise(
      db,
      userId,
      exercise.name,
      exercise.category,
      false,
    );
    if (!result.ok) return result.error;
  }
  return null;
}

export async function lastSetForPerson(
  db: Sql,
  userId: number,
  personId: number,
  exerciseName: string,
): Promise<{ reps: number; weightKg: number | null } | null> {
  const name = normalizeExerciseName(exerciseName);
  if (!name) return null;

  const rows = await db<{ reps: number; weight_kg: string | number | null }>(
    `select s.reps, s.weight_kg
     from exercise_sets s
     join exercises e on e.id = s.exercise_id
     join workouts w on w.id = e.workout_id
     join people p on p.id = w.person_id
     where p.owner_user_id = $1
       and w.person_id = $2
       and lower(e.name) = lower($3)
     order by w.workout_date desc, w.id desc, s.set_number desc, s.id desc
     limit 1`,
    [userId, personId, name],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    reps: row.reps,
    weightKg:
      row.weight_kg == null || row.weight_kg === ""
        ? null
        : Number(row.weight_kg),
  };
}

export async function categoryNameForExercise(
  db: Sql,
  userId: number,
  exerciseName: string,
): Promise<string | null> {
  const found = await findVisibleCatalog(db, userId, exerciseName);
  return found?.category ?? null;
}
