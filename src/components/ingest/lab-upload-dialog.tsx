"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postForm, postJson } from "@/lib/api-client";
import { resolveFlag } from "@/lib/biomarkers";
import type { Flag } from "@/lib/domain";
import { sampleLabExtraction } from "@/lib/lab-sample";
import { FormError, todayIso } from "./ui";

type Row = { biomarker: string; value: string; unit: string; refLow: string; refHigh: string; flag: Flag | null };
type Draft = { reportDate: string; labName: string; rows: Row[] };
type Extracted = { reportDate: string; labName: string | null; results: { biomarker: string; value: number; unit: string; refLow: number | null; refHigh: number | null; flag: Flag | null }[] };

const MAX_BYTES = 10 * 1024 * 1024;
const FLAG_LABEL: Record<Flag, string> = { low: "Below range", normal: "In range", high: "Above range" };

const str = (n: number | null) => (n === null ? "" : String(n));
const normalise = (s: string) => s.trim().replace(/^(-?\d+),(\d{1,2})$/, "$1.$2");
const toNum = (s: string): number | null => (normalise(s) === "" ? null : Number(normalise(s)));
/** Unparseable text is sent as-is so the server rejects it, rather than becoming a silent null. */
const toPayload = (s: string): number | string | null => {
  const n = toNum(s);
  return n !== null && Number.isNaN(n) ? s.trim() : n;
};

const toDraft = (e: Extracted): Draft => ({
  reportDate: e.reportDate,
  labName: e.labName ?? "",
  rows: e.results.map((r) => ({ biomarker: r.biomarker, value: String(r.value), unit: r.unit, refLow: str(r.refLow), refHigh: str(r.refHigh), flag: r.flag })),
});

function derivedFlag(r: Row): Flag | null {
  const value = toNum(r.value);
  if (value === null || Number.isNaN(value)) return null;
  const lo = toNum(r.refLow), hi = toNum(r.refHigh);
  return resolveFlag({ value, refLow: lo !== null && !Number.isNaN(lo) ? lo : null, refHigh: hi !== null && !Number.isNaN(hi) ? hi : null, flag: r.flag });
}

const cellInput = "h-8 w-full rounded-md border border-[#d9d3c7] bg-white px-2 text-sm";

export function LabUploadDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [file, setFile] = useState<File | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<{ created: number; updated: number } | null>(null);

  function reset() {
    setFile(null); setDraft(null); setErrors({}); setDone(null);
  }

  function pick(f: File | undefined) {
    setErrors({});
    if (f && f.size > MAX_BYTES) { setFile(null); return setErrors({ file: "That file is larger than 10 MB." }); }
    setFile(f ?? null);
  }

  function extract() {
    if (!file) return setErrors({ file: "Choose a PDF or image first." });
    const form = new FormData();
    form.set("file", file);
    startTransition(async () => {
      const res = await postForm<Extracted>("/api/ingest/labs/extract", form);
      if (res.ok) { setErrors({}); setDraft(toDraft(res.data)); }
      else setErrors(res.errors);
    });
  }

  function loadSample() {
    setErrors({}); setFile(null);
    setDraft(toDraft(sampleLabExtraction(todayIso())));
  }

  const setRow = (i: number, patch: Partial<Row>) => setDraft((d) => d && { ...d, rows: d.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

  function save() {
    if (!draft) return;
    startTransition(async () => {
      const res = await postJson<{ created: number; updated: number }>("/api/ingest/labs", {
        reportDate: draft.reportDate,
        labName: draft.labName,
        results: draft.rows.map((r) => ({ biomarker: r.biomarker, value: toPayload(r.value), unit: r.unit, refLow: toPayload(r.refLow), refHigh: toPayload(r.refHigh), flag: derivedFlag(r) })),
      });
      if (res.ok) { setErrors({}); setDone(res.data); router.refresh(); }
      else setErrors(res.errors);
    });
  }

  const rowErr = (i: number) => Object.entries(errors).filter(([k]) => k.startsWith(`results.${i}.`)).map(([, v]) => v);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-normal">Add lab results</DialogTitle>
          <DialogDescription>
            Upload a lab report (PDF, PNG, JPEG or WebP, up to 10 MB). Extracted values are shown for you to check and correct before anything is saved.
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="space-y-3 text-sm">
            <p>Saved {done.created + done.updated} results: {done.created} new, {done.updated} updated. Your timeline has refreshed.</p>
            <div className="flex gap-2">
              <Button onClick={() => onOpenChange(false)}>Done</Button>
              <Button variant="outline" onClick={reset}>Add another report</Button>
            </div>
          </div>
        ) : !draft ? (
          <div className="space-y-4 text-sm">
            <div className="space-y-1.5">
              <Label htmlFor="lab-file">Lab report</Label>
              <Input id="lab-file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => pick(e.target.files?.[0])} />
              {errors.file && <p role="alert" className="text-xs text-[#b5654a]">{errors.file}</p>}
            </div>
            <p className="text-xs text-[#7a746b]">
              Your file is sent to Anthropic to read the values only when you choose “Extract results”. Meridian does not keep the file; only the values you confirm are saved.
            </p>
            <FormError errors={errors} />
            <div className="flex flex-wrap gap-2">
              <Button onClick={extract} disabled={pending || !file}>{pending ? "Reading report…" : "Extract results"}</Button>
              <Button variant="outline" onClick={loadSample} disabled={pending}>Load sample report</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="lab-date">Report date</Label>
                <Input id="lab-date" type="date" value={draft.reportDate} onChange={(e) => setDraft({ ...draft, reportDate: e.target.value })} />
                {errors.reportDate && <p role="alert" className="text-xs text-[#b5654a]">{errors.reportDate}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lab-name">Lab name (optional)</Label>
                <Input id="lab-name" value={draft.labName} maxLength={80} onChange={(e) => setDraft({ ...draft, labName: e.target.value })} />
                {errors.labName && <p role="alert" className="text-xs text-[#b5654a]">{errors.labName}</p>}
              </div>
            </div>

            <div className="overflow-x-auto rounded-md border border-[#e7e2d9]">
              <table className="w-full min-w-[640px] text-xs" aria-label="Extracted lab results">
                <thead className="bg-[#f6f2ea] text-left text-[#7a746b]">
                  <tr>
                    {["Biomarker", "Value", "Unit", "Ref. low", "Ref. high", "Position", ""].map((h, i) => <th key={i} className="px-2 py-1.5 font-medium">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {draft.rows.map((r, i) => {
                    const flag = derivedFlag(r);
                    const errs = rowErr(i);
                    return (
                      <tr key={i} className="border-t border-[#e7e2d9] align-top">
                        <td className="px-2 py-1.5"><input aria-label={`Biomarker, row ${i + 1}`} className={cellInput} value={r.biomarker} onChange={(e) => setRow(i, { biomarker: e.target.value })} /></td>
                        <td className="w-20 px-2 py-1.5"><input aria-label={`Value, row ${i + 1}`} inputMode="decimal" className={cellInput} value={r.value} onChange={(e) => setRow(i, { value: e.target.value })} /></td>
                        <td className="w-24 px-2 py-1.5"><input aria-label={`Unit, row ${i + 1}`} className={cellInput} value={r.unit} onChange={(e) => setRow(i, { unit: e.target.value })} /></td>
                        <td className="w-20 px-2 py-1.5"><input aria-label={`Reference low, row ${i + 1}`} inputMode="decimal" className={cellInput} value={r.refLow} onChange={(e) => setRow(i, { refLow: e.target.value })} /></td>
                        <td className="w-20 px-2 py-1.5"><input aria-label={`Reference high, row ${i + 1}`} inputMode="decimal" className={cellInput} value={r.refHigh} onChange={(e) => setRow(i, { refHigh: e.target.value })} /></td>
                        <td className="w-24 whitespace-nowrap px-2 py-2 text-[#52606d]">{flag ? FLAG_LABEL[flag] : "–"}</td>
                        <td className="px-2 py-1.5">
                          <button type="button" className="text-[#7a746b] underline" onClick={() => { setErrors({}); setDraft({ ...draft, rows: draft.rows.filter((_, j) => j !== i) }); }} aria-label={`Remove row ${i + 1}`}>Remove</button>
                          {errs.length > 0 && <p role="alert" className="mt-1 text-[#b5654a]">{errs.join(" ")}</p>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {errors["results"] && <p role="alert" className="text-xs text-[#b5654a]">{errors["results"]}</p>}
            <FormError errors={errors} />

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setDraft({ ...draft, rows: [...draft.rows, { biomarker: "", value: "", unit: "", refLow: "", refHigh: "", flag: null }] })}>Add a row</Button>
            </div>
            <p className="text-xs text-[#7a746b]">
              “Position” compares each value with the reference range shown on the report. It is an observation, not an interpretation. Saving again for the same date and biomarker updates the existing result.
            </p>
            <div className="flex gap-2">
              <Button onClick={save} disabled={pending || draft.rows.length === 0}>{pending ? "Saving…" : "Confirm & Save"}</Button>
              <Button variant="outline" onClick={reset} disabled={pending}>Start over</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
