import { describe, expect, it } from "vitest";
import { sliceRange, buildTimeline, type DayPoint, type Timeline } from "./timeline";
import { beforeAfter } from "./insights";

const iso = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
const day = (i: number, over: Partial<DayPoint> = {}): DayPoint => ({
  date: iso(i),
  sleepHours: 7,
  deepSleepHours: 1,
  rhr: 60,
  hrv: 40,
  tempDeviation: 0,
  symptomMax: null,
  symptomsByType: {},
  ...over,
});
const fixture = (n: number): Timeline => ({
  days: Array.from({ length: n }, (_, i) => day(i)),
  labs: [
    { date: iso(0), biomarker: "Ferritin", value: 50, unit: "ng/mL", refLow: 30, refHigh: 200, flag: "normal" },
    { date: iso(n - 1), biomarker: "TSH", value: 2, unit: "mIU/L", refLow: null, refHigh: null, flag: "normal" },
  ],
  interventions: [
    { id: "a", name: "Open ended", dose: null, category: "hrt", start: iso(5), end: null },
    { id: "b", name: "Old", dose: null, category: "supplement", start: iso(0), end: iso(3) },
  ],
});

describe("sliceRange", () => {
  it("returns exactly the last 30 days", () => {
    const s = sliceRange(fixture(120), 30);
    expect(s.days).toHaveLength(30);
    expect(s.days[29].date).toBe(iso(119));
  });
  it("keeps open-ended interventions in every range and drops ones that ended earlier", () => {
    for (const r of [30, 90, 120] as const) {
      const names = sliceRange(fixture(120), r).interventions.map((i) => i.name);
      expect(names).toContain("Open ended");
    }
    expect(sliceRange(fixture(120), 30).interventions.map((i) => i.name)).not.toContain("Old");
  });
  it("excludes labs outside the window", () => {
    expect(sliceRange(fixture(120), 30).labs.map((l) => l.biomarker)).toEqual(["TSH"]);
  });
  it("returns what exists when data is shorter than the range", () => {
    expect(sliceRange(fixture(10), 120).days).toHaveLength(10);
  });
  it("handles an empty timeline", () => {
    const empty: Timeline = { days: [], labs: [], interventions: [] };
    expect(sliceRange(empty, 30)).toEqual(empty);
  });
});

describe("buildTimeline", () => {
  it("aggregates symptoms per day: max severity, per-type, null when none", () => {
    const d0 = new Date(Date.UTC(2026, 0, 1));
    const d1 = new Date(Date.UTC(2026, 0, 2));
    const w = (date: Date) => ({ date, source: "Oura", sleepMinutes: 420, deepSleepMinutes: 60, rhr: 60, hrv: 40, tempDeviation: 0.1 });
    const t = buildTimeline({
      wearables: [w(d0), w(d1)],
      symptoms: [
        { date: d0, symptomType: "night_sweats", severity: 4 },
        { date: d0, symptomType: "fatigue", severity: 2 },
      ],
      labs: [],
      interventions: [],
    });
    expect(t.days[0].symptomMax).toBe(4);
    expect(t.days[0].symptomsByType).toEqual({ night_sweats: 4, fatigue: 2 });
    expect(t.days[0].sleepHours).toBe(7);
    expect(t.days[1].symptomMax).toBeNull();
  });
});

describe("review fixes", () => {
  it("keeps symptoms logged on days with no wearable row", () => {
    const d0 = new Date(Date.UTC(2026, 0, 1));
    const d1 = new Date(Date.UTC(2026, 0, 2));
    const t = buildTimeline({
      wearables: [{ date: d0, source: "Oura", sleepMinutes: 420, deepSleepMinutes: 60, rhr: 60, hrv: 40, tempDeviation: 0 }],
      symptoms: [{ date: d1, symptomType: "hot_flash", severity: 3 }],
      labs: [],
      interventions: [],
    });
    expect(t.days.map((d) => d.date)).toEqual(["2026-01-01", "2026-01-02"]);
    expect(t.days[1].hrv).toBeNull();
    expect(t.days[1].symptomMax).toBe(3);
  });
  it("sliceRange covers calendar days, not row count, when wearable data has gaps", () => {
    const days = [...Array.from({ length: 10 }, (_, i) => day(i)), ...Array.from({ length: 20 }, (_, i) => day(100 + i))];
    const s = sliceRange({ days, labs: [], interventions: [] }, 30);
    expect(s.days).toHaveLength(20);
    expect(s.days[0].date).toBe(iso(100));
  });
  it("beforeAfter reports how many days each side really has", () => {
    const days = Array.from({ length: 5 }, (_, i) => day(i));
    const r = beforeAfter(days, iso(2), 30);
    expect(r[0].beforeDays).toBe(2);
    expect(r[0].afterDays).toBe(3);
  });
});

describe("beforeAfter", () => {
  it("averages windows around the split, ignoring nulls (no symptom log counts as 0)", () => {
    const days = Array.from({ length: 6 }, (_, i) =>
      day(i, { hrv: i < 3 ? 30 : 40, symptomMax: i === 0 ? 4 : null }),
    );
    days[1].hrv = null;
    const r = beforeAfter(days, iso(3), 3);
    const hrv = r.find((x) => x.metric === "hrv")!;
    expect(hrv.before).toBe(30);
    expect(hrv.after).toBe(40);
    const sym = r.find((x) => x.metric === "symptomMax")!;
    expect(sym.before).toBeCloseTo(4 / 3);
    expect(sym.after).toBe(0);
  });
  it("returns [] when one side has no data", () => {
    expect(beforeAfter([day(0), day(1)], iso(5), 3)).toEqual([]);
  });
});
