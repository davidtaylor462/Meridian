import type { z } from "zod";
import { describeError } from "./privacy";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; code?: string; errors: Record<string, string> };

/** Flatten Zod issues to `{ "results.0.value": "message" }`; root-level issues use the key `form`. */
export function zodErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.join(".") : "form";
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}

export function okResponse<T>(data: T, status = 200): Response {
  const body: ApiResult<T> = { ok: true, data };
  return Response.json(body, { status });
}

export function failResponse(status: number, errors: Record<string, string>, code?: string): Response {
  const body: ApiResult<never> = { ok: false, errors, ...(code ? { code } : {}) };
  return Response.json(body, { status });
}

export async function readJson(req: Request): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  try {
    return { ok: true, value: await req.json() };
  } catch {
    return { ok: false, response: failResponse(400, { form: "Request body must be valid JSON." }, "invalid_json") };
  }
}

/** Log details server-side; return a generic message to the client. */
export function internalError(error: unknown, label: string): Response {
  // Never log the error object or message: they can echo query text or health data.
  console.error(`${label} failed:`, describeError(error));
  return failResponse(500, { form: "Something went wrong while saving. Please try again." }, "internal");
}

/** CSRF defence for state-changing routes: a browser-sent Origin must match this host (requests with no Origin pass). */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host);
  } catch {
    return false;
  }
}
export const crossOriginResponse = () => failResponse(403, { form: "That request came from another site." }, "cross_origin");
