"use client";

import { useCallback, useMemo, useState } from "react";
import { dayDetail } from "@/lib/analysis";
import { formatDay, timeDomain, toRows, xTicks } from "@/lib/series";
import { sliceRange, type InterventionBar, type RangePreset, type Timeline } from "@/lib/timeline";
import { CheckInDialog } from "@/components/ingest/check-in-dialog";
import { InterventionManager } from "@/components/ingest/intervention-manager";
import { LabUploadDialog } from "@/components/ingest/lab-upload-dialog";
import { WearableImportDialog } from "@/components/ingest/wearable-import-dialog";
import { InsightsPanel } from "@/components/insights/insights-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import Link from "next/link";
import { HealthNotice } from "@/components/notice/health-notice";
import type { InspectTarget } from "@/lib/insights";
import type { InsightsByWindow } from "@/server/insights-load";
import { BiometricsTrack } from "./biometrics-track";
import { BaselineBar } from "./baseline-bar";
import { Controls } from "./controls";
import { CrosshairSummary } from "./crosshair-summary";
import { DayInspector } from "./day-inspector";
import { HistorySheet } from "./history-sheet";
import { ImpactDialog } from "./impact-dialog";
import { tsToDate } from "./format";
import { InterventionTrack } from "./intervention-track";
import { LabTrack } from "./lab-track";
import { SymptomsTrack } from "./symptoms-track";
import { ALL_METRICS, type MetricKey, type TrackVisibility } from "./theme";

export function TimelineDashboard({ timeline, insights }: { timeline: Timeline; insights: InsightsByWindow }) {
  const [range, setRange] = useState<RangePreset>(120);
  const [tracks, setTracks] = useState<TrackVisibility>({ biometrics: true, symptoms: true, labs: true, interventions: true });
  const [metrics, setMetrics] = useState<MetricKey[]>(ALL_METRICS);
  const [hoverTs, setHoverTs] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedIntervention, setSelectedIntervention] = useState<InterventionBar | null>(null);
  const [checkIn, setCheckIn] = useState<{ open: boolean; date: string | null }>({ open: false, date: null });
  const [labsOpen, setLabsOpen] = useState(false);
  const [wearablesOpen, setWearablesOpen] = useState(false);
  const [managerOpen, setManagerOpen] = useState(false);

  const view = useMemo(() => sliceRange(timeline, range), [timeline, range]);
  const rows = useMemo(() => toRows(view.days), [view.days]);

  const inspect = useCallback((t: InspectTarget) => {
    setRange(t.range);
    setTracks((prev) => ({ ...prev, ...Object.fromEntries(t.tracks.map((k) => [k, true])) }));
    if (t.metrics.length > 0) setMetrics(t.metrics);
    setSelectedDate(null);
    requestAnimationFrame(() => document.getElementById("timeline-section")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, []);

  const onHover = useCallback((ts: number | null) => setHoverTs((prev) => (prev === ts ? prev : ts)), []);
  const onSelect = useCallback((ts: number) => setSelectedDate(tsToDate(ts)), []);
  const hoverDetail = useMemo(() => (hoverTs === null ? null : dayDetail(timeline, tsToDate(hoverTs))), [timeline, hoverTs]);
  const selectedDetail = useMemo(() => (selectedDate ? dayDetail(timeline, selectedDate) : null), [timeline, selectedDate]);

  if (rows.length === 0) {
    return <main className="mx-auto max-w-5xl px-6 py-10 text-sm text-[#7a746b]">No data in this range.</main>;
  }

  const { minTs, maxTs } = timeDomain(rows, view.labs);
  const spanDays = Math.round((maxTs - minTs) / 864e5) + 1;
  const step = spanDays <= 14 ? 2 : spanDays <= 30 ? 7 : spanDays <= 90 ? 14 : 21;
  const ticks = xTicks(minTs, maxTs, step);
  const shared = { minTs, maxTs, ticks, interventions: view.interventions, hoverTs, onHover, onSelect };

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10 text-[#1f1d1a]" onMouseLeave={() => onHover(null)}>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-[#7a746b]">Longitudinal timeline</p>
          <h1 className="font-serif text-4xl">Meridian</h1>
          <p className="mt-1 text-sm text-[#7a746b]">
            {formatDay(minTs, true)} – {formatDay(maxTs, true)} · biometrics, symptoms, labs and interventions on one axis
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setCheckIn({ open: true, date: null })}>+ Log Check-In</Button>
          <Button variant="outline" onClick={() => setLabsOpen(true)}>Upload labs</Button>
          <Button variant="outline" onClick={() => setWearablesOpen(true)}>Import wearables</Button>
          <Button variant="outline" onClick={() => setManagerOpen(true)}>Interventions</Button>
          <Link href="/brief" className={buttonVariants({ variant: "outline" })}>Clinician brief</Link>
          <Link href="/settings" className={buttonVariants({ variant: "ghost" })}>Privacy</Link>
        </div>
      </header>

      <BaselineBar
        profile={timeline.profile}
        interventions={timeline.interventions}
        asOf={timeline.days[timeline.days.length - 1].date}
        onOpenHistory={() => { setSelectedDate(null); setHistoryOpen(true); }}
        onSelectIntervention={setSelectedIntervention}
      />

      <InsightsPanel byWindow={insights} onInspect={inspect} />

      <div id="timeline-section" className="scroll-mt-4" />
      <div className="mb-6 space-y-3">
        <Controls range={range} onRange={setRange} tracks={tracks} onTracks={setTracks} metrics={metrics} onMetrics={setMetrics} />
      </div>

      <label className="mb-3 flex items-center gap-2 text-xs text-[#52606d]">
        Inspect a day
        <input
          type="date"
          min={timeline.days[0].date}
          max={timeline.days[timeline.days.length - 1].date}
          value={selectedDate ?? ""}
          onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
          className="rounded-md border border-[#d9d3c7] bg-white px-2 py-1 text-xs text-[#1f1d1a]"
        />
        <span className="text-[#7a746b]">or click any date on a track</span>
      </label>

      <CrosshairSummary detail={hoverDetail} tracks={tracks} metrics={metrics} />

      <div className="space-y-6">
        {tracks.biometrics && <BiometricsTrack {...shared} rows={rows} metrics={metrics} />}
        {tracks.symptoms && <SymptomsTrack {...shared} days={view.days} />}
        {tracks.labs && <LabTrack {...shared} labs={view.labs} allLabs={timeline.labs} />}
        {tracks.interventions && (
          <InterventionTrack {...shared} interventions={view.interventions} onSelectIntervention={setSelectedIntervention} />
        )}
      </div>

      <DayInspector
        open={selectedDate !== null}
        onOpenChange={(o) => !o && setSelectedDate(null)}
        detail={selectedDetail}
        onLogCheckIn={(date) => { setSelectedDate(null); setCheckIn({ open: true, date }); }}
      />
      {checkIn.open && (
        <CheckInDialog key={checkIn.date ?? "today"} open onOpenChange={(o) => setCheckIn((c) => ({ ...c, open: o }))} days={timeline.days} initialDate={checkIn.date} />
      )}
      {labsOpen && <LabUploadDialog open onOpenChange={setLabsOpen} />}
      {wearablesOpen && <WearableImportDialog open onOpenChange={setWearablesOpen} />}
      {managerOpen && <InterventionManager open onOpenChange={setManagerOpen} interventions={timeline.interventions} />}

      <HistorySheet
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        profile={timeline.profile}
        interventions={timeline.interventions}
        asOf={timeline.days[timeline.days.length - 1].date}
      />
      <ImpactDialog intervention={selectedIntervention} days={timeline.days} onClose={() => setSelectedIntervention(null)} />

      <footer className="mt-10 border-t border-[#e7e2d9] pt-4 text-xs text-[#7a746b]">
        <HealthNotice className="" />
      </footer>
    </main>
  );
}
