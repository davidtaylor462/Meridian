import { beforeEach, describe, expect, it, vi } from "vitest";
import { encryptField } from "./crypto";

const db = vi.hoisted(() => ({
  wearableDailyMetric: { findMany: vi.fn() }, symptomLog: { findMany: vi.fn() }, labResult: { findMany: vi.fn() },
  intervention: { findMany: vi.fn() }, medicalProfile: { findFirst: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ prisma: db }));
import { loadTimeline } from "./timeline";

beforeEach(() => {
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
  db.wearableDailyMetric.findMany.mockReset().mockResolvedValue([]);
  db.symptomLog.findMany.mockReset().mockResolvedValue([]);
  db.labResult.findMany.mockReset().mockResolvedValue([]);
  db.intervention.findMany.mockReset().mockResolvedValue([]);
  db.medicalProfile.findFirst.mockReset().mockResolvedValue(null);
});

describe("loadTimeline(userId)", () => {
  it("scopes every query to the user", async () => {
    await loadTimeline("u1");
    for (const fn of [db.wearableDailyMetric.findMany, db.symptomLog.findMany, db.labResult.findMany, db.intervention.findMany, db.medicalProfile.findFirst]) {
      expect(fn.mock.calls[0][0].where).toEqual({ userId: "u1" });
    }
  });
  it("decrypts notes and profile free text, and still reads legacy plaintext rows", async () => {
    db.symptomLog.findMany.mockResolvedValue([
      { date: new Date("2026-12-01T00:00:00Z"), symptomType: "mood", severity: 3, cycleBleeding: false, notes: encryptField("rough day"), triggers: null },
      { date: new Date("2026-12-02T00:00:00Z"), symptomType: "mood", severity: 2, cycleBleeding: false, notes: "old plaintext", triggers: null },
    ]);
    db.intervention.findMany.mockResolvedValue([{ id: "i1", name: "Mag", category: "supplement", dose: null, startDate: new Date("2026-12-01T00:00:00Z"), endDate: null, notes: encryptField("with dinner") }]);
    db.medicalProfile.findFirst.mockResolvedValue({ id: "p", reproductiveStage: "perimenopause", birthYear: 1975, surgicalHistory: encryptField('["hysterectomy"]'), familyRisks: encryptField('["osteoporosis"]'), notes: encryptField("private") });
    const t = await loadTimeline("u1");
    expect(t.days.map((d) => d.symptoms[0].notes)).toEqual(["rough day", "old plaintext"]);
    expect(t.interventions[0].notes).toBe("with dinner");
    expect(t.profile).toMatchObject({ surgicalHistory: ["hysterectomy"], familyRisks: ["osteoporosis"], notes: "private" });
  });
  it("flags a profile it cannot decrypt instead of presenting it as empty", async () => {
    const c = encryptField('["hysterectomy"]');
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 1).toString("base64"); // wrong key
    db.medicalProfile.findFirst.mockResolvedValue({ id: "p", reproductiveStage: "perimenopause", birthYear: 1975, surgicalHistory: c, familyRisks: "[]", notes: null });
    const t = await loadTimeline("u1");
    expect(t.profile?.unreadable).toBe(true);
    expect(t.profile?.surgicalHistory).toEqual([]);
    expect(t.profile?.notes).toBeNull();
  });
});
