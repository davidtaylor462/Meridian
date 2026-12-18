import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { BeforeAfter, InsightMetric } from "@/lib/insights";
import { formatDay, tsOf } from "@/lib/series";
import type { InterventionBar } from "@/lib/timeline";

const LABEL: Record<InsightMetric, { name: string; unit: string; digits: number }> = {
  hrv: { name: "HRV", unit: "ms", digits: 1 },
  deepSleepHours: { name: "Deep sleep", unit: "h per night", digits: 2 },
  rhr: { name: "Resting heart rate", unit: "bpm", digits: 1 },
  symptomMax: { name: "Daily peak symptom severity", unit: "out of 5", digits: 1 },
};

export function InsightsCard({
  items,
  starts,
  splitDate,
}: {
  items: BeforeAfter[];
  starts: InterventionBar[];
  splitDate: string;
}) {
  if (items.length === 0) return null;
  const names = starts.map((s) => s.name).join(" and ");
  return (
    <Card className="border-[#e7e2d9] bg-[#fffdf9]">
      <CardHeader>
        <CardTitle className="font-serif text-lg font-normal">
          Around the start of {names} ({formatDay(tsOf(splitDate), true)})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1.5 text-sm text-[#1f1d1a]">
        {items.map((i) => {
          const m = LABEL[i.metric];
          return (
            <p key={i.metric}>
              {m.name} averaged <strong>{i.before.toFixed(m.digits)}</strong> {m.unit} in the {i.beforeDays} {i.beforeDays === 1 ? "day" : "days"} before and{" "}
              <strong>{i.after.toFixed(m.digits)}</strong> {m.unit} in the {i.afterDays} {i.afterDays === 1 ? "day" : "days"} from that date.
            </p>
          );
        })}
        <p className="pt-2 text-xs text-[#7a746b]">
          A description of two time windows of up to 30 days each (fewer if less data exists). Many things can change over weeks, so this does not show why a change
          occurred.
        </p>
      </CardContent>
    </Card>
  );
}
