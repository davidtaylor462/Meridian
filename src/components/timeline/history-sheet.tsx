"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { updateProfile } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import type { ReproductiveStage } from "@/lib/domain";
import { STAGES } from "@/lib/profile";
import { formatDay, tsOf } from "@/lib/series";
import type { InterventionBar, ProfileDTO } from "@/lib/timeline";
import { activeAsOf } from "./baseline-bar";

function List({ items, empty }: { items: string[]; empty: string }) {
  return items.length === 0 ? (
    <p className="text-[#7a746b]">{empty}</p>
  ) : (
    <ul className="list-disc space-y-0.5 pl-5">
      {items.map((i) => <li key={i}>{i}</li>)}
    </ul>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5 border-t border-[#e7e2d9] pt-3">
      <h3 className="text-xs font-medium uppercase tracking-wide text-[#7a746b]">{title}</h3>
      {children}
    </section>
  );
}

function ProfileForm({ profile, onDone }: { profile: ProfileDTO; onDone: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [stage, setStage] = useState<ReproductiveStage>(profile.reproductiveStage);
  const [surgical, setSurgical] = useState(profile.surgicalHistory.join("\n"));
  const [risks, setRisks] = useState(profile.familyRisks.join("\n"));
  const [notes, setNotes] = useState(profile.notes ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const lines = (s: string) => s.split("\n");

  function save() {
    startTransition(async () => {
      const res = await updateProfile({
        reproductiveStage: stage,
        surgicalHistory: lines(surgical),
        familyRisks: lines(risks),
        notes,
      });
      if (res.ok) {
        setErrors({});
        router.refresh();
        onDone();
      } else {
        setErrors(res.errors);
      }
    });
  }

  const err = (k: string) => (errors[k] ? <p role="alert" className="text-xs text-[#b5654a]">{errors[k]}</p> : null);

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      {profile.unreadable && <p role="alert" className="rounded-md border border-[#e3c4b9] bg-[#fbf1ed] px-3 py-2 text-sm text-[#8a4a36]">Some saved details can&apos;t be read because the encryption key is missing or has changed. They are not lost, but saving is blocked until the original key is restored.</p>}
      <div className="space-y-1.5">
        <Label htmlFor="stage">Reproductive stage</Label>
        <select
          id="stage"
          value={stage}
          onChange={(e) => setStage(e.target.value as ReproductiveStage)}
          className="h-9 w-full rounded-md border border-[#d9d3c7] bg-white px-2 text-sm"
        >
          {STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        {err("reproductiveStage")}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="surgical">Surgical history (one per line)</Label>
        <Textarea id="surgical" rows={3} value={surgical} onChange={(e) => setSurgical(e.target.value)} />
        {err("surgicalHistory")}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="risks">Family risks (one per line)</Label>
        <Textarea id="risks" rows={3} value={risks} onChange={(e) => setRisks(e.target.value)} />
        {err("familyRisks")}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="notes">Notes</Label>
        <Textarea id="notes" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
        {err("notes")}
      </div>
      {err("form")}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save changes"}</Button>
        <Button type="button" variant="outline" onClick={onDone} disabled={pending}>Cancel</Button>
      </div>
    </form>
  );
}

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  profile: ProfileDTO | null;
  interventions: InterventionBar[];
  asOf: string;
}

export function HistorySheet({ open, onOpenChange, profile, interventions, asOf }: Props) {
  const [editing, setEditing] = useState(false);
  const active = activeAsOf(interventions, asOf);
  const past = interventions.filter((i) => !active.includes(i));
  const stage = STAGES.find((s) => s.value === profile?.reproductiveStage)?.label;

  const dates = (i: InterventionBar) => `${formatDay(tsOf(i.start), true)}${i.end ? ` to ${formatDay(tsOf(i.end), true)}` : ", ongoing"}`;
  const row = (i: InterventionBar) => (
    <li key={i.id}>
      {i.name}{i.dose ? ` ${i.dose}` : ""}
      <span className="block text-xs text-[#7a746b]">{dates(i)}{i.notes ? ` · ${i.notes}` : ""}</span>
    </li>
  );

  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) setEditing(false); onOpenChange(o); }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="font-serif text-xl font-normal">Medical history</SheetTitle>
          <SheetDescription>Baseline information on file. Observations only, not medical advice.</SheetDescription>
        </SheetHeader>
        {profile && (
          <div className="space-y-4 px-4 pb-6 text-sm">
            {editing ? (
              <ProfileForm profile={profile} onDone={() => setEditing(false)} />
            ) : (
              <>
                <Section title="Reproductive stage"><p>{stage ?? profile.reproductiveStage}</p></Section>
                <Section title="Surgical history"><List items={profile.surgicalHistory} empty="None recorded." /></Section>
                <Section title="Family risks"><List items={profile.familyRisks} empty="None recorded." /></Section>
                {profile.notes && <Section title="Notes"><p className="whitespace-pre-wrap">{profile.notes}</p></Section>}
                <Button variant="outline" size="sm" onClick={() => setEditing(true)}>Edit profile</Button>
              </>
            )}
            <Section title="Active interventions">
              {active.length ? <ul className="space-y-1.5">{active.map(row)}</ul> : <p className="text-[#7a746b]">None recorded.</p>}
            </Section>
            <Section title="Past interventions">
              {past.length ? <ul className="space-y-1.5">{past.map(row)}</ul> : <p className="text-[#7a746b]">None recorded.</p>}
            </Section>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
