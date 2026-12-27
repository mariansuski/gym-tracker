"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiErrorMessage } from "@/lib/format";
import { reloadIfSignedOut } from "@/lib/session";
import { CategoryPicker, resolvedCategoryName } from "./CategoryPicker";

type CatalogExercise = {
  id: number;
  name: string;
  category: string;
  shared: boolean;
};
type Category = { id: number; name: string; shared?: boolean };

export function AdminView({ onChanged }: { onChanged: () => void }) {
  const [exercises, setExercises] = useState<CatalogExercise[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState("");
  const [categoryMode, setCategoryMode] = useState<"existing" | "new">("existing");
  const [categoryId, setCategoryId] = useState<number | "">("");
  const [newCategory, setNewCategory] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editCategoryMode, setEditCategoryMode] = useState<"existing" | "new">(
    "existing",
  );
  const [editCategoryId, setEditCategoryId] = useState<number | "">("");
  const [editNewCategory, setEditNewCategory] = useState("");

  const load = useCallback(async () => {
    const [exRes, catRes] = await Promise.all([
      fetch("/api/exercises"),
      fetch("/api/categories"),
    ]);
    if (reloadIfSignedOut(exRes) || reloadIfSignedOut(catRes)) return;
    if (exRes.ok) {
      const data: unknown = await exRes.json().catch(() => null);
      if (Array.isArray(data)) {
        setExercises(
          (data as CatalogExercise[]).filter((row) => row.shared === true),
        );
      }
    }
    if (catRes.ok) {
      const data: unknown = await catRes.json().catch(() => null);
      if (Array.isArray(data)) {
        const list = (data as Category[]).filter((row) => row.shared !== false);
        setCategories(list);
        setCategoryId((current) => current || list[0]?.id || "");
        if (list.length === 0) setCategoryMode("new");
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const category = resolvedCategoryName(
      categories,
      categoryMode,
      categoryId,
      newCategory,
    );
    if (!name.trim() || !category) {
      setError("Podaj nazwę i kategorię");
      return;
    }
    setSaving(true);
    setError(null);
    setOk(null);
    try {
      const res = await fetch("/api/exercises", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          category,
          shared: true,
        }),
      });
      if (reloadIfSignedOut(res)) return;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(apiErrorMessage(data, "Nie udało się dodać ćwiczenia"));
        return;
      }
      setOk(`Dodano wspólne „${data.name ?? name.trim()}”`);
      setName("");
      setNewCategory("");
      await load();
      onChanged();
    } catch {
      setError("Błąd sieci — spróbuj ponownie");
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (editingId == null) return;
    const category = resolvedCategoryName(
      categories,
      editCategoryMode,
      editCategoryId,
      editNewCategory,
    );
    if (!editName.trim() || !category) {
      setError("Podaj nazwę i kategorię");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/exercises/${editingId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: editName.trim(), category }),
      });
      if (reloadIfSignedOut(res)) return;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(apiErrorMessage(data, "Nie udało się zapisać zmian"));
        return;
      }
      setOk(`Zapisano „${data.name ?? editName.trim()}”`);
      setEditingId(null);
      await load();
      onChanged();
    } catch {
      setError("Błąd sieci — spróbuj ponownie");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="animate-rise space-y-8">
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-2xl tracking-tight text-ink">
            Panel administratora
          </h2>
          <p className="mt-1 text-sm text-steel">
            Wspólne ćwiczenia i kategorie są widoczne dla każdego zalogowanego
            użytkownika.
          </p>
        </div>
        <ul className="divide-y divide-steel/10 rounded-xl border border-steel/10 bg-white/45">
          {exercises.map((ex) => (
            <li key={ex.id} className="px-4 py-3">
              {editingId === ex.id ? (
                <form onSubmit={saveEdit} className="space-y-3">
                  <input
                    className="field min-h-12 text-base"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                  <CategoryPicker
                    categories={categories}
                    mode={editCategoryMode}
                    categoryId={editCategoryId}
                    newName={editNewCategory}
                    onModeChange={setEditCategoryMode}
                    onCategoryIdChange={setEditCategoryId}
                    onNewNameChange={setEditNewCategory}
                  />
                  <div className="flex gap-2">
                    <button type="submit" className="btn-primary min-h-12 flex-1" disabled={saving}>
                      Zapisz
                    </button>
                    <button
                      type="button"
                      className="btn-ghost min-h-12"
                      onClick={() => setEditingId(null)}
                    >
                      Anuluj
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between gap-3 text-left"
                  onClick={() => {
                    setEditingId(ex.id);
                    setEditName(ex.name);
                    const match = categories.find(
                      (c) => c.name.toLowerCase() === ex.category.toLowerCase(),
                    );
                    setEditCategoryMode(match ? "existing" : "new");
                    setEditCategoryId(match?.id ?? "");
                    setEditNewCategory(match ? "" : ex.category);
                  }}
                >
                  <span className="font-medium text-ink">{ex.name}</span>
                  <span className="text-xs font-semibold text-teal">{ex.category}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <form onSubmit={handleSubmit} className="space-y-4 border-t border-steel/10 pt-6">
        <h3 className="font-display text-xl tracking-tight text-ink">
          Dodaj wspólne ćwiczenie
        </h3>
        <input
          className="field min-h-12 text-base"
          placeholder="np. Przysiad"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <CategoryPicker
          categories={categories}
          mode={categoryMode}
          categoryId={categoryId}
          newName={newCategory}
          onModeChange={setCategoryMode}
          onCategoryIdChange={setCategoryId}
          onNewNameChange={setNewCategory}
        />
        {error ? (
          <p className="text-sm text-ember" role="alert">
            {error}
          </p>
        ) : null}
        {ok ? (
          <p className="text-sm text-teal-deep" role="status">
            {ok}
          </p>
        ) : null}
        <button type="submit" className="btn-primary min-h-12 w-full" disabled={saving}>
          {saving ? "Zapisywanie…" : "Dodaj wspólne ćwiczenie"}
        </button>
      </form>
    </div>
  );
}
