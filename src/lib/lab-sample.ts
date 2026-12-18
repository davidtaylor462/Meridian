import type { LabExtraction } from "./schemas";

/** A demonstration report for trying the review flow without an API key. Values are made up. */
export function sampleLabExtraction(today: string): LabExtraction & { results: LabExtraction["results"] } {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 2);
  const r = (biomarker: string, value: number, unit: string, refLow: number | null, refHigh: number | null) => ({
    biomarker, value, unit, refLow, refHigh,
    flag: (refLow === null && refHigh === null ? null : refLow !== null && value < refLow ? "low" : refHigh !== null && value > refHigh ? "high" : "normal") as "low" | "normal" | "high" | null,
  });
  return {
    reportDate: d.toISOString().slice(0, 10),
    labName: "Sample Lab (demo)",
    results: [
      r("Ferritin", 44, "ng/mL", 30, 200),
      r("TSH", 2.0, "mIU/L", 0.4, 4.0),
      r("Vitamin D", 41, "ng/mL", 30, 100),
      r("Estradiol", 85, "pg/mL", null, null),
      r("FSH", 20, "mIU/mL", null, null),
      r("HbA1c", 5.3, "%", null, 5.7),
      r("ApoB", 95, "mg/dL", null, 90),
    ],
  };
}
