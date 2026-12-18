"use client";

import { groupLabPanels } from "@/lib/analysis";
import { formatDay, tsOf } from "@/lib/series";
import type { LabPin } from "@/lib/timeline";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { LabPanelContent } from "./lab-popover";
import { lanePct, TimeLane } from "./time-lane";
import { COLORS } from "./theme";

interface Props {
  labs: LabPin[]; // labs in view
  allLabs: LabPin[]; // all labs (for sparklines)
  minTs: number;
  maxTs: number;
  hoverTs: number | null;
  onHover: (ts: number | null) => void;
  onSelect: (ts: number) => void;
}

export function LabTrack({ labs, allLabs, minTs, maxTs, hoverTs, onHover, onSelect }: Props) {
  const panels = groupLabPanels(labs);
  return (
    <section aria-label="Lab biomarkers" className="border-t border-[#e7e2d9] pt-4">
      <div className="mb-2 flex items-baseline justify-between gap-4 pl-14">
        <h2 className="font-serif text-lg">Lab biomarkers</h2>
        <p className="text-xs text-[#7a746b]">One marker per lab panel date; select a marker to see each result</p>
      </div>
      {panels.length === 0 ? (
        <p className="pl-14 text-sm text-[#7a746b]">No lab panels in this range.</p>
      ) : (
        <TimeLane minTs={minTs} maxTs={maxTs} height={52} hoverTs={hoverTs} onHover={onHover} onSelect={onSelect} ariaLabel="Lab panels on the timeline">
          {panels.map((p) => {
            const outside = p.results.filter((r) => r.flag !== "normal").length;
            return (
              <Popover key={p.date}>
                <PopoverTrigger
                  aria-label={`Lab panel ${formatDay(tsOf(p.date), true)}, ${p.results.length} results`}
                  className="absolute top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border text-[11px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#52606d]"
                  style={{
                    left: `${lanePct(tsOf(p.date), minTs, maxTs)}%`,
                    background: "#fffdf9",
                    borderColor: outside > 0 ? COLORS.gold : COLORS.slate,
                    color: COLORS.ink,
                  }}
                >
                  {p.results.length}
                </PopoverTrigger>
                <PopoverContent className="w-80" side="top">
                  <LabPanelContent panel={p} allLabs={allLabs} />
                </PopoverContent>
              </Popover>
            );
          })}
        </TimeLane>
      )}
    </section>
  );
}
