import { requireUser } from "@/lib/auth";
import { decryptField, encryptField, isUnreadable } from "@/lib/crypto";
import { failResponse, internalError, okResponse, readJson, zodErrors } from "@/lib/api";
import { prisma } from "@/lib/db";
import type { InterventionCategory } from "@/lib/domain";
import { planDoseChange } from "@/lib/interventions";
import { interventionActionSchema } from "@/lib/schemas";

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function POST(req: Request) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const userId = auth.user.id;
  const body = await readJson(req);
  if (!body.ok) return body.response;
  const parsed = interventionActionSchema.safeParse(body.value);
  if (!parsed.success) return failResponse(400, zodErrors(parsed.error));
  const a = parsed.data;

  try {
    if (a.action === "create") {
      const row = await prisma.intervention.create({
        data: { userId, name: a.name, category: a.category, dose: a.dose, startDate: utc(a.startDate), endDate: a.endDate ? utc(a.endDate) : null, notes: encryptField(a.notes) },
      });
      return okResponse({ id: row.id });
    }

    const existing = await prisma.intervention.findFirst({ where: { id: a.id, userId } });
    if (!existing) return failResponse(404, { form: "That intervention no longer exists." }, "not_found");

    if (a.action === "end") {
      if (a.endDate < iso(existing.startDate)) return failResponse(400, { endDate: "End date must be on or after the start date." });
      await prisma.intervention.updateMany({ where: { id: a.id, userId }, data: { endDate: utc(a.endDate) } });
      return okResponse({ id: a.id });
    }

    const plan = planDoseChange(
      {
        name: existing.name,
        category: existing.category as InterventionCategory,
        dose: existing.dose,
        startDate: iso(existing.startDate),
        endDate: existing.endDate ? iso(existing.endDate) : null,
        notes: decryptField(existing.notes),
      },
      { effectiveDate: a.effectiveDate, newDose: a.newDose },
    );
    if (!plan.ok) return failResponse(400, plan.errors);
    const [, created] = await prisma.$transaction([
      prisma.intervention.updateMany({ where: { id: a.id, userId }, data: { endDate: utc(plan.endCurrentOn) } }),
      prisma.intervention.create({
        // If the old notes cannot be decrypted, carry the original ciphertext over rather than the placeholder.
        data: { ...plan.next, userId, notes: isUnreadable(decryptField(existing.notes)) ? existing.notes : encryptField(plan.next.notes ?? null), startDate: utc(plan.next.startDate), endDate: null },
      }),
    ]);
    return okResponse({ id: created.id });
  } catch (e) {
    return internalError(e, "POST /api/interventions");
  }
}
