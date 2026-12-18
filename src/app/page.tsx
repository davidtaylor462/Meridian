import { Suspense } from "react";
import { connection } from "next/server";
import { TimelineDashboard } from "@/components/timeline/dashboard";
import { loadTimeline } from "@/lib/timeline";

async function TimelineLoader() {
  await connection(); // read the database per request, never at build time
  const timeline = await loadTimeline();

  if (timeline.days.length === 0) {
    return (
      <main className="mx-auto max-w-xl px-6 py-24 text-[#1f1d1a]">
        <h1 className="font-serif text-3xl">Meridian</h1>
        <p className="mt-4 text-[#7a746b]">
          No data yet. Create the demo timeline by running{" "}
          <code className="rounded bg-[#efe9dd] px-1.5 py-0.5 text-sm">npm run db:seed</code> and refresh.
        </p>
      </main>
    );
  }

  return <TimelineDashboard timeline={timeline} />;
}

export default function Home() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-5xl px-6 py-10 text-sm text-[#7a746b]">Loading timeline…</main>}>
      <TimelineLoader />
    </Suspense>
  );
}
