import { describe, expect, it } from "vitest";
import { computeAnalytics, payloadFacts } from "./analytics";
import type { DayPoint, InterventionBar, LabPin, Timeline } from "./timeline";

const TO = "2026-12-18";
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

function day(date: string, p: Partial<DayPoint> & { sym?: [string, number, string[]?][] } = {}): DayPoint {
  const { sym = [], ...rest } = p;
  const symptoms = sym.map(([type, severity, triggers]) => ({ type: type as never, severity, cycleBleeding: false, notes: null, triggers: triggers ?? [] }));
  const byType: Record<string, number> = {};
  for (const s of symptoms) byType[s.type] = Math.max(byType[s.type] ?? 0, s.severity);
  return {
    date, sleepMinutes: null, deepSleepMinutes: null, rhr: null, hrv: null, tempDeviation: null,
    symptomMax: symptoms.length ? Math.max(...symptoms.map((s) => s.severity)) : null,
    symptomsByType: byType, symptoms, bleeding: false, ...rest,
  };
}
/** n consecutive days ending at TO; fn gets the index from the start (0) to the end (n-1). */
const series = (n: number, fn: (i: number, date: string) => Partial<DayPoint> & { sym?: [string, number, string[]?][] }) =>
  Array.from({ length: n }, (_, i) => { const date = addDays(TO, i - (n - 1)); return day(date, fn(i, date)); });
const tl = (days: DayPoint[], extra: Partial<Timeline> = {}): Timeline => ({ days, labs: [], interventions: [], profile: null, ...extra });

describe("computeAnalytics: window and wearable shifts", () => {
  it("builds recent and prior windows ending on the last day with data", () => {
    const p = computeAnalytics(tl(series(70, () => ({ hrv: 40 }))), 30);
    expect(p.hasData).toBe(true);
    expect(p.window).toEqual({ days: 30, from: "2026-11-19", to: TO, priorFrom: "2026-10-20", priorTo: "2026-11-18" });
  });
  it("computes averages, delta and percent change against the prior window", () => {
    const days = series(60, (i) => ({ hrv: i < 30 ? 50 : 40, rhr: i < 30 ? 60 : 66 }));
    const p = computeAnalytics(tl(days), 30);
    expect(p.wearables.hrv).toMatchObject({ recent: 40, prior: 50, delta: -10, pct: -20, recentDays: 30, priorDays: 30 });
    expect(p.wearables.rhr.delta).toBe(6);
    expect(p.wearables.rhr.pct).toBeCloseTo(10);
  });
  it("leaves the comparison null without prior data or with a zero baseline", () => {
    const p1 = computeAnalytics(tl(series(30, () => ({ hrv: 40 }))), 30);
    expect(p1.wearables.hrv).toMatchObject({ recent: 40, prior: null, delta: null, pct: null });
    const p2 = computeAnalytics(tl(series(60, (i) => ({ tempDeviation: i < 30 ? 0 : 0.3 }))), 30);
    expect(p2.wearables.tempDeviation).toMatchObject({ prior: 0, delta: 0.3, pct: null });
  });
  it("copes with an empty timeline", () => {
    const p = computeAnalytics(tl([]), 90);
    expect(p.hasData).toBe(false);
    expect(p.symptoms).toEqual([]);
    expect(payloadFacts(p)).toEqual([]);
  });
});

describe("computeAnalytics: symptoms, triggers, associations", () => {
  it("summarises frequency, severity, peak and direction per symptom", () => {
    const days = series(60, (i) => (i >= 30 && i % 2 === 0 ? { sym: [["night_sweats", i === 40 ? 5 : 3]] } : i < 30 && i % 5 === 0 ? { sym: [["night_sweats", 2]] } : {}));
    const s = computeAnalytics(tl(days), 30).symptoms.find((x) => x.type === "night_sweats")!;
    expect(s.daysLogged).toBe(15);
    expect(s.peak).toBe(5);
    expect(s.peakDate).toBe(addDays(TO, 40 - 59));
    expect(s.avgSeverity).toBeCloseTo((14 * 3 + 5) / 15);
    expect(s.priorDaysLogged).toBe(6);
    expect(s.priorAvgSeverity).toBe(2);
    expect(s.direction).toBe("up");
  });
  it("compares symptom severity on trigger days with other logged days", () => {
    const days = series(30, (i) => ({ sym: [["mood", i % 3 === 0 ? 4 : 2, i % 3 === 0 ? ["alcohol"] : []]] }));
    const t = computeAnalytics(tl(days), 30).triggers.find((x) => x.trigger === "alcohol")!;
    expect(t.days).toBe(10);
    expect(t.avgWith).toBe(4);
    expect(t.avgWithout).toBe(2);
  });
  it("finds next-day symptom association with low deep-sleep nights, flagged as association data only", () => {
    // deep sleep 30..59 minutes; the lowest quarter are followed by severity 4, the rest by 1.
    const days = series(40, (i) => ({ deepSleepMinutes: 30 + (i % 30), sym: [["fatigue", 1]] }));
    const lowDays = new Set(days.filter((d) => d.deepSleepMinutes! <= 30 + 7).map((d) => d.date));
    const adj = days.map((d, idx) => (idx > 0 && lowDays.has(days[idx - 1].date) ? day(d.date, { deepSleepMinutes: d.deepSleepMinutes, sym: [["fatigue", 4]] }) : d));
    const a = computeAnalytics(tl(adj), 30).associations.find((x) => x.kind === "low_deep_sleep_next_day_symptoms");
    expect(a).toBeDefined();
    expect(a!.avgOn).toBeGreaterThan(a!.avgOff);
    expect(a!.nOn).toBeGreaterThanOrEqual(3);
  });
  it("omits associations with fewer than 3 days in a group", () => {
    const days = series(30, (i) => ({ tempDeviation: i === 5 ? 1 : 0, sym: [["night_sweats", 2]] }));
    expect(computeAnalytics(tl(days), 30).associations.filter((x) => x.kind === "high_temperature_vasomotor")).toEqual([]);
  });
});

const lab = (date: string, biomarker: string, value: number, flag: LabPin["flag"] = "normal"): LabPin => ({ date, biomarker, value, unit: "ng/mL", refLow: 30, refHigh: 100, flag });
const iv = (p: Partial<InterventionBar>): InterventionBar => ({ id: "i1", name: "Estradiol patch", dose: "0.05 mg", category: "hrt", start: "2026-11-01", end: null, notes: null, ...p });

describe("computeAnalytics: comparison coverage", () => {
  it("withholds comparisons when the prior period has too little data", () => {
    // 120 days of data, 90-day window: the prior period has only 30 tracked days (< half of 90).
    const days = series(120, () => ({ hrv: 40, sym: [["mood", 3]] }));
    const p = computeAnalytics(tl(days), 90);
    expect(p.wearables.hrv).toMatchObject({ recent: 40, prior: null, delta: null, pct: null });
    expect(p.symptoms[0].direction).toBe("insufficient");
    expect(p.symptoms[0].priorAvgSeverity).toBeNull();
    expect(p.symptoms[0].priorDaysLogged).toBe(0);
    expect(payloadFacts(p).some((f) => f.id === "symptom.mood.priorDays")).toBe(false);
  });
  it("normalises symptom burden by tracked days, so a shorter prior period is not read as 'higher'", () => {
    const days = series(45, () => ({ sym: [["mood", 3]] })); // prior has 15 tracked days (exactly half)
    expect(computeAnalytics(tl(days), 30).symptoms[0].direction).toBe("steady");
  });
  it("gives no percent change for temperature deviation", () => {
    const days = series(60, (i) => ({ tempDeviation: i < 30 ? -0.2 : 0.2 }));
    const t = computeAnalytics(tl(days), 30).wearables.tempDeviation;
    expect(t.delta).toBeCloseTo(0.4);
    expect(t.pct).toBeNull();
  });
});

describe("computeAnalytics: labs and interventions", () => {
  it("reports latest value, previous draw, delta and flag per biomarker; a single draw has no delta", () => {
    const labs = [lab("2026-09-01", "Ferritin", 40), lab("2026-12-01", "Ferritin", 28, "low"), lab("2026-12-01", "TSH", 2)];
    const p = computeAnalytics(tl(series(10, () => ({ hrv: 40 })), { labs }), 30);
    const f = p.labs.find((l) => l.biomarker === "Ferritin")!;
    expect(f).toMatchObject({ draws: 2, delta: -12, pct: -30 });
    expect(f.latest).toMatchObject({ date: "2026-12-01", value: 28, flag: "low" });
    expect(f.previous).toMatchObject({ date: "2026-09-01", value: 40 });
    expect(p.labs.find((l) => l.biomarker === "TSH")).toMatchObject({ previous: null, delta: null, pct: null });
  });
  it("keeps labs and interventions dated after the last wearable or check-in day", () => {
    const p = computeAnalytics(tl(series(10, () => ({ hrv: 40 })), { labs: [lab("2027-01-05", "Ferritin", 40)], interventions: [iv({ id: "late", start: "2027-01-02" })] }), 30);
    expect(p.labs.map((l) => l.biomarker)).toEqual(["Ferritin"]);
    expect(p.interventions.map((i) => i.id)).toEqual(["late"]);
  });
  it("does not compute a change between draws reported in different units", () => {
    const labs = [{ ...lab("2026-09-01", "Vitamin D", 40), unit: "ng/mL" }, { ...lab("2026-12-01", "Vitamin D", 100), unit: "nmol/L" }];
    const v = computeAnalytics(tl(series(10, () => ({ hrv: 40 })), { labs }), 30).labs[0];
    expect(v).toMatchObject({ delta: null, pct: null });
    expect(v.previous).not.toBeNull();
  });
  it("includes before/after only when both sides have at least 7 days", () => {
    const days = series(60, (i) => ({ deepSleepMinutes: i < 30 ? 50 : 70, hrv: 40 }));
    const start = days[30].date;
    const p = computeAnalytics(tl(days, { interventions: [iv({ start }), iv({ id: "i2", name: "New", start: addDays(TO, -2) })] }), 30);
    const a = p.interventions.find((x) => x.id === "i1")!;
    expect(a.active).toBe(true);
    expect(a.impact!.rows.find((r) => r.metric === "deepSleepMinutes")).toMatchObject({ before: 50, after: 70, delta: 20 });
    expect(p.interventions.find((x) => x.id === "i2")!.impact).toBeNull();
  });
});

describe("payloadFacts", () => {
  it("exposes unique ids whose values come straight from the payload", () => {
    const days = series(60, (i) => ({ hrv: i < 30 ? 50 : 40, sym: [["mood", 3]] }));
    const p = computeAnalytics(tl(days, { labs: [lab("2026-12-01", "Ferritin", 28, "low")] }), 30);
    const facts = payloadFacts(p);
    const ids = facts.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    const byId = new Map(facts.map((f) => [f.id, f]));
    expect(byId.get("wearable.hrv.recent")).toMatchObject({ value: 40, unit: "ms", track: "biometrics", metric: "hrv" });
    expect(byId.get("wearable.hrv.pct")!.value).toBeCloseTo(-20);
    expect(byId.get("symptom.mood.avg")).toMatchObject({ value: 3, track: "symptoms" });
    expect(byId.get("lab.Ferritin.latest")).toMatchObject({ value: 28, date: "2026-12-01", track: "labs" });
    expect(byId.get("scale.severityMax")!.value).toBe(5);
  });
});
