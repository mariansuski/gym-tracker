"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { reloadIfSignedOut } from "@/lib/session";
import type { Person, SummaryExercise } from "@/lib/types";

type Props = {
  people: Person[];
};

type ChartRow = {
  date: string;
  label: string;
  [key: string]: string | number | null;
};

const LINE_COLORS = ["#0e8f7b", "#e85d04", "#3d5a6c", "#1db89a", "#c2410c", "#12202a"];

function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}`;
}

function buildChart(exercise: SummaryExercise): {
  rows: ChartRow[];
  keys: string[];
  hasWeight: boolean;
} {
  const setNumbers = [...new Set(exercise.points.map((p) => p.set_number))].sort(
    (a, b) => a - b,
  );
  const byDate = new Map<string, ChartRow>();

  for (const point of exercise.points) {
    let row = byDate.get(point.workout_date);
    if (!row) {
      row = {
        date: point.workout_date,
        label: formatDate(point.workout_date),
      };
      byDate.set(point.workout_date, row);
    }
    row[`w${point.set_number}`] = point.weight_kg;
    row[`r${point.set_number}`] = point.reps;
  }

  const rows = [...byDate.values()].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
  );
  const hasWeight = exercise.points.some((p) => p.weight_kg != null);
  const keys = setNumbers.map((n) => (hasWeight ? `w${n}` : `r${n}`));

  return { rows, keys, hasWeight };
}

export function SummaryView({ people }: Props) {
  const [personId, setPersonId] = useState<number | "">(people[0]?.id ?? "");
  const [exercises, setExercises] = useState<SummaryExercise[]>([]);
  const [selected, setSelected] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (people.length && personId === "") {
      setPersonId(people[0].id);
    }
  }, [people, personId]);

  useEffect(() => {
    if (personId === "") {
      setExercises([]);
      setSelected("");
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/summary?personId=${personId}`);
        if (reloadIfSignedOut(res)) return;
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!cancelled) setError(data.error ?? "Błąd ładowania");
          return;
        }
        if (!cancelled) {
          const list: SummaryExercise[] = data.exercises ?? [];
          setExercises(list);
          setSelected((prev) =>
            list.some((e) => e.name === prev) ? prev : (list[0]?.name ?? ""),
          );
        }
      } catch {
        if (!cancelled) setError("Błąd sieci");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [personId]);

  const current = exercises.find((e) => e.name === selected) ?? null;
  const chart = useMemo(
    () => (current ? buildChart(current) : null),
    [current],
  );

  if (people.length === 0) {
    return (
      <p className="animate-fade text-sm text-steel">
        Najpierw dodaj trening z osobą — wtedy zobaczysz tu postępy.
      </p>
    );
  }

  return (
    <div className="animate-rise space-y-6">
      <label className="block max-w-sm space-y-1.5">
        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-steel">
          Osoba
        </span>
        <select
          className="field"
          value={personId}
          onChange={(e) => setPersonId(Number(e.target.value))}
        >
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      {loading && <p className="text-sm text-steel">Ładowanie postępów…</p>}
      {error && (
        <p className="rounded-lg bg-ember/10 px-3 py-2 text-sm text-ember">{error}</p>
      )}

      {!loading && !error && exercises.length === 0 && (
        <p className="text-sm text-steel">Brak danych treningowych dla tej osoby.</p>
      )}

      {exercises.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2">
            {exercises.map((ex) => (
              <button
                key={ex.name}
                type="button"
                onClick={() => setSelected(ex.name)}
                className={
                  selected === ex.name
                    ? "rounded-lg bg-teal px-3 py-1.5 text-sm font-semibold text-white"
                    : "rounded-lg border border-steel/20 bg-white/50 px-3 py-1.5 text-sm font-medium text-ink hover:border-teal/40"
                }
              >
                {ex.name}
              </button>
            ))}
          </div>

          {current && chart && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-2xl tracking-tight text-ink">
                  {current.name}
                </h2>
                <p className="mt-1 text-sm text-steel">
                  {chart.hasWeight
                    ? "Ciężar (kg) w kolejnych seriach w czasie"
                    : "Powtórzenia w kolejnych seriach w czasie"}
                </p>
              </div>

              <div className="h-72 w-full sm:h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chart.rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(61,90,108,0.15)" />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: "#3d5a6c", fontSize: 12 }}
                      axisLine={{ stroke: "rgba(61,90,108,0.25)" }}
                    />
                    <YAxis
                      tick={{ fill: "#3d5a6c", fontSize: 12 }}
                      axisLine={{ stroke: "rgba(61,90,108,0.25)" }}
                      width={40}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "rgba(244,248,250,0.95)",
                        border: "1px solid rgba(61,90,108,0.15)",
                        borderRadius: 8,
                      }}
                    />
                    <Legend />
                    {chart.keys.map((key, i) => {
                      const n = key.slice(1);
                      return (
                        <Line
                          key={key}
                          type="monotone"
                          dataKey={key}
                          name={`Seria ${n}`}
                          stroke={LINE_COLORS[i % LINE_COLORS.length]}
                          strokeWidth={2.25}
                          dot={{ r: 3 }}
                          connectNulls
                        />
                      );
                    })}
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[320px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-steel/15 text-xs uppercase tracking-wider text-steel">
                      <th className="py-2 pr-3 font-semibold">Data</th>
                      <th className="py-2 pr-3 font-semibold">Seria</th>
                      <th className="py-2 pr-3 font-semibold">Powt.</th>
                      <th className="py-2 font-semibold">kg</th>
                    </tr>
                  </thead>
                  <tbody>
                    {current.points.map((p, i) => (
                      <tr key={`${p.workout_date}-${p.set_number}-${i}`} className="border-b border-steel/8">
                        <td className="py-2 pr-3 tabular-nums text-ink">
                          {formatDate(p.workout_date)}
                        </td>
                        <td className="py-2 pr-3 tabular-nums text-steel">{p.set_number}</td>
                        <td className="py-2 pr-3 tabular-nums text-ink">{p.reps}</td>
                        <td className="py-2 tabular-nums text-ink">
                          {p.weight_kg == null ? "—" : p.weight_kg}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
