import { BIOMARKERS } from "./domain";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const RULES: { match: (n: string) => boolean; name: (typeof BIOMARKERS)[number] }[] = [
  { match: (n) => n.includes("vitamin d") || n.includes("25 oh") || n.includes("25 hydroxy"), name: "Vitamin D" },
  { match: (n) => n.includes("hemoglobin a1c") || n.includes("haemoglobin a1c") || n === "hba1c" || n === "a1c", name: "HbA1c" },
  { match: (n) => n.includes("apolipoprotein b") || n === "apo b" || n === "apob", name: "ApoB" },
  { match: (n) => n.startsWith("estradiol") || n === "e2", name: "Estradiol" },
  { match: (n) => n === "fsh" || n.includes("follicle stimulating"), name: "FSH" },
  { match: (n) => n === "tsh" || n.startsWith("tsh ") || n.includes("thyroid stimulating"), name: "TSH" },
  { match: (n) => n.startsWith("ferritin"), name: "Ferritin" },
];

/** Map a printed analyte name to one of Meridian's known biomarkers; unknown names are kept (trimmed). */
export function canonicalBiomarker(name: string): string {
  const n = norm(name);
  return RULES.find((r) => r.match(n))?.name ?? name.trim();
}

import { flagFor, type Flag } from "./domain";

/** Derive the flag from the printed range when there is one; otherwise keep the flag printed on the report. */
export function resolveFlag(r: { value: number; refLow: number | null; refHigh: number | null; flag?: Flag | null }): Flag | null {
  if (r.refLow !== null || r.refHigh !== null) return flagFor(r.value, r.refLow, r.refHigh);
  return r.flag ?? null;
}
