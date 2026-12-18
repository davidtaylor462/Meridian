import { wearableRowSchema, type WearableRow } from "./schemas";

export const WEARABLE_FIELDS = ["date", "sleepMinutes", "deepSleepMinutes", "rhr", "hrv", "tempDeviation"] as const;
export type WearableField = (typeof WEARABLE_FIELDS)[number];
export type ColumnMapping = Record<WearableField, string | null>;
export type SleepUnit = "minutes" | "hours" | "seconds";

export const FIELD_LABELS: Record<WearableField, string> = {
  date: "Date",
  sleepMinutes: "Total sleep",
  deepSleepMinutes: "Deep sleep",
  rhr: "Resting heart rate (bpm)",
  hrv: "HRV (ms)",
  tempDeviation: "Temperature deviation (°C)",
};

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Order matters: deep sleep is tested before total sleep so it can't be claimed as total sleep.
const MATCHERS: { field: WearableField; test: (n: string) => boolean }[] = [
  { field: "date", test: (n) => n === "date" || n === "day" || n.endsWith(" date") || n === "calendar date" },
  { field: "deepSleepMinutes", test: (n) => n.includes("deep") && !n.includes("score") },
  { field: "sleepMinutes", test: (n) => (n.includes("sleep") || n.includes("asleep")) && !n.includes("deep") && !n.includes("score") && !n.includes("rem") && !n.includes("light") },
  { field: "rhr", test: (n) => n.includes("resting") || n === "rhr" || n.includes("resting hr") },
  { field: "hrv", test: (n) => n.includes("hrv") || n.includes("heart rate variability") },
  { field: "tempDeviation", test: (n) => n.includes("temp") && (n.includes("dev") || n.includes("delta") || n.includes("diff")) },
];

export function suggestMapping(headers: string[]): { mapping: ColumnMapping; sleepUnit: SleepUnit } {
  const mapping: ColumnMapping = { date: null, sleepMinutes: null, deepSleepMinutes: null, rhr: null, hrv: null, tempDeviation: null };
  const used = new Set<string>();
  for (const { field, test } of MATCHERS) {
    const h = headers.find((x) => !used.has(x) && test(norm(x)));
    if (h) {
      mapping[field] = h;
      used.add(h);
    }
  }
  const sleepHeader = norm(mapping.sleepMinutes ?? "");
  const sleepUnit: SleepUnit = sleepHeader.includes("hour") ? "hours" : sleepHeader.includes("minute") ? "minutes" : /duration|seconds| sec/.test(sleepHeader) ? "seconds" : "minutes";
  return { mapping, sleepUnit };
}

const validIso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
    ? `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
    : null;
};

/** Accepts YYYY-MM-DD (optionally with a time), YYYY/MM/DD, and US-style M/D/YYYY. */
export function parseDate(raw: string, dayFirst = false): string | null {
  const s = raw.trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) return validIso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return dayFirst ? validIso(+m[3], +m[2], +m[1]) : validIso(+m[3], +m[1], +m[2]);
  return null;
}

const UNIT_TO_MINUTES: Record<SleepUnit, number> = { minutes: 1, hours: 60, seconds: 1 / 60 };

function num(raw: string | undefined): number | null | "bad" {
  const s = (raw ?? "").trim();
  if (s === "") return null;
  // "45,5" is a decimal comma; "1,234" / "1,234.5" use commas as thousands separators.
  const n = Number(/^-?\d+,\d{1,2}$/.test(s) ? s.replace(",", ".") : s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : "bad";
}

export type InvalidRow = { line: number; message: string };

export function convertRows(
  rows: Record<string, string>[],
  mapping: ColumnMapping,
  sleepUnit: SleepUnit,
): { valid: WearableRow[]; invalid: InvalidRow[]; duplicates: number } {
  const dateCol = mapping.date;
  if (!dateCol) throw new Error("Choose which column holds the date.");
  // Slashed dates are US month/day unless a row proves day/month (first part > 12).
  const dayFirst = rows.some((r) => {
    const m = /^(\d{1,2})\/(\d{1,2})\/\d{4}$/.exec((r[dateCol] ?? "").trim());
    return !!m && +m[1] > 12;
  });
  const byDate = new Map<string, WearableRow>();
  const invalid: InvalidRow[] = [];
  let duplicates = 0;

  rows.forEach((row, idx) => {
    const line = idx + 2; // header is line 1
    const date = parseDate(row[dateCol] ?? "", dayFirst);
    if (!date) return void invalid.push({ line, message: "Could not read the date." });

    const read = (field: WearableField): number | null | "bad" => (mapping[field] ? num(row[mapping[field]!]) : null);
    const raw = { sleep: read("sleepMinutes"), deep: read("deepSleepMinutes"), rhr: read("rhr"), hrv: read("hrv"), temp: read("tempDeviation") };
    if (Object.values(raw).includes("bad")) return void invalid.push({ line, message: "A metric value is not a number." });

    const toMin = (v: number | null | "bad") => (typeof v === "number" ? Math.round(v * UNIT_TO_MINUTES[sleepUnit]) : null);
    const candidate = {
      date,
      sleepMinutes: toMin(raw.sleep),
      deepSleepMinutes: toMin(raw.deep),
      rhr: typeof raw.rhr === "number" ? Math.round(raw.rhr) : null,
      hrv: typeof raw.hrv === "number" ? raw.hrv : null,
      tempDeviation: typeof raw.temp === "number" ? raw.temp : null,
    };
    if (Object.entries(candidate).every(([k, v]) => k === "date" || v === null)) {
      return void invalid.push({ line, message: "Row has no metric values." });
    }
    const parsed = wearableRowSchema.safeParse(candidate);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "Row is not valid.";
      return void invalid.push({ line, message: msg.replace(/\.$/, "") + "." });
    }
    if (byDate.has(date)) duplicates += 1;
    byDate.set(date, parsed.data);
  });

  return { valid: [...byDate.values()], invalid, duplicates };
}
