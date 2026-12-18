import type { MetricKey, TrackKey } from "../components/timeline/theme";
import { interventionImpact, type ImpactRow } from "./analysis";
import type { Flag, SymptomType } from "./domain";
import type { DayPoint, Timeline } from "./timeline";

export const WINDOWS = [30, 90, 120] as const;
export type WindowDays = (typeof WINDOWS)[number];

export type WearableKey = MetricKey | "sleepMinutes";
const WEARABLE_KEYS: WearableKey[] = ["hrv", "rhr", "deepSleepMinutes", "tempDeviation", "sleepMinutes"];

export interface Shift {
  recent: number | null;
  prior: number | null;
  delta: number | null;
  pct: number | null; // null when there is no prior value or it is zero
  recentDays: number;
  priorDays: number;
}
export interface SymptomStat {
  type: SymptomType;
  daysLogged: number;
  avgSeverity: number;
  peak: number;
  peakDate: string;
  priorDaysLogged: number;
  priorAvgSeverity: number | null;
  direction: "up" | "down" | "steady" | "insufficient"; // insufficient: prior period has too little data to compare
}
export interface TriggerStat {
  trigger: string;
  days: number;
  avgWith: number;
  avgWithout: number | null;
  topSymptoms: { type: SymptomType; avgSeverity: number }[];
}
export interface Association {
  kind: "low_deep_sleep_next_day_symptoms" | "high_temperature_vasomotor";
  threshold: number;
  nOn: number;
  nOff: number;
  avgOn: number;
  avgOff: number;
  diff: number;
}
export interface LabStat {
  biomarker: string;
  unit: string;
  draws: number;
  latest: { date: string; value: number; flag: Flag; refLow: number | null; refHigh: number | null };
  previous: { date: string; value: number } | null;
  delta: number | null;
  pct: number | null;
  inWindow: boolean;
}
export interface InterventionStat {
  id: string;
  name: string;
  dose: string | null;
  category: string;
  start: string;
  end: string | null;
  active: boolean;
  impact: { beforeDays: number; afterDays: number; rows: ImpactRow[] } | null;
}
export interface AnalyticsPayload {
  hasData: boolean;
  window: { days: WindowDays; from: string; to: string; priorFrom: string; priorTo: string };
  wearables: Record<WearableKey, Shift>;
  symptoms: SymptomStat[];
  triggers: TriggerStat[];
  associations: Association[];
  labs: LabStat[];
  interventions: InterventionStat[];
}

const MS = 864e5;
const MIN_COVERAGE = 0.5;
const add = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * MS).toISOString().slice(0, 10);
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

function percentile(values: number[], q: number): number {
  const s = [...values].sort((a, b) => a - b);
  const pos = q * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

function shift(recent: DayPoint[], prior: DayPoint[], key: WearableKey): Shift {
  const vals = (days: DayPoint[]) => days.map((d) => d[key]).filter((v): v is number => v !== null);
  const r = vals(recent);
  const p = vals(prior);
  const rm = mean(r);
  // A comparison needs a prior period with at least half as many tracked days as the recent one.
  const pm = p.length >= MIN_COVERAGE * r.length ? mean(p) : null;
  const delta = rm !== null && pm !== null ? rm - pm : null;
  // Percent change is meaningless for a deviation measured around zero.
  const pct = key !== "tempDeviation" && delta !== null && pm !== null && pm !== 0 ? (delta / pm) * 100 : null;
  return { recent: rm, prior: pm, delta, pct, recentDays: r.length, priorDays: p.length };
}

function symptomStats(recent: DayPoint[], prior: DayPoint[]): SymptomStat[] {
  const covered = prior.length >= MIN_COVERAGE * recent.length;
  const collect = (days: DayPoint[]) => {
    const m = new Map<SymptomType, { sev: number[]; dates: Set<string>; peak: number; peakDate: string }>();
    for (const d of days) {
      for (const s of d.symptoms) {
        const e = m.get(s.type) ?? { sev: [], dates: new Set<string>(), peak: 0, peakDate: d.date };
        e.sev.push(s.severity);
        e.dates.add(d.date);
        if (s.severity > e.peak) { e.peak = s.severity; e.peakDate = d.date; }
        m.set(s.type, e);
      }
    }
    return m;
  };
  const r = collect(recent);
  const p = collect(prior);
  const types = new Set<SymptomType>([...r.keys(), ...p.keys()]);
  const out: SymptomStat[] = [];
  for (const type of types) {
    const a = r.get(type);
    const b = p.get(type);
    // Normalise by tracked days so a shorter prior period is not read as "less".
    const burdenR = a && recent.length ? a.sev.reduce((x, y) => x + y, 0) / recent.length : 0;
    const burdenP = b && prior.length ? b.sev.reduce((x, y) => x + y, 0) / prior.length : 0;
    const ratio = burdenP === 0 ? (burdenR === 0 ? 1 : Infinity) : burdenR / burdenP;
    out.push({
      type,
      daysLogged: a?.dates.size ?? 0,
      avgSeverity: a ? mean(a.sev)! : 0,
      peak: a?.peak ?? 0,
      peakDate: a?.peakDate ?? "",
      priorDaysLogged: covered ? b?.dates.size ?? 0 : 0,
      priorAvgSeverity: covered && b ? mean(b.sev) : null,
      direction: !covered ? "insufficient" : ratio >= 1.15 ? "up" : ratio <= 0.85 ? "down" : "steady",
    });
  }
  return out.filter((s) => s.daysLogged > 0).sort((x, y) => y.avgSeverity * y.daysLogged - x.avgSeverity * x.daysLogged);
}

function triggerStats(recent: DayPoint[]): TriggerStat[] {
  const logged = recent.filter((d) => d.symptoms.length > 0);
  const names = new Set(logged.flatMap((d) => d.symptoms.flatMap((s) => s.triggers)));
  const out: TriggerStat[] = [];
  for (const trigger of names) {
    const withT = logged.filter((d) => d.symptoms.some((s) => s.triggers.includes(trigger)));
    const without = logged.filter((d) => !withT.includes(d));
    const byType = new Map<SymptomType, number[]>();
    for (const d of withT) for (const s of d.symptoms) byType.set(s.type, [...(byType.get(s.type) ?? []), s.severity]);
    out.push({
      trigger,
      days: withT.length,
      avgWith: mean(withT.map((d) => d.symptomMax ?? 0))!,
      avgWithout: mean(without.map((d) => d.symptomMax ?? 0)),
      topSymptoms: [...byType].map(([type, v]) => ({ type, avgSeverity: mean(v)! })).sort((a, b) => b.avgSeverity - a.avgSeverity).slice(0, 2),
    });
  }
  return out.sort((a, b) => b.days - a.days);
}

const MIN_GROUP = 3;

function associations(recent: DayPoint[], all: DayPoint[]): Association[] {
  const byDate = new Map(all.map((d) => [d.date, d]));
  const make = (kind: Association["kind"], threshold: number, on: number[], off: number[]): Association[] =>
    on.length >= MIN_GROUP && off.length >= MIN_GROUP
      ? [{ kind, threshold, nOn: on.length, nOff: off.length, avgOn: mean(on)!, avgOff: mean(off)!, diff: mean(on)! - mean(off)! }]
      : [];
  const out: Association[] = [];

  const deep = recent.filter((d) => d.deepSleepMinutes !== null);
  if (deep.length >= 2 * MIN_GROUP) {
    const thr = percentile(deep.map((d) => d.deepSleepMinutes!), 0.25);
    const next = (d: DayPoint) => {
      const n = byDate.get(add(d.date, 1));
      return n && n.symptoms.length > 0 ? (n.symptomMax ?? 0) : null;
    };
    const on = deep.filter((d) => d.deepSleepMinutes! <= thr).map(next).filter((v): v is number => v !== null);
    const off = deep.filter((d) => d.deepSleepMinutes! > thr).map(next).filter((v): v is number => v !== null);
    out.push(...make("low_deep_sleep_next_day_symptoms", thr, on, off));
  }

  const temp = recent.filter((d) => d.tempDeviation !== null && d.symptoms.length > 0);
  if (temp.length >= 2 * MIN_GROUP) {
    const thr = percentile(temp.map((d) => d.tempDeviation!), 0.75);
    const vaso = (d: DayPoint) => Math.max(d.symptomsByType.night_sweats ?? 0, d.symptomsByType.hot_flash ?? 0);
    out.push(...make("high_temperature_vasomotor", thr, temp.filter((d) => d.tempDeviation! >= thr).map(vaso), temp.filter((d) => d.tempDeviation! < thr).map(vaso)));
  }
  return out;
}

function labStats(t: Timeline, from: string): LabStat[] {
  const by = new Map<string, Timeline["labs"]>();
  for (const l of t.labs) by.set(l.biomarker, [...(by.get(l.biomarker) ?? []), l]);
  return [...by.entries()].map(([biomarker, rows]) => {
    const s = [...rows].sort((a, b) => a.date.localeCompare(b.date));
    const latest = s[s.length - 1];
    const prev = s.length > 1 ? s[s.length - 2] : null;
    // Only compare draws reported in the same unit.
    const delta = prev && prev.unit === latest.unit ? latest.value - prev.value : null;
    return {
      biomarker,
      unit: latest.unit,
      draws: s.length,
      latest: { date: latest.date, value: latest.value, flag: latest.flag, refLow: latest.refLow, refHigh: latest.refHigh },
      previous: prev ? { date: prev.date, value: prev.value } : null,
      delta,
      pct: delta !== null && prev && prev.value !== 0 ? (delta / prev.value) * 100 : null,
      inWindow: latest.date >= from,
    };
  });
}

export function computeAnalytics(t: Timeline, windowDays: WindowDays): AnalyticsPayload {
  const to = t.days.length ? t.days[t.days.length - 1].date : "";
  const from = to ? add(to, -(windowDays - 1)) : "";
  const priorTo = from ? add(from, -1) : "";
  const priorFrom = priorTo ? add(priorTo, -(windowDays - 1)) : "";
  const recent = t.days.filter((d) => d.date >= from && d.date <= to);
  const prior = t.days.filter((d) => d.date >= priorFrom && d.date <= priorTo);

  const wearables = Object.fromEntries(WEARABLE_KEYS.map((k) => [k, shift(recent, prior, k)])) as Record<WearableKey, Shift>;

  const interventions: InterventionStat[] = t.interventions
    .filter(() => t.days.length > 0)
    .map((i) => {
      const impact = interventionImpact(t.days, i);
      return {
        id: i.id, name: i.name, dose: i.dose, category: i.category, start: i.start, end: i.end,
        active: i.end === null || i.end >= to,
        impact: impact.beforeDays >= 7 && impact.afterDays >= 7 ? impact : null,
      };
    });

  return {
    hasData: t.days.length > 0,
    window: { days: windowDays, from, to, priorFrom, priorTo },
    wearables,
    symptoms: symptomStats(recent, prior),
    triggers: triggerStats(recent),
    associations: associations(recent, t.days),
    labs: labStats(t, from),
    interventions,
  };
}

// ------------------------------------------------------------------ facts

/** One verifiable number or date from the payload. Insights cite these by id; values are never retyped. */
export interface Fact {
  id: string;
  label: string;
  value: number | string;
  unit: string;
  track: TrackKey;
  metric?: MetricKey;
  date?: string;
  from?: string;
  to?: string;
}

const WEARABLE_META: Record<WearableKey, { label: string; unit: string; metric?: MetricKey }> = {
  hrv: { label: "HRV", unit: "ms", metric: "hrv" },
  rhr: { label: "Resting heart rate", unit: "bpm", metric: "rhr" },
  deepSleepMinutes: { label: "Deep sleep", unit: "min per night", metric: "deepSleepMinutes" },
  tempDeviation: { label: "Temperature deviation", unit: "°C", metric: "tempDeviation" },
  sleepMinutes: { label: "Total sleep", unit: "min per night", metric: undefined },
};
export const SYMPTOM_NAMES: Record<SymptomType, string> = {
  night_sweats: "night sweats", hot_flash: "hot flashes", sleep_disruption: "sleep disruption", brain_fog: "brain fog", fatigue: "fatigue", mood: "mood changes", joint_pain: "joint pain",
};

export function payloadFacts(p: AnalyticsPayload): Fact[] {
  if (!p.hasData) return [];
  const f: Fact[] = [];
  const { from, to, priorFrom, priorTo } = p.window;
  const push = (x: Fact | null) => x && f.push(x);
  const num = (id: string, label: string, value: number | null, unit: string, track: TrackKey, extra: Partial<Fact> = {}) =>
    value === null ? null : { id, label, value, unit, track, ...extra };

  f.push({ id: "window.days", label: "Analysis window", value: p.window.days, unit: "days", track: "biometrics", from, to });
  f.push({ id: "scale.severityMax", label: "Symptom severity scale maximum", value: 5, unit: "", track: "symptoms" });

  for (const k of WEARABLE_KEYS) {
    const s = p.wearables[k];
    const m = WEARABLE_META[k];
    const base = { track: "biometrics" as const, metric: m.metric };
    push(num(`wearable.${k}.recent`, `${m.label}, recent average`, s.recent, m.unit, "biometrics", { ...base, from, to }));
    push(num(`wearable.${k}.prior`, `${m.label}, prior-period average`, s.prior, m.unit, "biometrics", { ...base, from: priorFrom, to: priorTo }));
    push(num(`wearable.${k}.delta`, `${m.label}, change`, s.delta, m.unit, "biometrics", { ...base, from: priorFrom, to }));
    push(num(`wearable.${k}.pct`, `${m.label}, percent change`, s.pct, "%", "biometrics", { ...base, from: priorFrom, to }));
  }
  for (const s of p.symptoms) {
    const n = SYMPTOM_NAMES[s.type];
    const x = { from, to };
    push(num(`symptom.${s.type}.days`, `Days with ${n} logged`, s.daysLogged, "days", "symptoms", x));
    push(num(`symptom.${s.type}.avg`, `Average ${n} severity`, s.avgSeverity, "out of 5", "symptoms", x));
    push(num(`symptom.${s.type}.peak`, `Peak ${n} severity`, s.peak, "out of 5", "symptoms", { date: s.peakDate }));
    if (s.direction !== "insufficient") push(num(`symptom.${s.type}.priorDays`, `Days with ${n} logged, prior period`, s.priorDaysLogged, "days", "symptoms", { from: priorFrom, to: priorTo }));
    push(num(`symptom.${s.type}.priorAvg`, `Average ${n} severity, prior period`, s.priorAvgSeverity, "out of 5", "symptoms", { from: priorFrom, to: priorTo }));
  }
  for (const t of p.triggers) {
    const x = { from, to };
    push(num(`trigger.${t.trigger}.days`, `Logged days noting ${t.trigger.replace("_", " ")}`, t.days, "days", "symptoms", x));
    push(num(`trigger.${t.trigger}.avgWith`, `Daily peak severity on days noting ${t.trigger.replace("_", " ")}`, t.avgWith, "out of 5", "symptoms", x));
    push(num(`trigger.${t.trigger}.avgWithout`, `Daily peak severity on other logged days`, t.avgWithout, "out of 5", "symptoms", x));
  }
  for (const a of p.associations) {
    const track: TrackKey = "biometrics";
    const metric: MetricKey = a.kind === "low_deep_sleep_next_day_symptoms" ? "deepSleepMinutes" : "tempDeviation";
    const x = { from, to, metric };
    push(num(`assoc.${a.kind}.on`, a.kind === "low_deep_sleep_next_day_symptoms" ? "Next-day peak symptom severity after lowest-quarter deep sleep" : "Vasomotor severity on highest-quarter temperature days", a.avgOn, "out of 5", track, x));
    push(num(`assoc.${a.kind}.off`, "Same measure on all other days", a.avgOff, "out of 5", track, x));
    push(num(`assoc.${a.kind}.threshold`, a.kind === "low_deep_sleep_next_day_symptoms" ? "Deep sleep cut-off (lowest quarter)" : "Temperature cut-off (highest quarter)", a.threshold, a.kind === "low_deep_sleep_next_day_symptoms" ? "min per night" : "°C", track, x));
    push(num(`assoc.${a.kind}.nOn`, "Days in the lowest/highest quarter group", a.nOn, "days", track, x));
  }
  for (const l of p.labs) {
    const base = { metric: undefined };
    push({ id: `lab.${l.biomarker}.latest`, label: `${l.biomarker}, latest`, value: l.latest.value, unit: l.unit, track: "labs", date: l.latest.date, ...base });
    push(num(`lab.${l.biomarker}.refLow`, `${l.biomarker}, printed reference low`, l.latest.refLow, l.unit, "labs", { date: l.latest.date }));
    push(num(`lab.${l.biomarker}.refHigh`, `${l.biomarker}, printed reference high`, l.latest.refHigh, l.unit, "labs", { date: l.latest.date }));
    if (l.previous) push({ id: `lab.${l.biomarker}.previous`, label: `${l.biomarker}, previous draw`, value: l.previous.value, unit: l.unit, track: "labs", date: l.previous.date });
    push(num(`lab.${l.biomarker}.delta`, `${l.biomarker}, change between draws`, l.delta, l.unit, "labs", { date: l.latest.date, from: l.previous?.date, to: l.latest.date }));
    push(num(`lab.${l.biomarker}.pct`, `${l.biomarker}, percent change`, l.pct, "%", "labs", { date: l.latest.date, from: l.previous?.date, to: l.latest.date }));
  }
  p.interventions.forEach((iv, i) => {
    if (!iv.impact) return;
    const x = { from: iv.start, to: iv.end ?? to };
    for (const r of iv.impact.rows) {
      const metric = r.metric === "symptomSeverity" ? undefined : (r.metric as MetricKey);
      const track: TrackKey = r.metric === "symptomSeverity" ? "symptoms" : "biometrics";
      push(num(`intervention.${i}.${r.metric}.before`, `${r.label} before ${iv.name}`, r.before, r.unit, track, { ...x, metric }));
      push(num(`intervention.${i}.${r.metric}.after`, `${r.label} after ${iv.name} started`, r.after, r.unit, track, { ...x, metric }));
      push(num(`intervention.${i}.${r.metric}.delta`, `${r.label}, change after ${iv.name} started`, r.delta, r.unit, track, { ...x, metric }));
    }
    push({ id: `intervention.${i}.start`, label: `${iv.name}${iv.dose ? ` ${iv.dose}` : ""}, recorded start`, value: iv.start, unit: "", track: "interventions", date: iv.start });
  });
  return f;
}
