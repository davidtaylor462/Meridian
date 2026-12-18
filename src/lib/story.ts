import {
  flagFor,
  type Biomarker,
  type Flag,
  type InterventionCategory,
  type ReproductiveStage,
  type SymptomType,
} from "./domain";
import { mulberry32 } from "./rng";

export const TOTAL_DAYS = 120;
export const START_DAY = 61;
const DAY_MS = 864e5;

/** Day 1 = anchor - 119 days; day 120 = anchor. */
export function dayDate(anchor: Date, day: number): Date {
  return new Date(anchor.getTime() - (TOTAL_DAYS - day) * DAY_MS);
}

export interface StoryProfile {
  reproductiveStage: ReproductiveStage;
  birthYear: number;
  surgicalHistory: string[];
  familyRisks: string[];
  notes: string | null;
}
export interface StoryIntervention {
  name: string;
  category: InterventionCategory;
  dose: string | null;
  startDate: Date;
  endDate: Date | null;
  notes: string | null;
}
export interface StoryLab {
  testDate: Date;
  biomarker: Biomarker;
  value: number;
  unit: string;
  refLow: number | null;
  refHigh: number | null;
  flag: Flag;
}
export interface StoryWearable {
  date: Date;
  source: string;
  sleepMinutes: number;
  deepSleepMinutes: number;
  rhr: number;
  hrv: number;
  tempDeviation: number;
}
export interface StorySymptom {
  date: Date;
  symptomType: SymptomType;
  severity: number;
  cycleBleeding: boolean;
  notes: string | null;
}
export interface Story {
  profile: StoryProfile;
  interventions: StoryIntervention[];
  labs: StoryLab[];
  wearables: StoryWearable[];
  symptoms: StorySymptom[];
}

/** 0..1 "transition load": rises over days 1-60, eases after the day-61 start. */
function load(day: number): number {
  if (day <= 60) return (day - 1) / 59;
  return 0.25 + 0.75 * Math.exp(-(day - 60) / 18);
}

/** Short free-text notes attached (without consuming RNG) to the first symptom row of these days. */
const NOTES: Record<number, string> = {
  12: "Period started; tired and achy",
  38: "Woke twice, sheets damp",
  46: "Heavy bleeding, lasted most of the week",
  52: "Hot flash during a meeting",
  57: "Hard to find words at work",
  60: "Third night in a row of sweats",
  63: "First day with the patch",
  75: "Slept through the night",
  90: "Mood steadier this week",
  110: "Brief hot flash, otherwise fine",
};

const BLEEDING_DAYS = new Set([8, 9, 10, 11, 12, 44, 45, 46, 47, 48, 49, 50, 93, 94, 95, 96]);

interface LabSpec {
  day: number;
  biomarker: Biomarker;
  value: number;
  unit: string;
  refLow: number | null;
  refHigh: number | null;
}
const L = (
  day: number,
  biomarker: Biomarker,
  value: number,
  unit: string,
  refLow: number | null,
  refHigh: number | null,
): LabSpec => ({ day, biomarker, value, unit, refLow, refHigh });

const LAB_SPECS: LabSpec[] = [
  L(5, "Estradiol", 180, "pg/mL", 30, 400),
  L(20, "Estradiol", 42, "pg/mL", 30, 400),
  L(34, "Estradiol", 260, "pg/mL", 30, 400),
  L(55, "Estradiol", 55, "pg/mL", 30, 400),
  L(85, "Estradiol", 78, "pg/mL", 30, 400),
  L(115, "Estradiol", 72, "pg/mL", 30, 400),
  L(5, "FSH", 18, "IU/L", 3.5, 12.5),
  L(34, "FSH", 31, "IU/L", 3.5, 12.5),
  L(55, "FSH", 44, "IU/L", 3.5, 12.5),
  L(115, "FSH", 22, "IU/L", 3.5, 12.5),
  L(5, "TSH", 2.1, "mIU/L", 0.4, 4.0),
  L(55, "TSH", 2.4, "mIU/L", 0.4, 4.0),
  L(115, "TSH", 2.2, "mIU/L", 0.4, 4.0),
  L(5, "Ferritin", 52, "ng/mL", 30, 200),
  L(34, "Ferritin", 40, "ng/mL", 30, 200),
  L(55, "Ferritin", 28, "ng/mL", 30, 200),
  L(85, "Ferritin", 33, "ng/mL", 30, 200),
  L(115, "Ferritin", 41, "ng/mL", 30, 200),
  L(55, "ApoB", 108, "mg/dL", 40, 100),
  L(115, "ApoB", 98, "mg/dL", 40, 100),
  L(55, "HbA1c", 5.5, "%", 4.0, 5.6),
  L(115, "HbA1c", 5.4, "%", 4.0, 5.6),
  L(5, "Vitamin D", 26, "ng/mL", 30, 100),
  L(115, "Vitamin D", 38, "ng/mL", 30, 100),
];

export function buildStory(anchor: Date): Story {
  const rand = mulberry32(42);
  const noise = (sd: number) => (rand() + rand() + rand() - 1.5) * 2 * sd;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

  const wearables: StoryWearable[] = [];
  const symptoms: StorySymptom[] = [];

  // [type, baseline probability, load-driven probability, baseline severity, load-driven severity]
  const SYMPTOM_MODEL: [SymptomType, number, number, number, number][] = [
    ["night_sweats", 0.15, 0.75, 1, 3.5],
    ["hot_flash", 0.12, 0.6, 1, 3],
    ["sleep_disruption", 0.15, 0.55, 1, 3],
    ["brain_fog", 0.1, 0.45, 1, 2.8],
    ["fatigue", 0.2, 0.45, 1, 2.5],
    ["mood", 0.15, 0.4, 1, 2.5],
    ["joint_pain", 0.2, 0.15, 1.5, 1.5],
  ];

  for (let day = 1; day <= TOTAL_DAYS; day++) {
    const date = dayDate(anchor, day);
    const s = load(day);

    wearables.push({
      date,
      source: "Oura",
      sleepMinutes: Math.round(clamp(420 - 50 * s + noise(20), 270, 540)),
      deepSleepMinutes: Math.round(clamp(85 - 35 * s + noise(8), 20, 130)),
      rhr: Math.round(clamp(62 + 7 * s + noise(1.5), 50, 85)),
      hrv: Math.round((46 - 14 * s + noise(2.5)) * 10) / 10,
      tempDeviation: Math.round((0.05 + 0.35 * s + noise(0.12)) * 100) / 100,
    });

    const bleeding = BLEEDING_DAYS.has(day);
    const dayRows: StorySymptom[] = [];
    for (const [symptomType, pBase, pLoad, sevBase, sevLoad] of SYMPTOM_MODEL) {
      if (rand() < pBase + pLoad * s) {
        const severity = Math.round(clamp(sevBase + sevLoad * s + (rand() - 0.5) * 1.5, 1, 5));
        dayRows.push({ date, symptomType, severity, cycleBleeding: bleeding, notes: null });
      }
    }
    if (bleeding && dayRows.length === 0) {
      dayRows.push({ date, symptomType: "fatigue", severity: 2, cycleBleeding: true, notes: null });
    }
    if (dayRows.length > 0 && NOTES[day]) dayRows[0].notes = NOTES[day];
    symptoms.push(...dayRows);
  }

  const labs: StoryLab[] = LAB_SPECS.map((l) => ({
    testDate: dayDate(anchor, l.day),
    biomarker: l.biomarker,
    value: l.value,
    unit: l.unit,
    refLow: l.refLow,
    refHigh: l.refHigh,
    flag: flagFor(l.value, l.refLow, l.refHigh),
  }));

  const start = dayDate(anchor, START_DAY);
  const interventions: StoryIntervention[] = [
    {
      name: "Vitamin D3",
      category: "supplement",
      dose: "2000 IU daily",
      startDate: dayDate(anchor, 6),
      endDate: null,
      notes: null,
    },
    {
      name: "Estradiol patch",
      category: "hrt",
      dose: "0.05 mg",
      startDate: start,
      endDate: null,
      notes: "Transdermal, changed twice weekly",
    },
    {
      name: "Micronized progesterone",
      category: "hrt",
      dose: "100 mg nightly",
      startDate: start,
      endDate: null,
      notes: null,
    },
  ];

  const profile: StoryProfile = {
    reproductiveStage: "perimenopause",
    birthYear: anchor.getUTCFullYear() - 46,
    surgicalHistory: ["Tubal ligation (2016)"],
    familyRisks: ["Osteoporosis (mother)", "Cardiovascular disease (father)"],
    notes: null,
  };

  return { profile, interventions, labs, wearables, symptoms };
}
