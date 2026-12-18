"use client";

import { interventionImpact, type ImpactRow } from "@/lib/analysis";
import { formatDay, tsOf } from "@/lib/series";
import type { DayPoint, InterventionBar } from "@/lib/timeline";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const DIGITS: Record<ImpactRow["metric"], number> = { deepSleepMinutes: 0, hrv: 1, symptomSeverity: 2 };

const num = (r: ImpactRow, v: number | null) => (v === null ? "–" : v.toFixed(DIGITS[r.metric]));
const signed = (r: ImpactRow, v: number | null) => (v === null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(DIGITS[r.metric])}`);
const pct = (v: number | null) => (v === null ? "n/a" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(0)}%`);

export function ImpactDialog({ intervention, days, onClose }: { intervention: InterventionBar | null; days: DayPoint[]; onClose: () => void }) {
  const impact = intervention ? interventionImpact(days, intervention) : null;

  return (
    <Dialog open={intervention !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        {intervention && impact && (
          <>
            <DialogHeader>
              <DialogTitle className="font-serif text-xl font-normal">
                Before and after: {intervention.name}{intervention.dose ? ` ${intervention.dose}` : ""}
              </DialogTitle>
              <DialogDescription>
                Recorded start {formatDay(tsOf(intervention.start), true)}
                {intervention.end ? `, end ${formatDay(tsOf(intervention.end), true)}` : ", ongoing"}.
              </DialogDescription>
            </DialogHeader>

            {impact.beforeDays === 0 && (
              <p className="rounded-md bg-[#f3efe6] px-3 py-2 text-sm text-[#52606d]">
                No data before the start date, so there is nothing to compare.
              </p>
            )}
            {impact.afterDays === 0 && (
              <p className="rounded-md bg-[#f3efe6] px-3 py-2 text-sm text-[#52606d]">No data from the start date onward.</p>
            )}

            {impact.beforeDays > 0 && impact.afterDays > 0 && (impact.beforeDays < 30 || impact.afterDays < 30) && (
              <p className="rounded-md bg-[#f3efe6] px-3 py-2 text-sm text-[#52606d]">
                Fewer than 30 days of data on one side, so these averages are based on a short window and can shift easily.
              </p>
            )}

            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#7a746b]">
                  <th className="pb-1 font-normal">Average</th>
                  <th className="pb-1 font-normal">Before ({impact.beforeDays} {impact.beforeDays === 1 ? "day" : "days"})</th>
                  <th className="pb-1 font-normal">After ({impact.afterDays} {impact.afterDays === 1 ? "day" : "days"})</th>
                  <th className="pb-1 font-normal">Difference</th>
                </tr>
              </thead>
              <tbody>
                {impact.rows.map((r) => (
                  <tr key={r.metric} className="border-t border-[#e7e2d9]">
                    <td className="py-2 pr-2">{r.label}<span className="block text-xs text-[#7a746b]">{r.unit}</span></td>
                    <td className="py-2">{num(r, r.before)}</td>
                    <td className="py-2">{num(r, r.after)}</td>
                    <td className="py-2">{signed(r, r.delta)} <span className="text-xs text-[#7a746b]">({pct(r.pct)})</span></td>
                  </tr>
                ))}
              </tbody>
            </table>

            <p className="text-xs text-[#7a746b]">
              Based on up to 30 days before the start date and every recorded day from it{intervention.end ? " until its end date" : " onward"}. Days
              with no symptom logged count as 0. This describes two time windows; many things can change over weeks, so it does not show why a
              change occurred.
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
