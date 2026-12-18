"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { postJson } from "@/lib/api-client";
import { SYMPTOM_TYPES, TRIGGERS, type SymptomType, type Trigger } from "@/lib/domain";
import { checkInDefaults } from "@/lib/symptoms";
import type { DayPoint } from "@/lib/timeline";
import { SYMPTOM_LABELS } from "@/components/timeline/theme";
import { FieldError, FormError, todayIso } from "./ui";

const TRIGGER_LABELS: Record<Trigger, string> = { caffeine: "Caffeine", alcohol: "Alcohol", high_stress: "High stress", travel: "Travel" };
const chip = (on: boolean) =>
  `rounded-full border px-3 py-1 text-xs transition-colors ${on ? "border-[#2f5d50] bg-[#2f5d50] text-white" : "border-[#d9d3c7] bg-white text-[#1f1d1a] hover:bg-[#f6f2ea]"}`;

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  days: DayPoint[];
  /** Date to start on; defaults to today. */
  initialDate: string | null;
}

export function CheckInDialog({ open, onOpenChange, days, initialDate }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const start = initialDate ?? todayIso();
  const startDefaults = checkInDefaults(days, start);
  const [date, setDate] = useState(start);
  const [severity, setSeverity] = useState<Partial<Record<SymptomType, number>>>(() => Object.fromEntries(startDefaults.entries.map((e) => [e.type, e.severity])));
  const [bleeding, setBleeding] = useState(startDefaults.cycleBleeding);
  const [triggers, setTriggers] = useState<Trigger[]>(startDefaults.triggers);
  const [notes, setNotes] = useState(startDefaults.notes);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<{ saved: number; replaced: number } | null>(null);

  function load(d: string) {
    const f = checkInDefaults(days, d);
    setDate(d);
    setSeverity(Object.fromEntries(f.entries.map((e) => [e.type, e.severity])));
    setBleeding(f.cycleBleeding);
    setTriggers(f.triggers);
    setNotes(f.notes);
    setErrors({});
  }

  const existing = checkInDefaults(days, date).entries.length;

  function toggleSymptom(t: SymptomType) {
    setSeverity((s) => {
      const next = { ...s };
      if (next[t]) delete next[t]; else next[t] = 3;
      return next;
    });
  }

  function save() {
    startTransition(async () => {
      const res = await postJson<{ saved: number; replaced: number }>("/api/symptoms", {
        date,
        entries: SYMPTOM_TYPES.filter((t) => severity[t]).map((t) => ({ type: t, severity: severity[t] })),
        cycleBleeding: bleeding,
        triggers,
        notes,
      });
      if (res.ok) { setErrors({}); setSaved(res.data); router.refresh(); }
      else setErrors(res.errors);
    });
  }

  function clearDay() {
    startTransition(async () => {
      const res = await postJson<{ saved: number; replaced: number }>("/api/symptoms", { date, entries: [], cycleBleeding: false, triggers: [], notes: "" });
      if (res.ok) { setErrors({}); setSeverity({}); setBleeding(false); setTriggers([]); setNotes(""); setSaved(res.data); router.refresh(); }
      else setErrors(res.errors);
    });
  }

  const selected = SYMPTOM_TYPES.filter((t) => severity[t]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-normal">Daily check-in</DialogTitle>
          <DialogDescription>About 15 seconds: pick what you noticed and how strongly. This records what you tell it. It doesn&apos;t interpret it.</DialogDescription>
        </DialogHeader>

        {saved ? (
          <div className="space-y-3 text-sm">
            <p>{saved.saved === 0 ? `Cleared the check-in for ${date}` : `Saved ${saved.saved} ${saved.saved === 1 ? "symptom" : "symptoms"} for ${date}`}{saved.saved > 0 && saved.replaced > 0 ? ` (replaced ${saved.replaced} earlier ${saved.replaced === 1 ? "entry" : "entries"})` : ""}. Your timeline has refreshed.</p>
            <div className="flex gap-2">
              <Button onClick={() => onOpenChange(false)}>Done</Button>
              <Button variant="outline" onClick={() => { setSaved(null); }}>Edit this day</Button>
            </div>
          </div>
        ) : (
          <form className="space-y-4 text-sm" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="space-y-1.5">
              <Label htmlFor="checkin-date">Date</Label>
              <Input id="checkin-date" type="date" value={date} max={todayIso()} onChange={(e) => e.target.value && load(e.target.value)} />
              <FieldError errors={errors} name="date" />
              {existing > 0 && <p className="text-xs text-[#7a746b]">{existing} {existing === 1 ? "symptom is" : "symptoms are"} already logged for this day. Saving replaces them.</p>}
            </div>

            <fieldset className="space-y-2">
              <legend className="mb-1 text-xs font-medium uppercase tracking-wide text-[#7a746b]">What did you notice?</legend>
              <div className="flex flex-wrap gap-2">
                {SYMPTOM_TYPES.map((t) => (
                  <button key={t} type="button" aria-pressed={!!severity[t]} className={chip(!!severity[t])} onClick={() => toggleSymptom(t)}>
                    {SYMPTOM_LABELS[t]}
                  </button>
                ))}
              </div>
              <FieldError errors={errors} name="entries" />
              {selected.length > 0 && (
                <ul className="space-y-2 pt-1">
                  {selected.map((t) => (
                    <li key={t} className="flex items-center justify-between gap-3">
                      <span>{SYMPTOM_LABELS[t]}</span>
                      <div role="group" aria-label={`${SYMPTOM_LABELS[t]} severity`} className="flex gap-1">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            aria-label={`${SYMPTOM_LABELS[t]} severity ${n} of 5`}
                            aria-pressed={severity[t] === n}
                            className={`h-8 w-8 rounded-md border text-xs ${severity[t] === n ? "border-[#2f5d50] bg-[#2f5d50] text-white" : "border-[#d9d3c7] bg-white hover:bg-[#f6f2ea]"}`}
                            onClick={() => setSeverity((s) => ({ ...s, [t]: n }))}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </li>
                  ))}
                  <li className="text-xs text-[#7a746b]">1 = barely noticeable, 5 = very strong.</li>
                </ul>
              )}
              {Object.keys(errors).filter((k) => k.startsWith("entries.")).map((k) => <FieldError key={k} errors={errors} name={k} />)}
            </fieldset>

            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="checkin-bleeding">Bleeding today</Label>
              <Switch id="checkin-bleeding" checked={bleeding} onCheckedChange={setBleeding} />
            </div>

            <fieldset className="space-y-2">
              <legend className="mb-1 text-xs font-medium uppercase tracking-wide text-[#7a746b]">Anything that applied today? (optional)</legend>
              <div className="flex flex-wrap gap-2">
                {TRIGGERS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={triggers.includes(t)}
                    className={chip(triggers.includes(t))}
                    onClick={() => setTriggers((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]))}
                  >
                    {TRIGGER_LABELS[t]}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="space-y-1.5">
              <Label htmlFor="checkin-notes">Notes (optional)</Label>
              <Textarea id="checkin-notes" rows={2} value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
              <FieldError errors={errors} name="notes" />
            </div>

            <FormError errors={errors} />
            <div className="flex gap-2">
              <Button type="submit" disabled={pending || selected.length === 0}>{pending ? "Saving…" : "Save check-in"}</Button>
              {existing > 0 && <Button type="button" variant="outline" onClick={clearDay} disabled={pending}>Clear this day</Button>}
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
