import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { AnalyticsPayload, Fact } from "@/lib/analytics";
import { BRIEF_FOCUS_LABELS, type BriefFocus } from "@/lib/domain";
import { describeError, deidentifyForAi } from "@/lib/privacy";
import { guardAiInsights, textIsGrounded, type Insight } from "@/lib/insights";
import { briefQuestionsAiSchema, insightsAiSchema, type BriefQuestionsAi, type InsightsAi } from "@/lib/schemas";

export class AiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export type AiClient = { messages: { parse(params: never): Promise<unknown> } };
export interface ProfileContext {
  stage: string;
  /** Five-year age band, e.g. "45-49". Never a birth year or exact age. */
  ageRange?: string;
  surgicalHistory: string[];
  familyRisks: string[];
}

const DEFAULT_MODEL = "claude-sonnet-5-5";

const RULES = `You help a person prepare for a clinical visit by describing patterns in their own tracked health data.

Grounding rules (strict):
- Use only the facts provided in "facts". Cite the supporting facts by id in citationIds (at least one per insight).
- Every number and date you write must be copied from the cited facts. You may round to the precision of the fact, and you may state a decrease as a positive amount ("24% lower"). Do not calculate, estimate or infer any other number, including counts and percentages that are not in the facts. Dates must be written as YYYY-MM-DD.
- Do not repeat numbers or dates from the profile context.

Safety rules (strict):
- Be observational. Describe what the data shows over time. Never diagnose, never say a condition is likely, and never suggest what a pattern means medically.
- Never advise starting, stopping, changing, adjusting or timing any medication, hormone therapy, supplement or dose. Never tell the person what they should do.
- Associations are not causes; say so when you describe one.
- Questions must be neutral prompts the person could ask their clinician (for example "Could we look at this together?").`;

function resolveClient(client?: AiClient): AiClient {
  if (client) return client;
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) throw new AiError(503, "missing_api_key", "No Anthropic API key is configured (set ANTHROPIC_API_KEY in .env and restart).");
  return new Anthropic({ apiKey }) as unknown as AiClient;
}

function factsForModel(facts: Fact[]) {
  return facts.map(({ id, label, value, unit, date, from, to }) => ({ id, label, value, unit, ...(date ? { date } : {}), ...(from ? { from } : {}), ...(to ? { to } : {}) }));
}

async function callParse<T>(client: AiClient, system: string, user: unknown, schema: Parameters<typeof zodOutputFormat>[0]): Promise<T> {
  let response: { stop_reason: string | null; parsed_output: T | null };
  try {
    response = (await client.messages.parse({
      model: process.env.MERIDIAN_INSIGHT_MODEL?.trim() || DEFAULT_MODEL,
      max_tokens: 8000,
      system,
      // Every string leaves through the de-identifier; numbers, ids and dates (the facts) are untouched.
      messages: [{ role: "user", content: JSON.stringify(deidentifyForAi(user)) }],
      output_config: { format: zodOutputFormat(schema) },
    } as never)) as typeof response;
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) throw new AiError(429, "rate_limited", "The writing service is busy right now. Try again in a moment.");
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AiError(502, "upstream_auth", "The configured Anthropic API key was rejected.");
    if (e instanceof Anthropic.APIError) {
      console.error("Anthropic request failed:", describeError(e));
      throw new AiError(502, "upstream", "The writing service returned an error.");
    }
    throw e;
  }
  if (response.stop_reason === "refusal") throw new AiError(422, "refused", "The writing service declined this request.");
  if (!response.parsed_output) throw new AiError(422, "unreadable", "The writing service returned an unreadable response.");
  return response.parsed_output;
}

export async function writeInsights(
  input: { payload: AnalyticsPayload; facts: Fact[]; context: ProfileContext },
  opts: { client?: AiClient } = {},
): Promise<{ insights: Insight[]; dropped: number }> {
  const client = resolveClient(opts.client);
  const system = `${RULES}\n\nWrite 3 to 6 insights across these categories where the facts support them: sleep_biometrics, symptom_pattern, lab_trajectory, intervention_shift. Skip a category when the facts do not support an insight. Each insight has a short neutral title, an observation of one to three sentences, citationIds, and one or two questionsForClinician.`;
  const out = await callParse<InsightsAi>(client, system, {
    window: input.payload.window,
    profileContext: input.context,
    facts: factsForModel(input.facts),
  }, insightsAiSchema);
  return guardAiInsights(out, input.facts, input.payload);
}

export async function writeBriefQuestions(
  input: { payload: AnalyticsPayload; facts: Fact[]; context: ProfileContext; focus: BriefFocus },
  opts: { client?: AiClient } = {},
): Promise<string[]> {
  const client = resolveClient(opts.client);
  const system = `${RULES}\n\nWrite 3 to 5 specific questions the person could bring to a 15-minute visit, tailored to the data. Visit focus: ${BRIEF_FOCUS_LABELS[input.focus]}. Order the most relevant to that focus first.`;
  const out = await callParse<BriefQuestionsAi>(client, system, {
    window: input.payload.window,
    profileContext: input.context,
    facts: factsForModel(input.facts),
  }, briefQuestionsAiSchema);
  const good = out.questions.map((q) => q.trim()).filter((q) => q && textIsGrounded(q, input.facts));
  if (good.length < 3) throw new AiError(422, "ungrounded", "The generated questions could not be checked against your data.");
  return good.slice(0, 5);
}
