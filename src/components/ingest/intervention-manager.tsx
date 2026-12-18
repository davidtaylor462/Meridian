"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postJson } from "@/lib/api-client";
import { INTERVENTION_CATEGORIES, type InterventionCategory } from "@/lib/domain";
import { formatDay, tsOf } from "@/lib/series";
import type { InterventionBar } from "@/lib/timeline";
import { FieldError, FormError, inputCls, selectCls, todayIso } from "./ui";

const CATEGORY_LABELS: Record<InterventionCategory, string> = { medication: "Medication", hrt: "Hormone therapy", supplement: "Supplement", lifestyle: "Lifestyle" };
type Mode = { kind: "list" } | { kind: "add" } | { kind: "end"; i: InterventionBar } | { kind: "dose"; i: InterventionBar };

export function InterventionManager({ open, onOpenChange, interventions }: { open: boolean; onOpenChange: (o: boolean) => void; interventions: InterventionBar[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<Mode>({ kind: "list" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<InterventionCategory>("supplement");
  const [dose, setDose] = useState("");
  const [startDate, setStartDate] = useState(todayIso());
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(todayIso());
  const [newDose, setNewDose] = useState("");

  const active = interventions.filter((i) => i.end === null);
  const past = interventions.filter((i) => i.end !== null);

  function go(m: Mode) {
    setMode(m); setErrors({}); setNotice(null); setDate(todayIso()); setNewDose(""); 
    if (m.kind === "add") { setName(""); setDose(""); setNotes(""); setStartDate(todayIso()); setCategory("supplement"); }
  }

  function submit(payload: unknown, message: string) {
    startTransition(async () => {
      const res = await postJson<{ id: string }>("/api/interventions", payload);
      if (res.ok) { setMode({ kind: "list" }); setErrors({}); setNotice(message); router.refresh(); }
      else setErrors(res.errors);
    });
  }

  const label = (i: InterventionBar) => `${i.name}${i.dose ? ` ${i.dose}` : ""}`;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) go({ kind: "list" }); onOpenChange(o); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-normal">Interventions</DialogTitle>
          <DialogDescription>Meridian records what you took. It doesn&apos;t recommend starting, stopping or changing anything.</DialogDescription>
        </DialogHeader>

        {mode.kind === "list" && (
          <div className="space-y-4 text-sm">
            {notice && <p role="status" className="rounded-md bg-[#eef4f1] px-3 py-2 text-[#2f5d50]">{notice}</p>}
            <Button size="sm" onClick={() => go({ kind: "add" })}>Add an intervention</Button>
            <section className="space-y-2">
              <h3 className="text-xs font-medium uppercase tracking-wide text-[#7a746b]">Active</h3>
              {active.length === 0 ? <p className="text-[#7a746b]">None recorded.</p> : (
                <ul className="space-y-2">
                  {active.map((i) => (
                    <li key={i.id} className="flex items-start justify-between gap-3 border-t border-[#e7e2d9] pt-2 first:border-t-0 first:pt-0">
                      <div>
                        <p>{label(i)}</p>
                        <p className="text-xs text-[#7a746b]">since {formatDay(tsOf(i.start), true)}</p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <Button variant="outline" size="sm" onClick={() => go({ kind: "dose", i })}>Change dose</Button>
                        <Button variant="outline" size="sm" onClick={() => go({ kind: "end", i })}>End</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {past.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-medium uppercase tracking-wide text-[#7a746b]">Past</h3>
                <ul className="space-y-1.5">
                  {past.map((i) => (
                    <li key={i.id}>{label(i)}<span className="block text-xs text-[#7a746b]">{formatDay(tsOf(i.start), true)} to {formatDay(tsOf(i.end!), true)}</span></li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {mode.kind === "add" && (
          <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); submit({ action: "create", name, category, dose, startDate, endDate: null, notes }, `Added ${name.trim()}.`); }}>
            <div className="space-y-1.5"><Label htmlFor="iv-name">Name</Label><Input id="iv-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /><FieldError errors={errors} name="name" /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="iv-cat">Category</Label>
                <select id="iv-cat" className={selectCls} value={category} onChange={(e) => setCategory(e.target.value as InterventionCategory)}>
                  {INTERVENTION_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
                </select>
                <FieldError errors={errors} name="category" />
              </div>
              <div className="space-y-1.5"><Label htmlFor="iv-dose">Dose (optional)</Label><Input id="iv-dose" value={dose} maxLength={60} onChange={(e) => setDose(e.target.value)} /><FieldError errors={errors} name="dose" /></div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="iv-start">Start date</Label><input id="iv-start" type="date" className={inputCls} value={startDate} onChange={(e) => setStartDate(e.target.value)} /><FieldError errors={errors} name="startDate" /></div>
            <div className="space-y-1.5"><Label htmlFor="iv-notes">Notes (optional)</Label><Input id="iv-notes" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} /><FieldError errors={errors} name="notes" /></div>
            <FormError errors={errors} />
            <div className="flex gap-2"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Add"}</Button><Button type="button" variant="outline" onClick={() => go({ kind: "list" })} disabled={pending}>Back</Button></div>
          </form>
        )}

        {mode.kind === "end" && (
          <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); submit({ action: "end", id: mode.i.id, endDate: date }, `Recorded the end of ${mode.i.name}.`); }}>
            <p>Record that you stopped <strong>{label(mode.i)}</strong>. It stays on your timeline up to the end date.</p>
            <div className="space-y-1.5"><Label htmlFor="iv-end">End date</Label><input id="iv-end" type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /><FieldError errors={errors} name="endDate" /></div>
            <FormError errors={errors} />
            <div className="flex gap-2"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Record end"}</Button><Button type="button" variant="outline" onClick={() => go({ kind: "list" })} disabled={pending}>Back</Button></div>
          </form>
        )}

        {mode.kind === "dose" && (
          <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); submit({ action: "change_dose", id: mode.i.id, effectiveDate: date, newDose }, `Recorded a dose change for ${mode.i.name}.`); }}>
            <p>Record a dose change for <strong>{label(mode.i)}</strong>. The earlier dose ends the day before, and the new dose starts on the date below, so both show on the timeline.</p>
            <div className="space-y-1.5"><Label htmlFor="iv-newdose">New dose</Label><Input id="iv-newdose" value={newDose} maxLength={60} onChange={(e) => setNewDose(e.target.value)} /><FieldError errors={errors} name="newDose" /></div>
            <div className="space-y-1.5"><Label htmlFor="iv-eff">Effective date</Label><input id="iv-eff" type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /><FieldError errors={errors} name="effectiveDate" /></div>
            <FormError errors={errors} />
            <div className="flex gap-2"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Record change"}</Button><Button type="button" variant="outline" onClick={() => go({ kind: "list" })} disabled={pending}>Back</Button></div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
