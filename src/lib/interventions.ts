import type { InterventionCategory } from "./domain";

export type InterventionFields = {
  name: string;
  category: InterventionCategory;
  dose: string | null;
  startDate: string; // YYYY-MM-DD
  endDate: string | null;
  notes: string | null;
};

export type DoseChangePlan =
  | { ok: true; endCurrentOn: string; next: InterventionFields }
  | { ok: false; errors: Record<string, string> };

function dayBefore(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** A dose change is recorded as two rows: the old dose ends the day before, the new dose starts on the effective date. */
export function planDoseChange(current: InterventionFields, change: { effectiveDate: string; newDose: string }): DoseChangePlan {
  const newDose = change.newDose.trim();
  if (!newDose) return { ok: false, errors: { newDose: "Enter the new dose." } };
  if (current.endDate !== null) return { ok: false, errors: { form: "This entry has already ended. Add a new entry instead." } };
  if (change.effectiveDate <= current.startDate) {
    return { ok: false, errors: { effectiveDate: "Choose a date after this entry started." } };
  }
  if (current.dose !== null && current.dose.trim() === newDose) {
    return { ok: false, errors: { newDose: "That is already the recorded dose." } };
  }
  return {
    ok: true,
    endCurrentOn: dayBefore(change.effectiveDate),
    next: { ...current, dose: newDose, startDate: change.effectiveDate, endDate: null },
  };
}
