import type { DayPoint } from "@/lib/timeline";
import { METRIC_DEFS, type MetricKey } from "./theme";

export function metricValue(day: DayPoint | null, m: MetricKey): number | null {
  return day ? day[m] : null;
}

export function formatMetric(day: DayPoint | null, m: MetricKey): string {
  const v = metricValue(day, m);
  const d = METRIC_DEFS[m];
  return v === null ? "–" : `${v.toFixed(d.digits)} ${d.unit}`;
}

export const tsToDate = (ts: number) => new Date(ts).toISOString().slice(0, 10);
