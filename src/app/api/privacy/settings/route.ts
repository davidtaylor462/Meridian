import { requireUser } from "@/lib/auth";
import { crossOriginResponse, failResponse, internalError, okResponse, readJson, sameOrigin, zodErrors } from "@/lib/api";
import { prisma } from "@/lib/db";
import { settingsRequestSchema } from "@/lib/schemas";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return crossOriginResponse();
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const body = await readJson(req);
  if (!body.ok) return body.response;
  const parsed = settingsRequestSchema.safeParse(body.value);
  if (!parsed.success) return failResponse(400, zodErrors(parsed.error));
  try {
    await prisma.user.update({ where: { id: auth.user.id }, data: { aiEnabled: parsed.data.aiEnabled } });
    return okResponse({ aiEnabled: parsed.data.aiEnabled });
  } catch (e) {
    return internalError(e, "POST /api/privacy/settings");
  }
}
