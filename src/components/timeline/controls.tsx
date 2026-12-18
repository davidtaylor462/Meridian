"use client";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { RangePreset } from "@/lib/timeline";
import {
  ALL_METRICS,
  METRIC_DEFS,
  TRACK_LABELS,
  type MetricKey,
  type TrackKey,
  type TrackVisibility,
} from "./theme";

const PRESETS: { value: RangePreset; label: string }[] = [
  { value: 14, label: "14d" },
  { value: 30, label: "30d" },
  { value: 90, label: "90d" },
  { value: 120, label: "120d" },
  { value: "all", label: "All" },
];
const PRESSED = "data-[pressed]:bg-[#1f1d1a] data-[pressed]:text-[#faf8f4]";

interface Props {
  range: RangePreset;
  onRange: (r: RangePreset) => void;
  tracks: TrackVisibility;
  onTracks: (t: TrackVisibility) => void;
  metrics: MetricKey[];
  onMetrics: (m: MetricKey[]) => void;
}

export function Controls({ range, onRange, tracks, onTracks, metrics, onMetrics }: Props) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ToggleGroup
          value={[String(range)]}
          onValueChange={(v) => {
            if (!v[0]) return;
            onRange(v[0] === "all" ? "all" : (Number(v[0]) as RangePreset));
          }}
          variant="outline"
          aria-label="Date range"
        >
          {PRESETS.map((p) => (
            <ToggleGroupItem key={p.label} value={String(p.value)} aria-label={p.value === "all" ? "All data" : `Last ${p.value} days`} className={PRESSED}>
              {p.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2" role="group" aria-label="Track visibility">
          {(Object.keys(TRACK_LABELS) as TrackKey[]).map((k) => (
            <div key={k} className="flex items-center gap-2">
              <Switch id={`track-${k}`} checked={tracks[k]} onCheckedChange={(c) => onTracks({ ...tracks, [k]: c })} />
              <Label htmlFor={`track-${k}`} className="text-xs text-[#52606d]">{TRACK_LABELS[k]}</Label>
            </div>
          ))}
        </div>
      </div>

      {tracks.biometrics && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#7a746b]">Biometric metrics</span>
          <ToggleGroup
            multiple
            value={metrics}
            onValueChange={(v) => v.length > 0 && onMetrics(ALL_METRICS.filter((m) => v.includes(m)))}
            variant="outline"
            size="sm"
            aria-label="Biometric metrics"
          >
            {ALL_METRICS.map((m) => (
              <ToggleGroupItem key={m} value={m} className={PRESSED}>
                <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: METRIC_DEFS[m].color }} />
                {METRIC_DEFS[m].label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      )}
    </div>
  );
}
