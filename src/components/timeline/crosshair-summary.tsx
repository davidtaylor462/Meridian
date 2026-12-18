import type { DayDetail } from "@/lib/analysis";
import { formatDay, tsOf } from "@/lib/series";
import { formatMetric } from "./format";
import { METRIC_DEFS, SYMPTOM_LABELS, type MetricKey, type TrackVisibility } from "./theme";

interface Props {
  detail: DayDetail | null;
  tracks: TrackVisibility;
  metrics: MetricKey[];
}

export function CrosshairSummary({ detail, tracks, metrics }: Props) {
  return (
    <div
      className="sticky top-0 z-20 -mx-2 mb-4 flex h-20 flex-wrap content-center overflow-hidden items-center gap-x-6 gap-y-1 rounded-md border border-[#e7e2d9] bg-[#fffdf9]/95 px-4 py-2 text-xs backdrop-blur"
      aria-live="polite"
      aria-label="Summary for the date under the cursor"
    >
      {!detail ? (
        <p className="text-[#7a746b]">Hover a date to compare every track. Select a date to inspect it.</p>
      ) : (
        <>
          <p className="font-serif text-sm">{formatDay(tsOf(detail.date), true)}</p>
          {tracks.biometrics && (
            <p>
              {detail.day === null || detail.day.hrv === null && detail.day.deepSleepMinutes === null ? (
                <span className="text-[#7a746b]">No wearable data</span>
              ) : (
                metrics.map((m) => (
                  <span key={m} className="mr-3 whitespace-nowrap">
                    <span style={{ color: METRIC_DEFS[m].color }}>●</span> {METRIC_DEFS[m].label} <strong>{formatMetric(detail.day, m)}</strong>
                  </span>
                ))
              )}
            </p>
          )}
          {tracks.symptoms && (
            <p>
              {detail.day && detail.day.symptoms.length > 0 ? (
                <>
                  {detail.day.symptoms.map((s) => `${SYMPTOM_LABELS[s.type]} ${s.severity}/5`).join(", ")}
                  {detail.day.bleeding ? " · bleeding day" : ""}
                </>
              ) : (
                <span className="text-[#7a746b]">No symptoms logged</span>
              )}
            </p>
          )}
          {tracks.labs && detail.labs.length > 0 && (
            <p>Lab panel: {detail.labs.length} {detail.labs.length === 1 ? "result" : "results"}</p>
          )}
          {tracks.interventions && (
            <p>
              {detail.activeInterventions.length > 0 ? (
                <>Active: {detail.activeInterventions.map((i) => i.name).join(", ")}</>
              ) : (
                <span className="text-[#7a746b]">No recorded interventions active</span>
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
}
