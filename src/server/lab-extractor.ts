import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { canonicalBiomarker, resolveFlag } from "@/lib/biomarkers";
import type { Flag } from "@/lib/domain";
import type { SniffedType } from "@/lib/file-sniff";
import { describeError, redactText } from "@/lib/privacy";
import { labExtractionSchema, type LabExtraction } from "@/lib/schemas";

export class ExtractError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export type ExtractedReport = Omit<LabExtraction, "results"> & { results: (Omit<LabExtraction["results"][number], "flag"> & { flag: Flag | null })[] };

/** The small slice of the SDK this module uses, so tests can inject a fake. */
export type ExtractClient = { messages: { parse(params: never): Promise<unknown> } };

const DEFAULT_MODEL = "claude-sonnet-5-5";

const SYSTEM = `You transcribe laboratory reports into structured data.
Copy only what is printed on the document. Do not interpret results, do not diagnose, and do not add advice or commentary.
- reportDate: the specimen collection date if shown, otherwise the report date, formatted YYYY-MM-DD.
- Include one entry per numeric result. Skip results that are not numeric (e.g. "Negative", "See note").
- value must be a number; if a result is printed like "<0.5", use the number 0.5.
- refLow / refHigh: the printed reference range bounds; use null when a bound is not printed.
- flag: only if the report itself marks the result low or high (L / H); otherwise null.
- Use the analyte name exactly as printed.
- Do not copy or transcribe any patient name, date of birth, address, phone number, email or identification number. Leave them out of every field, including labName (use only the laboratory's own name).`;

const MEDIA: Record<Exclude<SniffedType, "pdf">, "image/png" | "image/jpeg" | "image/webp"> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function fileBlock(input: { bytes: Uint8Array; type: SniffedType }) {
  const data = toBase64(input.bytes);
  return input.type === "pdf"
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
    : { type: "image", source: { type: "base64", media_type: MEDIA[input.type], data } };
}

export async function extractLabReport(
  input: { bytes: Uint8Array; type: SniffedType },
  opts: { client?: ExtractClient } = {},
): Promise<ExtractedReport> {
  let client = opts.client;
  if (!client) {
    const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) {
      throw new ExtractError(503, "missing_api_key", "Lab extraction needs an Anthropic API key. Set ANTHROPIC_API_KEY in .env and restart, or use “Load sample report” to try the review flow.");
    }
    client = new Anthropic({ apiKey }) as unknown as ExtractClient;
  }

  let response: { stop_reason: string | null; parsed_output: LabExtraction | null };
  try {
    response = (await client.messages.parse({
      model: process.env.MERIDIAN_EXTRACT_MODEL?.trim() || DEFAULT_MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      messages: [{ role: "user", content: [fileBlock(input), { type: "text", text: "Extract every numeric lab result from this report." }] }],
      output_config: { format: zodOutputFormat(labExtractionSchema) },
    } as never)) as typeof response;
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) {
      throw new ExtractError(429, "rate_limited", "The extraction service is busy right now. Wait a moment and try again.");
    }
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      throw new ExtractError(502, "upstream_auth", "The configured Anthropic API key was rejected. Check ANTHROPIC_API_KEY.");
    }
    if (e instanceof Anthropic.APIError) {
      console.error("Anthropic request failed:", describeError(e));
      throw new ExtractError(502, "upstream", "The extraction service returned an error. Please try again.");
    }
    throw e;
  }

  if (response.stop_reason === "refusal") {
    throw new ExtractError(422, "refused", "The extraction service declined to read this file. Try a clearer copy, or enter results manually.");
  }
  const out = response.parsed_output;
  if (!out) throw new ExtractError(422, "unreadable", "Could not read structured results from this file. Try a clearer scan or a different file.");

  const seen = new Set<string>();
  const results = out.results
    .filter((r) => Number.isFinite(r.value) && r.biomarker.trim())
    .map((r) => ({ ...r, biomarker: canonicalBiomarker(r.biomarker), unit: r.unit.trim() }))
    .filter((r) => {
      const k = r.biomarker.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((r) => ({ ...r, flag: resolveFlag(r) }));

  if (results.length === 0) throw new ExtractError(422, "no_results", "No numeric lab results were found in this file.");
  return { reportDate: out.reportDate, labName: (out.labName && redactText(out.labName).trim()) || null, results };
}
