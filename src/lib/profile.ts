import type { ReproductiveStage } from "./domain";

export const STAGES: { value: ReproductiveStage; label: string }[] = [
  { value: "perimenopause", label: "Perimenopause" },
  { value: "menopause", label: "Menopause" },
  { value: "post_menopause", label: "Post-menopause" },
];

export interface ProfileInput {
  reproductiveStage: ReproductiveStage;
  surgicalHistory: string[];
  familyRisks: string[];
  notes: string | null;
}

export type ProfileValidation =
  | { ok: true; value: ProfileInput }
  | { ok: false; errors: Record<string, string> };

const MAX_ITEMS = 20;
const MAX_ITEM = 120;
const MAX_NOTES = 2000;

function cleanList(raw: unknown, field: string, errors: Record<string, string>): string[] {
  if (!Array.isArray(raw) || raw.some((x) => typeof x !== "string")) {
    errors[field] = "Must be a list of text items.";
    return [];
  }
  const items = raw.map((x: string) => x.trim()).filter(Boolean);
  if (items.length > MAX_ITEMS) errors[field] = `At most ${MAX_ITEMS} items.`;
  else if (items.some((x) => x.length > MAX_ITEM)) errors[field] = `Each item must be ${MAX_ITEM} characters or fewer.`;
  return items;
}

export function validateProfileInput(raw: unknown): ProfileValidation {
  if (typeof raw !== "object" || raw === null) return { ok: false, errors: { form: "Invalid input." } };
  const r = raw as Record<string, unknown>;
  const errors: Record<string, string> = {};

  const stage = STAGES.find((s) => s.value === r.reproductiveStage)?.value;
  if (!stage) errors.reproductiveStage = "Choose a reproductive stage.";

  const surgicalHistory = cleanList(r.surgicalHistory, "surgicalHistory", errors);
  const familyRisks = cleanList(r.familyRisks, "familyRisks", errors);

  let notes: string | null = null;
  if (r.notes !== null && r.notes !== undefined) {
    if (typeof r.notes !== "string") errors.notes = "Notes must be text.";
    else if (r.notes.length > MAX_NOTES) errors.notes = `Notes must be ${MAX_NOTES} characters or fewer.`;
    else notes = r.notes.trim() || null;
  }

  if (Object.keys(errors).length > 0 || !stage) return { ok: false, errors };
  return { ok: true, value: { reproductiveStage: stage, surgicalHistory, familyRisks, notes } };
}
