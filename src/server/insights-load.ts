import { computeAnalytics, payloadFacts, WINDOWS, type WindowDays } from "@/lib/analytics";
import { prisma } from "@/lib/db";
import { deterministicInsights, rowToInsight, type StoredInsight } from "@/lib/insights";
import type { Timeline } from "@/lib/timeline";

export interface InsightSet {
  insights: (Omit<StoredInsight, "id" | "generatedAt"> & { id: string; generatedAt: string | null })[];
  generatedAt: string | null; // null = computed live, not yet saved
}
export type InsightsByWindow = Record<WindowDays, InsightSet>;

/** Saved insights per window; windows never refreshed show live basic cards from the same maths. */
export async function loadInsights(timeline: Timeline, userId: string): Promise<InsightsByWindow> {
  const rows = await prisma.intelligenceInsight.findMany({ where: { userId }, orderBy: { generatedAt: "asc" } });
  const out = {} as InsightsByWindow;
  for (const w of WINDOWS) {
    const stored = rows.filter((r) => r.windowDays === w).map(rowToInsight);
    if (stored.length > 0) {
      out[w] = { insights: stored, generatedAt: stored[0].generatedAt };
      continue;
    }
    const payload = computeAnalytics(timeline, w);
    out[w] = { insights: deterministicInsights(payload, payloadFacts(payload)).map((i, n) => ({ ...i, id: `live-${w}-${n}`, generatedAt: null })), generatedAt: null };
  }
  return out;
}
