export const COLORS = {
  ink: "#1f1d1a",
  muted: "#7a746b",
  grid: "#e7e2d9",
  sage: "#5f7f6b",
  clay: "#b5654a",
  slate: "#52606d",
  gold: "#b8923a",
  plum: "#7b5a7a",
};

export const INTERVENTION_COLOR: Record<string, string> = {
  hrt: COLORS.sage,
  medication: COLORS.slate,
  supplement: COLORS.gold,
  lifestyle: COLORS.plum,
};

/** Shared layout so every panel's plot area lines up on the X-axis. */
export const AXIS_W = 56;
export const MARGIN = { top: 8, right: 0, left: 0, bottom: 0 };
export const SYNC_ID = "meridian-timeline";

import type { SymptomType } from "@/lib/domain";

export type TrackKey = "biometrics" | "symptoms" | "labs" | "interventions";
export type TrackVisibility = Record<TrackKey, boolean>;
export const TRACK_LABELS: Record<TrackKey, string> = {
  biometrics: "Biometrics",
  symptoms: "Symptoms",
  labs: "Labs",
  interventions: "Interventions",
};

export type MetricKey = "hrv" | "rhr" | "deepSleepMinutes" | "tempDeviation";
export const ALL_METRICS: MetricKey[] = ["hrv", "rhr", "deepSleepMinutes", "tempDeviation"];
export const METRIC_DEFS: Record<MetricKey, { label: string; unit: string; color: string; digits: number }> = {
  hrv: { label: "HRV", unit: "ms", color: COLORS.sage, digits: 1 },
  rhr: { label: "Resting HR", unit: "bpm", color: COLORS.clay, digits: 0 },
  deepSleepMinutes: { label: "Deep sleep", unit: "min", color: COLORS.plum, digits: 0 },
  tempDeviation: { label: "Temp deviation", unit: "°C", color: COLORS.gold, digits: 2 },
};

export const SYMPTOM_COLORS: Record<SymptomType, string> = {
  night_sweats: "#b5654a",
  hot_flash: "#d08a4e",
  sleep_disruption: "#4f7f8f",
  brain_fog: "#52606d",
  fatigue: "#7b5a7a",
  mood: "#5f7f6b",
  joint_pain: "#b8923a",
};
export const SYMPTOM_LABELS: Record<SymptomType, string> = {
  night_sweats: "Night sweats",
  hot_flash: "Hot flashes",
  sleep_disruption: "Sleep disruption",
  brain_fog: "Brain fog",
  fatigue: "Fatigue",
  mood: "Mood",
  joint_pain: "Joint pain",
};
