import { biomarkerHistory, type LabPanel } from "@/lib/analysis";
import { formatDay, tsOf } from "@/lib/series";
import type { Flag } from "@/lib/domain";
import type { LabPin } from "@/lib/timeline";
import { Sparkline } from "./sparkline";
import { COLORS } from "./theme";

const FLAG_TEXT: Record<Flag, string> = { low: "Below reference range", normal: "Within reference range", high: "Above reference range" };
const FLAG_COLOR: Record<Flag, string> = { low: COLORS.clay, normal: COLORS.sage, high: COLORS.gold };

export function LabPanelContent({ panel, allLabs }: { panel: LabPanel; allLabs: LabPin[] }) {
  return (
    <div className="space-y-3">
      <div>
        <p className="font-serif text-base">Lab panel</p>
        <p className="text-xs text-[#7a746b]">{formatDay(tsOf(panel.date), true)} · {panel.results.length} {panel.results.length === 1 ? "result" : "results"}{panel.results[0]?.labName ? ` · ${panel.results[0].labName}` : ""}</p>
      </div>
      <ul className="space-y-2.5">
        {panel.results.map((r) => {
          const history = biomarkerHistory(allLabs, r.biomarker);
          const range =
            r.refLow === null && r.refHigh === null ? "no reference range recorded" : `reference ${r.refLow ?? "–"}–${r.refHigh ?? "–"} ${r.unit}`;
          return (
            <li key={r.biomarker} className="flex items-start justify-between gap-3 border-t border-[#e7e2d9] pt-2 first:border-t-0 first:pt-0">
              <div>
                <p className="text-sm">
                  <span className="font-medium">{r.biomarker}</span> {r.value} {r.unit}
                </p>
                <p className="text-xs text-[#7a746b]">{range}</p>
                <p className="text-xs" style={{ color: FLAG_COLOR[r.flag] }}>{FLAG_TEXT[r.flag]}</p>
              </div>
              {history.length >= 2 && (
                <div className="shrink-0 text-right">
                  <Sparkline values={history.map((h) => h.value)} />
                  <p className="text-[10px] text-[#7a746b]">{history.length} draws</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
