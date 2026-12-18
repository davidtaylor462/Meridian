import { describe, expect, it } from "vitest";
import { buildSymptomRows, checkInDefaults } from "./symptoms";

const sym = (type: string, severity: number, extra = {}) => ({ type, severity, cycleBleeding: false, notes: null, triggers: [] as string[], ...extra });

describe("checkInDefaults", () => {
  it("is empty for a date with nothing logged or an unknown date", () => {
    const empty = { entries: [], cycleBleeding: false, triggers: [], notes: "" };
    expect(checkInDefaults([{ date: "2026-12-01", symptoms: [] }], "2026-12-01")).toEqual(empty);
    expect(checkInDefaults([], "2026-12-02")).toEqual(empty);
  });
  it("restores entries, bleeding, merged triggers and the first note", () => {
    const days = [{ date: "2026-12-01", symptoms: [sym("mood", 2, { triggers: ["alcohol"], notes: "Rough" }), sym("fatigue", 4, { cycleBleeding: true, triggers: ["alcohol", "travel", "bogus"] })] }];
    expect(checkInDefaults(days as never, "2026-12-01")).toEqual({
      entries: [{ type: "mood", severity: 2 }, { type: "fatigue", severity: 4 }],
      cycleBleeding: true,
      triggers: ["alcohol", "travel"],
      notes: "Rough",
    });
  });
});

describe("clearing", () => {
  it("builds no rows for an empty check-in", () => {
    expect(buildSymptomRows({ date: "2026-12-01", entries: [], cycleBleeding: false, triggers: [], notes: null })).toEqual([]);
  });
});
