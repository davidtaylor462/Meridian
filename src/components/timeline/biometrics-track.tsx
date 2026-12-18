"use client";

import { CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { normalizeSeries } from "@/lib/analysis";
import { addMovingAverage, formatDay, padDomain, tsOf, type Row } from "@/lib/series";
import type { InterventionBar } from "@/lib/timeline";
import { trackHandlers } from "./use-track-events";
import { AXIS_W, COLORS, INTERVENTION_COLOR, MARGIN, METRIC_DEFS, SYNC_ID, type MetricKey } from "./theme";

interface Props {
  rows: Row[];
  metrics: MetricKey[];
  minTs: number;
  maxTs: number;
  ticks: number[];
  interventions: InterventionBar[];
  hoverTs: number | null;
  onHover: (ts: number | null) => void;
  onSelect: (ts: number) => void;
}

export function BiometricsTrack({ rows, metrics, minTs, maxTs, ticks, interventions, hoverTs, onHover, onSelect }: Props) {
  const data = normalizeSeries(addMovingAverage(rows, metrics, 7), metrics.map((m) => `${m}_ma`));
  const handlers = trackHandlers(rows, { onHover, onSelect }, hoverTs);

  return (
    <section aria-label="Wearable biometrics" className="border-t border-[#e7e2d9] pt-4">
      <div className="mb-1 flex items-baseline justify-between gap-4 pl-14">
        <h2 className="font-serif text-lg">Wearable biometrics</h2>
        <p className="text-xs text-[#7a746b]">7-day averages, each line scaled to its own range in view; hover for real values</p>
      </div>
      <div style={{ height: 210 }} role="img" aria-label="Wearable biometrics over time">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={MARGIN} syncId={SYNC_ID} syncMethod="value" {...handlers}>
            <CartesianGrid stroke={COLORS.grid} vertical={false} />
            <XAxis
              dataKey="ts" type="number" scale="time" domain={padDomain(minTs, maxTs)} ticks={ticks}
              tickFormatter={(t: number) => formatDay(t)} tick={{ fontSize: 11, fill: COLORS.muted }}
              tickLine={false} axisLine={{ stroke: COLORS.grid }} allowDataOverflow
            />
            <YAxis yAxisId="left" width={AXIS_W} domain={[0, 1]} ticks={[0, 1]}
              tickFormatter={(v: number) => (v === 0 ? "lower" : "higher")}
              tick={{ fontSize: 10, fill: COLORS.muted }} tickLine={false} axisLine={false} />
            <YAxis yAxisId="right" orientation="right" width={AXIS_W} tick={false} axisLine={false} tickLine={false} />
            {interventions.filter((iv) => tsOf(iv.start) >= minTs).map((iv) => (
              <ReferenceLine key={iv.id} yAxisId="left" x={tsOf(iv.start)} stroke={INTERVENTION_COLOR[iv.category] ?? COLORS.slate}
                strokeDasharray="4 3" strokeOpacity={0.7} ifOverflow="hidden" />
            ))}
            {metrics.map((m) => (
              <Line key={m} yAxisId="left" dataKey={`${m}_ma_n`} name={METRIC_DEFS[m].label} type="monotone"
                stroke={METRIC_DEFS[m].color} strokeWidth={2.25} dot={false} activeDot={false} isAnimationActive={false} connectNulls={false} />
            ))}
            {hoverTs !== null && <ReferenceLine yAxisId="left" x={hoverTs} stroke={COLORS.ink} strokeOpacity={0.45} />}
            <Tooltip content={() => null} cursor={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
