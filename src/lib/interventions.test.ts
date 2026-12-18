import { describe, expect, it } from "vitest";
import { planDoseChange } from "./interventions";
import { buildSymptomRows } from "./symptoms";

const current = { name: "Estradiol patch", category: "hrt" as const, dose: "0.05 mg", startDate: "2026-10-20", endDate: null, notes: "Twice weekly" };

describe("planDoseChange", () => {
  it("ends the current row the day before and starts a new row with the new dose", () => {
    const r = planDoseChange(current, { effectiveDate: "2026-12-01", newDose: "0.075 mg" });
    expect(r).toEqual({
      ok: true,
      endCurrentOn: "2026-11-30",
      next: { name: "Estradiol patch", category: "hrt", dose: "0.075 mg", startDate: "2026-12-01", endDate: null, notes: "Twice weekly" },
    });
  });
  it("handles month and year boundaries", () => {
    const r = planDoseChange({ ...current, startDate: "2025-12-01" }, { effectiveDate: "2026-01-01", newDose: "1 mg" });
    expect(r.ok && r.endCurrentOn).toBe("2025-12-31");
  });
  it("rejects an effective date on or before the start date", () => {
    expect(planDoseChange(current, { effectiveDate: "2026-10-20", newDose: "1 mg" }).ok).toBe(false);
    expect(planDoseChange(current, { effectiveDate: "2026-10-01", newDose: "1 mg" }).ok).toBe(false);
  });
  it("rejects an already-ended intervention, a blank dose, and an unchanged dose", () => {
    expect(planDoseChange({ ...current, endDate: "2026-11-01" }, { effectiveDate: "2026-12-01", newDose: "1 mg" }).ok).toBe(false);
    expect(planDoseChange(current, { effectiveDate: "2026-12-01", newDose: "  " }).ok).toBe(false);
    expect(planDoseChange(current, { effectiveDate: "2026-12-01", newDose: " 0.05 mg " }).ok).toBe(false);
  });
});

describe("buildSymptomRows", () => {
  it("makes one row per entry with notes on the first row and triggers/bleeding on all", () => {
    const rows = buildSymptomRows({
      date: "2026-12-01",
      entries: [{ type: "night_sweats", severity: 4 }, { type: "mood", severity: 2 }],
      cycleBleeding: true,
      triggers: ["alcohol", "travel"],
      notes: "Rough night",
    });
    expect(rows).toEqual([
      { date: "2026-12-01", symptomType: "night_sweats", severity: 4, cycleBleeding: true, notes: "Rough night", triggers: '["alcohol","travel"]' },
      { date: "2026-12-01", symptomType: "mood", severity: 2, cycleBleeding: true, notes: null, triggers: '["alcohol","travel"]' },
    ]);
  });
  it("stores null triggers when none are selected", () => {
    const [r] = buildSymptomRows({ date: "2026-12-01", entries: [{ type: "mood", severity: 1 }], cycleBleeding: false, triggers: [], notes: null });
    expect(r.triggers).toBeNull();
  });
});
