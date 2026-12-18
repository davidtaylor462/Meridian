import { PrismaClient } from "@prisma/client";
import { encryptField } from "../src/lib/crypto";
import { DEMO_USER_ID } from "../src/lib/notice";
import { buildStory } from "../src/lib/story";

const prisma = new PrismaClient();

async function main() {
  const now = new Date();
  const anchor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const story = buildStory(anchor);

  const userId = DEMO_USER_ID;
  const where = { userId };
  await prisma.user.upsert({ where: { id: userId }, update: { aiEnabled: true }, create: { id: userId } });
  await prisma.$transaction([
    prisma.symptomLog.deleteMany({ where }),
    prisma.wearableDailyMetric.deleteMany({ where }),
    prisma.labResult.deleteMany({ where }),
    prisma.intervention.deleteMany({ where }),
    prisma.medicalProfile.deleteMany({ where }),
    prisma.intelligenceInsight.deleteMany({ where }),
  ]);

  await prisma.medicalProfile.create({
    data: {
      ...story.profile,
      userId,
      surgicalHistory: encryptField(JSON.stringify(story.profile.surgicalHistory)) ?? "[]",
      familyRisks: encryptField(JSON.stringify(story.profile.familyRisks)) ?? "[]",
      notes: encryptField(story.profile.notes),
    },
  });
  await prisma.intervention.createMany({ data: story.interventions.map((i) => ({ ...i, userId, notes: encryptField(i.notes ?? null) })) });
  await prisma.labResult.createMany({ data: story.labs.map((l) => ({ ...l, userId })) });
  await prisma.wearableDailyMetric.createMany({ data: story.wearables.map((w) => ({ ...w, userId })) });
  await prisma.symptomLog.createMany({ data: story.symptoms.map((s) => ({ ...s, userId, notes: encryptField(s.notes ?? null) })) });

  console.log(
    `Seeded: 1 profile, ${story.interventions.length} interventions, ${story.labs.length} labs, ` +
      `${story.wearables.length} wearable days, ${story.symptoms.length} symptom logs`,
  );
}

main().finally(() => prisma.$disconnect());
