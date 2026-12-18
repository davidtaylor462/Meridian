"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { postJson } from "@/lib/api-client";
import type { WindowDays } from "@/lib/analytics";
import type { ClinicianBrief } from "@/lib/brief";
import { BRIEF_FOCUS, BRIEF_FOCUS_LABELS, type BriefFocus } from "@/lib/domain";
import { BriefDocument } from "./brief-document";

const WINDOWS: WindowDays[] = [30, 90, 120];

export function BriefClient() {
  const [pending, startTransition] = useTransition();
  const [windowDays, setWindowDays] = useState<WindowDays>(90);
  const [focus, setFocus] = useState<BriefFocus>("general");
  const [brief, setBrief] = useState<ClinicianBrief | null>(null);
  const [error, setError] = useState<string | null>(null);

  function generate() {
    setError(null);
    startTransition(async () => {
      const res = await postJson<ClinicianBrief>("/api/brief", { windowDays, focus });
      if (res.ok) setBrief(res.data);
      else setError(Object.values(res.errors)[0] ?? "Could not generate the brief.");
    });
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-10 text-[#1f1d1a] print:max-w-none print:p-0">
      <div className="print:hidden">
        <Link href="/" className="text-xs text-[#52606d] underline">← Back to timeline</Link>
        <h1 className="mt-2 font-serif text-3xl">Clinician visit brief</h1>
        <p className="mt-1 text-sm text-[#7a746b]">A one-page summary of your tracked data to bring to an appointment. Observations only.</p>

        <div className="mt-5 flex flex-wrap items-end gap-4 rounded-lg border border-[#e7e2d9] bg-white p-4">
          <fieldset>
            <legend className="mb-1 text-xs font-medium text-[#7a746b]">Timeframe</legend>
            <div className="flex gap-1">
              {WINDOWS.map((w) => (
                <button key={w} type="button" aria-pressed={windowDays === w} onClick={() => setWindowDays(w)}
                  className={`rounded-md border px-3 py-1.5 text-sm ${windowDays === w ? "border-[#1f1d1a] bg-[#1f1d1a] text-white" : "border-[#d9d3c7] bg-white hover:bg-[#f6f2ea]"}`}>
                  {w} days
                </button>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="brief-focus" className="mb-1 block text-xs font-medium text-[#7a746b]">Appointment focus (optional)</label>
            <select id="brief-focus" value={focus} onChange={(e) => setFocus(e.target.value as BriefFocus)} className="h-9 rounded-md border border-[#d9d3c7] bg-white px-2 text-sm">
              {BRIEF_FOCUS.map((f) => <option key={f} value={f}>{BRIEF_FOCUS_LABELS[f]}</option>)}
            </select>
          </div>
          <Button onClick={generate} disabled={pending}>{pending ? "Preparing…" : brief ? "Update brief" : "Generate brief"}</Button>
          {brief && <Button variant="outline" onClick={() => window.print()}>Print / Save as PDF</Button>}
          <Link href="/" className={buttonVariants({ variant: "ghost" })}>Timeline</Link>
        </div>
        {error && <p role="alert" className="mt-3 rounded-md bg-[#fbf1ed] px-3 py-2 text-sm text-[#8a4a36]">{error}</p>}
        {brief?.note && <p role="status" className="mt-3 rounded-md bg-[#f6f2ea] px-3 py-2 text-sm text-[#52606d]">{brief.note}</p>}
      </div>

      <div className="mt-6 print:mt-0">{brief ? <BriefDocument brief={brief} /> : <p className="text-sm text-[#7a746b] print:hidden">Choose a timeframe and press Generate brief.</p>}</div>
    </main>
  );
}
