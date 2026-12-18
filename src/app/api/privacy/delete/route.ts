import { requireUser } from "@/lib/auth";
import { crossOriginResponse, failResponse, internalError, okResponse, readJson, sameOrigin, zodErrors } from "@/lib/api";
import { deleteRequestSchema } from "@/lib/schemas";
import { SESSION_COOKIE } from "@/lib/session";
import { deleteAccount, deleteAllHealthData, deleteStream } from "@/server/user-data";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return crossOriginResponse();
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const body = await readJson(req);
  if (!body.ok) return body.response;
  const parsed = deleteRequestSchema.safeParse(body.value);
  if (!parsed.success) return failResponse(400, zodErrors(parsed.error));
  const userId = auth.user.id;
  const request = parsed.data;
  try {
    if (request.scope === "stream") return okResponse({ scope: "stream", stream: request.stream, deleted: await deleteStream(userId, request.stream) });
    if (request.scope === "all") return okResponse({ scope: "all", deleted: await deleteAllHealthData(userId) });
    await deleteAccount(userId);
    const response = okResponse({ scope: "account" });
    response.headers.append("Set-Cookie", `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
    return response;
  } catch (e) {
    return internalError(e, "POST /api/privacy/delete");
  }
}
