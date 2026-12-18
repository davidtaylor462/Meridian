import { describe, expect, it } from "vitest";
import { addMovingAverage, toRows, xTicks, describeLab } from "./series";
import type { DayPoint, LabPin } from "./timeline";

const day = (date: string, over: Partial<DayPoint> = {}): DayPoint => ({
  date, sleepHours: 7, deepSleepHours: 1, rhr: 60, hrv: 40, tempDeviation: 0,
  symptomMax: null, symptomsByType: {}, ...over,
});

describe("toRows", () => {
  it("adds a UTC timestamp and treats unlogged symptoms as 0", () => {
    const [r] = toRows([day("2026-01-02", { symptomsByType: { night_sweats: 3 }, symptomMax: 3 }), ]);
    expect(r.ts).toBe(Date.UTC(2026, 0, 2));
    expect(r.nightSweats).toBe(3);
    const [q] = toRows([day("2026-01-03")]);
    expect(q.symptomMax).toBe(0);
    expect(q.nightSweats).toBe(0);
  });
});

describe("addMovingAverage", () => {
  it("averages a centered window, skipping nulls, never NaN", () => {
    const rows = toRows([
      day("2026-01-01", { hrv: 10 }), day("2026-01-02", { hrv: null }), day("2026-01-03", { hrv: 30 }),
    ]);
    const out = addMovingAverage(rows, ["hrv"], 3);
    expect(out[1].hrv_ma).toBe(20);
    expect(out[0].hrv_ma).toBe(10);
    for (const r of out) expect(Number.isNaN(r.hrv_ma)).toBe(false);
  });
  it("is null when the whole window is null", () => {
    const rows = toRows([day("2026-01-01", { hrv: null })]);
    expect(addMovingAverage(rows, ["hrv"], 3)[0].hrv_ma).toBeNull();
  });
});

describe("xTicks", () => {
  it("steps by weeks for short ranges, starting at the first day", () => {
    const t = xTicks(Date.UTC(2026, 0, 1), Date.UTC(2026, 0, 30), 7);
    expect(t[0]).toBe(Date.UTC(2026, 0, 1));
    expect(t[1] - t[0]).toBe(7 * 864e5);
    expect(t[t.length - 1]).toBeLessThanOrEqual(Date.UTC(2026, 0, 30));
  });
});

describe("describeLab", () => {
  const lab = (over: Partial<LabPin>): LabPin => ({
    date: "2026-01-01", biomarker: "Ferritin", value: 28, unit: "ng/mL", refLow: 30, refHigh: 200, flag: "low", ...over,
  });
  it("describes position relative to the reference range, observationally", () => {
    expect(describeLab(lab({}))).toBe("Ferritin 28 ng/mL, below the reference range (30–200)");
    expect(describeLab(lab({ value: 250, flag: "high" }))).toContain("above the reference range");
    expect(describeLab(lab({ value: 50, flag: "normal" }))).toContain("within the reference range");
  });
  it("copes with missing reference bounds", () => {
    expect(describeLab(lab({ refLow: null, refHigh: null, flag: "normal" }))).toBe("Ferritin 28 ng/mL, no reference range recorded");
  });
});
