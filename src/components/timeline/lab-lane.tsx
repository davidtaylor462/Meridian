"use client";

import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ReferenceLine, ReferenceArea } from "recharts";
import type { InterventionBar, LabPin } from "@/lib/timeline";
import { describeLab, formatDay, tsOf } from "@/lib/series";
import { AXIS_W, COLORS, INTERVENTION_COLOR, SYNC_ID } from "./theme";

interface Props {
  labs: LabPin[];
  interventions: InterventionBar[];
  minTs: number;
  maxTs: number;
  ticks: number[];
}

interface PinDatum extends LabPin {
  ts: number;
}

function Pin(props: { cx?: number; cy?: number; payload?: PinDatum }) {
  const { cx = 0, cy = 0, payload } = props;
  if (!payload) return <g />;
  const label = `${payload.value}`;
  const common = { stroke: COLORS.ink, strokeWidth: 1.5 };
  let shape: React.ReactNode;
  if (payload.flag === "low") {
    shape = <path d={`M${cx - 6},${cy - 5} L${cx + 6},${cy - 5} L${cx},${cy + 6} Z`} fill={COLORS.clay} {...common} stroke={COLORS.clay} />;
  } else if (payload.flag === "high") {
    shape = <path d={`M${cx - 6},${cy + 5} L${cx + 6},${cy + 5} L${cx},${cy - 6} Z`} fill={COLORS.gold} {...common} stroke={COLORS.gold} />;
  } else {
    shape = <circle cx={cx} cy={cy} r={5} fill="#faf8f4" {...common} stroke={COLORS.slate} />;
  }
  return (
    <g>
      {shape}
      <text x={cx + 9} y={cy + 4} fontSize={10} fill={COLORS.ink}>{label}</text>
    </g>
  );
}

export function LabLane({ labs, interventions, minTs, maxTs, ticks }: Props) {
  const biomarkers = [...new Set(labs.map((l) => l.biomarker))];
  const data: PinDatum[] = labs.map((l) => ({ ...l, ts: tsOf(l.date) }));
  const height = Math.max(90, biomarkers.length * 30 + 40);

  return (
    <section className="border-t border-[#e7e2d9] pt-4">
      <div className="mb-1 flex items-baseline justify-between gap-4 pl-14">
        <h2 className="font-serif text-lg text-[#1f1d1a]">Lab results</h2>
        <p className="text-xs text-[#7a746b]">
          ○ within reference range · ▼ below · ▲ above
        </p>
      </div>
      {biomarkers.length === 0 ? (
        <p className="pl-14 text-sm text-[#7a746b]">No lab results in this range.</p>
      ) : (
        <div style={{ height }} role="img" aria-label="Lab results over time">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 8, right: AXIS_W, left: 0, bottom: 0 }} syncId={SYNC_ID} syncMethod="value">
              <CartesianGrid stroke={COLORS.grid} vertical={false} />
              <XAxis
                dataKey="ts"
                type="number"
                scale="time"
                domain={[minTs, maxTs]}
                ticks={ticks}
                tickFormatter={(t: number) => formatDay(t)}
                tick={{ fontSize: 11, fill: COLORS.muted }}
                tickLine={false}
                axisLine={{ stroke: COLORS.grid }}
              />
              <YAxis
                dataKey="biomarker"
                type="category"
                allowDuplicatedCategory={false}
                width={AXIS_W}
                tick={{ fontSize: 11, fill: COLORS.muted }}
                tickLine={false}
                axisLine={false}
                interval={0}
              />
              {interventions.map((iv) => (
                <ReferenceArea key={`a-${iv.id}`} x1={Math.max(tsOf(iv.start), minTs)} x2={iv.end ? Math.min(tsOf(iv.end), maxTs) : maxTs}
                  fill={INTERVENTION_COLOR[iv.category] ?? COLORS.slate} fillOpacity={0.07} ifOverflow="hidden" />
              ))}
              {interventions.filter((iv) => tsOf(iv.start) >= minTs).map((iv) => (
                <ReferenceLine key={`l-${iv.id}`} x={tsOf(iv.start)} stroke={INTERVENTION_COLOR[iv.category] ?? COLORS.slate} strokeDasharray="4 3" ifOverflow="hidden" />
              ))}
              <Tooltip
                cursor={false}
                content={({ payload }) => {
                  const d = payload?.[0]?.payload as PinDatum | undefined;
                  if (!d) return null;
                  return (
                    <div className="rounded-lg border border-[#e7e2d9] bg-[#fffdf9] px-3 py-2 text-xs shadow-sm">
                      <div className="mb-0.5 text-[#7a746b]">{formatDay(d.ts, true)}</div>
                      <div>{describeLab(d)}</div>
                    </div>
                  );
                }}
              />
              <Scatter data={data} shape={<Pin />} isAnimationActive={false} />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
