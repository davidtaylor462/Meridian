import { requireUser } from "@/lib/auth";
import { failResponse, internalError, okResponse } from "@/lib/api";
import { sniffFileType } from "@/lib/file-sniff";
import { ExtractError, extractLabReport } from "@/server/lab-extractor";

const MAX_BYTES = 10 * 1024 * 1024;
const TOO_BIG = "That file is larger than 10 MB.";

export async function POST(req: Request) {
  // The file is sent to an external AI service, so this needs consent and the user's AI opt-in.
  const auth = await requireUser({ consent: true });
  if (!auth.ok) return auth.response;
  if (!auth.user.aiEnabled) {
    return failResponse(403, { form: "AI processing is turned off in Settings. Turn it on to read a report, or enter the results by hand." }, "ai_disabled");
  }
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BYTES + 64 * 1024) return failResponse(413, { file: TOO_BIG }, "too_large");

  let file: FormDataEntryValue | null;
  try {
    file = (await req.formData()).get("file");
  } catch {
    return failResponse(400, { form: "Send the report as multipart form data with a “file” field." }, "invalid_form");
  }
  if (!(file instanceof File)) return failResponse(400, { file: "Choose a file to upload." });
  if (file.size === 0) return failResponse(400, { file: "That file is empty." });
  if (file.size > MAX_BYTES) return failResponse(413, { file: TOO_BIG }, "too_large");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffFileType(bytes);
  if (!type) return failResponse(415, { file: "Upload a PDF, PNG, JPEG or WebP file." }, "unsupported_type");

  try {
    return okResponse(await extractLabReport({ bytes, type }));
  } catch (e) {
    if (e instanceof ExtractError) return failResponse(e.status, { form: e.message }, e.code);
    return internalError(e, "POST /api/ingest/labs/extract");
  }
}
