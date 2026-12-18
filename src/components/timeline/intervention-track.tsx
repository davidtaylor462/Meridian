"use client";

import { formatDay, tsOf } from "@/lib/series";
import type { InterventionBar } from "@/lib/timeline";
import { lanePct, TimeLane } from "./time-lane";
import { COLORS, INTERVENTION_COLOR } from "./theme";

interface Props {
  interventions: InterventionBar[];
  minTs: number;
  maxTs: number;
  hoverTs: number | null;
  onHover: (ts: number | null) => void;
  onSelect: (ts: number) => void;
  onSelectIntervention: (iv: InterventionBar) => void;
}

const ROW = 30;

export function InterventionTrack({ interventions, minTs, maxTs, hoverTs, onHover, onSelect, onSelectIntervention }: Props) {
  return (
    <section aria-label="Interventions" className="border-t border-[#e7e2d9] pt-4">
      <div className="mb-2 flex items-baseline justify-between gap-4 pl-14">
        <h2 className="font-serif text-lg">Interventions</h2>
        <p className="text-xs text-[#7a746b]">Bars show when each was recorded as active; select one for a before and after summary</p>
      </div>
      {interventions.length === 0 ? (
        <p className="pl-14 text-sm text-[#7a746b]">No interventions in this range.</p>
      ) : (
        <TimeLane minTs={minTs} maxTs={maxTs} height={interventions.length * ROW + 8} hoverTs={hoverTs} onHover={onHover} onSelect={onSelect} ariaLabel="Interventions on the timeline">
          {interventions.map((iv, i) => {
            const color = INTERVENTION_COLOR[iv.category] ?? COLORS.slate;
            const s = tsOf(iv.start);
            const startsInside = s >= minTs;
            const e = iv.end ? tsOf(iv.end) : null;
            const endsInside = e !== null && e <= maxTs;
            const left = startsInside ? lanePct(s, minTs, maxTs) : 0;
            const right = e === null || !endsInside ? 100 : lanePct(e, minTs, maxTs);
            const label = `${iv.name}${iv.dose ? ` ${iv.dose}` : ""}`;
            return (
              <button
                key={iv.id}
                type="button"
                aria-label={`${label}, from ${formatDay(s, true)}${iv.end ? ` to ${formatDay(tsOf(iv.end), true)}` : ", ongoing"}. Open before and after summary`}
                onClick={() => onSelectIntervention(iv)}
                className="absolute flex cursor-pointer items-center overflow-hidden rounded-sm text-left text-[11px] outline-none focus-visible:ring-2 focus-visible:ring-[#52606d]"
                style={{
                  top: 4 + i * ROW,
                  height: ROW - 6,
                  left: `${left}%`,
                  width: `${Math.max(1.5, right - left)}%`,
                  background: iv.end ? `${color}30` : `linear-gradient(90deg, ${color}38, ${color}12)`,
                  borderLeft: startsInside ? `3px solid ${color}` : "none",
                  borderRight: endsInside ? `3px solid ${color}` : "none",
                  color: COLORS.ink,
                }}
              >
                <span className="truncate px-2">
                  {startsInside ? "" : "◂ "}
                  {label}
                  {iv.end ? "" : " · ongoing"}
                </span>
              </button>
            );
          })}
        </TimeLane>
      )}
    </section>
  );
}
