"use client";

type Category = { id: number; name: string };

type Props = {
  categories: Category[];
  mode: "existing" | "new";
  categoryId: number | "";
  newName: string;
  onModeChange: (mode: "existing" | "new") => void;
  onCategoryIdChange: (id: number) => void;
  onNewNameChange: (name: string) => void;
  required?: boolean;
};

export function CategoryPicker({
  categories,
  mode,
  categoryId,
  newName,
  onModeChange,
  onCategoryIdChange,
  onNewNameChange,
  required = true,
}: Props) {
  const canPick = categories.length > 0;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">
          Kategoria
        </span>
        <button
          type="button"
          className="min-h-10 px-1 text-xs font-semibold text-teal hover:text-teal-deep"
          onClick={() => onModeChange(mode === "existing" ? "new" : "existing")}
        >
          {mode === "existing" || !canPick ? "+ Nowa kategoria" : "Wybierz z listy"}
        </button>
      </div>
      {mode === "existing" && canPick ? (
        <select
          className="field min-h-12 text-base"
          value={categoryId}
          required={required}
          onChange={(e) => onCategoryIdChange(Number(e.target.value))}
        >
          <option value="" disabled>
            Wybierz kategorię
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      ) : (
        <input
          className="field min-h-12 text-base"
          placeholder="np. Nogi"
          required={required}
          maxLength={80}
          value={newName}
          onChange={(e) => onNewNameChange(e.target.value)}
        />
      )}
    </div>
  );
}

export function resolvedCategoryName(
  categories: Category[],
  mode: "existing" | "new",
  categoryId: number | "",
  newName: string,
): string {
  if (mode === "new" || categories.length === 0) return newName.trim();
  return categories.find((c) => c.id === categoryId)?.name ?? "";
}
