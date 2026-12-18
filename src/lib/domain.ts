export const SYMPTOM_TYPES = [
  "hot_flash",
  "night_sweats",
  "brain_fog",
  "fatigue",
  "mood",
  "joint_pain",
  "sleep_disruption",
] as const;
export type SymptomType = (typeof SYMPTOM_TYPES)[number];

export const BIOMARKERS = [
  "Estradiol",
  "FSH",
  "TSH",
  "Ferritin",
  "ApoB",
  "HbA1c",
  "Vitamin D",
] as const;
export type Biomarker = (typeof BIOMARKERS)[number];

export type Flag = "low" | "normal" | "high";
export type ReproductiveStage = "perimenopause" | "menopause" | "post_menopause";
export const INTERVENTION_CATEGORIES = ["medication", "hrt", "supplement", "lifestyle"] as const;
export type InterventionCategory = (typeof INTERVENTION_CATEGORIES)[number];

export const TRIGGERS = ["caffeine", "alcohol", "high_stress", "travel"] as const;
export type Trigger = (typeof TRIGGERS)[number];

export function flagFor(
  value: number,
  refLow: number | null,
  refHigh: number | null,
): Flag {
  if (refLow !== null && value < refLow) return "low";
  if (refHigh !== null && value > refHigh) return "high";
  return "normal";
}

export const INSIGHT_CATEGORIES = ["sleep_biometrics", "symptom_pattern", "lab_trajectory", "intervention_shift"] as const;
export type InsightCategory = (typeof INSIGHT_CATEGORIES)[number];

export const BRIEF_FOCUS = ["general", "perimenopause_hrt", "sleep_fatigue", "lab_review"] as const;
export type BriefFocus = (typeof BRIEF_FOCUS)[number];
export const BRIEF_FOCUS_LABELS: Record<BriefFocus, string> = {
  general: "General visit",
  perimenopause_hrt: "Perimenopause / HRT follow-up",
  sleep_fatigue: "Sleep & fatigue",
  lab_review: "Lab review",
};
