import { describe, expect, it } from "vitest";
import { biomarkerHistory, dayDetail, groupLabPanels, interventionImpact, normalizeSeries } from "./analysis";
import { toRows } from "./series";
import type { DayPoint, InterventionBar, LabPin, Timeline } from "./timeline";

const iso = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
const day = (i: number, over: Partial<DayPoint> = {}): DayPoint => ({
  date: iso(i), sleepMinutes: 420, deepSleepMinutes: 60, rhr: 60, hrv: 30, tempDeviation: 0,
  symptomMax: null, symptomsByType: {}, symptoms: [], bleeding: false, ...over,
});
const lab = (date: string, biomarker: string, value: number): LabPin => ({
  date, biomarker, value, unit: "u", refLow: 1, refHigh: 10, flag: "normal",
});
const iv = (over: Partial<InterventionBar> = {}): InterventionBar => ({
  id: "x", name: "Patch", dose: "0.05 mg", category: "hrt", start: iso(30), end: null, notes: null, ...over,
});

describe("groupLabPanels / biomarkerHistory", () => {
  const labs = [lab("2026-01-05", "TSH", 2), lab("2026-01-05", "Ferritin", 50), lab("2026-01-20", "TSH", 3)];
  it("groups labs sharing a date into one panel, ascending", () => {
    const p = groupLabPanels([...labs].reverse());
    expect(p.map((x) => x.date)).toEqual(["2026-01-05", "2026-01-20"]);
    expect(p[0].results).toHaveLength(2);
  });
  it("returns one biomarker's draws in date order", () => {
    expect(biomarkerHistory(labs, "TSH")).toEqual([
      { date: "2026-01-05", value: 2 },
      { date: "2026-01-20", value: 3 },
    ]);
    expect(biomarkerHistory(labs, "Ferritin")).toHaveLength(1);
  });
});

describe("dayDetail", () => {
  const t: Timeline = {
    profile: null,
    days: [day(0), day(1)],
    labs: [lab(iso(1), "TSH", 2)],
    interventions: [iv({ id: "a", start: iso(0), end: iso(1) }), iv({ id: "b", start: iso(1), end: null })],
  };
  it("lists active interventions (inclusive bounds), labs and the day", () => {
    const d = dayDetail(t, iso(1));
    expect(d.day?.date).toBe(iso(1));
    expect(d.activeInterventions.map((i) => i.id)).toEqual(["a", "b"]);
    expect(d.labs).toHaveLength(1);
  });
  it("excludes an intervention after its end date", () => {
    expect(dayDetail(t, iso(2)).activeInterventions.map((i) => i.id)).toEqual(["b"]);
  });
  it("returns day: null for a date with no data", () => {
    expect(dayDetail(t, iso(50)).day).toBeNull();
  });
});

describe("interventionImpact", () => {
  const days = [
    ...Array.from({ length: 30 }, (_, i) => day(i, { hrv: 30, deepSleepMinutes: 50, symptomMax: 4 })),
    ...Array.from({ length: 30 }, (_, i) => day(30 + i, { hrv: 36, deepSleepMinutes: 65, symptomMax: i < 15 ? 2 : null })),
  ];
  const row = (r: ReturnType<typeof interventionImpact>, m: string) => r.rows.find((x) => x.metric === m)!;

  it("compares 30 days before with all days from the start", () => {
    const r = interventionImpact(days, iv());
    expect(r.beforeDays).toBe(30);
    expect(r.afterDays).toBe(30);
    expect(row(r, "hrv")).toMatchObject({ before: 30, after: 36, delta: 6, pct: 20 });
    expect(row(r, "deepSleepMinutes")).toMatchObject({ before: 50, after: 65, delta: 15, pct: 30 });
    // unlogged symptom days count as 0: after = (15*2 + 15*0)/30 = 1
    expect(row(r, "symptomSeverity")).toMatchObject({ before: 4, after: 1, delta: -3, pct: -75 });
  });
  it("limits the after side to the end date of an ended intervention", () => {
    expect(interventionImpact(days, iv({ end: iso(39) })).afterDays).toBe(10);
  });
  it("uses only the days that exist when fewer than 30 precede the start", () => {
    const r = interventionImpact(days, iv({ start: iso(5) }));
    expect(r.beforeDays).toBe(5);
    expect(r.afterDays).toBe(55);
  });
  it("gives nulls (not NaN) with no data before the start", () => {
    const r = interventionImpact(days, iv({ start: iso(0) }));
    expect(r.beforeDays).toBe(0);
    for (const x of r.rows) {
      expect(x.before).toBeNull();
      expect(x.delta).toBeNull();
      expect(x.pct).toBeNull();
    }
  });
  it("has null percent when the before average is 0", () => {
    const zero = [day(0, { symptomMax: null }), day(1, { symptomMax: 3 })];
    const r = interventionImpact(zero, iv({ start: iso(1) }), 30);
    expect(row(r, "symptomSeverity")).toMatchObject({ before: 0, after: 3, delta: 3, pct: null });
  });
});

describe("normalizeSeries", () => {
  it("min-max scales to 0..1, constant to 0.5, null stays null", () => {
    const rows = toRows([day(0, { hrv: 10, rhr: 60 }), day(1, { hrv: null, rhr: 60 }), day(2, { hrv: 30, rhr: 60 })]);
    const out = normalizeSeries(rows, ["hrv", "rhr"]);
    expect(out.map((r) => r.hrv_n)).toEqual([0, null, 1]);
    expect(out.map((r) => r.rhr_n)).toEqual([0.5, 0.5, 0.5]);
  });
});
