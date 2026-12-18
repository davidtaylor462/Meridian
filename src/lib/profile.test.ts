import { describe, expect, it } from "vitest";
import { validateProfileInput } from "./profile";

const valid = {
  reproductiveStage: "perimenopause",
  surgicalHistory: ["  Tubal ligation (2016) ", "", "  "],
  familyRisks: ["Osteoporosis (mother)"],
  notes: "  ",
};

describe("validateProfileInput", () => {
  it("accepts valid input, trims items, drops empties, blank notes become null", () => {
    const r = validateProfileInput(valid);
    expect(r).toEqual({
      ok: true,
      value: {
        reproductiveStage: "perimenopause",
        surgicalHistory: ["Tubal ligation (2016)"],
        familyRisks: ["Osteoporosis (mother)"],
        notes: null,
      },
    });
  });
  it("rejects an unknown or missing stage", () => {
    for (const stage of ["pregnant", "", undefined]) {
      const r = validateProfileInput({ ...valid, reproductiveStage: stage });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.reproductiveStage).toBeTruthy();
    }
  });
  it("rejects more than 20 items and items over 120 chars", () => {
    const many = validateProfileInput({ ...valid, familyRisks: Array.from({ length: 21 }, (_, i) => `r${i}`) });
    expect(many.ok === false && many.errors.familyRisks).toBeTruthy();
    const long = validateProfileInput({ ...valid, surgicalHistory: ["x".repeat(121)] });
    expect(long.ok === false && long.errors.surgicalHistory).toBeTruthy();
  });
  it("rejects notes over 2000 chars but accepts exactly 2000", () => {
    const bad = validateProfileInput({ ...valid, notes: "n".repeat(2001) });
    expect(bad.ok === false && bad.errors.notes).toBeTruthy();
    expect(validateProfileInput({ ...valid, notes: "n".repeat(2000) }).ok).toBe(true);
  });
  it("rejects non-object input and non-array lists", () => {
    expect(validateProfileInput(null).ok).toBe(false);
    expect(validateProfileInput("x").ok).toBe(false);
    const r = validateProfileInput({ ...valid, surgicalHistory: "not an array" });
    expect(r.ok === false && r.errors.surgicalHistory).toBeTruthy();
  });
});
