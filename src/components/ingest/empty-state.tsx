"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { InterventionBar } from "@/lib/timeline";
import { CheckInDialog } from "./check-in-dialog";
import { InterventionManager } from "./intervention-manager";
import { LabUploadDialog } from "./lab-upload-dialog";
import { WearableImportDialog } from "./wearable-import-dialog";

type Which = "checkin" | "labs" | "wearables" | "interventions" | null;

/** Shown when there is no timeline data yet, so a new person can add their first records. */
export function EmptyState({ interventions }: { interventions: InterventionBar[] }) {
  const [open, setOpen] = useState<Which>(null);
  const close = (o: boolean) => !o && setOpen(null);
  return (
    <main className="mx-auto w-full max-w-xl px-6 py-24 text-[#1f1d1a]">
      <h1 className="font-serif text-3xl">Meridian</h1>
      <p className="mt-4 text-[#7a746b]">
        No data yet. Add your first records below, or load the demo timeline with{" "}
        <code className="rounded bg-[#efe9dd] px-1.5 py-0.5 text-sm">npm run db:seed</code> and refresh.
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button onClick={() => setOpen("checkin")}>+ Log Check-In</Button>
        <Button variant="outline" onClick={() => setOpen("wearables")}>Import wearables</Button>
        <Button variant="outline" onClick={() => setOpen("labs")}>Upload labs</Button>
        <Button variant="outline" onClick={() => setOpen("interventions")}>Interventions</Button>
      </div>
      {open === "checkin" && <CheckInDialog open onOpenChange={close} days={[]} initialDate={null} />}
      {open === "labs" && <LabUploadDialog open onOpenChange={close} />}
      {open === "wearables" && <WearableImportDialog open onOpenChange={close} />}
      {open === "interventions" && <InterventionManager open onOpenChange={close} interventions={interventions} />}
    </main>
  );
}
