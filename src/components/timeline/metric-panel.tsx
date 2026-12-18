"use client";

import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { InterventionBar } from "@/lib/timeline";
import { formatDay, tsOf, type Row } from "@/lib/series";
import { AXIS_W, COLORS, INTERVENTION_COLOR, MARGIN, SYNC_ID } from "./theme";

export interface SeriesSpec {
  key: string;
  label: string;
  color: string;
  axis: "left" | "right";
  kind?: "line" | "area" | "step-area";
  /** Draw raw values faintly and a 7-day average boldly (expects `<key>_ma` in rows). */
  smooth?: boolean;
}

interface Props {
  title: string;
  caption: string;
  rows: Row[];
  series: SeriesSpec[];
  interventions: InterventionBar[];
  minTs: number;
  maxTs: number;
  ticks: number[];
  leftUnit?: string;
  rightUnit?: string;
  leftDomain?: [number | "auto", number | "auto"];
  rightDomain?: [number | "auto", number | "auto"];
  yTicks?: number[];
  zeroLine?: boolean;
  labelInterventions?: boolean;
  height?: number;
}

export function MetricPanel(p: Props) {
  const hasRight = p.series.some((s) => s.axis === "right");
  const rightColor = p.series.find((s) => s.axis === "right")?.color ?? COLORS.muted;
  const leftColor = p.series.find((s) => s.axis === "left")?.color ?? COLORS.muted;

  return (
    <section className="border-t border-[#e7e2d9] pt-4">
      <div className="mb-1 flex items-baseline justify-between gap-4 pl-14">
        <h2 className="font-serif text-lg text-[#1f1d1a]">{p.title}</h2>
        <p className="text-xs text-[#7a746b]">{p.caption}</p>
      </div>
      <div style={{ height: p.height ?? 170 }} role="img" aria-label={`${p.title} over time`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={p.rows} margin={MARGIN} syncId={SYNC_ID} syncMethod="value">
            <CartesianGrid stroke={COLORS.grid} vertical={false} />
            <XAxis
              dataKey="ts"
              type="number"
              scale="time"
              domain={[p.minTs, p.maxTs]}
              ticks={p.ticks}
              tickFormatter={(t: number) => formatDay(t)}
              tick={{ fontSize: 11, fill: COLORS.muted }}
              tickLine={false}
              axisLine={{ stroke: COLORS.grid }}
            />
            <YAxis
              yAxisId="left"
              width={AXIS_W}
              domain={p.leftDomain ?? ["auto", "auto"]}
              ticks={p.yTicks}
              tick={{ fontSize: 11, fill: leftColor }}
              tickLine={false}
              axisLine={false}
              label={p.leftUnit ? { value: p.leftUnit, angle: -90, position: "insideLeft", fontSize: 10, fill: COLORS.muted, offset: 14 } : undefined}
            />
            <YAxis
              yAxisId="right"
              orientation="right"
              width={AXIS_W}
              hide={!hasRight}
              domain={p.rightDomain ?? ["auto", "auto"]}
              tick={{ fontSize: 11, fill: rightColor }}
              tickLine={false}
              axisLine={false}
              label={hasRight && p.rightUnit ? { value: p.rightUnit, angle: 90, position: "insideRight", fontSize: 10, fill: COLORS.muted, offset: 14 } : undefined}
            />
            {!hasRight && <YAxis yAxisId="right" orientation="right" width={AXIS_W} tick={false} axisLine={false} tickLine={false} />}
            {p.interventions.map((iv) => {
              const start = tsOf(iv.start);
              const color = INTERVENTION_COLOR[iv.category] ?? COLORS.slate;
              return (
                <ReferenceArea
                  key={`a-${iv.id}`}
                  yAxisId="left"
                  x1={Math.max(start, p.minTs)}
                  x2={iv.end ? Math.min(tsOf(iv.end), p.maxTs) : p.maxTs}
                  fill={color}
                  fillOpacity={0.07}
                  ifOverflow="hidden"
                />
              );
            })}
            {p.interventions
              .filter((iv) => tsOf(iv.start) >= p.minTs)
              .map((iv) => (
                <ReferenceLine
                  key={`l-${iv.id}`}
                  yAxisId="left"
                  x={tsOf(iv.start)}
                  stroke={INTERVENTION_COLOR[iv.category] ?? COLORS.slate}
                  strokeDasharray="4 3"
                  ifOverflow="hidden"
                />
              ))}
            {p.zeroLine && <ReferenceLine yAxisId="left" y={0} stroke={COLORS.muted} strokeOpacity={0.5} />}
            {p.series.flatMap((s) => {
              const common = { yAxisId: s.axis, isAnimationActive: false, connectNulls: false } as const;
              if (s.kind === "area" || s.kind === "step-area") {
                return [
                  <Area key={s.key} {...common} dataKey={s.key} name={s.label} type={s.kind === "step-area" ? "stepAfter" : "monotone"}
                    stroke={s.color} strokeWidth={1.25} fill={s.color} fillOpacity={0.14} dot={false} />,
                ];
              }
              if (s.smooth) {
                return [
                  <Line key={`${s.key}-raw`} {...common} dataKey={s.key} tooltipType="none" type="monotone"
                    stroke={s.color} strokeOpacity={0.3} strokeWidth={1} dot={false} activeDot={false} legendType="none" />,
                  <Line key={s.key} {...common} dataKey={`${s.key}_ma`} name={`${s.label} (7-day avg)`} type="monotone"
                    stroke={s.color} strokeWidth={2.25} dot={false} />,
                ];
              }
              return [
                <Line key={s.key} {...common} dataKey={s.key} name={s.label} type="monotone" stroke={s.color} strokeWidth={2} dot={false} />,
              ];
            })}
            <Tooltip
              labelFormatter={(t) => formatDay(Number(t), true)}
              formatter={(v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v)}
              contentStyle={{ fontSize: 12, borderRadius: 8, border: `1px solid ${COLORS.grid}`, background: "#fffdf9" }}
              cursor={{ stroke: COLORS.ink, strokeOpacity: 0.25 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
