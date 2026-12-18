import type { DayPoint, LabPin } from "./timeline";

export type Row = { ts: number } & Record<string, number | null>;

const DAY_MS = 864e5;

export const tsOf = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** Flatten days into chart rows. Unlogged symptoms count as 0 (no symptom recorded that day). */
export function toRows(days: DayPoint[]): Row[] {
  return days.map((d) => ({
    ts: tsOf(d.date),
    sleepHours: d.sleepHours,
    deepSleepHours: d.deepSleepHours,
    rhr: d.rhr,
    hrv: d.hrv,
    tempDeviation: d.tempDeviation,
    symptomMax: d.symptomMax ?? 0,
    nightSweats: d.symptomsByType.night_sweats ?? 0,
  }));
}

/** Adds `<key>_ma`: centered moving average over `window` rows, ignoring nulls. */
export function addMovingAverage(rows: Row[], keys: string[], window = 7): Row[] {
  const half = Math.floor(window / 2);
  return rows.map((row, i) => {
    const out: Row = { ...row };
    for (const key of keys) {
      const vals: number[] = [];
      for (let j = Math.max(0, i - half); j <= Math.min(rows.length - 1, i + half); j++) {
        const v = rows[j][key];
        if (v !== null && v !== undefined) vals.push(v);
      }
      out[`${key}_ma`] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    }
    return out;
  });
}

export function xTicks(minTs: number, maxTs: number, stepDays: number): number[] {
  const ticks: number[] = [];
  for (let t = minTs; t <= maxTs; t += stepDays * DAY_MS) ticks.push(t);
  return ticks;
}

export function formatDay(ts: number, withYear = false): string {
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: withYear ? "numeric" : undefined,
    timeZone: "UTC",
  });
}

export function describeLab(l: LabPin): string {
  const head = `${l.biomarker} ${l.value} ${l.unit}`;
  if (l.refLow === null && l.refHigh === null) return `${head}, no reference range recorded`;
  const range = `(${l.refLow ?? "–"}–${l.refHigh ?? "–"})`;
  const where =
    l.flag === "low" ? "below the" : l.flag === "high" ? "above the" : "within the";
  return `${head}, ${where} reference range ${range}`;
}
