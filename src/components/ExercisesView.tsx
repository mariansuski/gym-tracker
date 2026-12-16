"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { apiErrorMessage } from "@/lib/format";
import { CategoryPicker, resolvedCategoryName } from "./CategoryPicker";

type CatalogExercise = { id: number; name: string; category: string };
type Category = { id: number; name: string };

export function ExercisesView({ onChanged }: { onChanged: () => void }) {
  const [exercises, setExercises] = useState<CatalogExercise[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [categoryMode, setCategoryMode] = useState<"existing" | "new">("existing");
  const [categoryId, setCategoryId] = useState<number | "">("");
  const [newCategory, setNewCategory] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [exRes, catRes] = await Promise.all([
        fetch("/api/exercises"),
        fetch("/api/categories"),
      ]);
      if (exRes.ok) {
        const data: unknown = await exRes.json().catch(() => null);
        if (Array.isArray(data)) setExercises(data as CatalogExercise[]);
      }
      if (catRes.ok) {
        const data: unknown = await catRes.json().catch(() => null);
        if (Array.isArray(data)) {
          const list = data as Category[];
          setCategories(list);
          setCategoryId((current) => current || list[0]?.id || "");
          if (list.length === 0) setCategoryMode("new");
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises.filter((ex) => {
      if (categoryFilter !== "all" && ex.category !== categoryFilter) return false;
      if (q && !ex.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [exercises, query, categoryFilter]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setOk(null);
    const category = resolvedCategoryName(
      categories,
      categoryMode,
      categoryId,
      newCategory,
    );
    if (!name.trim()) {
      setError("Podaj nazwę ćwiczenia");
      return;
    }
    if (!category) {
      setError("Wybierz lub dodaj kategorię");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/exercises", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim(), category }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(apiErrorMessage(data, "Nie udało się dodać ćwiczenia"));
        return;
      }
      setOk(`Dodano „${data.name ?? name.trim()}”`);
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

  return (
    <div className="animate-rise space-y-8">
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-2xl tracking-tight text-ink">Ćwiczenia</h2>
          <p className="mt-1 text-sm text-steel">
            Wspólna lista dla wszystkich osób. Szukaj po nazwie albo kategorii.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">
              Nazwa
            </span>
            <input
              className="field min-h-12 text-base"
              placeholder="Szukaj ćwiczenia"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">
              Kategoria
            </span>
            <select
              className="field min-h-12 text-base"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">Wszystkie kategorie</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <p className="text-sm tabular-nums text-steel">
          {loading ? "Ładowanie…" : `${filtered.length} z ${exercises.length}`}
        </p>

        {!loading && filtered.length === 0 ? (
          <p className="text-sm text-steel">
            {exercises.length === 0
              ? "Brak ćwiczeń. Dodaj pierwsze poniżej."
              : "Brak ćwiczeń dla wybranych filtrów."}
          </p>
        ) : (
          <ul className="divide-y divide-steel/10 rounded-xl border border-steel/10 bg-white/45">
            {filtered.map((ex) => (
              <li
                key={ex.id}
                className="flex min-h-14 items-center justify-between gap-3 px-4 py-3"
              >
                <span className="font-medium text-ink">{ex.name}</span>
                <span className="shrink-0 rounded-full bg-teal/10 px-2.5 py-1 text-xs font-semibold text-teal-deep">
                  {ex.category}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={handleSubmit} className="space-y-4 border-t border-steel/10 pt-6">
        <h3 className="font-display text-xl tracking-tight text-ink">Dodaj ćwiczenie</h3>
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">
            Nazwa
          </span>
          <input
            className="field min-h-12 text-base"
            placeholder="np. Przysiad"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <CategoryPicker
          categories={categories}
          mode={categoryMode}
          categoryId={categoryId}
          newName={newCategory}
          onModeChange={setCategoryMode}
          onCategoryIdChange={setCategoryId}
          onNewNameChange={setNewCategory}
        />
        {error && (
          <p className="rounded-lg bg-ember/10 px-3 py-3 text-sm text-ember" role="alert">
            {error}
          </p>
        )}
        {ok && (
          <p className="rounded-lg bg-teal/10 px-3 py-3 text-sm text-teal-deep" role="status">
            {ok}
          </p>
        )}
        <button type="submit" className="btn-primary min-h-12 w-full text-base" disabled={saving}>
          {saving ? "Zapisywanie…" : "Dodaj do listy"}
        </button>
      </form>
    </div>
  );
}
