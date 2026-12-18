import { PrismaClient } from "@prisma/client";
import { buildStory } from "../src/lib/story";

const prisma = new PrismaClient();

async function main() {
  const now = new Date();
  const anchor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const story = buildStory(anchor);

  await prisma.$transaction([
    prisma.symptomLog.deleteMany(),
    prisma.wearableDailyMetric.deleteMany(),
    prisma.labResult.deleteMany(),
    prisma.intervention.deleteMany(),
    prisma.medicalProfile.deleteMany(),
    prisma.intelligenceInsight.deleteMany(),
  ]);

  await prisma.medicalProfile.create({
    data: {
      ...story.profile,
      surgicalHistory: JSON.stringify(story.profile.surgicalHistory),
      familyRisks: JSON.stringify(story.profile.familyRisks),
    },
  });
  await prisma.intervention.createMany({ data: story.interventions });
  await prisma.labResult.createMany({ data: story.labs });
  await prisma.wearableDailyMetric.createMany({ data: story.wearables });
  await prisma.symptomLog.createMany({ data: story.symptoms });

  console.log(
    `Seeded: 1 profile, ${story.interventions.length} interventions, ${story.labs.length} labs, ` +
      `${story.wearables.length} wearable days, ${story.symptoms.length} symptom logs`,
  );
}

main().finally(() => prisma.$disconnect());
