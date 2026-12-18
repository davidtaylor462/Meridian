import { describe, expect, it } from "vitest";
import { computeAnalytics } from "./analytics";
import { buildBrief } from "./brief";
import type { DayPoint, Timeline } from "./timeline";

const add = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const days: DayPoint[] = Array.from({ length: 60 }, (_, i) => {
  const sym = i >= 30 && i % 2 === 0 ? [{ type: "night_sweats" as const, severity: 4, cycleBleeding: false, notes: null, triggers: [] }] : [];
  return { date: add("2026-12-18", i - 59), sleepMinutes: 420, deepSleepMinutes: i < 30 ? 70 : 50, rhr: 60, hrv: i < 30 ? 50 : 38, tempDeviation: 0.1,
    symptomMax: sym.length ? 4 : null, symptomsByType: sym.length ? { night_sweats: 4 } : {}, symptoms: sym, bleeding: false };
});
const tl: Timeline = {
  days,
  labs: [
    { date: "2026-09-01", biomarker: "Ferritin", value: 40, unit: "ng/mL", refLow: 30, refHigh: 200, flag: "normal" },
    { date: "2026-12-01", biomarker: "Ferritin", value: 28, unit: "ng/mL", refLow: 30, refHigh: 200, flag: "low" },
    { date: "2026-12-01", biomarker: "TSH", value: 2, unit: "mIU/L", refLow: 0.4, refHigh: 4, flag: "normal" },
  ],
  interventions: [
    { id: "a", name: "Magnesium", dose: "300 mg", category: "supplement", start: "2026-08-01", end: "2026-10-01", notes: null },
    { id: "b", name: "Estradiol patch", dose: "0.05 mg", category: "hrt", start: "2026-11-01", end: null, notes: null },
  ],
  profile: { id: "p", reproductiveStage: "perimenopause", birthYear: 1980, surgicalHistory: ["Appendectomy"], familyRisks: ["Osteoporosis (mother)"], notes: "Prefers morning visits" },
};
const make = (over = {}) => buildBrief({ payload: computeAnalytics(tl, 30), timeline: tl, focus: "general", questions: ["q1", "q2", "q3"], questionsSource: "deterministic", note: null, now: new Date("2026-12-18T10:00:00Z"), ...over });

describe("buildBrief", () => {
  it("fills patient context from the profile, with an approximate age", () => {
    const b = make();
    expect(b.context).toMatchObject({ stage: "perimenopause", stageLabel: "Perimenopause", approxAge: 46, surgicalHistory: ["Appendectomy"], familyRisks: ["Osteoporosis (mother)"], notes: "Prefers morning visits" });
    expect(b.period).toMatchObject({ from: "2026-11-19", to: "2026-12-18" });
    expect(b.focusLabel).toBe("General visit");
  });
  it("lists current interventions first, then past ones, with recorded dates", () => {
    const b = make();
    expect(b.interventions.map((i) => [i.name, i.status])).toEqual([["Estradiol patch", "current"], ["Magnesium", "past"]]);
    expect(b.interventions[1]).toMatchObject({ start: "2026-08-01", end: "2026-10-01", dose: "300 mg" });
  });
  it("summarises top symptoms with severity, peak and direction", () => {
    const s = make().symptoms[0];
    expect(s).toMatchObject({ type: "night_sweats", daysLogged: 15, avgSeverity: 4, peak: 4, direction: "up" });
  });
  it("gives baseline vs recent wearable averages", () => {
    const w = make().wearables;
    expect(w.find((r) => r.key === "hrv")).toMatchObject({ label: "HRV", recent: 38, prior: 50, delta: -12 });
    expect(w.map((r) => r.key)).toEqual(["sleepMinutes", "deepSleepMinutes", "hrv", "rhr", "tempDeviation"]);
  });
  it("lists labs with flagged results first, including reference text and delta", () => {
    const l = make().labs;
    expect(l.map((x) => x.biomarker)).toEqual(["Ferritin", "TSH"]);
    expect(l[0]).toMatchObject({ latest: 28, flag: "low", reference: "30–200", previous: 40, delta: -12 });
    expect(l[1].reference).toBe("0.4–4");
  });
  it("passes questions through with their source and any note", () => {
    const b = make({ questions: ["a", "b", "c", "d"], questionsSource: "ai", note: "n" });
    expect(b.questions).toEqual(["a", "b", "c", "d"]);
    expect(b.questionsSource).toBe("ai");
    expect(b.note).toBe("n");
    expect(b.disclaimer).toMatch(/not medical advice/i);
  });
  it("handles a missing profile and empty data", () => {
    const empty: Timeline = { days: [], labs: [], interventions: [], profile: null };
    const b = buildBrief({ payload: computeAnalytics(empty, 30), timeline: empty, focus: "lab_review", questions: [], questionsSource: "deterministic", note: null, now: new Date("2026-12-18T10:00:00Z") });
    expect(b.hasData).toBe(false);
    expect(b.context.stage).toBeNull();
    expect(b.symptoms).toEqual([]);
  });
});
