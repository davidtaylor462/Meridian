"use server";

import { getCurrentUser } from "@/lib/auth";
import { decryptField, encryptField, isUnreadable } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { describeError } from "@/lib/privacy";
import { validateProfileInput } from "@/lib/profile";

export type UpdateProfileResult = { ok: true } | { ok: false; errors: Record<string, string> };

export async function updateProfile(raw: unknown): Promise<UpdateProfileResult> {
  const result = validateProfileInput(raw);
  if (!result.ok) return result;

  try {
    const user = await getCurrentUser();
    if (!user) return { ok: false, errors: { form: "Sign in to continue." } };
    const existing = await prisma.medicalProfile.findFirst({ where: { userId: user.id }, select: { id: true, surgicalHistory: true, familyRisks: true, notes: true } });
    if (!existing) return { ok: false, errors: { form: "No profile found." } };
    // Saving would replace details we cannot currently read with empty values, destroying them for good.
    if ([existing.surgicalHistory, existing.familyRisks, existing.notes].some((v) => isUnreadable(decryptField(v)))) {
      return { ok: false, errors: { form: "Some saved details cannot be read because ENCRYPTION_KEY is missing or does not match the key they were saved with. Restore the original key before editing your profile." } };
    }

    const { reproductiveStage, surgicalHistory, familyRisks, notes } = result.value;
    await prisma.medicalProfile.update({
      where: { id: existing.id }, // ownership was checked by the userId-scoped lookup above
      data: {
        reproductiveStage,
        surgicalHistory: encryptField(JSON.stringify(surgicalHistory)) ?? "[]",
        familyRisks: encryptField(JSON.stringify(familyRisks)) ?? "[]",
        notes: encryptField(notes),
      },
    });
    return { ok: true };
  } catch (error) {
    console.error("updateProfile failed:", describeError(error));
    return { ok: false, errors: { form: "Could not save changes. Please try again." } };
  }
}
