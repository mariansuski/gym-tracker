import { isUniqueViolation, sql } from "@/lib/db";

export const DEFAULT_CATEGORY = "Bez kategorii";
export const MAX_CATEGORY_NAME = 80;
export const MAX_EXERCISE_NAME = 120;

export type CatalogExercise = {
  id: number;
  name: string;
  category: string;
};

export type Category = {
  id: number;
  name: string;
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

export async function listCategories(db: Sql = sql): Promise<Category[]> {
  return db<Category>(
    `select id, name from exercise_categories order by lower(name) asc`,
  );
}

export async function listCatalog(
  db: Sql = sql,
  filters: { q?: string; category?: string } = {},
): Promise<CatalogExercise[]> {
  const q = filters.q?.trim() ?? "";
  const category = filters.category?.trim() ?? "";
  const params: unknown[] = [];
  const where: string[] = [];

  if (q) {
    params.push(`%${q.toLowerCase()}%`);
    where.push(`lower(c.name) like $${params.length}`);
  }
  if (category) {
    params.push(category.toLowerCase());
    where.push(`lower(cat.name) = $${params.length}`);
  }

  return db<CatalogExercise>(
    `select c.id, c.name, cat.name as category
     from exercise_catalog c
     join exercise_categories cat on cat.id = c.category_id
     ${where.length ? `where ${where.join(" and ")}` : ""}
     order by lower(c.name) asc
     limit 1000`,
    params,
  );
}

async function findCategoryId(db: Sql, name: string): Promise<number | null> {
  const rows = await db<{ id: number }>(
    `select id from exercise_categories where lower(name) = lower($1) limit 1`,
    [name],
  );
  return rows[0]?.id ?? null;
}

export async function ensureCategory(
  db: Sql,
  rawName: string,
): Promise<{ ok: true; id: number; name: string } | { ok: false; error: string }> {
  const name = normalizeCategoryName(rawName);
  if (!name) {
    return {
      ok: false,
      error: `Kategoria musi mieć od 1 do ${MAX_CATEGORY_NAME} znaków`,
    };
  }

  const existing = await findCategoryId(db, name);
  if (existing != null) {
    const rows = await db<{ name: string }>(
      `select name from exercise_categories where id = $1`,
      [existing],
    );
    return { ok: true, id: existing, name: rows[0]?.name ?? name };
  }

  try {
    const created = await db<{ id: number; name: string }>(
      `insert into exercise_categories (name) values ($1) returning id, name`,
      [name],
    );
    return { ok: true, id: created[0].id, name: created[0].name };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await findCategoryId(db, name);
    if (raced == null) throw error;
    const rows = await db<{ name: string }>(
      `select name from exercise_categories where id = $1`,
      [raced],
    );
    return { ok: true, id: raced, name: rows[0]?.name ?? name };
  }
}

async function findCatalog(
  db: Sql,
  name: string,
): Promise<CatalogExercise | null> {
  const rows = await db<CatalogExercise>(
    `select c.id, c.name, cat.name as category
     from exercise_catalog c
     join exercise_categories cat on cat.id = c.category_id
     where lower(c.name) = lower($1)
     limit 1`,
    [name],
  );
  return rows[0] ?? null;
}

/**
 * Ensure a catalog row exists. A new exercise needs a category.
 * An existing exercise keeps its category unless a category is supplied,
 * in which case the catalog category is updated.
 */
export async function ensureCatalogExercise(
  db: Sql,
  rawName: string,
  rawCategory?: string | null,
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

  const categoryInput =
    typeof rawCategory === "string" ? rawCategory.trim() : "";
  const existing = await findCatalog(db, name);

  if (existing) {
    if (!categoryInput || categoryInput.toLowerCase() === existing.category.toLowerCase()) {
      return { ok: true, exercise: existing };
    }
    const category = await ensureCategory(db, categoryInput);
    if (!category.ok) return category;
    await db(
      `update exercise_catalog set category_id = $2 where id = $1`,
      [existing.id, category.id],
    );
    return {
      ok: true,
      exercise: { id: existing.id, name: existing.name, category: category.name },
    };
  }

  if (!categoryInput) {
    return { ok: false, error: `Wybierz lub dodaj kategorię dla „${name}”` };
  }
  const category = await ensureCategory(db, categoryInput);
  if (!category.ok) return category;

  try {
    const created = await db<{ id: number; name: string }>(
      `insert into exercise_catalog (name, category_id)
       values ($1, $2)
       returning id, name`,
      [name, category.id],
    );
    return {
      ok: true,
      exercise: {
        id: created[0].id,
        name: created[0].name,
        category: category.name,
      },
    };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const raced = await findCatalog(db, name);
    if (!raced) throw error;
    return { ok: true, exercise: raced };
  }
}

/**
 * Rename a catalog exercise and/or move it to another category.
 * Logged sets keep their history: every workout row with the old name
 * (any casing) is renamed to the new name. Refuses a name already used
 * by a different catalog exercise.
 */
export async function updateCatalogExercise(
  db: Sql,
  id: number,
  rawName: string,
  rawCategory: string,
): Promise<
  | { ok: true; exercise: CatalogExercise }
  | { ok: false; error: string; status: number }
> {
  const current = await db<{ id: number; name: string }>(
    `select id, name from exercise_catalog where id = $1`,
    [id],
  );
  if (!current[0]) {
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

  const clash = await db<{ id: number }>(
    `select id from exercise_catalog
     where lower(name) = lower($1) and id <> $2
     limit 1`,
    [name, id],
  );
  if (clash[0]) {
    return {
      ok: false,
      error: `Ćwiczenie „${name}” już jest na liście`,
      status: 409,
    };
  }

  const category = await ensureCategory(db, categoryName);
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
    await db(
      `update exercises set name = $2 where lower(name) = lower($1)`,
      [oldName, name],
    );
  }

  return {
    ok: true,
    exercise: { id, name, category: category.name },
  };
}

export async function ensureCatalogEntries(
  db: Sql,
  exercises: { name: string; category?: string | null }[],
): Promise<string | null> {
  for (const exercise of exercises) {
    const result = await ensureCatalogExercise(db, exercise.name, exercise.category);
    if (!result.ok) return result.error;
  }
  return null;
}

export async function lastSetForPerson(
  db: Sql,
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
     where w.person_id = $1 and lower(e.name) = lower($2)
     order by w.workout_date desc, w.id desc, s.set_number desc, s.id desc
     limit 1`,
    [personId, name],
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
