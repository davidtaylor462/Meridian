import { requireUser } from "@/lib/auth";
import { computeAnalytics, payloadFacts } from "@/lib/analytics";
import { ageBand } from "@/lib/privacy";
import { failResponse, internalError, okResponse, readJson, zodErrors } from "@/lib/api";
import { buildBrief } from "@/lib/brief";
import { deterministicInsights, questionsFromInsights } from "@/lib/insights";
import { briefRequestSchema } from "@/lib/schemas";
import { loadTimeline } from "@/lib/timeline";
import { AiError, writeBriefQuestions } from "@/server/insight-writer";

export async function POST(req: Request) {
  const auth = await requireUser({ consent: true });
  if (!auth.ok) return auth.response;
  const { user } = auth;
  const body = await readJson(req);
  if (!body.ok) return body.response;
  const parsed = briefRequestSchema.safeParse(body.value);
  if (!parsed.success) return failResponse(400, zodErrors(parsed.error));
  const { windowDays, focus } = parsed.data;

  try {
    const timeline = await loadTimeline(user.id);
    const payload = computeAnalytics(timeline, windowDays);
    const facts = payloadFacts(payload);
    const fallback = () => questionsFromInsights(deterministicInsights(payload, facts), focus, 5);

    let questions: string[];
    let questionsSource: "ai" | "deterministic" = "deterministic";
    let note: string | null = null;
    if (!payload.hasData) {
      questions = fallback();
    } else if (!user.aiEnabled) {
      questions = fallback();
      note = "AI writing is turned off in Settings. Questions were generated directly from your data.";
    } else {
      try {
        questions = await writeBriefQuestions({
          payload, facts, focus,
          context: { stage: timeline.profile?.reproductiveStage ?? "unknown", ageRange: timeline.profile ? ageBand(timeline.profile.birthYear) : undefined, surgicalHistory: timeline.profile?.surgicalHistory ?? [], familyRisks: timeline.profile?.familyRisks ?? [] },
        });
        questionsSource = "ai";
      } catch (e) {
        if (!(e instanceof AiError)) throw e;
        questions = fallback();
        note = e.code === "missing_api_key"
          ? "Questions were generated directly from your data. Add ANTHROPIC_API_KEY to .env and restart for written questions."
          : `${e.message} Questions were generated directly from your data instead.`;
      }
    }
    return okResponse(buildBrief({ payload, timeline, focus, questions, questionsSource, note, now: new Date() }));
  } catch (e) {
    return internalError(e, "POST /api/brief");
  }
}
