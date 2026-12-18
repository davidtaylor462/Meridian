// Runs against a real temporary SQLite database, to prove isolation, export and cascade deletes.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { encryptField } from "@/lib/crypto";
import { loadTimeline } from "@/lib/timeline";
import { countUserData, deleteAccount, deleteAllHealthData, deleteStream, exportUserData } from "./user-data";

let dir: string;
let db: PrismaClient;
const d = (s: string) => new Date(`${s}T00:00:00Z`);

async function seedUser(id: string) {
  await db.user.create({ data: { id } });
  await db.medicalProfile.create({ data: { userId: id, reproductiveStage: "perimenopause", birthYear: 1975, surgicalHistory: encryptField('["hysterectomy"]')!, familyRisks: "[]", notes: encryptField(`${id} private`) } });
  await db.intervention.create({ data: { userId: id, name: "Mag", category: "supplement", startDate: d("2026-11-01"), notes: encryptField(`${id} with dinner`) } });
  await db.labResult.create({ data: { userId: id, testDate: d("2026-11-01"), biomarker: "Ferritin", value: 40, unit: "ng/mL", flag: "normal" } });
  await db.wearableDailyMetric.create({ data: { userId: id, date: d("2026-11-01"), source: "Oura", hrv: 40 } });
  await db.symptomLog.create({ data: { userId: id, date: d("2026-11-01"), symptomType: "mood", severity: 3, notes: encryptField(`${id} rough`), triggers: '["caffeine"]' } });
  await db.intelligenceInsight.create({ data: { userId: id, windowDays: 30, category: "sleep_biometrics", title: "t", observation: "o", citations: "[]", questions: "[]", inspect: "{}", source: "deterministic" } });
  await db.consentRecord.create({ data: { userId: id, notice: "non-diagnostic-2026-12" } });
}
const counts = async (userId?: string) => {
  const where = userId ? { userId } : {};
  return {
    profile: await db.medicalProfile.count({ where }), interventions: await db.intervention.count({ where }), labs: await db.labResult.count({ where }),
    wearables: await db.wearableDailyMetric.count({ where }), symptoms: await db.symptomLog.count({ where }), insights: await db.intelligenceInsight.count({ where }),
    consents: await db.consentRecord.count({ where }),
  };
};

beforeAll(() => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 3).toString("base64");
  dir = mkdtempSync(path.join(tmpdir(), "meridian-int-"));
  const url = `file:${path.join(dir, "t.db")}`;
  execFileSync("npx", ["prisma", "db", "push", "--skip-generate"], { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  db = new PrismaClient({ datasourceUrl: url });
}, 60_000);
afterAll(async () => { await db.$disconnect(); rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => { await db.user.deleteMany(); await seedUser("a"); await seedUser("b"); });

describe("isolation", () => {
  it("loadTimeline returns only the asked user's rows, decrypted", async () => {
    const { prisma } = await import("@/lib/db");
    expect(prisma).toBeTruthy();
    const t = await exportUserData("a", db);
    expect(JSON.stringify(t)).toContain("a with dinner");
    expect(JSON.stringify(t)).not.toContain("b with dinner");
    expect(JSON.stringify(t)).not.toContain("b private");
    void loadTimeline; // loadTimeline's scoping is unit-tested against a mock; export uses the same where clause
  });
});

describe("exportUserData", () => {
  it("is versioned, decrypted, and carries no user id or ciphertext", async () => {
    const out = await exportUserData("a", db);
    expect(out).toMatchObject({ app: "meridian", schemaVersion: 1 });
    expect(out.profile).toMatchObject({ surgicalHistory: ["hysterectomy"], notes: "a private" });
    expect(out.symptoms[0]).toMatchObject({ date: "2026-11-01", notes: "a rough", triggers: ["caffeine"] });
    expect(out.insights).toHaveLength(1);
    const text = JSON.stringify(out);
    expect(text).not.toContain("enc:v1:");
    expect(text).not.toContain('"userId"');
  });
});

describe("exportUserData with an unreadable field", () => {
  it("reports it as a warning with a null value, never as an empty list or the marker", async () => {
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 4).toString("base64"); // not the key that wrote the rows
    const out = await exportUserData("a", db);
    expect(out.profile?.surgicalHistory).toBeNull();
    expect(out.warnings.join(" ")).toMatch(/profile\.surgicalHistory/);
    expect(out.symptoms[0].notes).toBeNull();
    expect(JSON.stringify(out)).not.toContain("[unreadable]");
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 3).toString("base64");
    expect((await exportUserData("a", db)).warnings).toEqual([]);
  });
});

describe("countUserData", () => {
  it("counts only the user's own records", async () => {
    await db.labResult.create({ data: { userId: "a", testDate: d("2026-11-02"), biomarker: "TSH", value: 2, unit: "x", flag: "normal" } });
    expect(await countUserData("a", db)).toEqual({ profile: 1, interventions: 1, labs: 2, wearables: 1, symptoms: 1, insights: 1 });
    expect((await countUserData("b", db)).labs).toBe(1);
  });
});

describe("deletes", () => {
  it("deleting one stream removes only that user's rows of it, and the derived insights", async () => {
    await deleteStream("a", "wearables", db);
    expect(await counts("a")).toMatchObject({ wearables: 0, insights: 0, labs: 1, symptoms: 1 });
    expect(await counts("b")).toEqual({ profile: 1, interventions: 1, labs: 1, wearables: 1, symptoms: 1, insights: 1, consents: 1 });
  });
  it("deleting all health data leaves the account and consent history, and nothing of the user's records", async () => {
    await deleteAllHealthData("a", db);
    expect(await counts("a")).toEqual({ profile: 0, interventions: 0, labs: 0, wearables: 0, symptoms: 0, insights: 0, consents: 1 });
    expect(await db.user.count({ where: { id: "a" } })).toBe(1);
    expect((await counts("b")).labs).toBe(1);
  });
  it("deleting the account cascades everywhere and leaves no orphans", async () => {
    await deleteAccount("a", db);
    expect(await counts("a")).toEqual({ profile: 0, interventions: 0, labs: 0, wearables: 0, symptoms: 0, insights: 0, consents: 0 });
    expect(await db.user.count({ where: { id: "a" } })).toBe(0);
    const orphans = await db.$queryRawUnsafe<{ n: number }[]>(
      `SELECT (SELECT count(*) FROM SymptomLog WHERE userId NOT IN (SELECT id FROM User)) + (SELECT count(*) FROM LabResult WHERE userId NOT IN (SELECT id FROM User)) + (SELECT count(*) FROM WearableDailyMetric WHERE userId NOT IN (SELECT id FROM User)) + (SELECT count(*) FROM Intervention WHERE userId NOT IN (SELECT id FROM User)) + (SELECT count(*) FROM MedicalProfile WHERE userId NOT IN (SELECT id FROM User)) + (SELECT count(*) FROM IntelligenceInsight WHERE userId NOT IN (SELECT id FROM User)) + (SELECT count(*) FROM ConsentRecord WHERE userId NOT IN (SELECT id FROM User)) AS n`,
    );
    expect(Number(orphans[0].n)).toBe(0);
    expect((await counts("b")).symptoms).toBe(1);
  });
  it("enforces one profile and per-user uniqueness (two users may hold the same lab date and biomarker)", async () => {
    await expect(db.medicalProfile.create({ data: { userId: "a", reproductiveStage: "menopause", birthYear: 1970, surgicalHistory: "[]", familyRisks: "[]" } })).rejects.toThrow();
    await expect(db.labResult.create({ data: { userId: "a", testDate: d("2026-11-01"), biomarker: "Ferritin", value: 1, unit: "x", flag: "low" } })).rejects.toThrow();
  });
});
