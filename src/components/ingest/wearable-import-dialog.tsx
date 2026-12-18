"use client";

import Papa from "papaparse";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postJson } from "@/lib/api-client";
import { convertRows, FIELD_LABELS, suggestMapping, WEARABLE_FIELDS, type ColumnMapping, type SleepUnit } from "@/lib/csv-import";
import { FieldError, FormError, selectCls } from "./ui";

const MAX_BYTES = 5 * 1024 * 1024;
type Parsed = { fileName: string; headers: string[]; rows: Record<string, string>[] };

export function WearableImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [sleepUnit, setSleepUnit] = useState<SleepUnit>("minutes");
  const [source, setSource] = useState("Oura");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<{ created: number; updated: number } | null>(null);

  function reset() {
    setParsed(null); setMapping(null); setErrors({}); setDone(null);
  }

  function onFile(file: File | undefined) {
    reset();
    if (!file) return;
    if (file.size > MAX_BYTES) return setErrors({ form: "That file is larger than 5 MB." });
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => {
        const headers = res.meta.fields?.filter(Boolean) ?? [];
        if (headers.length === 0 || res.data.length === 0) return setErrors({ form: "No rows found. Check that the file is a CSV with a header row." });
        const s = suggestMapping(headers);
        setParsed({ fileName: file.name, headers, rows: res.data });
        setMapping(s.mapping);
        setSleepUnit(s.sleepUnit);
      },
      error: () => setErrors({ form: "Could not read that file as CSV." }),
    });
  }

  const result = useMemo(() => {
    if (!parsed || !mapping?.date) return null;
    return convertRows(parsed.rows, mapping, sleepUnit);
  }, [parsed, mapping, sleepUnit]);

  function save() {
    if (!result) return;
    startTransition(async () => {
      const res = await postJson<{ created: number; updated: number }>("/api/ingest/wearables", { source, rows: result.valid });
      if (res.ok) {
        setErrors({}); setDone(res.data); router.refresh();
      } else setErrors(res.errors);
    });
  }

  const preview = result?.valid.slice(0, 5) ?? [];
  const cell = (v: number | null) => (v === null ? "–" : String(v));

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-normal">Import wearable data</DialogTitle>
          <DialogDescription>
            Upload a CSV of daily sleep, resting heart rate, HRV and temperature. Rows are matched to your dates and source, so re-importing updates rather than duplicates.{" "}
            <a className="underline" href="/meridian-sample-wearables.csv" download>Download the Meridian template</a>.
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="space-y-3 text-sm">
            <p>Imported {done.created + done.updated} days: {done.created} new, {done.updated} updated. Your timeline has refreshed.</p>
            <div className="flex gap-2">
              <Button onClick={() => onOpenChange(false)}>Done</Button>
              <Button variant="outline" onClick={reset}>Import another file</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="space-y-1.5">
              <Label htmlFor="wearable-file">CSV file</Label>
              <Input id="wearable-file" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
            </div>
            <FormError errors={errors} />

            {parsed && mapping && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="wearable-source">Source name</Label>
                  <Input id="wearable-source" value={source} onChange={(e) => setSource(e.target.value)} maxLength={40} />
                  <FieldError errors={errors} name="source" />
                </div>

                <fieldset className="space-y-2">
                  <legend className="text-xs font-medium uppercase tracking-wide text-[#7a746b]">Match columns in {parsed.fileName}</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {WEARABLE_FIELDS.map((f) => (
                      <div key={f} className="space-y-1">
                        <Label htmlFor={`map-${f}`}>{FIELD_LABELS[f]}</Label>
                        <select
                          id={`map-${f}`}
                          className={selectCls}
                          value={mapping[f] ?? ""}
                          onChange={(e) => setMapping({ ...mapping, [f]: e.target.value || null })}
                        >
                          <option value="">{f === "date" ? "Choose a column…" : "Not in this file"}</option>
                          {parsed.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                        </select>
                      </div>
                    ))}
                    <div className="space-y-1">
                      <Label htmlFor="sleep-unit">Sleep columns are in</Label>
                      <select id="sleep-unit" className={selectCls} value={sleepUnit} onChange={(e) => setSleepUnit(e.target.value as SleepUnit)}>
                        <option value="minutes">Minutes</option>
                        <option value="hours">Hours</option>
                        <option value="seconds">Seconds</option>
                      </select>
                    </div>
                  </div>
                </fieldset>

                {!mapping.date && <p className="text-[#7a746b]">Choose the date column to see a preview.</p>}

                {result && (
                  <section className="space-y-2" aria-label="Import preview">
                    <p>
                      <strong>{result.valid.length}</strong> of {parsed.rows.length} rows are ready to import
                      {result.invalid.length > 0 && <>, <strong>{result.invalid.length}</strong> skipped</>}
                      {result.duplicates > 0 && <>; {result.duplicates} repeated dates keep their last row</>}.
                    </p>
                    {preview.length > 0 && (
                      <div className="overflow-x-auto rounded-md border border-[#e7e2d9]">
                        <table className="w-full text-xs">
                          <thead className="bg-[#f6f2ea] text-left text-[#7a746b]">
                            <tr>{["Date", "Sleep (min)", "Deep (min)", "RHR", "HRV", "Temp dev"].map((h) => <th key={h} className="px-2 py-1 font-medium">{h}</th>)}</tr>
                          </thead>
                          <tbody>
                            {preview.map((r) => (
                              <tr key={r.date} className="border-t border-[#e7e2d9]">
                                <td className="px-2 py-1">{r.date}</td><td className="px-2 py-1">{cell(r.sleepMinutes)}</td><td className="px-2 py-1">{cell(r.deepSleepMinutes)}</td>
                                <td className="px-2 py-1">{cell(r.rhr)}</td><td className="px-2 py-1">{cell(r.hrv)}</td><td className="px-2 py-1">{cell(r.tempDeviation)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {result.invalid.length > 0 && (
                      <details className="text-xs text-[#8a4a36]">
                        <summary className="cursor-pointer">Rows that will be skipped</summary>
                        <ul className="mt-1 max-h-32 list-disc space-y-0.5 overflow-y-auto pl-5">
                          {result.invalid.slice(0, 50).map((i) => <li key={i.line}>Line {i.line}: {i.message}</li>)}
                          {result.invalid.length > 50 && <li>…and {result.invalid.length - 50} more.</li>}
                        </ul>
                      </details>
                    )}
                    {Object.keys(errors).filter((k) => k.startsWith("rows.")).length > 0 && (
                      <p role="alert" className="text-xs text-[#b5654a]">{Object.values(errors).find(Boolean)}</p>
                    )}
                  </section>
                )}

                {result && result.valid.length > 3650 && <p role="alert" className="text-xs text-[#b5654a]">At most 3,650 days can be imported at once. Split the file and import it in parts.</p>}
                {errors.rows && <p role="alert" className="text-xs text-[#b5654a]">{errors.rows}</p>}
                <div className="flex gap-2">
                  <Button onClick={save} disabled={pending || !result || result.valid.length === 0 || result.valid.length > 3650 || !source.trim()}>
                    {pending ? "Importing…" : `Import ${result?.valid.length ?? 0} days`}
                  </Button>
                  <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
                </div>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
