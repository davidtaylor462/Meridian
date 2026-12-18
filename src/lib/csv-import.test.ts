import { describe, expect, it } from "vitest";
import { convertRows, parseDate, suggestMapping } from "./csv-import";

describe("suggestMapping", () => {
  it("maps the Meridian template headers", () => {
    const m = suggestMapping(["date", "sleep_minutes", "deep_sleep_minutes", "resting_heart_rate", "hrv_ms", "temperature_deviation_c"]);
    expect(m.mapping).toEqual({ date: "date", sleepMinutes: "sleep_minutes", deepSleepMinutes: "deep_sleep_minutes", rhr: "resting_heart_rate", hrv: "hrv_ms", tempDeviation: "temperature_deviation_c" });
    expect(m.sleepUnit).toBe("minutes");
  });
  it("maps Oura-style headers and guesses seconds", () => {
    const m = suggestMapping(["date", "Total Sleep Duration", "Deep Sleep Duration", "Average Resting Heart Rate", "Average HRV", "Temperature Deviation (°C)", "Readiness Score"]);
    expect(m.mapping.sleepMinutes).toBe("Total Sleep Duration");
    expect(m.mapping.deepSleepMinutes).toBe("Deep Sleep Duration");
    expect(m.mapping.rhr).toBe("Average Resting Heart Rate");
    expect(m.mapping.hrv).toBe("Average HRV");
    expect(m.mapping.tempDeviation).toBe("Temperature Deviation (°C)");
    expect(m.sleepUnit).toBe("seconds");
  });
  it("maps Garmin-style headers and leaves unknown columns unmapped", () => {
    const m = suggestMapping(["Calendar Date", "Sleep Hours", "Resting HR", "Steps"]);
    expect(m.mapping.date).toBe("Calendar Date");
    expect(m.mapping.sleepMinutes).toBe("Sleep Hours");
    expect(m.sleepUnit).toBe("hours");
    expect(m.mapping.rhr).toBe("Resting HR");
    expect(m.mapping.hrv).toBeNull();
    expect(Object.values(m.mapping)).not.toContain("Steps");
  });
  it("does not map the same column twice (deep sleep is not total sleep)", () => {
    const m = suggestMapping(["day", "deep_sleep_minutes"]);
    expect(m.mapping.sleepMinutes).toBeNull();
    expect(m.mapping.deepSleepMinutes).toBe("deep_sleep_minutes");
  });
});

describe("parseDate", () => {
  it("accepts ISO, ISO datetimes and slashed dates", () => {
    expect(parseDate("2026-10-03")).toBe("2026-10-03");
    expect(parseDate(" 2026-10-03T07:12:00Z ")).toBe("2026-10-03");
    expect(parseDate("2026/10/03")).toBe("2026-10-03");
    expect(parseDate("10/03/2026")).toBe("2026-10-03");
    expect(parseDate("10/3/2026")).toBe("2026-10-03");
  });
  it("rejects nonsense and impossible dates", () => {
    expect(parseDate("")).toBeNull();
    expect(parseDate("soon")).toBeNull();
    expect(parseDate("2026-02-31")).toBeNull();
    expect(parseDate("13/45/2026")).toBeNull();
  });
});

describe("convertRows", () => {
  const mapping = { date: "d", sleepMinutes: "s", deepSleepMinutes: "ds", rhr: "r", hrv: "h", tempDeviation: "t" };
  it("converts units, blanks to null, and reports line numbers for bad rows", () => {
    const rows = [
      { d: "2026-10-01", s: "7.5", ds: "1", r: "58", h: "41.5", t: "-0.2" },
      { d: "nope", s: "7", ds: "", r: "58", h: "", t: "" },
      { d: "2026-10-03", s: "", ds: "", r: "", h: "", t: "" },
      { d: "2026-10-04", s: "7", ds: "9", r: "58", h: "", t: "" },
      { d: "2026-10-05", s: "abc", ds: "", r: "999", h: "", t: "" },
      { d: "2026-10-06", s: "", ds: "", r: "60", h: "", t: "" },
    ];
    const r = convertRows(rows, mapping, "hours");
    expect(r.valid).toEqual([
      { date: "2026-10-01", sleepMinutes: 450, deepSleepMinutes: 60, rhr: 58, hrv: 41.5, tempDeviation: -0.2 },
      { date: "2026-10-06", sleepMinutes: null, deepSleepMinutes: null, rhr: 60, hrv: null, tempDeviation: null },
    ]);
    expect(r.invalid.map((i) => i.line)).toEqual([3, 4, 5, 6]);
    expect(r.invalid[0].message).toMatch(/date/i);
    expect(r.invalid[1].message).toMatch(/no metric/i);
    expect(r.invalid[2].message).toMatch(/deep sleep/i);
  });
  it("converts seconds and keeps minutes", () => {
    const rows = [{ d: "2026-10-01", s: "27000", ds: "3600", r: "", h: "", t: "" }];
    expect(convertRows(rows, mapping, "seconds").valid[0]).toMatchObject({ sleepMinutes: 450, deepSleepMinutes: 60 });
    const m = [{ d: "2026-10-01", s: "450", ds: "60", r: "", h: "", t: "" }];
    expect(convertRows(m, mapping, "minutes").valid[0]).toMatchObject({ sleepMinutes: 450, deepSleepMinutes: 60 });
  });
  it("keeps the last row when a date repeats", () => {
    const rows = [
      { d: "2026-10-01", s: "", ds: "", r: "50", h: "", t: "" },
      { d: "2026-10-01", s: "", ds: "", r: "51", h: "", t: "" },
    ];
    const r = convertRows(rows, mapping, "minutes");
    expect(r.valid).toHaveLength(1);
    expect(r.valid[0].rhr).toBe(51);
    expect(r.duplicates).toBe(1);
  });
  it("requires a date column", () => {
    expect(() => convertRows([], { ...mapping, date: null }, "minutes")).toThrow(/date/i);
  });
});

describe("review fixes", () => {
  const mapping = { date: "d", sleepMinutes: null, deepSleepMinutes: null, rhr: null, hrv: "h", tempDeviation: "t" };
  it("reads comma decimals as decimals and keeps thousands separators", () => {
    const r = convertRows([{ d: "2024-05-03", h: "45,5", t: "0,3" }], mapping, "minutes");
    expect(r.valid[0]).toMatchObject({ hrv: 45.5, tempDeviation: 0.3 });
    const k = convertRows([{ d: "2024-05-03", h: "1,234.5", t: "" }], { ...mapping }, "minutes");
    expect(k.invalid[0]?.message ?? "").toBeDefined();
  });
  it("detects day-first slashed dates from unambiguous rows", () => {
    const rows = [{ d: "05/03/2024", h: "40", t: "" }, { d: "25/03/2024", h: "41", t: "" }];
    expect(convertRows(rows, mapping, "minutes").valid.map((v) => v.date)).toEqual(["2024-03-05", "2024-03-25"]);
    const us = [{ d: "05/03/2024", h: "40", t: "" }, { d: "03/25/2024", h: "41", t: "" }];
    expect(convertRows(us, mapping, "minutes").valid.map((v) => v.date)).toEqual(["2024-05-03", "2024-03-25"]);
  });
  it("does not map score columns to sleep minutes, nor deep sleep to total sleep", () => {
    const m = suggestMapping(["date", "Deep Sleep Score", "Deep Sleep Duration", "Total Sleep Duration"]);
    expect(m.mapping.deepSleepMinutes).toBe("Deep Sleep Duration");
    expect(m.mapping.sleepMinutes).toBe("Total Sleep Duration");
  });
});
