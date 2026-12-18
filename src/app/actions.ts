"use server";

import { prisma } from "@/lib/db";
import { validateProfileInput } from "@/lib/profile";

export type UpdateProfileResult = { ok: true } | { ok: false; errors: Record<string, string> };

export async function updateProfile(raw: unknown): Promise<UpdateProfileResult> {
  const result = validateProfileInput(raw);
  if (!result.ok) return result;

  try {
    const existing = await prisma.medicalProfile.findFirst({ select: { id: true } });
    if (!existing) return { ok: false, errors: { form: "No profile found." } };

    const { reproductiveStage, surgicalHistory, familyRisks, notes } = result.value;
    await prisma.medicalProfile.update({
      where: { id: existing.id },
      data: {
        reproductiveStage,
        surgicalHistory: JSON.stringify(surgicalHistory),
        familyRisks: JSON.stringify(familyRisks),
        notes,
      },
    });
    return { ok: true };
  } catch (error) {
    console.error("updateProfile failed", error);
    return { ok: false, errors: { form: "Could not save changes. Please try again." } };
  }
}
