import type { DayPoint } from "./timeline";

export type InsightMetric = "hrv" | "deepSleepHours" | "rhr" | "symptomMax";
export interface BeforeAfter {
  metric: InsightMetric;
  before: number;
  after: number;
  /** Days of data actually available on each side (may be fewer than the window). */
  beforeDays: number;
  afterDays: number;
}

const METRICS: InsightMetric[] = ["hrv", "deepSleepHours", "rhr", "symptomMax"];
const MS = 864e5;
const t = (d: string) => Date.parse(`${d}T00:00:00Z`);

function avg(days: DayPoint[], metric: InsightMetric): number | null {
  // A day with no symptom log counts as 0 for symptomMax; null wearable values are skipped.
  const vals = days
    .map((d) => (metric === "symptomMax" ? (d.symptomMax ?? 0) : d[metric]))
    .filter((v): v is number => v !== null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

/** Averages over `window` days before splitDate (exclusive) and from splitDate onward. */
export function beforeAfter(days: DayPoint[], splitDate: string, window = 30): BeforeAfter[] {
  const split = t(splitDate);
  const before = days.filter((d) => t(d.date) < split && t(d.date) >= split - window * MS);
  const after = days.filter((d) => t(d.date) >= split && t(d.date) < split + window * MS);
  if (before.length === 0 || after.length === 0) return [];
  const out: BeforeAfter[] = [];
  for (const metric of METRICS) {
    const b = avg(before, metric);
    const a = avg(after, metric);
    if (b !== null && a !== null) out.push({ metric, before: b, after: a, beforeDays: before.length, afterDays: after.length });
  }
  return out;
}
