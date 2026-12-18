import type { Row } from "./series";
import type { DayPoint, InterventionBar, LabPin, Timeline } from "./timeline";

export interface LabPanel {
  date: string;
  results: LabPin[];
}

/** A panel is every lab result sharing a test date. */
export function groupLabPanels(labs: LabPin[]): LabPanel[] {
  const byDate = new Map<string, LabPin[]>();
  for (const l of labs) byDate.set(l.date, [...(byDate.get(l.date) ?? []), l]);
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, results]) => ({ date, results }));
}

export function biomarkerHistory(labs: LabPin[], biomarker: string): { date: string; value: number }[] {
  return labs
    .filter((l) => l.biomarker === biomarker)
    .map((l) => ({ date: l.date, value: l.value }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface DayDetail {
  date: string;
  day: DayPoint | null;
  activeInterventions: InterventionBar[];
  labs: LabPin[];
}

export function dayDetail(t: Timeline, date: string): DayDetail {
  return {
    date,
    day: t.days.find((d) => d.date === date) ?? null,
    activeInterventions: t.interventions.filter((i) => i.start <= date && (i.end === null || i.end >= date)),
    labs: t.labs.filter((l) => l.date === date),
  };
}

export type ImpactMetric = "deepSleepMinutes" | "hrv" | "symptomSeverity";
export interface ImpactRow {
  metric: ImpactMetric;
  label: string;
  unit: string;
  before: number | null;
  after: number | null;
  delta: number | null;
  pct: number | null;
}
export interface Impact {
  beforeDays: number;
  afterDays: number;
  rows: ImpactRow[];
}

const MS = 864e5;
const t = (d: string) => Date.parse(`${d}T00:00:00Z`);

const METRICS: { metric: ImpactMetric; label: string; unit: string; value: (d: DayPoint) => number | null }[] = [
  { metric: "deepSleepMinutes", label: "Deep sleep", unit: "min per night", value: (d) => d.deepSleepMinutes },
  { metric: "hrv", label: "HRV", unit: "ms", value: (d) => d.hrv },
  // A day with no symptom logged counts as 0.
  { metric: "symptomSeverity", label: "Average symptom severity", unit: "out of 5", value: (d) => d.symptomMax ?? 0 },
];

function avg(days: DayPoint[], value: (d: DayPoint) => number | null): number | null {
  const vals = days.map(value).filter((v): v is number => v !== null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

/**
 * Before = the `window` days before the start date. After = every day from the start date
 * (through the end date if the intervention ended). Day counts are returned so the UI can be honest.
 */
export function interventionImpact(days: DayPoint[], iv: InterventionBar, window = 30): Impact {
  const start = t(iv.start);
  const before = days.filter((d) => t(d.date) < start && t(d.date) >= start - window * MS);
  const after = days.filter((d) => t(d.date) >= start && (iv.end === null || t(d.date) <= t(iv.end)));
  const rows = METRICS.map(({ metric, label, unit, value }): ImpactRow => {
    const b = avg(before, value);
    const a = avg(after, value);
    const delta = b !== null && a !== null ? a - b : null;
    const pct = delta !== null && b !== null && b !== 0 ? (delta / b) * 100 : null;
    return { metric, label, unit, before: b, after: a, delta, pct };
  });
  return { beforeDays: before.length, afterDays: after.length, rows };
}

/** Adds `<key>_n` scaled 0..1 over the rows' non-null values; a constant series maps to 0.5. */
export function normalizeSeries(rows: Row[], keys: string[]): Row[] {
  const ranges = new Map<string, [number, number]>();
  for (const key of keys) {
    const vals = rows.map((r) => r[key]).filter((v): v is number => v !== null && v !== undefined);
    if (vals.length) ranges.set(key, [Math.min(...vals), Math.max(...vals)]);
  }
  return rows.map((row) => {
    const out: Row = { ...row };
    for (const key of keys) {
      const v = row[key];
      const r = ranges.get(key);
      out[`${key}_n`] = v === null || v === undefined || !r ? null : r[1] === r[0] ? 0.5 : (v - r[0]) / (r[1] - r[0]);
    }
    return out;
  });
}
