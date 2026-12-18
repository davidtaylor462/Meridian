import { requireUser } from "@/lib/auth";
import { crossOriginResponse, failResponse, internalError, okResponse, readJson, sameOrigin, zodErrors } from "@/lib/api";
import { prisma } from "@/lib/db";
import { consentRequestSchema } from "@/lib/schemas";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return crossOriginResponse();
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const body = await readJson(req);
  if (!body.ok) return body.response;
  const parsed = consentRequestSchema.safeParse(body.value);
  if (!parsed.success) return failResponse(400, zodErrors(parsed.error));
  const { notice } = parsed.data;
  try {
    const existing = await prisma.consentRecord.findFirst({ where: { userId: auth.user.id, notice }, select: { acceptedAt: true } });
    const record = existing ?? (await prisma.consentRecord.create({ data: { userId: auth.user.id, notice }, select: { acceptedAt: true } }));
    return okResponse({ notice, acceptedAt: record.acceptedAt.toISOString() });
  } catch (e) {
    return internalError(e, "POST /api/privacy/consent");
  }
}
