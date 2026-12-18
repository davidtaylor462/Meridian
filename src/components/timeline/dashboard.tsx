"use client";

import { useMemo, useState } from "react";
import { beforeAfter } from "@/lib/insights";
import { addMovingAverage, formatDay, toRows, tsOf, xTicks } from "@/lib/series";
import { sliceRange, type RangeDays, type Timeline } from "@/lib/timeline";
import { InsightsCard } from "./insights-card";
import { LabLane } from "./lab-lane";
import { MetricPanel } from "./metric-panel";
import { RangeToggle } from "./range-toggle";
import { COLORS, INTERVENTION_COLOR } from "./theme";

export function TimelineDashboard({ timeline }: { timeline: Timeline }) {
  const [range, setRange] = useState<RangeDays>(120);
  const view = useMemo(() => sliceRange(timeline, range), [timeline, range]);

  const rows = useMemo(
    () => addMovingAverage(toRows(view.days), ["sleepHours", "deepSleepHours", "rhr", "hrv", "tempDeviation"], 7),
    [view.days],
  );
  const minTs = rows[0].ts;
  const maxTs = rows[rows.length - 1].ts;
  const ticks = xTicks(minTs, maxTs, range <= 30 ? 7 : range <= 90 ? 14 : 21);

  // Insights compare the 30 days either side of the earliest HRT start, independent of the chosen range.
  const hrtStarts = timeline.interventions.filter((i) => i.category === "hrt");
  const splitDate = hrtStarts[0]?.start;
  const sameStart = hrtStarts.filter((i) => i.start === splitDate);
  const insights = useMemo(
    () => (splitDate ? beforeAfter(timeline.days, splitDate, 30) : []),
    [timeline.days, splitDate],
  );

  const shared = { rows, interventions: view.interventions, minTs, maxTs, ticks };

  return (
    <main className="mx-auto max-w-5xl px-6 py-10 text-[#1f1d1a]">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-[#7a746b]">Longitudinal timeline</p>
          <h1 className="font-serif text-4xl">Meridian</h1>
          <p className="mt-1 text-sm text-[#7a746b]">
            {formatDay(minTs, true)} – {formatDay(maxTs, true)} · wearables, symptoms, labs and interventions on one axis
          </p>
        </div>
        <RangeToggle value={range} onChange={setRange} />
      </header>

      {view.interventions.length > 0 && (
        <ul className="mb-6 flex flex-wrap gap-x-5 gap-y-1 pl-14 text-xs text-[#7a746b]" aria-label="Interventions">
          {view.interventions.map((iv) => (
            <li key={iv.id} className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: INTERVENTION_COLOR[iv.category] ?? COLORS.slate, opacity: 0.8 }} />
              {iv.name}
              {iv.dose ? ` ${iv.dose}` : ""} · from {formatDay(tsOf(iv.start))}
              {iv.end ? ` to ${formatDay(tsOf(iv.end))}` : ""}
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-6">
        <MetricPanel
          {...shared}
          title="Sleep"
          caption="Total sleep (left) and deep sleep (right), hours"
          leftUnit="h"
          rightUnit="h"
          series={[
            { key: "sleepHours", label: "Sleep", color: COLORS.slate, axis: "left", smooth: true },
            { key: "deepSleepHours", label: "Deep sleep", color: COLORS.plum, axis: "right", smooth: true },
          ]}
        />
        <MetricPanel
          {...shared}
          title="HRV and resting heart rate"
          caption="HRV in ms (left), resting heart rate in bpm (right)"
          leftUnit="ms"
          rightUnit="bpm"
          series={[
            { key: "hrv", label: "HRV", color: COLORS.sage, axis: "left", smooth: true },
            { key: "rhr", label: "Resting HR", color: COLORS.clay, axis: "right", smooth: true },
          ]}
        />
        <MetricPanel
          {...shared}
          title="Temperature deviation"
          caption="Nightly skin temperature vs personal baseline, °C"
          leftUnit="°C"
          zeroLine
          height={140}
          series={[{ key: "tempDeviation", label: "Deviation", color: COLORS.gold, axis: "left", smooth: true }]}
        />
        <MetricPanel
          {...shared}
          title="Symptom severity"
          caption="Daily peak across logged symptoms, with night sweats; 0 = none logged"
          leftDomain={[0, 5]}
          yTicks={[0, 1, 2, 3, 4, 5]}
          height={150}
          series={[
            { key: "symptomMax", label: "Daily peak (1–5)", color: COLORS.slate, axis: "left", kind: "step-area" },
            { key: "nightSweats", label: "Night sweats (1–5)", color: COLORS.clay, axis: "left" },
          ]}
        />
        <LabLane labs={view.labs} interventions={view.interventions} minTs={minTs} maxTs={maxTs} ticks={ticks} />
      </div>

      {splitDate && (
        <div className="mt-10">
          <InsightsCard items={insights} starts={sameStart} splitDate={splitDate} />
        </div>
      )}

      <footer className="mt-10 border-t border-[#e7e2d9] pt-4 text-xs text-[#7a746b]">
        Observations only, not medical advice or diagnosis. Shaded bands mark when an intervention was recorded as active.
      </footer>
    </main>
  );
}
