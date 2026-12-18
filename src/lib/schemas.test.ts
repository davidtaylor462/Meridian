import { describe, expect, it } from "vitest";
import { zodErrors } from "./api";
import { canonicalBiomarker } from "./biomarkers";
import { sniffFileType } from "./file-sniff";
import { checkInSchema, interventionActionSchema, labSaveSchema, wearableImportSchema, wearableRowSchema } from "./schemas";

const lab = { biomarker: "Ferritin", value: 40, unit: "ng/mL", refLow: 30, refHigh: 200, flag: null };
const validLab = { reportDate: "2026-12-01", labName: " Quest ", results: [lab] };

describe("labSaveSchema", () => {
  it("accepts a valid report, trims and nulls blank lab name", () => {
    const r = labSaveSchema.parse({ ...validLab, labName: "  " });
    expect(r.labName).toBeNull();
    expect(labSaveSchema.parse(validLab).labName).toBe("Quest");
  });
  it("accepts null reference bounds", () => {
    expect(labSaveSchema.safeParse({ ...validLab, results: [{ ...lab, refLow: null, refHigh: null }] }).success).toBe(true);
  });
  it("rejects bad dates, empty results, NaN, inverted ranges and duplicate biomarkers", () => {
    expect(labSaveSchema.safeParse({ ...validLab, reportDate: "2026-02-31" }).success).toBe(false);
    expect(labSaveSchema.safeParse({ ...validLab, reportDate: "12/01/2026" }).success).toBe(false);
    expect(labSaveSchema.safeParse({ ...validLab, results: [] }).success).toBe(false);
    expect(labSaveSchema.safeParse({ ...validLab, results: [{ ...lab, value: Number.NaN }] }).success).toBe(false);
    const inverted = labSaveSchema.safeParse({ ...validLab, results: [{ ...lab, refLow: 10, refHigh: 5 }] });
    expect(inverted.success).toBe(false);
    if (!inverted.success) expect(Object.keys(zodErrors(inverted.error))).toContain("results.0.refHigh");
    const dup = labSaveSchema.safeParse({ ...validLab, results: [lab, { ...lab, biomarker: "ferritin" }] });
    expect(dup.success).toBe(false);
    if (!dup.success) expect(Object.keys(zodErrors(dup.error))).toContain("results.1.biomarker");
  });
});

describe("checkInSchema", () => {
  const ok = { date: "2026-12-01", entries: [{ type: "night_sweats", severity: 3 }], cycleBleeding: false, triggers: ["caffeine"], notes: "" };
  it("accepts a valid check-in and nulls blank notes", () => {
    expect(checkInSchema.parse(ok).notes).toBeNull();
  });
  it("accepts a local today that is ahead of UTC (tomorrow in UTC terms) but not later", () => {
    const d = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    expect(checkInSchema.safeParse({ ...ok, date: d(1) }).success).toBe(true);
    expect(checkInSchema.safeParse({ ...ok, date: d(2) }).success).toBe(false);
  });
  it("rejects future dates, no symptoms, bad severity, duplicates, unknown triggers, long notes", () => {
    expect(checkInSchema.safeParse({ ...ok, date: "2999-01-01" }).success).toBe(false);
    expect(checkInSchema.safeParse({ ...ok, entries: [], cycleBleeding: true }).success).toBe(false);
    expect(checkInSchema.safeParse({ ...ok, entries: [{ type: "mood", severity: 0 }] }).success).toBe(false);
    expect(checkInSchema.safeParse({ ...ok, entries: [{ type: "mood", severity: 6 }] }).success).toBe(false);
    expect(checkInSchema.safeParse({ ...ok, entries: [{ type: "mood", severity: 2 }, { type: "mood", severity: 3 }] }).success).toBe(false);
    expect(checkInSchema.safeParse({ ...ok, entries: [{ type: "nausea", severity: 2 }] }).success).toBe(false);
    expect(checkInSchema.safeParse({ ...ok, triggers: ["sugar"] }).success).toBe(false);
    expect(checkInSchema.safeParse({ ...ok, notes: "x".repeat(501) }).success).toBe(false);
  });
});

describe("check-in clearing", () => {
  it("allows an empty check-in (clears the day) when nothing else is recorded", () => {
    const empty = { date: "2026-12-01", entries: [], cycleBleeding: false, triggers: [], notes: "" };
    expect(checkInSchema.safeParse(empty).success).toBe(true);
    expect(checkInSchema.safeParse({ ...empty, notes: "x" }).success).toBe(false);
    expect(checkInSchema.safeParse({ ...empty, triggers: ["travel"] }).success).toBe(false);
  });
});

describe("wearable schemas", () => {
  const row = { date: "2026-10-03", sleepMinutes: 420, deepSleepMinutes: 60, rhr: 58, hrv: 41.2, tempDeviation: 0.1 };
  it("accepts a full row and a partial row", () => {
    expect(wearableRowSchema.safeParse(row).success).toBe(true);
    expect(wearableRowSchema.safeParse({ date: "2026-10-03", sleepMinutes: null, deepSleepMinutes: null, rhr: 58, hrv: null, tempDeviation: null }).success).toBe(true);
  });
  it("rejects out-of-range values, deep > total sleep, and rows with no values", () => {
    expect(wearableRowSchema.safeParse({ ...row, rhr: 500 }).success).toBe(false);
    expect(wearableRowSchema.safeParse({ ...row, deepSleepMinutes: 500 }).success).toBe(false);
    expect(wearableRowSchema.safeParse({ date: "2026-10-03", sleepMinutes: null, deepSleepMinutes: null, rhr: null, hrv: null, tempDeviation: null }).success).toBe(false);
    expect(wearableRowSchema.safeParse({ ...row, date: "nope" }).success).toBe(false);
  });
  it("caps import size and requires a source", () => {
    expect(wearableImportSchema.safeParse({ source: "", rows: [row] }).success).toBe(false);
    expect(wearableImportSchema.safeParse({ source: "Oura", rows: [] }).success).toBe(false);
    expect(wearableImportSchema.safeParse({ source: "Oura", rows: Array.from({ length: 3651 }, () => row) }).success).toBe(false);
  });
});

describe("interventionActionSchema", () => {
  it("validates each action", () => {
    expect(interventionActionSchema.safeParse({ action: "create", name: "Magnesium", category: "supplement", dose: "300 mg", startDate: "2026-12-01", endDate: null, notes: null }).success).toBe(true);
    expect(interventionActionSchema.safeParse({ action: "create", name: "X", category: "supplement", startDate: "2026-12-05", endDate: "2026-12-01" }).success).toBe(false);
    expect(interventionActionSchema.safeParse({ action: "create", name: "X", category: "spa", startDate: "2026-12-05" }).success).toBe(false);
    expect(interventionActionSchema.safeParse({ action: "end", id: "abc", endDate: "2026-12-10" }).success).toBe(true);
    expect(interventionActionSchema.safeParse({ action: "end", id: "", endDate: "2026-12-10" }).success).toBe(false);
    expect(interventionActionSchema.safeParse({ action: "change_dose", id: "abc", effectiveDate: "2026-12-10", newDose: "0.075 mg" }).success).toBe(true);
    expect(interventionActionSchema.safeParse({ action: "change_dose", id: "abc", effectiveDate: "2026-12-10", newDose: " " }).success).toBe(false);
    expect(interventionActionSchema.safeParse({ action: "explode" }).success).toBe(false);
  });
});

describe("zodErrors", () => {
  it("uses dotted paths and form for root issues", () => {
    const r = labSaveSchema.safeParse({ reportDate: "x", results: [{ ...lab, value: "a" }] });
    expect(r.success).toBe(false);
    if (!r.success) {
      const e = zodErrors(r.error);
      expect(e.reportDate).toBeTruthy();
      expect(e["results.0.value"]).toBeTruthy();
    }
    const n = labSaveSchema.safeParse(null);
    if (!n.success) expect(zodErrors(n.error).form).toBeTruthy();
  });
});

describe("canonicalBiomarker", () => {
  it("maps common report names to Meridian's biomarkers", () => {
    expect(canonicalBiomarker("Vitamin D, 25-Hydroxy")).toBe("Vitamin D");
    expect(canonicalBiomarker("25-OH Vitamin D")).toBe("Vitamin D");
    expect(canonicalBiomarker("Hemoglobin A1c")).toBe("HbA1c");
    expect(canonicalBiomarker("Apolipoprotein B")).toBe("ApoB");
    expect(canonicalBiomarker("Estradiol, Serum")).toBe("Estradiol");
    expect(canonicalBiomarker("Follicle Stimulating Hormone")).toBe("FSH");
    expect(canonicalBiomarker("TSH, 3rd Generation")).toBe("TSH");
    expect(canonicalBiomarker("Ferritin")).toBe("Ferritin");
    expect(canonicalBiomarker("  LDL Cholesterol ")).toBe("LDL Cholesterol");
  });
});

describe("sniffFileType", () => {
  const b = (...n: number[]) => new Uint8Array(n);
  it("recognises supported types by magic bytes", () => {
    expect(sniffFileType(new TextEncoder().encode("%PDF-1.7\n"))).toBe("pdf");
    expect(sniffFileType(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("png");
    expect(sniffFileType(b(0xff, 0xd8, 0xff, 0xe0))).toBe("jpeg");
    expect(sniffFileType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
  });
  it("rejects everything else", () => {
    expect(sniffFileType(new TextEncoder().encode("hello world"))).toBeNull();
    expect(sniffFileType(new Uint8Array())).toBeNull();
  });
});

import { resolveFlag } from "./biomarkers";
describe("resolveFlag", () => {
  it("returns null when there is no range and no printed flag", () => {
    expect(resolveFlag({ value: 85, refLow: null, refHigh: null, flag: null })).toBeNull();
    expect(resolveFlag({ value: 85, refLow: null, refHigh: null, flag: "high" })).toBe("high");
    expect(resolveFlag({ value: 85, refLow: 10, refHigh: null, flag: null })).toBe("normal");
  });
});
