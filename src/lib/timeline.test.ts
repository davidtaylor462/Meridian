import { describe, expect, it } from "vitest";
import { sliceRange, buildTimeline, type DayPoint, type Timeline } from "./timeline";

const iso = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
const day = (i: number, over: Partial<DayPoint> = {}): DayPoint => ({
  date: iso(i),
  sleepMinutes: 420,
  deepSleepMinutes: 60,
  rhr: 60,
  hrv: 40,
  tempDeviation: 0,
  symptomMax: null,
  symptomsByType: {},
  symptoms: [],
  bleeding: false,
  ...over,
});
const fixture = (n: number): Timeline => ({
  profile: null,
  days: Array.from({ length: n }, (_, i) => day(i)),
  labs: [
    { date: iso(0), biomarker: "Ferritin", value: 50, unit: "ng/mL", refLow: 30, refHigh: 200, flag: "normal" },
    { date: iso(n - 1), biomarker: "TSH", value: 2, unit: "mIU/L", refLow: null, refHigh: null, flag: "normal" },
  ],
  interventions: [
    { id: "a", name: "Open ended", dose: null, category: "hrt", start: iso(5), end: null, notes: null },
    { id: "b", name: "Old", dose: null, category: "supplement", start: iso(0), end: iso(3), notes: null },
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
    const empty: Timeline = { days: [], labs: [], interventions: [], profile: null };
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
    expect(t.days[0].sleepMinutes).toBe(420);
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
    const s = sliceRange({ days, labs: [], interventions: [], profile: null }, 30);
    expect(s.days).toHaveLength(20);
    expect(s.days[0].date).toBe(iso(100));
  });
});

describe("phase 2 data shape", () => {
  const w = (date: Date) => ({ date, source: "Oura", sleepMinutes: 420, deepSleepMinutes: 60, rhr: 60, hrv: 40, tempDeviation: 0 });
  const d0 = new Date(Date.UTC(2026, 0, 1));

  it("sliceRange supports 14 and all", () => {
    expect(sliceRange(fixture(120), 14).days).toHaveLength(14);
    expect(sliceRange(fixture(120), "all").days).toHaveLength(120);
    expect(sliceRange(fixture(120), "all").labs).toHaveLength(2);
  });

  it("collects symptom entries with notes and bleeding", () => {
    const t = buildTimeline({
      wearables: [w(d0)],
      symptoms: [
        { date: d0, symptomType: "night_sweats", severity: 4, cycleBleeding: true, notes: "Woke twice" },
        { date: d0, symptomType: "fatigue", severity: 2, cycleBleeding: false, notes: null },
      ],
      labs: [],
      interventions: [],
    });
    expect(t.days[0].symptoms).toEqual([
      { type: "night_sweats", severity: 4, cycleBleeding: true, notes: "Woke twice", triggers: [] },
      { type: "fatigue", severity: 2, cycleBleeding: false, notes: null, triggers: [] },
    ]);
    expect(t.days[0].bleeding).toBe(true);
    expect(t.days[0].deepSleepMinutes).toBe(60);
  });

  it("parses the profile and tolerates bad JSON", () => {
    const base = { id: "p1", reproductiveStage: "perimenopause", birthYear: 1980, notes: null };
    const ok = buildTimeline({
      wearables: [], symptoms: [], labs: [], interventions: [],
      profile: { ...base, surgicalHistory: '["Tubal ligation"]', familyRisks: '["A","B"]' },
    });
    expect(ok.profile?.surgicalHistory).toEqual(["Tubal ligation"]);
    expect(ok.profile?.familyRisks).toEqual(["A", "B"]);
    const bad = buildTimeline({
      wearables: [], symptoms: [], labs: [], interventions: [],
      profile: { ...base, surgicalHistory: "not json", familyRisks: "{}" },
    });
    expect(bad.profile?.surgicalHistory).toEqual([]);
    expect(bad.profile?.familyRisks).toEqual([]);
    expect(buildTimeline({ wearables: [], symptoms: [], labs: [], interventions: [] }).profile).toBeNull();
  });
});

describe("phase 3 data shape", () => {
  const d0 = new Date(Date.UTC(2026, 0, 1));
  it("parses symptom triggers JSON and tolerates bad values", () => {
    const t = buildTimeline({
      wearables: [],
      symptoms: [
        { date: d0, symptomType: "mood", severity: 2, triggers: '["caffeine","travel"]' },
        { date: d0, symptomType: "fatigue", severity: 3, triggers: "oops" },
        { date: d0, symptomType: "joint_pain", severity: 1, triggers: null },
      ],
      labs: [],
      interventions: [],
    });
    expect(t.days[0].symptoms.map((x) => x.triggers)).toEqual([["caffeine", "travel"], [], []]);
  });
  it("passes the lab name through", () => {
    const t = buildTimeline({
      wearables: [],
      symptoms: [],
      labs: [{ testDate: d0, biomarker: "TSH", value: 2, unit: "mIU/L", refLow: 0.4, refHigh: 4, flag: "normal", labName: "Quest" }],
      interventions: [],
    });
    expect(t.labs[0].labName).toBe("Quest");
  });
  it("keeps null wearable metrics as null", () => {
    const t = buildTimeline({
      wearables: [{ date: d0, source: "Garmin", sleepMinutes: 400, deepSleepMinutes: null, rhr: 58, hrv: null, tempDeviation: null }],
      symptoms: [],
      labs: [],
      interventions: [],
    });
    expect(t.days[0]).toMatchObject({ sleepMinutes: 400, deepSleepMinutes: null, rhr: 58, hrv: null, tempDeviation: null });
  });
});
