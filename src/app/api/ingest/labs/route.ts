import { requireUser } from "@/lib/auth";
import { failResponse, internalError, okResponse, readJson, zodErrors } from "@/lib/api";
import { resolveFlag } from "@/lib/biomarkers";
import { prisma } from "@/lib/db";
import { labSaveSchema } from "@/lib/schemas";

export async function POST(req: Request) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const userId = auth.user.id;
  const body = await readJson(req);
  if (!body.ok) return body.response;
  const parsed = labSaveSchema.safeParse(body.value);
  if (!parsed.success) return failResponse(400, zodErrors(parsed.error));
  const { reportDate, labName, results } = parsed.data;

  try {
    const testDate = new Date(`${reportDate}T00:00:00Z`);
    const existing = await prisma.labResult.findMany({ where: { userId, testDate, biomarker: { in: results.map((r) => r.biomarker) } }, select: { biomarker: true } });
    const had = new Set(existing.map((e) => e.biomarker));

    await prisma.$transaction(
      results.map((r) => {
        const fields = { value: r.value, unit: r.unit, refLow: r.refLow, refHigh: r.refHigh, flag: resolveFlag(r) ?? "normal", labName };
        return prisma.labResult.upsert({
          where: { userId_testDate_biomarker: { userId, testDate, biomarker: r.biomarker } },
          create: { userId, testDate, biomarker: r.biomarker, ...fields },
          update: fields,
        });
      }),
    );
    const updated = results.filter((r) => had.has(r.biomarker)).length;
    return okResponse({ created: results.length - updated, updated });
  } catch (e) {
    return internalError(e, "POST /api/ingest/labs");
  }
}
