import { NOTICE_SHORT } from "./notice";
import { SYMPTOM_NAMES, type AnalyticsPayload, type WearableKey, type WindowDays } from "./analytics";
import { BRIEF_FOCUS_LABELS, type BriefFocus, type Flag, type SymptomType } from "./domain";
import { STAGES } from "./profile";
import type { Timeline } from "./timeline";

export interface ClinicianBrief {
  generatedAt: string;
  windowDays: WindowDays;
  focus: BriefFocus;
  focusLabel: string;
  hasData: boolean;
  period: { from: string; to: string; priorFrom: string; priorTo: string };
  context: { stage: string | null; stageLabel: string | null; approxAge: number | null; surgicalHistory: string[]; familyRisks: string[]; notes: string | null };
  interventions: { name: string; dose: string | null; category: string; start: string; end: string | null; status: "current" | "past" }[];
  symptoms: { type: SymptomType; label: string; daysLogged: number; avgSeverity: number; peak: number; peakDate: string; priorDaysLogged: number; priorAvgSeverity: number | null; direction: "up" | "down" | "steady" | "insufficient" }[];
  wearables: { key: WearableKey; label: string; unit: string; digits: number; recent: number | null; prior: number | null; delta: number | null; pct: number | null }[];
  labs: { biomarker: string; unit: string; date: string; latest: number; flag: Flag; reference: string; previous: number | null; previousDate: string | null; delta: number | null; pct: number | null; draws: number }[];
  questions: string[];
  questionsSource: "ai" | "deterministic";
  note: string | null;
  disclaimer: string;
}

const WEARABLE_ROWS: { key: WearableKey; label: string; unit: string; digits: number }[] = [
  { key: "sleepMinutes", label: "Total sleep", unit: "min per night", digits: 0 },
  { key: "deepSleepMinutes", label: "Deep sleep", unit: "min per night", digits: 0 },
  { key: "hrv", label: "HRV", unit: "ms", digits: 1 },
  { key: "rhr", label: "Resting heart rate", unit: "bpm", digits: 1 },
  { key: "tempDeviation", label: "Temperature deviation", unit: "°C", digits: 2 },
];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function buildBrief(input: {
  payload: AnalyticsPayload;
  timeline: Timeline;
  focus: BriefFocus;
  questions: string[];
  questionsSource: "ai" | "deterministic";
  note: string | null;
  now: Date;
}): ClinicianBrief {
  const { payload: p, timeline: t } = input;
  const profile = t.profile;
  const to = p.window.to;

  const interventions = t.interventions
    .map((i) => ({ name: i.name, dose: i.dose, category: i.category, start: i.start, end: i.end, status: (i.end === null || i.end >= to ? "current" : "past") as "current" | "past" }))
    .sort((a, b) => (a.status === b.status ? a.start.localeCompare(b.start) : a.status === "current" ? -1 : 1));

  return {
    generatedAt: input.now.toISOString(),
    windowDays: p.window.days,
    focus: input.focus,
    focusLabel: BRIEF_FOCUS_LABELS[input.focus],
    hasData: p.hasData,
    period: { from: p.window.from, to, priorFrom: p.window.priorFrom, priorTo: p.window.priorTo },
    context: {
      stage: profile?.reproductiveStage ?? null,
      stageLabel: STAGES.find((s) => s.value === profile?.reproductiveStage)?.label ?? null,
      approxAge: profile && to ? Number(to.slice(0, 4)) - profile.birthYear : null,
      surgicalHistory: profile?.surgicalHistory ?? [],
      familyRisks: profile?.familyRisks ?? [],
      notes: profile?.notes ?? null,
    },
    interventions,
    symptoms: p.symptoms.slice(0, 6).map((s) => ({ ...s, label: cap(SYMPTOM_NAMES[s.type]) })),
    wearables: p.hasData ? WEARABLE_ROWS.map((r) => ({ ...r, ...pick(p.wearables[r.key]) })) : [],
    labs: [...p.labs]
      .sort((a, b) => Number(b.latest.flag !== "normal") - Number(a.latest.flag !== "normal") || a.biomarker.localeCompare(b.biomarker))
      .map((l) => ({
        biomarker: l.biomarker, unit: l.unit, date: l.latest.date, latest: l.latest.value, flag: l.latest.flag,
        reference: l.latest.refLow === null && l.latest.refHigh === null ? "none printed" : `${l.latest.refLow ?? "–"}–${l.latest.refHigh ?? "–"}`,
        previous: l.previous?.value ?? null, previousDate: l.previous?.date ?? null, delta: l.delta, pct: l.pct, draws: l.draws,
      })),
    questions: input.questions,
    questionsSource: input.questionsSource,
    note: input.note,
    disclaimer: `Prepared from self-tracked data to support a conversation with a clinician. ${NOTICE_SHORT}`,
  };
}

const pick = (s: { recent: number | null; prior: number | null; delta: number | null; pct: number | null }) => ({ recent: s.recent, prior: s.prior, delta: s.delta, pct: s.pct });
