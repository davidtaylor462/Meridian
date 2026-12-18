import { failResponse, internalError, okResponse, readJson, zodErrors } from "@/lib/api";
import { prisma } from "@/lib/db";
import { checkInSchema } from "@/lib/schemas";
import { buildSymptomRows } from "@/lib/symptoms";

export async function POST(req: Request) {
  const body = await readJson(req);
  if (!body.ok) return body.response;
  const parsed = checkInSchema.safeParse(body.value);
  if (!parsed.success) return failResponse(400, zodErrors(parsed.error));
  try {
    const date = new Date(`${parsed.data.date}T00:00:00Z`);
    const rows = buildSymptomRows(parsed.data).map((r) => ({ ...r, date }));
    const [removed, created] = await prisma.$transaction([
      prisma.symptomLog.deleteMany({ where: { date } }),
      prisma.symptomLog.createMany({ data: rows }),
    ]);
    return okResponse({ saved: created.count, replaced: removed.count });
  } catch (e) {
    return internalError(e, "POST /api/symptoms");
  }
}
