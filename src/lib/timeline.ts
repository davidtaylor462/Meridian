import { prisma } from "./db";
import type { Flag, SymptomType } from "./domain";

export type RangeDays = 30 | 90 | 120;

export interface DayPoint {
  date: string; // YYYY-MM-DD (UTC)
  sleepHours: number | null;
  deepSleepHours: number | null;
  rhr: number | null;
  hrv: number | null;
  tempDeviation: number | null;
  symptomMax: number | null;
  symptomsByType: Partial<Record<SymptomType, number>>;
}
export interface LabPin {
  date: string;
  biomarker: string;
  value: number;
  unit: string;
  refLow: number | null;
  refHigh: number | null;
  flag: Flag;
}
export interface InterventionBar {
  id: string;
  name: string;
  dose: string | null;
  category: string;
  start: string;
  end: string | null;
}
export interface Timeline {
  days: DayPoint[];
  labs: LabPin[];
  interventions: InterventionBar[];
}

export interface TimelineRows {
  wearables: {
    date: Date;
    source: string;
    sleepMinutes: number;
    deepSleepMinutes: number;
    rhr: number;
    hrv: number;
    tempDeviation: number;
  }[];
  symptoms: { date: Date; symptomType: string; severity: number }[];
  labs: {
    testDate: Date;
    biomarker: string;
    value: number;
    unit: string;
    refLow: number | null;
    refHigh: number | null;
    flag: string;
  }[];
  interventions: {
    id?: string;
    name: string;
    category: string;
    dose: string | null;
    startDate: Date;
    endDate: Date | null;
  }[];
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const round1 = (n: number) => Math.round(n * 10) / 10;

export function buildTimeline(rows: TimelineRows): Timeline {
  const byDay = new Map<string, DayPoint>();
  for (const w of [...rows.wearables].sort((a, b) => a.date.getTime() - b.date.getTime())) {
    const date = ymd(w.date);
    if (byDay.has(date)) continue; // one source per day in Phase 1
    byDay.set(date, {
      date,
      sleepHours: round1(w.sleepMinutes / 60),
      deepSleepHours: Math.round((w.deepSleepMinutes / 60) * 100) / 100,
      rhr: w.rhr,
      hrv: w.hrv,
      tempDeviation: w.tempDeviation,
      symptomMax: null,
      symptomsByType: {},
    });
  }
  for (const s of rows.symptoms) {
    const date = ymd(s.date);
    // A symptom logged on a day with no wearable data still gets a day (wearable values null).
    if (!byDay.has(date)) {
      byDay.set(date, {
        date, sleepHours: null, deepSleepHours: null, rhr: null, hrv: null,
        tempDeviation: null, symptomMax: null, symptomsByType: {},
      });
    }
    const day = byDay.get(date)!;
    const type = s.symptomType as SymptomType;
    day.symptomsByType[type] = Math.max(day.symptomsByType[type] ?? 0, s.severity);
    day.symptomMax = Math.max(day.symptomMax ?? 0, s.severity);
  }
  return {
    days: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
    labs: rows.labs
      .map((l) => ({
        date: ymd(l.testDate),
        biomarker: l.biomarker,
        value: l.value,
        unit: l.unit,
        refLow: l.refLow,
        refHigh: l.refHigh,
        flag: l.flag as Flag,
      }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    interventions: rows.interventions
      .map((i, idx) => ({
        id: i.id ?? String(idx),
        name: i.name,
        dose: i.dose,
        category: i.category,
        start: ymd(i.startDate),
        end: i.endDate ? ymd(i.endDate) : null,
      }))
      .sort((a, b) => a.start.localeCompare(b.start)),
  };
}

export function sliceRange(t: Timeline, range: RangeDays): Timeline {
  if (t.days.length === 0) return { days: [], labs: [], interventions: [] };
  const to = t.days[t.days.length - 1].date;
  // Window is `range` calendar days ending on the last day with data, even if data has gaps.
  const from = new Date(Date.parse(`${to}T00:00:00Z`) - (range - 1) * 864e5).toISOString().slice(0, 10);
  const days = t.days.filter((d) => d.date >= from);
  return {
    days,
    labs: t.labs.filter((l) => l.date >= from),
    interventions: t.interventions.filter((i) => i.start <= to && (i.end === null || i.end >= from)),
  };
}

export async function loadTimeline(): Promise<Timeline> {
  const [wearables, symptoms, labs, interventions] = await Promise.all([
    prisma.wearableDailyMetric.findMany({ orderBy: { date: "asc" } }),
    prisma.symptomLog.findMany(),
    prisma.labResult.findMany({ orderBy: { testDate: "asc" } }),
    prisma.intervention.findMany({ orderBy: { startDate: "asc" } }),
  ]);
  return buildTimeline({ wearables, symptoms, labs, interventions });
}
