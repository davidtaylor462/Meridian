import { requireUser } from "@/lib/auth";
import { failResponse, internalError, okResponse, readJson, zodErrors } from "@/lib/api";
import { prisma } from "@/lib/db";
import { wearableImportSchema } from "@/lib/schemas";

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);

export async function POST(req: Request) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const userId = auth.user.id;
  const body = await readJson(req);
  if (!body.ok) return body.response;
  const parsed = wearableImportSchema.safeParse(body.value);
  if (!parsed.success) return failResponse(400, zodErrors(parsed.error));
  const { source, rows } = parsed.data;

  try {
    const dates = rows.map((r) => utc(r.date));
    const existing = await prisma.wearableDailyMetric.findMany({ where: { userId, source, date: { in: dates } }, select: { date: true } });
    const had = new Set(existing.map((e) => e.date.toISOString().slice(0, 10)));

    // Only write metrics that have values, so a partial file never blanks existing data.
    const ops = rows.map((r) => {
      const metrics = Object.fromEntries(
        (["sleepMinutes", "deepSleepMinutes", "rhr", "hrv", "tempDeviation"] as const).filter((k) => r[k] !== null).map((k) => [k, r[k]]),
      );
      return prisma.wearableDailyMetric.upsert({
        where: { userId_date_source: { userId, date: utc(r.date), source } },
        create: { userId, date: utc(r.date), source, ...metrics },
        update: metrics,
      });
    });
    await prisma.$transaction(ops);
    const updated = rows.filter((r) => had.has(r.date)).length;
    return okResponse({ created: rows.length - updated, updated });
  } catch (e) {
    return internalError(e, "POST /api/ingest/wearables");
  }
}
