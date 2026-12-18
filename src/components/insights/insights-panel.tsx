"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { postJson } from "@/lib/api-client";
import type { Fact, WindowDays } from "@/lib/analytics";
import type { InspectTarget } from "@/lib/insights";
import type { InsightsByWindow } from "@/server/insights-load";

const CATEGORY_LABEL: Record<string, string> = {
  sleep_biometrics: "Sleep & biometrics",
  symptom_pattern: "Symptom pattern",
  lab_trajectory: "Lab trajectory",
  intervention_shift: "Intervention shift",
};
const WINDOW_OPTIONS: WindowDays[] = [30, 90, 120];

const fmt = (f: Fact) => {
  const v = typeof f.value === "number" ? String(Math.round(f.value * 100) / 100) : f.value;
  const when = f.date ? ` · ${f.date}` : f.from && f.to ? ` · ${f.from} to ${f.to}` : "";
  return `${v}${f.unit ? ` ${f.unit}` : ""}${when}`;
};
const shown = (f: Fact) => !f.id.startsWith("window.") && !f.id.startsWith("scale.");

interface Props {
  byWindow: InsightsByWindow;
  onInspect: (t: InspectTarget) => void;
}

export function InsightsPanel({ byWindow, onInspect }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [win, setWin] = useState<WindowDays>(30);
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);
  const set = byWindow[win];

  function refresh() {
    setStatus(null);
    startTransition(async () => {
      const res = await postJson<{ count: number; source: string; note: string | null }>("/api/intelligence/analyze", { windowDays: win });
      if (res.ok) {
        setStatus({ text: res.data.note ?? `Saved ${res.data.count} ${res.data.count === 1 ? "insight" : "insights"}.`, error: false });
        router.refresh();
      } else setStatus({ text: Object.values(res.errors)[0] ?? "Could not refresh insights.", error: true });
    });
  }

  const sourceNote = set.generatedAt
    ? `${set.insights[0]?.source === "ai" ? "Written by Claude from your computed data" : "Basic pattern cards from your computed data"} · refreshed ${new Date(set.generatedAt).toLocaleString()}`
    : "Basic pattern cards from your computed data · press Refresh to save and, with an API key, have them written up";

  return (
    <section aria-label="Intelligence insights" className="mb-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl">Patterns in your data</h2>
          <p className="text-xs text-[#7a746b]">Observations only, to help you prepare for a visit. Not medical advice or diagnosis.</p>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Insight window" className="flex gap-1">
            {WINDOW_OPTIONS.map((w) => (
              <button
                key={w}
                type="button"
                aria-pressed={win === w}
                onClick={() => { setWin(w); setStatus(null); }}
                className={`rounded-md border px-2.5 py-1 text-xs ${win === w ? "border-[#1f1d1a] bg-[#1f1d1a] text-white" : "border-[#d9d3c7] bg-white hover:bg-[#f6f2ea]"}`}
              >
                {w}d
              </button>
            ))}
          </div>
          <Button size="sm" variant="outline" onClick={refresh} disabled={pending}>{pending ? "Refreshing…" : "Refresh insights"}</Button>
        </div>
      </div>
      <p className="mb-3 text-xs text-[#7a746b]">{sourceNote}</p>
      {status && <p role={status.error ? "alert" : "status"} className={`mb-3 rounded-md px-3 py-2 text-sm ${status.error ? "bg-[#fbf1ed] text-[#8a4a36]" : "bg-[#eef4f1] text-[#2f5d50]"}`}>{status.text}</p>}

      {set.insights.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[#d9d3c7] px-4 py-6 text-sm text-[#7a746b]">
          Not enough data in the last {win} days to describe a pattern yet. As more check-ins and wearable days are added, patterns will appear here.
        </p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {set.insights.map((i) => (
            <li key={i.id} className="flex flex-col rounded-lg border border-[#e7e2d9] bg-white p-4">
              <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#7a746b]">{CATEGORY_LABEL[i.category] ?? i.category}</p>
              <h3 className="mt-1 font-serif text-lg leading-snug">{i.title}</h3>
              <p className="mt-2 text-sm leading-relaxed">{i.observation}</p>
              <details className="mt-3 text-xs">
                <summary className="cursor-pointer text-[#52606d]">Supporting data ({i.citations.filter(shown).length})</summary>
                <ul className="mt-1.5 space-y-0.5 text-[#52606d]">
                  {i.citations.filter(shown).map((f) => <li key={f.id}>{f.label}: <strong className="font-medium text-[#1f1d1a]">{fmt(f)}</strong></li>)}
                </ul>
              </details>
              <div className="mt-3 border-t border-[#e7e2d9] pt-3">
                <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#7a746b]">Questions to bring</p>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-sm">
                  {i.questionsForClinician.map((q, n) => <li key={n}>{q}</li>)}
                </ul>
              </div>
              <div className="mt-auto pt-3">
                <Button size="sm" variant="outline" onClick={() => onInspect(i.inspect)}>Inspect on Timeline</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
