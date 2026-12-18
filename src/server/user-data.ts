import type { PrismaClient } from "@prisma/client";
import { decryptField, isUnreadable } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { EXPORT_SCHEMA_VERSION, type DataStream } from "@/lib/data-controls";

const day = (d: Date) => d.toISOString().slice(0, 10);
const list = (raw: string | null | undefined): string[] => {
  try {
    const v: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};
/** Decrypt for export: unreadable text becomes null plus a warning, never an empty list or the placeholder. */
function open(value: string | null, label: string, warnings: string[]): string | null {
  const text = decryptField(value);
  if (isUnreadable(text)) {
    warnings.push(`${label} could not be decrypted (ENCRYPTION_KEY is missing or does not match) and is not included.`);
    return null;
  }
  return text;
}
const json = (raw: string): unknown => {
  try { return JSON.parse(raw); } catch { return null; }
};

/** Everything held for one user, decrypted and without internal ids, ready to hand back to them. */
export async function exportUserData(userId: string, db: PrismaClient = prisma) {
  const where = { userId };
  const [profile, interventions, labs, wearables, symptoms, insights, consents] = await Promise.all([
    db.medicalProfile.findFirst({ where }),
    db.intervention.findMany({ where, orderBy: { startDate: "asc" } }),
    db.labResult.findMany({ where, orderBy: { testDate: "asc" } }),
    db.wearableDailyMetric.findMany({ where, orderBy: { date: "asc" } }),
    db.symptomLog.findMany({ where, orderBy: { date: "asc" } }),
    db.intelligenceInsight.findMany({ where, orderBy: { generatedAt: "asc" } }),
    db.consentRecord.findMany({ where, orderBy: { acceptedAt: "asc" } }),
  ]);
  const warnings: string[] = [];
  const profileHistory = profile ? open(profile.surgicalHistory, "profile.surgicalHistory", warnings) : null;
  const profileRisks = profile ? open(profile.familyRisks, "profile.familyRisks", warnings) : null;
  const profileNotes = profile ? open(profile.notes, "profile.notes", warnings) : null;
  const interventionRows = interventions.map((i) => ({ name: i.name, category: i.category, dose: i.dose, startDate: day(i.startDate), endDate: i.endDate ? day(i.endDate) : null, notes: open(i.notes, `interventions[${i.name}].notes`, warnings) }));
  const symptomRows = symptoms.map((s) => ({ date: day(s.date), symptomType: s.symptomType, severity: s.severity, cycleBleeding: s.cycleBleeding, notes: open(s.notes, `symptoms[${day(s.date)}].notes`, warnings), triggers: list(s.triggers) }));
  return {
    app: "meridian" as const,
    warnings,
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    profile: profile && {
      reproductiveStage: profile.reproductiveStage,
      birthYear: profile.birthYear,
      surgicalHistory: profileHistory === null ? null : list(profileHistory),
      familyRisks: profileRisks === null ? null : list(profileRisks),
      notes: profileNotes,
    },
    interventions: interventionRows,
    labs: labs.map((l) => ({ date: day(l.testDate), biomarker: l.biomarker, value: l.value, unit: l.unit, refLow: l.refLow, refHigh: l.refHigh, flag: l.flag, labName: l.labName })),
    wearables: wearables.map((w) => ({ date: day(w.date), source: w.source, sleepMinutes: w.sleepMinutes, deepSleepMinutes: w.deepSleepMinutes, rhr: w.rhr, hrv: w.hrv, tempDeviation: w.tempDeviation })),
    symptoms: symptomRows,
    insights: insights.map((i) => ({ windowDays: i.windowDays, category: i.category, title: i.title, observation: i.observation, citations: json(i.citations), questions: json(i.questions), inspect: json(i.inspect), source: i.source, generatedAt: i.generatedAt.toISOString() })),
    consents: consents.map((c) => ({ notice: c.notice, acceptedAt: c.acceptedAt.toISOString() })),
  };
}
export type UserExport = Awaited<ReturnType<typeof exportUserData>>;

type Counts = Partial<Record<DataStream, number>>;

/**
 * Delete one stream. Saved insights are derived from the other streams, so removing any stream
 * removes them too; otherwise they would keep describing data the person has deleted.
 */
export async function deleteStream(userId: string, stream: DataStream, db: PrismaClient = prisma): Promise<Counts> {
  const where = { userId };
  const ops = {
    profile: () => db.medicalProfile.deleteMany({ where }),
    interventions: () => db.intervention.deleteMany({ where }),
    labs: () => db.labResult.deleteMany({ where }),
    wearables: () => db.wearableDailyMetric.deleteMany({ where }),
    symptoms: () => db.symptomLog.deleteMany({ where }),
    insights: () => db.intelligenceInsight.deleteMany({ where }),
  } as const;
  if (stream === "insights") {
    const [insights] = await db.$transaction([ops.insights()]);
    return { insights: insights.count };
  }
  const [main, derived] = await db.$transaction([ops[stream](), ops.insights()]);
  return { [stream]: main.count, insights: derived.count };
}

/** Every health record for the user. The account itself and its consent history are kept. */
export async function deleteAllHealthData(userId: string, db: PrismaClient = prisma): Promise<Counts> {
  const where = { userId };
  const [profile, interventions, labs, wearables, symptoms, insights] = await db.$transaction([
    db.medicalProfile.deleteMany({ where }),
    db.intervention.deleteMany({ where }),
    db.labResult.deleteMany({ where }),
    db.wearableDailyMetric.deleteMany({ where }),
    db.symptomLog.deleteMany({ where }),
    db.intelligenceInsight.deleteMany({ where }),
  ]);
  return { profile: profile.count, interventions: interventions.count, labs: labs.count, wearables: wearables.count, symptoms: symptoms.count, insights: insights.count };
}

/** The user row; every table cascades from it, so nothing is left behind. */
export async function deleteAccount(userId: string, db: PrismaClient = prisma): Promise<void> {
  await db.user.delete({ where: { id: userId } });
}

/** How many records of each kind the user holds (for the settings page). */
export async function countUserData(userId: string, db: PrismaClient = prisma): Promise<Record<DataStream, number>> {
  const where = { userId };
  const [profile, interventions, labs, wearables, symptoms, insights] = await Promise.all([
    db.medicalProfile.count({ where }), db.intervention.count({ where }), db.labResult.count({ where }),
    db.wearableDailyMetric.count({ where }), db.symptomLog.count({ where }), db.intelligenceInsight.count({ where }),
  ]);
  return { profile, interventions, labs, wearables, symptoms, insights };
}
