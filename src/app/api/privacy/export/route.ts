import { requireUser } from "@/lib/auth";
import { failResponse, internalError, zodErrors } from "@/lib/api";
import { toCsv } from "@/lib/data-controls";
import { exportQuerySchema } from "@/lib/schemas";
import { exportUserData } from "@/server/user-data";

export async function GET(req: Request) {
  const auth = await requireUser();
  if (!auth.ok) return auth.response;
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const parsed = exportQuerySchema.safeParse(params);
  if (!parsed.success) return failResponse(400, zodErrors(parsed.error));
  const { format, stream } = parsed.data;
  const today = new Date().toISOString().slice(0, 10);
  try {
    const data = await exportUserData(auth.user.id);
    const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
    if (format === "csv" && stream) {
      const section = data[stream];
      const rows = (Array.isArray(section) ? section : section ? [section] : []) as Record<string, unknown>[];
      return new Response(toCsv(rows), {
        headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="meridian-${stream}-${today}.csv"` },
      });
    }
    return new Response(JSON.stringify(data, null, 2), {
      headers: { ...headers, "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="meridian-export-${today}.json"` },
    });
  } catch (e) {
    return internalError(e, "GET /api/privacy/export");
  }
}
