import { describe, expect, it } from "vitest";
import { buildStory, dayDate, START_DAY } from "./story";
import { flagFor } from "./domain";

const anchor = new Date("2026-12-18T00:00:00Z");
const story = buildStory(anchor);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const wearDays = (from: number, to: number) =>
  story.wearables.filter((w) => {
    const d = Math.round((w.date.getTime() - dayDate(anchor, 1).getTime()) / 864e5) + 1;
    return d >= from && d <= to;
  });
const sweats = (from: number, to: number) => {
  const out: number[] = [];
  for (let d = from; d <= to; d++) {
    const t = dayDate(anchor, d).getTime();
    const s = story.symptoms.find((x) => x.date.getTime() === t && x.symptomType === "night_sweats");
    out.push(s ? s.severity : 0);
  }
  return mean(out);
};

describe("buildStory", () => {
  it("has 120 daily wearable rows from Aug 21 to Dec 18", () => {
    expect(story.wearables).toHaveLength(120);
    expect(story.wearables[0].date.toISOString().slice(0, 10)).toBe("2026-08-21");
    expect(story.wearables[119].date.toISOString().slice(0, 10)).toBe("2026-12-18");
    expect(START_DAY).toBe(61);
  });

  it("HRV and deep sleep decline in days 1-60 then recover", () => {
    const hrv = (a: number, b: number) => mean(wearDays(a, b).map((w) => w.hrv));
    const deep = (a: number, b: number) => mean(wearDays(a, b).map((w) => w.deepSleepMinutes));
    expect(hrv(1, 30) - hrv(41, 60)).toBeGreaterThanOrEqual(5);
    expect(hrv(101, 120) - hrv(41, 60)).toBeGreaterThanOrEqual(5);
    expect(deep(1, 10)).toBeGreaterThan(deep(41, 60));
    expect(deep(101, 120)).toBeGreaterThan(deep(41, 60));
  });

  it("night sweats rise then fall", () => {
    expect(sweats(41, 60)).toBeGreaterThan(sweats(1, 20));
    expect(sweats(41, 60)).toBeGreaterThan(sweats(101, 120));
  });

  it("labs: ferritin declines, estradiol fluctuates, flags consistent", () => {
    const fer = story.labs
      .filter((l) => l.biomarker === "Ferritin" && l.testDate < dayDate(anchor, START_DAY))
      .sort((a, b) => a.testDate.getTime() - b.testDate.getTime());
    expect(fer.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < fer.length; i++) expect(fer[i].value).toBeLessThan(fer[i - 1].value);
    const est = story.labs.filter((l) => l.biomarker === "Estradiol");
    expect(est.length).toBeGreaterThanOrEqual(4);
    const vals = est.map((l) => l.value);
    expect(Math.max(...vals) / Math.min(...vals)).toBeGreaterThanOrEqual(3);
    for (const l of story.labs) expect(l.flag).toBe(flagFor(l.value, l.refLow, l.refHigh));
  });

  it("starts estradiol patch and progesterone on day 61, open-ended", () => {
    const start = dayDate(anchor, 61).getTime();
    const patch = story.interventions.find((i) => i.name === "Estradiol patch");
    const prog = story.interventions.find((i) => i.name === "Micronized progesterone");
    expect(patch?.dose).toBe("0.05 mg");
    expect(patch?.startDate.getTime()).toBe(start);
    expect(patch?.endDate).toBeNull();
    expect(prog?.startDate.getTime()).toBe(start);
    expect(prog?.endDate).toBeNull();
  });

  it("includes short symptom notes on some days", () => {
    const noted = story.symptoms.filter((x) => x.notes);
    expect(noted.length).toBeGreaterThanOrEqual(5);
    for (const n of noted) expect((n.notes as string).length).toBeLessThanOrEqual(140);
  });

  it("is deterministic with integer severities 1-5", () => {
    expect(buildStory(anchor)).toEqual(story);
    for (const s of story.symptoms) {
      expect(Number.isInteger(s.severity)).toBe(true);
      expect(s.severity).toBeGreaterThanOrEqual(1);
      expect(s.severity).toBeLessThanOrEqual(5);
    }
  });
});
