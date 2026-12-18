import { computeAnalytics, payloadFacts } from "@/lib/analytics";
import { requireUser } from "@/lib/auth";
import { ageBand } from "@/lib/privacy";
import { failResponse, internalError, okResponse, readJson, zodErrors } from "@/lib/api";
import { prisma } from "@/lib/db";
import { deterministicInsights, insightToRow, type Insight } from "@/lib/insights";
import { analyzeRequestSchema } from "@/lib/schemas";
import { loadTimeline } from "@/lib/timeline";
import { AiError, writeInsights } from "@/server/insight-writer";

export async function POST(req: Request) {
  const auth = await requireUser({ consent: true });
  if (!auth.ok) return auth.response;
  const { user } = auth;
  const body = await readJson(req);
  if (!body.ok) return body.response;
  const parsed = analyzeRequestSchema.safeParse(body.value);
  if (!parsed.success) return failResponse(400, zodErrors(parsed.error));
  const { windowDays } = parsed.data;

  try {
    const timeline = await loadTimeline(user.id);
    const payload = computeAnalytics(timeline, windowDays);
    if (!payload.hasData) return okResponse({ count: 0, source: "deterministic", usedAi: false, note: "There is no data to analyse yet." });
    const facts = payloadFacts(payload);

    let insights: Insight[] = [];
    let note: string | null = null;
    if (!user.aiEnabled) {
      note = "AI writing is turned off in Settings, so basic pattern cards were generated from your data.";
    } else try {
      const ai = await writeInsights({
        payload, facts,
        context: { stage: timeline.profile?.reproductiveStage ?? "unknown", ageRange: timeline.profile ? ageBand(timeline.profile.birthYear) : undefined, surgicalHistory: timeline.profile?.surgicalHistory ?? [], familyRisks: timeline.profile?.familyRisks ?? [] },
      });
      insights = ai.insights;
      if (insights.length === 0) note = "The written insights could not be checked against your data, so basic pattern cards were used instead.";
      else if (ai.dropped > 0) note = `${ai.dropped} generated ${ai.dropped === 1 ? "insight was" : "insights were"} left out because ${ai.dropped === 1 ? "it" : "they"} could not be checked against your data.`;
    } catch (e) {
      if (!(e instanceof AiError)) throw e;
      note = e.code === "missing_api_key"
        ? "Basic pattern cards were generated from your data. Add ANTHROPIC_API_KEY to .env and restart for written insights."
        : `${e.message} Basic pattern cards were used instead.`;
    }

    const usedAi = insights.length > 0;
    if (!usedAi) insights = deterministicInsights(payload, facts);

    await prisma.$transaction([
      prisma.intelligenceInsight.deleteMany({ where: { userId: user.id, windowDays } }),
      prisma.intelligenceInsight.createMany({ data: insights.map((i) => ({ ...insightToRow(i), userId: user.id })) }),
    ]);
    return okResponse({ count: insights.length, source: usedAi ? "ai" : "deterministic", usedAi, note });
  } catch (e) {
    return internalError(e, "POST /api/intelligence/analyze");
  }
}
