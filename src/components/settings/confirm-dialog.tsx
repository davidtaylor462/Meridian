"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  action: string;
  /** When set, the person must type this exact text before the button enables. */
  phrase?: string;
  onConfirm: () => Promise<string | null>; // resolves to an error message, or null on success
}

/** Mount this only while open (`{open && <ConfirmDialog …/>}`) so its state resets between uses. */
export function ConfirmDialog({ open, onOpenChange, title, description, action, phrase, onConfirm }: Props) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = !phrase || typed === phrase;

  async function run() {
    setBusy(true);
    setError(null);
    const err = await onConfirm();
    setBusy(false);
    if (err) setError(err);
    else onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {phrase && (
          <div className="space-y-1.5 text-sm">
            <Label htmlFor="confirm-phrase">Type <span className="font-mono font-semibold">{phrase}</span> to confirm</Label>
            <Input id="confirm-phrase" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
        )}
        {error && <p role="alert" className="rounded-md border border-[#e3c4b9] bg-[#fbf1ed] px-3 py-2 text-sm text-[#8a4a36]">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button variant="destructive" onClick={run} disabled={!ready || busy}>{busy ? "Deleting…" : action}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
