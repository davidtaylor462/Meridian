"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { postJson } from "@/lib/api-client";
import { DATA_STREAMS, DELETE_PHRASE, STREAM_LABELS, type DataStream } from "@/lib/data-controls";
import type { EncryptionStatus } from "@/lib/crypto";
import { NOTICE_TITLE } from "@/lib/notice";
import { ConfirmDialog } from "./confirm-dialog";

export interface SettingsProps {
  aiEnabled: boolean;
  consentedAt: string | null;
  encryption: EncryptionStatus;
  counts: Record<DataStream, number>;
}
type Target = { kind: "stream"; stream: DataStream } | { kind: "all" } | { kind: "account" } | null;

const card = "rounded-xl border border-[#e7e2d9] bg-white p-5";

export function SettingsClient({ aiEnabled: initialAi, consentedAt, encryption, counts }: SettingsProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [aiEnabled, setAiEnabled] = useState(initialAi);
  const [message, setMessage] = useState<string | null>(null);
  const [target, setTarget] = useState<Target>(null);

  function toggleAi(next: boolean) {
    const previous = aiEnabled;
    setAiEnabled(next);
    setMessage(null);
    startTransition(async () => {
      const res = await postJson("/api/privacy/settings", { aiEnabled: next });
      if (res.ok) setMessage(next ? "AI processing is on." : "AI processing is off. Insights and the clinician brief will use basic pattern cards and questions built directly from your data.");
      else { setAiEnabled(previous); setMessage(Object.values(res.errors)[0] ?? "Could not save that change."); }
    });
  }

  async function confirmDelete(t: NonNullable<Target>): Promise<string | null> {
    const body = t.kind === "stream" ? { scope: "stream", stream: t.stream } : { scope: t.kind, confirm: DELETE_PHRASE };
    const res = await postJson("/api/privacy/delete", body);
    if (!res.ok) return Object.values(res.errors)[0] ?? "Could not delete. Please try again.";
    setMessage(t.kind === "account" ? "Your account and all of its data were deleted." : t.kind === "all" ? "All of your health records were deleted." : `${STREAM_LABELS[t.stream]} deleted.`);
    if (t.kind === "account") router.replace("/");
    router.refresh();
    return null;
  }

  const copy: Record<string, { title: string; description: string; action: string; phrase?: string }> = {
    stream: { title: "Delete this data?", description: "This permanently removes it from Meridian. Saved insights are also removed because they were built from your data. This cannot be undone.", action: "Delete" },
    all: { title: "Delete all health records?", description: "This permanently removes your profile, interventions, labs, wearable data, symptom check-ins and saved insights. Your account stays. This cannot be undone.", action: "Delete everything", phrase: DELETE_PHRASE },
    account: { title: "Delete your account?", description: "This permanently removes your account and every record in it, including your consent history. This cannot be undone.", action: "Delete account", phrase: DELETE_PHRASE },
  };

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-6 py-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl">Privacy &amp; data</h1>
          <p className="text-sm text-[#7a746b]">Control what Meridian keeps and what it shares.</p>
        </div>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>Back to timeline</Link>
      </header>

      {message && <p role="status" className="rounded-md bg-[#eef4f1] px-3 py-2 text-sm text-[#2f5d50]">{message}</p>}

      <section className={card} aria-labelledby="ai-heading">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id="ai-heading" className="text-base font-medium">AI processing</h2>
            <p className="text-sm text-[#7a746b]">
              When on, de-identified summaries of your data (no name, contact details, record numbers or birth date) are sent to an AI service to write insights and brief questions, and any lab report you upload is sent to it as the document itself, including any identifiers printed on it.
              When off, nothing leaves Meridian for AI.
            </p>
          </div>
          <Switch aria-label="AI processing" checked={aiEnabled} disabled={pending} onCheckedChange={toggleAi} />
        </div>
      </section>

      <section className={card} aria-labelledby="export-heading">
        <h2 id="export-heading" className="text-base font-medium">Download your data</h2>
        <p className="mb-3 text-sm text-[#7a746b]">A complete, readable copy of everything held for you.</p>
        <div className="flex flex-wrap gap-2">
          <a href="/api/privacy/export" download className={buttonVariants()}>Download everything (JSON)</a>
        </div>
        <div className="mt-3 flex flex-wrap gap-2" aria-label="CSV downloads">
          {DATA_STREAMS.map((s) => (
            <a key={s} href={`/api/privacy/export?format=csv&stream=${s}`} download className={buttonVariants({ variant: "outline", size: "sm" })}>{STREAM_LABELS[s]} (CSV)</a>
          ))}
        </div>
      </section>

      <section className={card} aria-labelledby="delete-heading">
        <h2 id="delete-heading" className="text-base font-medium">Delete data</h2>
        <p className="mb-3 text-sm text-[#7a746b]">Remove one kind of data, or everything.</p>
        <ul className="divide-y divide-[#e7e2d9] text-sm">
          {DATA_STREAMS.map((s) => (
            <li key={s} className="flex items-center justify-between gap-3 py-2">
              <span>{STREAM_LABELS[s]} <span className="text-[#7a746b]">· {counts[s]} {counts[s] === 1 ? "record" : "records"}</span></span>
              <Button variant="outline" size="sm" disabled={counts[s] === 0} onClick={() => setTarget({ kind: "stream", stream: s })}>Delete</Button>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-[#e7e2d9] pt-4">
          <Button variant="destructive" onClick={() => setTarget({ kind: "all" })}>Delete all health records</Button>
          <Button variant="outline" onClick={() => setTarget({ kind: "account" })}>Delete my account</Button>
        </div>
      </section>

      <section className={card} aria-labelledby="about-heading">
        <h2 id="about-heading" className="text-base font-medium">About this data</h2>
        <ul className="mt-2 space-y-1.5 text-sm text-[#7a746b]">
          <li>{NOTICE_TITLE}: {consentedAt ? `accepted ${new Date(consentedAt).toLocaleString()}` : "not yet accepted"}.</li>
          <li>
            Free-text notes and history are {encryption === "ready" ? "encrypted at rest." : "NOT encrypted at rest: no valid ENCRYPTION_KEY is configured for this environment."}
          </li>
        </ul>
      </section>

      {target && (
        <ConfirmDialog
          open
          onOpenChange={(o) => { if (!o) setTarget(null); }}
          {...copy[target.kind]}
          description={target.kind === "stream" ? `${copy.stream.description} (${STREAM_LABELS[target.stream]})` : copy[target.kind].description}
          onConfirm={() => confirmDelete(target)}
        />
      )}
    </main>
  );
}
