import { decryptField, isUnreadable } from "./crypto";
import { prisma } from "./db";
import type { Flag, ReproductiveStage, SymptomType } from "./domain";

export type RangePreset = 14 | 30 | 90 | 120 | "all";

export interface SymptomEntry {
  type: SymptomType;
  severity: number;
  cycleBleeding: boolean;
  notes: string | null;
  triggers: string[];
}
export interface ProfileDTO {
  id: string;
  reproductiveStage: ReproductiveStage;
  birthYear: number;
  surgicalHistory: string[];
  familyRisks: string[];
  notes: string | null;
  /** Saved details exist but could not be decrypted (missing or wrong ENCRYPTION_KEY). Shown as a warning, never as empty. */
  unreadable?: boolean;
}

export interface DayPoint {
  date: string; // YYYY-MM-DD (UTC)
  sleepMinutes: number | null;
  deepSleepMinutes: number | null;
  rhr: number | null;
  hrv: number | null;
  tempDeviation: number | null;
  symptomMax: number | null;
  symptomsByType: Partial<Record<SymptomType, number>>;
  symptoms: SymptomEntry[];
  bleeding: boolean;
}
export interface LabPin {
  date: string;
  biomarker: string;
  value: number;
  unit: string;
  refLow: number | null;
  refHigh: number | null;
  flag: Flag;
  labName?: string | null;
}
export interface InterventionBar {
  id: string;
  name: string;
  dose: string | null;
  category: string;
  start: string;
  end: string | null;
  notes: string | null;
}
export interface Timeline {
  days: DayPoint[];
  labs: LabPin[];
  interventions: InterventionBar[];
  profile: ProfileDTO | null;
}

export interface TimelineRows {
  wearables: {
    date: Date;
    source: string;
    sleepMinutes: number | null;
    deepSleepMinutes: number | null;
    rhr: number | null;
    hrv: number | null;
    tempDeviation: number | null;
  }[];
  symptoms: {
    date: Date;
    symptomType: string;
    severity: number;
    cycleBleeding?: boolean;
    notes?: string | null;
    triggers?: string | null;
  }[];
  labs: {
    testDate: Date;
    biomarker: string;
    value: number;
    unit: string;
    refLow: number | null;
    refHigh: number | null;
    flag: string;
    labName?: string | null;
  }[];
  interventions: {
    id?: string;
    name: string;
    category: string;
    dose: string | null;
    startDate: Date;
    endDate: Date | null;
    notes?: string | null;
  }[];
  profile?: {
    id: string;
    reproductiveStage: string;
    birthYear: number;
    surgicalHistory: string;
    familyRisks: string;
    notes: string | null;
    unreadable?: boolean;
  } | null;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

function parseList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

const emptyDay = (date: string): DayPoint => ({
  date,
  sleepMinutes: null,
  deepSleepMinutes: null,
  rhr: null,
  hrv: null,
  tempDeviation: null,
  symptomMax: null,
  symptomsByType: {},
  symptoms: [],
  bleeding: false,
});

export function buildTimeline(rows: TimelineRows): Timeline {
  const byDay = new Map<string, DayPoint>();
  for (const w of [...rows.wearables].sort((a, b) => a.date.getTime() - b.date.getTime())) {
    const date = ymd(w.date);
    if (byDay.has(date)) continue; // one source per day in Phase 1
    byDay.set(date, {
      ...emptyDay(date),
      sleepMinutes: w.sleepMinutes,
      deepSleepMinutes: w.deepSleepMinutes,
      rhr: w.rhr,
      hrv: w.hrv,
      tempDeviation: w.tempDeviation,
    });
  }
  for (const s of rows.symptoms) {
    const date = ymd(s.date);
    // A symptom logged on a day with no wearable data still gets a day (wearable values null).
    if (!byDay.has(date)) {
      byDay.set(date, emptyDay(date));
    }
    const day = byDay.get(date)!;
    const type = s.symptomType as SymptomType;
    day.symptomsByType[type] = Math.max(day.symptomsByType[type] ?? 0, s.severity);
    day.symptomMax = Math.max(day.symptomMax ?? 0, s.severity);
    day.symptoms.push({
      type,
      severity: s.severity,
      cycleBleeding: s.cycleBleeding ?? false,
      notes: s.notes ?? null,
      triggers: parseList(s.triggers),
    });
    if (s.cycleBleeding) day.bleeding = true;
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
        labName: l.labName ?? null,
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
        notes: i.notes ?? null,
      }))
      .sort((a, b) => a.start.localeCompare(b.start)),
    profile: rows.profile
      ? {
          id: rows.profile.id,
          reproductiveStage: rows.profile.reproductiveStage as ReproductiveStage,
          birthYear: rows.profile.birthYear,
          surgicalHistory: parseList(rows.profile.surgicalHistory),
          familyRisks: parseList(rows.profile.familyRisks),
          notes: rows.profile.notes,
          ...(rows.profile.unreadable ? { unreadable: true } : {}),
        }
      : null,
  };
}

export function sliceRange(t: Timeline, range: RangePreset): Timeline {
  if (t.days.length === 0) return { ...t, days: [], labs: [], interventions: [] };
  if (range === "all") return t;
  const to = t.days[t.days.length - 1].date;
  // Window is `range` calendar days ending on the last day with data, even if data has gaps.
  const from = new Date(Date.parse(`${to}T00:00:00Z`) - (range - 1) * 864e5).toISOString().slice(0, 10);
  const days = t.days.filter((d) => d.date >= from);
  return {
    ...t,
    days,
    labs: t.labs.filter((l) => l.date >= from),
    interventions: t.interventions.filter((i) => i.start <= to && (i.end === null || i.end >= from)),
  };
}

function openProfile(p: { id: string; reproductiveStage: string; birthYear: number; surgicalHistory: string; familyRisks: string; notes: string | null }) {
  const surgicalHistory = decryptField(p.surgicalHistory) ?? "[]";
  const familyRisks = decryptField(p.familyRisks) ?? "[]";
  const notes = decryptField(p.notes);
  if ([surgicalHistory, familyRisks, notes].some(isUnreadable)) {
    return { ...p, surgicalHistory: "[]", familyRisks: "[]", notes: null, unreadable: true };
  }
  return { ...p, surgicalHistory, familyRisks, notes };
}

/** One user's timeline. Every query is scoped by `userId`, and encrypted free text is decrypted here and nowhere else. */
export async function loadTimeline(userId: string): Promise<Timeline> {
  const where = { userId };
  const [wearables, symptoms, labs, interventions, profile] = await Promise.all([
    prisma.wearableDailyMetric.findMany({ where, orderBy: { date: "asc" } }),
    prisma.symptomLog.findMany({ where }),
    prisma.labResult.findMany({ where, orderBy: { testDate: "asc" } }),
    prisma.intervention.findMany({ where, orderBy: { startDate: "asc" } }),
    prisma.medicalProfile.findFirst({ where }),
  ]);
  return buildTimeline({
    wearables,
    labs,
    symptoms: symptoms.map((s) => ({ ...s, notes: decryptField(s.notes) })),
    interventions: interventions.map((i) => ({ ...i, notes: decryptField(i.notes) })),
    profile: profile ? openProfile(profile) : null,
  });
}
