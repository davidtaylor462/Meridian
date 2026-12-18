import { z } from "zod";
import { DATA_STREAMS, DELETE_PHRASE } from "./data-controls";
import { INTERVENTION_CATEGORIES, SYMPTOM_TYPES, TRIGGERS } from "./domain";
import { NOTICE_VERSION } from "./notice";

const validDate = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** `YYYY-MM-DD`, and a real calendar date. */
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD.")
  .refine(validDate, "That is not a real calendar date.");

// Allow one day of slack so a local "today" is never rejected for users ahead of the server's UTC date.
const notFuture = (s: string) => s <= new Date(Date.now() + 864e5).toISOString().slice(0, 10);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer.`)
    .nullish()
    .transform((v) => (v ? v : null));

// ---------------------------------------------------------------- labs

/** What Claude is asked to return. Kept free of regex/refinements so it is a plain JSON schema. */
export const labExtractionSchema = z.object({
  reportDate: z.string().describe("Collection or report date printed on the document, formatted YYYY-MM-DD"),
  labName: z.string().nullable().describe("Name of the laboratory or clinic that issued the report, if printed"),
  results: z.array(
    z.object({
      biomarker: z.string().describe("Analyte name exactly as printed"),
      value: z.number().describe("Numeric result"),
      unit: z.string().describe("Unit exactly as printed; empty string if none"),
      refLow: z.number().nullable().describe("Lower reference bound if a range is printed, else null"),
      refHigh: z.number().nullable().describe("Upper reference bound if a range is printed, else null"),
      flag: z.enum(["low", "normal", "high"]).nullable().describe("Flag printed on the report (L/H), else null"),
    }),
  ),
});
export type LabExtraction = z.infer<typeof labExtractionSchema>;

const labResultSchema = z
  .object({
    biomarker: z.string().trim().min(1, "Enter a biomarker name.").max(60),
    value: z.number("Enter a number."),
    unit: z.string().trim().max(20),
    refLow: z.number().nullable(),
    refHigh: z.number().nullable(),
    flag: z.enum(["low", "normal", "high"]).nullish(),
  })
  .refine((r) => r.refLow === null || r.refHigh === null || r.refLow <= r.refHigh, {
    path: ["refHigh"],
    message: "Upper bound must be at least the lower bound.",
  });

export const labSaveSchema = z
  .object({
    reportDate: isoDate,
    labName: optionalText(80),
    results: z.array(labResultSchema).min(1, "Add at least one result.").max(100),
  })
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    v.results.forEach((r, i) => {
      const k = r.biomarker.toLowerCase();
      if (seen.has(k)) ctx.addIssue({ code: "custom", path: ["results", i, "biomarker"], message: "Duplicate biomarker in this report." });
      seen.add(k);
    });
  });
export type LabSave = z.infer<typeof labSaveSchema>;

// ------------------------------------------------------------ wearables

const metricInt = (min: number, max: number) => z.number().int().min(min).max(max).nullable();

export const wearableRowSchema = z
  .object({
    date: isoDate,
    sleepMinutes: metricInt(0, 1440),
    deepSleepMinutes: metricInt(0, 1440),
    rhr: metricInt(20, 250),
    hrv: z.number().min(0).max(500).nullable(),
    tempDeviation: z.number().min(-10).max(10).nullable(),
  })
  .refine((r) => [r.sleepMinutes, r.deepSleepMinutes, r.rhr, r.hrv, r.tempDeviation].some((v) => v !== null), {
    message: "Row has no metric values.",
  })
  .refine((r) => r.sleepMinutes === null || r.deepSleepMinutes === null || r.deepSleepMinutes <= r.sleepMinutes, {
    path: ["deepSleepMinutes"],
    message: "Deep sleep cannot exceed total sleep.",
  });
export type WearableRow = z.infer<typeof wearableRowSchema>;

export const wearableImportSchema = z
  .object({
    source: z.string().trim().min(1, "Enter a source name.").max(40),
    rows: z.array(wearableRowSchema).min(1, "No rows to import.").max(3650, "At most 3,650 rows per import."),
  })
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    v.rows.forEach((r, i) => {
      if (seen.has(r.date)) ctx.addIssue({ code: "custom", path: ["rows", i, "date"], message: "This date appears more than once in the import." });
      seen.add(r.date);
    });
  });
export type WearableImport = z.infer<typeof wearableImportSchema>;

// ------------------------------------------------------------- symptoms

export const checkInSchema = z
  .object({
    date: isoDate.refine(notFuture, "Choose today or an earlier date."),
    entries: z
      .array(z.object({ type: z.enum(SYMPTOM_TYPES), severity: z.number().int().min(1, "Severity is 1 to 5.").max(5, "Severity is 1 to 5.") }))
      .max(SYMPTOM_TYPES.length),
    cycleBleeding: z.boolean(),
    triggers: z.array(z.enum(TRIGGERS)).max(TRIGGERS.length),
    notes: optionalText(500),
  })
  .superRefine((v, ctx) => {
    const types = new Set<string>();
    v.entries.forEach((e, i) => {
      if (types.has(e.type)) ctx.addIssue({ code: "custom", path: ["entries", i, "type"], message: "Each symptom can be logged once per day." });
      types.add(e.type);
    });
    // An empty check-in clears the day; bleeding, triggers or notes need at least one symptom to attach to.
    if (v.entries.length === 0 && (v.cycleBleeding || v.triggers.length > 0 || v.notes)) {
      ctx.addIssue({ code: "custom", path: ["entries"], message: "Select at least one symptom." });
    }
    if (new Set(v.triggers).size !== v.triggers.length) ctx.addIssue({ code: "custom", path: ["triggers"], message: "Duplicate trigger." });
  });
export type CheckIn = z.infer<typeof checkInSchema>;

// --------------------------------------------------------- interventions

const interventionBase = {
  name: z.string().trim().min(1, "Enter a name.").max(80),
  category: z.enum(INTERVENTION_CATEGORIES),
  dose: optionalText(60),
  startDate: isoDate,
  endDate: isoDate.nullish().transform((v) => v ?? null),
  notes: optionalText(500),
};

const createIntervention = z
  .object({ action: z.literal("create"), ...interventionBase })
  .refine((v) => v.endDate === null || v.endDate >= v.startDate, { path: ["endDate"], message: "End date must be on or after the start date." });

export const interventionActionSchema = z.discriminatedUnion("action", [
  createIntervention,
  z.object({ action: z.literal("end"), id: z.string().min(1, "Missing intervention."), endDate: isoDate }),
  z.object({
    action: z.literal("change_dose"),
    id: z.string().min(1, "Missing intervention."),
    effectiveDate: isoDate,
    newDose: z.string().trim().min(1, "Enter the new dose.").max(60),
  }),
]);
export type InterventionAction = z.infer<typeof interventionActionSchema>;

// ---------------------------------------------------------- intelligence

import { BRIEF_FOCUS, INSIGHT_CATEGORIES } from "./domain";
import type { WindowDays } from "./analytics";

const windowDays = z
  .number("Choose 30, 90 or 120 days.")
  .refine((v) => v === 30 || v === 90 || v === 120, "Choose 30, 90 or 120 days.")
  .transform((v) => v as WindowDays);

export const analyzeRequestSchema = z.object({ windowDays });
export const briefRequestSchema = z.object({ windowDays, focus: z.enum(BRIEF_FOCUS, "Choose one of the listed focus areas.").default("general") });

/** What Claude is asked to return. Plain schema (no refinements) so it is a simple JSON schema. */
export const insightsAiSchema = z.object({
  insights: z.array(
    z.object({
      title: z.string().describe("Short, neutral title"),
      category: z.enum(INSIGHT_CATEGORIES),
      observation: z.string().describe("One to three sentences describing the pattern; every number must appear in the cited facts"),
      citationIds: z.array(z.string()).describe("Fact ids from the provided facts list that support the observation"),
      questionsForClinician: z.array(z.string()).describe("One or two questions the person could ask at a visit"),
    }),
  ),
});
export type InsightsAi = z.infer<typeof insightsAiSchema>;

export const briefQuestionsAiSchema = z.object({
  questions: z.array(z.string()).describe("Three to five visit questions; every number must appear in the facts list"),
});
export type BriefQuestionsAi = z.infer<typeof briefQuestionsAiSchema>;

// ---- Privacy controls (Phase 5)
export const deleteRequestSchema = z.discriminatedUnion("scope", [
  z.object({ scope: z.literal("stream"), stream: z.enum(DATA_STREAMS) }),
  z.object({ scope: z.literal("all"), confirm: z.literal(DELETE_PHRASE, { error: `Type ${DELETE_PHRASE} to confirm.` }) }),
  z.object({ scope: z.literal("account"), confirm: z.literal(DELETE_PHRASE, { error: `Type ${DELETE_PHRASE} to confirm.` }) }),
]);
export type DeleteRequest = z.infer<typeof deleteRequestSchema>;

export const settingsRequestSchema = z.object({ aiEnabled: z.boolean() });
export const consentRequestSchema = z.object({ notice: z.literal(NOTICE_VERSION, { error: "That notice version is not current." }) });
export const exportQuerySchema = z
  .object({ format: z.enum(["json", "csv"]).default("json"), stream: z.enum(DATA_STREAMS).optional() })
  .refine((q) => q.format === "json" || !!q.stream, { path: ["stream"], message: "Choose which data to export as CSV." });

