"use client";

import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { SYMPTOM_TYPES, type SymptomType } from "@/lib/domain";
import { formatDay, padDomain, tsOf, type Row } from "@/lib/series";
import type { DayPoint, InterventionBar } from "@/lib/timeline";
import { trackHandlers } from "./use-track-events";
import { AXIS_W, COLORS, INTERVENTION_COLOR, MARGIN, SYMPTOM_COLORS, SYMPTOM_LABELS, SYNC_ID } from "./theme";

interface Props {
  days: DayPoint[];
  minTs: number;
  maxTs: number;
  ticks: number[];
  interventions: InterventionBar[];
  hoverTs: number | null;
  onHover: (ts: number | null) => void;
  onSelect: (ts: number) => void;
}

const BLEED_Y = -0.9;

export function SymptomsTrack({ days, minTs, maxTs, ticks, interventions, hoverTs, onHover, onSelect }: Props) {
  const data: Row[] = days.map((d) => {
    const row: Row = { ts: tsOf(d.date), bleedY: d.bleeding ? BLEED_Y : null };
    for (const t of SYMPTOM_TYPES) row[`sym_${t}`] = d.symptomsByType[t as SymptomType] ?? 0;
    return row;
  });
  const handlers = trackHandlers(data, { onHover, onSelect }, hoverTs);
  const present = SYMPTOM_TYPES.filter((t) => days.some((d) => d.symptomsByType[t])) as SymptomType[];

  return (
    <section aria-label="Symptom intensity and cycle" className="border-t border-[#e7e2d9] pt-4">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 pl-14">
        <h2 className="font-serif text-lg">Symptom intensity and cycle</h2>
        <p className="text-xs text-[#7a746b]">Bar height adds the day&apos;s logged severities (each 1–5); ▪ marks a bleeding day</p>
      </div>
      <ul className="mb-1 flex flex-wrap gap-x-4 gap-y-1 pl-14 text-xs text-[#52606d]" aria-label="Symptom colours">
        {present.map((t) => (
          <li key={t} className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: SYMPTOM_COLORS[t] }} />
            {SYMPTOM_LABELS[t]}
          </li>
        ))}
        <li className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLORS.clay, opacity: 0.55 }} />Bleeding day</li>
      </ul>
      <div style={{ height: 190 }} role="img" aria-label="Daily symptom severity by type">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={MARGIN} syncId={SYNC_ID} syncMethod="value" {...handlers}>
            <CartesianGrid stroke={COLORS.grid} vertical={false} />
            <XAxis
              dataKey="ts" type="number" scale="time" domain={padDomain(minTs, maxTs)} ticks={ticks}
              tickFormatter={(t: number) => formatDay(t)} tick={{ fontSize: 11, fill: COLORS.muted }}
              tickLine={false} axisLine={{ stroke: COLORS.grid }} allowDataOverflow
            />
            <YAxis yAxisId="left" width={AXIS_W} domain={[-1.5, "auto"]} allowDecimals={false}
              tickFormatter={(v: number) => (v < 0 ? "" : String(v))}
              tick={{ fontSize: 11, fill: COLORS.muted }} tickLine={false} axisLine={false} />
            <YAxis yAxisId="right" orientation="right" width={AXIS_W} tick={false} axisLine={false} tickLine={false} />
            {interventions.filter((iv) => tsOf(iv.start) >= minTs).map((iv) => (
              <ReferenceLine key={iv.id} yAxisId="left" x={tsOf(iv.start)} stroke={INTERVENTION_COLOR[iv.category] ?? COLORS.slate}
                strokeDasharray="4 3" strokeOpacity={0.7} ifOverflow="hidden" />
            ))}
            <ReferenceLine yAxisId="left" y={0} stroke={COLORS.muted} strokeOpacity={0.5} />
            {SYMPTOM_TYPES.map((t) => (
              <Bar key={t} yAxisId="left" dataKey={`sym_${t}`} name={SYMPTOM_LABELS[t]} stackId="sym"
                fill={SYMPTOM_COLORS[t]} isAnimationActive={false} />
            ))}
            <Line yAxisId="left" dataKey="bleedY" stroke="none" isAnimationActive={false} legendType="none"
              dot={{ r: 3.5, fill: COLORS.clay, fillOpacity: 0.7, stroke: "none" }} activeDot={false} connectNulls={false} />
            {hoverTs !== null && <ReferenceLine yAxisId="left" x={hoverTs} stroke={COLORS.ink} strokeOpacity={0.45} />}
            <Tooltip content={() => null} cursor={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
