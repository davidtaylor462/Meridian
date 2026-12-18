import type { CheckIn } from "./schemas";

/** One SymptomLog row per entry; notes on the first row only, triggers and bleeding on every row. */
export function buildSymptomRows(c: CheckIn) {
  const triggers = c.triggers.length ? JSON.stringify(c.triggers) : null;
  return c.entries.map((e, i) => ({
    date: c.date,
    symptomType: e.type,
    severity: e.severity,
    cycleBleeding: c.cycleBleeding,
    notes: i === 0 ? c.notes : null,
    triggers,
  }));
}

import { TRIGGERS, type SymptomType, type Trigger } from "./domain";
import type { SymptomEntry } from "./timeline";

/** Pre-fill the check-in form from what is already recorded for a date (saving replaces that date). */
export function checkInDefaults(
  days: { date: string; symptoms: SymptomEntry[] }[],
  date: string,
): { entries: { type: SymptomType; severity: number }[]; cycleBleeding: boolean; triggers: Trigger[]; notes: string } {
  const s = days.find((d) => d.date === date)?.symptoms ?? [];
  const found = new Set(s.flatMap((x) => x.triggers));
  return {
    entries: s.map((x) => ({ type: x.type, severity: x.severity })),
    cycleBleeding: s.some((x) => x.cycleBleeding),
    triggers: TRIGGERS.filter((t) => found.has(t)),
    notes: s.find((x) => x.notes)?.notes ?? "",
  };
}
