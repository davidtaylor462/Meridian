"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { postJson } from "@/lib/api-client";
import { NOTICE_BODY, NOTICE_TITLE, NOTICE_VERSION } from "@/lib/notice";
import Link from "next/link";

/** First-launch (and whenever the notice changes) acceptance of the Non-Diagnostic Health Notice. */
export function ConsentGate() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function accept() {
    setError(null);
    startTransition(async () => {
      const res = await postJson("/api/privacy/consent", { notice: NOTICE_VERSION });
      if (res.ok) router.refresh();
      else setError(Object.values(res.errors)[0] ?? "Could not save your choice. Please try again.");
    });
  }

  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-xl flex-col justify-center gap-5 px-6 py-10">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-[#7a746b]">Before you start</p>
        <h1 className="font-serif text-3xl">{NOTICE_TITLE}</h1>
      </div>
      <div className="space-y-3 text-sm leading-relaxed">
        {NOTICE_BODY.map((p) => <p key={p}>{p}</p>)}
      </div>
      {error && <p role="alert" className="rounded-md border border-[#e3c4b9] bg-[#fbf1ed] px-3 py-2 text-sm text-[#8a4a36]">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={accept} disabled={pending}>{pending ? "Saving…" : "I understand and accept"}</Button>
        <Link href="/settings" className="text-sm text-[#7a746b] underline underline-offset-2">Privacy settings</Link>
      </div>
    </main>
  );
}
