import { describe, expect, it } from "vitest";
import { computeAnalytics, payloadFacts, type Fact } from "./analytics";
import { deterministicInsights, guardAiInsights, inspectTarget, questionsFromInsights, textIsGrounded } from "./insights";
import type { DayPoint, Timeline } from "./timeline";

const TO = "2026-12-18";
const add = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const mk = (i: number, n: number, p: Partial<DayPoint> = {}, sym: [string, number, string[]?][] = []): DayPoint => {
  const symptoms = sym.map(([type, severity, triggers]) => ({ type: type as never, severity, cycleBleeding: false, notes: null, triggers: triggers ?? [] }));
  return { date: add(TO, i - (n - 1)), sleepMinutes: null, deepSleepMinutes: null, rhr: null, hrv: null, tempDeviation: null,
    symptomMax: symptoms.length ? Math.max(...symptoms.map((s) => s.severity)) : null,
    symptomsByType: Object.fromEntries(symptoms.map((s) => [s.type, s.severity])), symptoms, bleeding: false, ...p };
};
const story = (): Timeline => {
  const n = 60;
  const days = Array.from({ length: n }, (_, i) => mk(i, n, { hrv: i < 30 ? 50 : 38, deepSleepMinutes: i < 30 ? 70 : 50 },
    i >= 30 && i % 2 === 0 ? [["night_sweats", 4, i % 4 === 0 ? ["alcohol"] : []]] : i % 6 === 0 ? [["night_sweats", 2]] : []));
  return {
    days,
    labs: [
      { date: "2026-09-01", biomarker: "Ferritin", value: 40, unit: "ng/mL", refLow: 30, refHigh: 200, flag: "normal" },
      { date: "2026-12-01", biomarker: "Ferritin", value: 28, unit: "ng/mL", refLow: 30, refHigh: 200, flag: "low" },
    ],
    interventions: [{ id: "i1", name: "Estradiol patch", dose: "0.05 mg", category: "hrt", start: days[30].date, end: null, notes: null }],
    profile: null,
  };
};
const setup = (t = story()) => { const p = computeAnalytics(t, 30); return { p, facts: payloadFacts(p) }; };

describe("deterministicInsights", () => {
  it("produces observational cards across categories, each citing real facts", () => {
    const { p, facts } = setup();
    const cards = deterministicInsights(p, facts);
    expect(new Set(cards.map((c) => c.category))).toEqual(new Set(["sleep_biometrics", "symptom_pattern", "lab_trajectory", "intervention_shift"]));
    const ids = new Set(facts.map((f) => f.id));
    for (const c of cards) {
      expect(c.source).toBe("deterministic");
      expect(c.citations.length).toBeGreaterThan(0);
      for (const f of c.citations) expect(ids.has(f.id)).toBe(true);
      expect(c.questionsForClinician.length).toBeGreaterThan(0);
      expect(c.windowDays).toBe(30);
    }
    const hrv = cards.find((c) => c.category === "sleep_biometrics")!;
    expect(hrv.observation).toContain("HRV");
    expect(hrv.observation).toContain("38.0");
    expect(hrv.observation).toContain("50.0");
    expect(cards.find((c) => c.category === "lab_trajectory")!.observation).toMatch(/Ferritin.*28/);
  });
  it("keeps acronyms capitalised and avoids repeated words in the intervention card", () => {
    const { p, facts } = setup();
    const iv = deterministicInsights(p, facts).find((c) => c.category === "intervention_shift")!;
    expect(iv.observation).toContain("HRV averaged");
    expect(iv.observation).not.toMatch(/\bhrv\b/);
    expect(iv.observation).not.toMatch(/average symptom severity averaged/i);
  });
  it("never uses diagnostic or treatment-change wording", () => {
    const { p, facts } = setup();
    for (const c of deterministicInsights(p, facts)) {
      const text = [c.title, c.observation, ...c.questionsForClinician].join(" ");
      expect(text).not.toMatch(/diagnos|you should|recommend|increase your|decrease your|stop taking/i);
    }
  });
  it("returns no cards when there is no data, and none for flat data", () => {
    expect(deterministicInsights(...(() => { const x = setup({ days: [], labs: [], interventions: [], profile: null }); return [x.p, x.facts] as const; })())).toEqual([]);
    const flat = { days: Array.from({ length: 60 }, (_, i) => mk(i, 60, { hrv: 40, rhr: 60, deepSleepMinutes: 60, tempDeviation: 0 })), labs: [], interventions: [], profile: null };
    const { p, facts } = setup(flat);
    expect(deterministicInsights(p, facts).filter((c) => c.category === "sleep_biometrics")).toEqual([]);
  });
});

describe("inspectTarget", () => {
  const f = (p: Partial<Fact>): Fact => ({ id: "x", label: "x", value: 1, unit: "", track: "biometrics", ...p });
  it("picks tracks, metrics and the smallest preset covering the earliest cited date", () => {
    const t = inspectTarget([f({ track: "biometrics", metric: "hrv", from: add(TO, -40), to: TO }), f({ track: "symptoms", date: add(TO, -5) })], TO);
    expect(t.range).toBe(90);
    expect(t.tracks.sort()).toEqual(["biometrics", "symptoms"]);
    expect(t.metrics).toEqual(["hrv"]);
  });
  it("uses 'all' beyond 120 days and 30 when nothing is dated", () => {
    expect(inspectTarget([f({ track: "labs", date: add(TO, -200) })], TO).range).toBe("all");
    expect(inspectTarget([f({})], TO).range).toBe(30);
  });
});

describe("guardAiInsights", () => {
  const { p, facts } = setup();
  const ai = (o: Partial<{ title: string; category: string; observation: string; citationIds: string[]; questionsForClinician: string[] }>) => ({
    insights: [{ title: "HRV lower", category: "sleep_biometrics", observation: "HRV averaged 38.0 ms recently versus 50.0 ms in the prior period.", citationIds: ["wearable.hrv.recent", "wearable.hrv.prior"], questionsForClinician: ["Is the HRV change worth discussing?"], ...o }],
  });
  const run = (o = {}) => guardAiInsights(ai(o) as never, facts, p);

  it("accepts a grounded insight and resolves citations from the payload", () => {
    const r = run();
    expect(r.insights).toHaveLength(1);
    expect(r.insights[0].citations.map((c) => c.value)).toEqual([38, 50]);
    expect(r.insights[0].source).toBe("ai");
    expect(r.insights[0].inspect.metrics).toContain("hrv");
  });
  it("drops insights citing unknown fact ids or none", () => {
    expect(run({ citationIds: ["wearable.hrv.recent", "made.up"] }).insights).toHaveLength(0);
    expect(run({ citationIds: [] }).insights).toHaveLength(0);
    expect(run({ citationIds: ["made.up"] }).dropped).toBe(1);
  });
  it("drops insights containing a number that is not in the facts, but allows dates, rounding, percentages and sign-flipped values", () => {
    expect(run({ observation: "HRV averaged 41.5 ms recently." }).insights).toHaveLength(0);
    const more = ["wearable.hrv.recent", "wearable.hrv.prior", "wearable.hrv.delta", "wearable.hrv.pct"];
    expect(run({ observation: "Since 2026-11-19 HRV averaged 38 ms, down 24% from 50 ms.", citationIds: more }).insights).toHaveLength(1);
    expect(run({ observation: "HRV fell by 12.0 ms (24%).", citationIds: more }).insights).toHaveLength(1);
    expect(run({ observation: "HRV fell by 13 ms.", citationIds: more }).insights).toHaveLength(0);
  });
  it("ignores digits inside product and test names", () => {
    const named: Fact[] = [
      { id: "lab.d3.latest", label: "Vitamin D3, latest", value: 40, unit: "ng/mL", track: "labs" },
      { id: "lab.a1c.latest", label: "HbA1c, latest", value: 5.2, unit: "%", track: "labs" },
    ];
    expect(textIsGrounded("Vitamin D3 was 40 ng/mL and HbA1c was 5.2 %.", named)).toBe(true);
    // The same digits are not free when no cited fact carries that name.
    expect(textIsGrounded("Vitamin D3 was 40 ng/mL.", named.slice(1))).toBe(false);
  });
  it("drops diagnostic or treatment-change language in text and questions", () => {
    expect(run({ observation: "This pattern suggests you have perimenopause; HRV averaged 38 ms." }).insights).toHaveLength(0);
    expect(run({ observation: "HRV averaged 38 ms; you should increase your estradiol dose." }).insights).toHaveLength(0);
    expect(run({ questionsForClinician: ["Should I stop taking my patch?"] }).insights).toHaveLength(0);
    const mixed = run({ questionsForClinician: ["Should I stop taking my patch?", "Is the HRV change worth discussing?"] });
    expect(mixed.insights[0].questionsForClinician).toEqual(["Is the HRV change worth discussing?"]);
  });
});

describe("guard hardening", () => {
  const { p, facts } = setup();
  const run = (observation: string, citationIds = ["wearable.hrv.recent", "wearable.hrv.prior"], questionsForClinician = ["Is the HRV change worth discussing?"]) =>
    guardAiInsights({ insights: [{ title: "HRV", category: "sleep_biometrics", observation, citationIds, questionsForClinician }] } as never, facts, p).insights.length;

  it("only accepts numbers from the cited facts, not from any fact", () => {
    expect(run("HRV averaged 38.0 ms versus 50.0 ms.")).toBe(1);
    expect(run("HRV averaged 38.0 ms versus 50.0 ms, down 24%.")).toBe(0); // pct fact not cited
    expect(run("HRV averaged 38.0 ms, with a peak of 7.")).toBe(0);
  });
  it("only accepts dates that appear in the cited facts", () => {
    expect(run("HRV averaged 38.0 ms since 2026-11-19.")).toBe(1);
    expect(run("HRV averaged 38.0 ms on 2025-01-01.")).toBe(0);
  });
  it("rejects number words, bare decimals, full-width digits and letter-attached digits", () => {
    for (const t of ["HRV averaged 38.0 ms on one in three nights.", "HRV dropped twice.", "HRV doubled.", "HRV averaged .7 ms.", "HRV averaged ７ ms.", "HRV averaged 38.0 ms, x2 the usual."]) expect(run(t)).toBe(0);
  });
  it("rejects treatment-change advice and causal or diagnostic framing in many phrasings", () => {
    for (const t of [
      "Consider reducing the patch.", "It may be worth trying a lower dose.", "Should my estradiol dose be increased?", "You could ask about pausing HRT.",
      "This pattern is typical of perimenopause.", "This may reflect iron deficiency.", "Hot flashes are caused by poor sleep.", "You might want to stop the supplement.",
    ]) expect(run(`HRV averaged 38.0 ms. ${t}`)).toBe(0);
  });
  it("accepts natural observational wording that older patterns wrongly rejected", () => {
    for (const t of [
      "Since the start of estradiol, deep sleep rose.", "This is not a diagnosis.", "HRV was lower after the estradiol patch was started.",
      "There was an increase in night sweats after the patch.", "Night sweats reduced after the patch started.",
    ]) expect(run(`HRV averaged 38.0 ms. ${t}`)).toBe(1);
    expect(run("HRV averaged 38.0 ms.", undefined, ["Could we use part of a 15-minute visit to look at this?"])).toBe(1);
  });
});

describe("deterministic cards", () => {
  it("pass the same guard against their own citations", () => {
    const { p, facts } = setup();
    for (const c of deterministicInsights(p, facts)) {
      const scope = [...c.citations, ...facts.filter((f) => f.id === "window.days" || f.id === "scale.severityMax")];
      expect(textIsGrounded(`${c.title}. ${c.observation}`, scope), c.observation).toBe(true);
      for (const q of c.questionsForClinician) expect(textIsGrounded(q, scope), q).toBe(true);
    }
  });
  it("does not emit an association card unless the difference is meaningful", () => {
    const n = 40;
    const days = Array.from({ length: n }, (_, i) => mk(i, n, { deepSleepMinutes: 30 + (i % 30) }, [["fatigue", 2]]));
    const { p, facts } = setup({ days, labs: [], interventions: [], profile: null });
    expect(p.associations.length).toBeGreaterThan(0);
    expect(deterministicInsights(p, facts).filter((c) => c.title === "Deep sleep and next-day symptoms")).toEqual([]);
  });
  it("does not describe symptoms as having an unlogged prior period when there is no prior data", () => {
    const days = Array.from({ length: 30 }, (_, i) => mk(i, 30, {}, [["mood", 3]]));
    const { p, facts } = setup({ days, labs: [], interventions: [], profile: null });
    const card = deterministicInsights(p, facts).find((c) => c.category === "symptom_pattern")!;
    expect(card.observation).not.toMatch(/prior period/i);
  });
});

describe("inspectTarget: window and scale facts", () => {
  it("do not switch on tracks or metrics", () => {
    const t = inspectTarget([{ id: "window.days", label: "w", value: 30, unit: "days", track: "biometrics", from: add(TO, -29), to: TO }, { id: "symptom.mood.avg", label: "m", value: 3, unit: "", track: "symptoms", from: add(TO, -29), to: TO }], TO);
    expect(t.tracks).toEqual(["symptoms"]);
  });
});

describe("questionsFromInsights", () => {
  it("returns 3 to 5 questions, ordered by focus, padded when data is thin", () => {
    const { p, facts } = setup();
    const cards = deterministicInsights(p, facts);
    const labs = questionsFromInsights(cards, "lab_review", 5);
    expect(labs.length).toBeGreaterThanOrEqual(3);
    expect(labs.length).toBeLessThanOrEqual(5);
    expect(labs[0]).toMatch(/Ferritin/);
    const base = cards[0];
    const dupes = [
      { ...base, category: "intervention_shift" as const, questionsForClinician: ["iv one"] },
      { ...base, category: "intervention_shift" as const, questionsForClinician: ["iv two"] },
      { ...base, category: "symptom_pattern" as const, questionsForClinician: ["symptom one"] },
      { ...base, category: "lab_trajectory" as const, questionsForClinician: ["lab one"] },
    ];
    expect(questionsFromInsights(dupes, "perimenopause_hrt", 3)).toEqual(["iv one", "symptom one", "lab one"]);
    const thin = questionsFromInsights([], "general", 5);
    expect(thin.length).toBeGreaterThanOrEqual(3);
  });
});
