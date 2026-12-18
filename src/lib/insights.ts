import type { MetricKey, TrackKey } from "../components/timeline/theme";
import { SYMPTOM_NAMES, type AnalyticsPayload, type Fact, type WearableKey, type WindowDays } from "./analytics";
import type { BriefFocus, InsightCategory } from "./domain";
import type { InsightsAi } from "./schemas";

export type InspectRange = 14 | 30 | 90 | 120 | "all";
export interface InspectTarget {
  range: InspectRange;
  tracks: TrackKey[];
  metrics: MetricKey[];
}
export interface Insight {
  windowDays: WindowDays;
  category: InsightCategory;
  title: string;
  observation: string;
  citations: Fact[];
  questionsForClinician: string[];
  inspect: InspectTarget;
  source: "ai" | "deterministic";
}

const MS = 864e5;
const dayNum = (d: string) => Date.parse(`${d}T00:00:00Z`) / MS;

/** Which range, tracks and metrics to show so the cited data is visible on the timeline. */
export function inspectTarget(facts: Fact[], lastDate: string): InspectTarget {
  const dates = facts.flatMap((f) => [f.from, f.date, f.to]).filter((d): d is string => !!d);
  const earliest = dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : null;
  const span = earliest ? dayNum(lastDate) - dayNum(earliest) + 1 : 0;
  const range: InspectRange = !earliest ? 30 : ([14, 30, 90, 120] as const).find((p) => p >= span) ?? "all";
  const shown = facts.filter((f) => !f.id.startsWith("window.") && !f.id.startsWith("scale."));
  return {
    range,
    tracks: [...new Set(shown.map((f) => f.track))],
    metrics: [...new Set(shown.map((f) => f.metric).filter((m): m is MetricKey => !!m))],
  };
}

// ------------------------------------------------------------------ guard

const DOSE_NOUN = "(?:dose|doses|dosage|dosing|patch|hrt|hormone therapy|medication|estradiol|progesterone|supplement|treatment|prescription|regimen)";
const CHANGE_STEM = "(?:increas|decreas|reduc|rais|lower|adjust|chang|paus|stopp?|discontinu|taper|switch|skip|titrat|doubl|halv)\\w*";
const ACTION_STEM = "(?:start|stop|paus|reduc|increas|decreas|lower|rais|try|add|switch|adjust|chang|skip|taper)\\w*";

const FORBIDDEN: RegExp[] = [
  /\bdiagnos/i,
  // naming a condition as the explanation
  /\b(suggests?|indicates?|consistent with|signs? of|points? to)\b[^.]{0,40}\b(perimenopause|menopause|disease|disorder|syndrome|deficien\w+|diabetes|thyroid|anemi\w+|osteoporosis)/i,
  /\b(typical of|characteristic of|indicative of|symptomatic of|a sign of|reflects?|reflecting|caused by|due to|because of|results? from|leads? to|explained by)\b/i,
  /\byou (have|likely have|may have|probably have) (?!logged|recorded|noted|entered|imported)/i,
  // telling the person what to do, or suggesting a treatment change
  /\byou (should|must|need to|ought to)\b/i,
  new RegExp(`\\b(?:i|we|you|they)\\s+(?:could|might|may|can|would)\\s+(?:also\\s+|want to\\s+)?(?:ask about\\s+)?${ACTION_STEM}`, "i"),
  new RegExp(`\\b(?:consider|try|trying|think about|ask about|explore|look into|discuss)\\s+(?:a\\s+|the\\s+|my\\s+)?${CHANGE_STEM}[^.?!]{0,40}\\b${DOSE_NOUN}\\b`, "i"),
  new RegExp(`\\bshould\\b[^.?!]{0,60}\\b${DOSE_NOUN}\\b`, "i"),
  /\bshould i\b[^?]*\b(stop|start|increase|decrease|change|take|switch|adjust|skip)\b/i,
  new RegExp(`\\b(?:could|might|may|would|can|need)\\b[^.?!]{0,30}\\b${CHANGE_STEM}[^.?!]{0,30}\\b${DOSE_NOUN}\\b`, "i"),
  new RegExp(`\\b(?:could|might|may|would|can|needs? to)\\b[^.?!]{0,40}\\b${DOSE_NOUN}\\b[^.?!]{0,30}\\b${CHANGE_STEM}`, "i"),
  /\b(?:lower|higher|different|smaller|larger|bigger|stronger|weaker)\s+(?:dose|dosage|strength)\b/i,
  // an imperative verb aimed at a treatment, unless it is used as a noun ("an increase in ... the patch")
  new RegExp(`(?<!\\b(?:an?|the|this|that|any|no|some)\\s)\\b(?:increase|decrease|adjust|stop|pause|switch|skip|double|halve|discontinue|taper|titrate)\\b[^.?!]{0,30}\\b${DOSE_NOUN}\\b`, "i"),
];

const NEGATED_DISCLAIMER = /(?:\bnot|n't)\s+(?:a\s+|an\s+|constitute\s+)*(?:diagnos\w*|medical advice)/gi;
const NUMBER_WORDS = /\b(?:zero|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|half|halved|doubled?|doubles|tripled?|twice|thrice|dozen|one in|one out of)\b/i;
const ISO_DATE = /\d{4}-\d{2}-\d{2}/g;
const NAMED = /[A-Za-z]+\d+[A-Za-z]*/g; // D3, HbA1c, B12
const NUMBER = /(?:\d+\.\d+|\.\d+|\d+)/g;
const ALWAYS_ALLOWED = new Set([15]); // "a 15-minute visit" appears in the prompt itself

/** Lower-case the first letter for mid-sentence use, keeping acronyms such as HRV intact. */
const lowerFirst = (l: string) => (/^[A-Z]{2,}/.test(l) ? l : l.charAt(0).toLowerCase() + l.slice(1));
const CONTEXT_IDS = new Set(["window.days", "scale.severityMax"]);

const decimalsOf = (s: string) => (s.includes(".") ? s.split(".")[1].length : 0);
const round = (v: number, d: number) => Math.round(Math.abs(v) * 10 ** d) / 10 ** d;

/**
 * True when the text has no forbidden wording, no number words, and every number and date in it comes from
 * the given facts (pass only the facts the text cites).
 */
export function textIsGrounded(raw: string, facts: Fact[]): boolean {
  const text = raw.normalize("NFKC").replace(NEGATED_DISCLAIMER, " ");
  if (FORBIDDEN.some((r) => r.test(text)) || NUMBER_WORDS.test(text)) return false;

  const values: number[] = [];
  const allowed = new Set<number>(ALWAYS_ALLOWED);
  const dates = new Set<string>();
  const named = new Set<string>();
  for (const f of facts) {
    if (typeof f.value === "number") values.push(f.value);
    else dates.add(f.value);
    for (const d of [f.date, f.from, f.to]) if (d) dates.add(d);
    for (const t of f.label.match(NAMED) ?? []) named.add(t.toLowerCase());
    // Doses in a recorded intervention name (e.g. "0.05 mg") may be repeated.
    if (f.id.startsWith("intervention.") && f.id.endsWith(".start")) {
      for (const n of f.label.replace(NAMED, " ").match(NUMBER) ?? []) allowed.add(Number(n));
    }
  }

  for (const d of text.match(ISO_DATE) ?? []) if (!dates.has(d)) return false;
  const stripped = text.replace(ISO_DATE, " ").replace(NAMED, (t) => (named.has(t.toLowerCase()) ? " " : t));
  for (const tok of stripped.match(NUMBER) ?? []) {
    const n = Number(tok);
    if (allowed.has(n)) continue;
    const d = decimalsOf(tok);
    if (!values.some((v) => round(v, d) === n)) return false;
  }
  return true;
}

export function guardAiInsights(ai: InsightsAi, facts: Fact[], p: AnalyticsPayload): { insights: Insight[]; dropped: number } {
  const byId = new Map(facts.map((f) => [f.id, f]));
  const out: Insight[] = [];
  let dropped = 0;
  for (const raw of ai.insights) {
    const cited = raw.citationIds.map((id) => byId.get(id));
    if (cited.length === 0 || cited.some((c) => !c)) { dropped += 1; continue; }
    const citations = cited as Fact[];
    // Numbers and dates must come from the facts this insight actually cites (plus the window length).
    const scope = [...citations, ...facts.filter((f) => CONTEXT_IDS.has(f.id))];
    const questions = raw.questionsForClinician.filter((q) => textIsGrounded(q, scope));
    if (!textIsGrounded(`${raw.title}. ${raw.observation}`, scope) || questions.length === 0) { dropped += 1; continue; }
    out.push({
      windowDays: p.window.days, category: raw.category, title: raw.title.trim(), observation: raw.observation.trim(),
      citations, questionsForClinician: questions, inspect: inspectTarget(citations, p.window.to), source: "ai",
    });
  }
  return { insights: out, dropped };
}

// ---------------------------------------------------------- deterministic

const WEARABLE_TEXT: Partial<Record<WearableKey, { label: string; unit: string; digits: number }>> = {
  hrv: { label: "HRV", unit: "ms", digits: 1 },
  rhr: { label: "Resting heart rate", unit: "bpm", digits: 1 },
  deepSleepMinutes: { label: "Deep sleep", unit: "min per night", digits: 0 },
  tempDeviation: { label: "Temperature deviation", unit: "°C", digits: 2 },
};

export function deterministicInsights(p: AnalyticsPayload, facts: Fact[]): Insight[] {
  if (!p.hasData) return [];
  const byId = new Map(facts.map((f) => [f.id, f]));
  const cite = (...ids: string[]) => ids.map((i) => byId.get(i)).filter((f): f is Fact => !!f);
  const win = p.window.days;
  const out: Insight[] = [];
  const add = (category: InsightCategory, title: string, observation: string, ids: string[], questions: string[]) => {
    const citations = cite(...ids, "window.days");
    out.push({ windowDays: win, category, title, observation, citations, questionsForClinician: questions, inspect: inspectTarget(citations, p.window.to), source: "deterministic" });
  };
  const word = (v: number) => (v > 0 ? "higher" : "lower");

  // Intervention before/after
  p.interventions.forEach((iv, i) => {
    if (!iv.impact) return;
    const name = `${iv.name}${iv.dose ? ` ${iv.dose}` : ""}`;
    const parts: string[] = [];
    const ids = [`intervention.${i}.start`];
    for (const r of iv.impact.rows) {
      if (r.before === null || r.after === null) continue;
      const digits = r.metric === "hrv" ? 1 : r.metric === "symptomSeverity" ? 1 : 0;
      parts.push(`${r.metric === "symptomSeverity" ? "daily symptom severity" : lowerFirst(r.label)} averaged ${r.after.toFixed(digits)} ${r.unit} afterwards versus ${r.before.toFixed(digits)} before`);
      ids.push(`intervention.${i}.${r.metric}.before`, `intervention.${i}.${r.metric}.after`);
    }
    if (parts.length === 0) return;
    add("intervention_shift", `Before and after ${iv.name}`,
      `Since ${name} was recorded as started on ${iv.start}, ${parts.join("; ")}. This compares recorded timing only; other changes in the same period may also be involved.`,
      ids, [`Could we look at my records from before and after ${name} together and talk through what they show?`]);
  });

  // Symptoms
  const top = p.symptoms.slice(0, 3);
  if (top.length) {
    const ids: string[] = [];
    const parts = top.map((s) => {
      const n = SYMPTOM_NAMES[s.type];
      ids.push(`symptom.${s.type}.days`, `symptom.${s.type}.avg`, `symptom.${s.type}.peak`);
      if (s.direction !== "insufficient") ids.push(`symptom.${s.type}.priorDays`, `symptom.${s.type}.priorAvg`);
      const prior = s.direction === "insufficient" ? "" : s.priorDaysLogged > 0 && s.priorAvgSeverity !== null ? `; in the prior period it was logged on ${s.priorDaysLogged} days averaging ${s.priorAvgSeverity.toFixed(1)}` : "; it was not logged in the prior period";
      return `${n} on ${s.daysLogged} of the last ${win} days, averaging ${s.avgSeverity.toFixed(1)} out of 5 (peak ${s.peak} on ${s.peakDate})${prior}`;
    });
    const lead = top[0];
    add("symptom_pattern", `Most-logged symptoms, last ${win} days`, `You logged ${parts.join(". You logged ")}.`, ids,
      [`My ${SYMPTOM_NAMES[lead.type]} averaged ${lead.avgSeverity.toFixed(1)} out of 5 on ${lead.daysLogged} days. Is this worth looking into further?`]);
  }
  for (const t of p.triggers) {
    if (t.days < 3 || t.avgWithout === null || Math.abs(t.avgWith - t.avgWithout) < 0.5) continue;
    const name = t.trigger.replaceAll("_", " ");
    add("symptom_pattern", `Days noting ${name}`,
      `On the ${t.days} logged days noting ${name}, the day's peak symptom severity averaged ${t.avgWith.toFixed(1)} out of 5, compared with ${t.avgWithout.toFixed(1)} on other logged days. This is an association in logged data and does not show a cause.`,
      [`trigger.${t.trigger}.days`, `trigger.${t.trigger}.avgWith`, `trigger.${t.trigger}.avgWithout`],
      [`I noted ${name} on ${t.days} days and my symptoms looked different on those days. Is that worth discussing?`]);
  }

  // Biometric shifts
  const shifts = (Object.keys(WEARABLE_TEXT) as WearableKey[])
    .map((k) => ({ k, s: p.wearables[k] }))
    .filter(({ k, s }) => s.recent !== null && s.prior !== null && (k === "tempDeviation" ? Math.abs(s.delta ?? 0) >= 0.1 : Math.abs(s.pct ?? 0) >= 5))
    .sort((a, b) => Math.abs(b.s.pct ?? 0) - Math.abs(a.s.pct ?? 0))
    .slice(0, 3);
  if (shifts.length) {
    const ids: string[] = [];
    const parts = shifts.map(({ k, s }, idx) => {
      const m = WEARABLE_TEXT[k]!;
      ids.push(`wearable.${k}.recent`, `wearable.${k}.prior`, ...(k === "tempDeviation" ? [`wearable.${k}.delta`] : [`wearable.${k}.pct`]));
      const change = k === "tempDeviation" ? `${Math.abs(s.delta!).toFixed(2)} °C ${word(s.delta!)}` : `${Math.abs(s.pct!).toFixed(0)}% ${word(s.delta!)}`;
      return `${idx === 0 ? m.label : lowerFirst(m.label)} averaged ${s.recent!.toFixed(m.digits)} ${m.unit} compared with ${s.prior!.toFixed(m.digits)} ${m.unit} in the prior ${win} days (${change})`;
    });
    const lead = WEARABLE_TEXT[shifts[0].k]!;
    add("sleep_biometrics", `Biometric shifts over the last ${win} days`, `Over the last ${win} days, ${parts.join(". ")}.`, ids,
      [`My ${lowerFirst(lead.label)} changed compared with the previous ${win} days. Could we talk about whether that matters alongside my symptoms?`]);
  }
  for (const a of p.associations) {
    if (a.diff < 0.5) continue; // only describe a difference that is large enough to be worth mentioning
    const sleep = a.kind === "low_deep_sleep_next_day_symptoms";
    add(sleep ? "sleep_biometrics" : "symptom_pattern",
      sleep ? "Deep sleep and next-day symptoms" : "Warmer nights and vasomotor symptoms",
      sleep
        ? `After the ${a.nOn} nights in the lowest quarter of deep sleep (at or below ${a.threshold.toFixed(1)} min), the next day's peak symptom severity averaged ${a.avgOn.toFixed(1)} out of 5, versus ${a.avgOff.toFixed(1)} on other days. This is an association and does not show a cause.`
        : `On the ${a.nOn} days with temperature deviation in the highest quarter (at or above ${a.threshold.toFixed(2)} °C), night sweats or hot flashes averaged ${a.avgOn.toFixed(1)} out of 5, versus ${a.avgOff.toFixed(1)} on other days. This is an association and does not show a cause.`,
      [`assoc.${a.kind}.on`, `assoc.${a.kind}.off`, `assoc.${a.kind}.threshold`, `assoc.${a.kind}.nOn`],
      [sleep ? "My symptoms looked heavier after nights of lighter deep sleep. Is that worth exploring?" : "My symptoms looked heavier on warmer-temperature days. Is that worth exploring?"]);
  }

  // Labs
  const notable = p.labs.filter((l) => l.latest.flag !== "normal" || Math.abs(l.pct ?? 0) >= 10).slice(0, 4);
  if (notable.length) {
    const ids: string[] = [];
    const parts = notable.map((l) => {
      ids.push(`lab.${l.biomarker}.latest`);
      const range = l.latest.refLow !== null || l.latest.refHigh !== null ? ` (printed reference range ${l.latest.refLow ?? "–"} to ${l.latest.refHigh ?? "–"})` : "";
      if (range) ids.push(`lab.${l.biomarker}.refLow`, `lab.${l.biomarker}.refHigh`);
      const flag = l.latest.flag === "normal" ? "" : `, ${l.latest.flag === "low" ? "below" : "above"} the printed range`;
      let prev = "";
      if (l.previous && l.pct !== null) {
        ids.push(`lab.${l.biomarker}.previous`, `lab.${l.biomarker}.pct`);
        prev = `; the previous draw on ${l.previous.date} was ${l.previous.value} ${l.unit} (${Math.abs(l.pct).toFixed(0)}% ${l.pct > 0 ? "higher" : "lower"} now)`;
      }
      return `${l.biomarker} was ${l.latest.value} ${l.unit} on ${l.latest.date}${range}${flag}${prev}`;
    });
    const lead = notable[0];
    add("lab_trajectory", "Lab results worth a look", `${parts.join(". ")}.`, ids,
      [`Could we review my ${lead.biomarker} result of ${lead.latest.value} ${lead.unit} on ${lead.latest.date} and how it fits with my symptoms?`]);
  }
  return out;
}

// -------------------------------------------------------------- questions

const FOCUS_ORDER: Record<BriefFocus, InsightCategory[]> = {
  general: ["symptom_pattern", "sleep_biometrics", "lab_trajectory", "intervention_shift"],
  perimenopause_hrt: ["intervention_shift", "symptom_pattern", "sleep_biometrics", "lab_trajectory"],
  sleep_fatigue: ["sleep_biometrics", "symptom_pattern", "intervention_shift", "lab_trajectory"],
  lab_review: ["lab_trajectory", "intervention_shift", "sleep_biometrics", "symptom_pattern"],
};
const PAD = [
  "Which of these patterns would be most useful for me to keep tracking before my next visit?",
  "Is there anything in my recent records you would want to look at more closely?",
  "Are there other tests or records that would help put these patterns in context?",
];

/** 3 to `max` questions, ordered by the visit focus; padded with neutral ones when data is thin. */
export function questionsFromInsights(insights: Insight[], focus: BriefFocus, max = 5): string[] {
  const order = FOCUS_ORDER[focus];
  const sorted = [...insights].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
  const out: string[] = [];
  const seen = new Set<InsightCategory>();
  // First pass: one question per category, in focus order, so the list isn't five variations of one topic.
  for (const i of sorted) {
    if (seen.has(i.category)) continue;
    seen.add(i.category);
    const q = i.questionsForClinician[0];
    if (q && !out.includes(q)) out.push(q);
  }
  for (const i of sorted) for (const q of i.questionsForClinician) if (!out.includes(q)) out.push(q);
  for (const q of PAD) if (out.length < 3) out.push(q);
  return out.slice(0, max);
}

// ------------------------------------------------------------ persistence

export interface InsightRow {
  id?: string;
  windowDays: number;
  category: string;
  title: string;
  observation: string;
  citations: string;
  questions: string;
  inspect: string;
  source: string;
  generatedAt?: Date;
}

export const insightToRow = (i: Insight): Omit<InsightRow, "id" | "generatedAt"> => ({
  windowDays: i.windowDays, category: i.category, title: i.title, observation: i.observation,
  citations: JSON.stringify(i.citations), questions: JSON.stringify(i.questionsForClinician), inspect: JSON.stringify(i.inspect), source: i.source,
});

function parseJson<T>(raw: string, fallback: T): T {
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

export type StoredInsight = Insight & { id: string; generatedAt: string };

export function rowToInsight(r: InsightRow & { id: string; generatedAt: Date }): StoredInsight {
  return {
    id: r.id, generatedAt: r.generatedAt.toISOString(), windowDays: r.windowDays as WindowDays, category: r.category as InsightCategory,
    title: r.title, observation: r.observation, citations: parseJson<Fact[]>(r.citations, []), questionsForClinician: parseJson<string[]>(r.questions, []),
    inspect: parseJson<InspectTarget>(r.inspect, { range: 30, tracks: [], metrics: [] }), source: r.source === "ai" ? "ai" : "deterministic",
  };
}
