import { Suspense } from "react";
import { connection } from "next/server";
import { Skeleton } from "@/components/ui/skeleton";
import { TimelineDashboard } from "@/components/timeline/dashboard";
import { loadTimeline } from "@/lib/timeline";

async function TimelineLoader() {
  await connection(); // read the database per request, never at build time
  const timeline = await loadTimeline();

  if (timeline.days.length === 0) {
    return (
      <main className="mx-auto w-full max-w-xl px-6 py-24 text-[#1f1d1a]">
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

function TimelineSkeleton() {
  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-6 py-10" aria-busy="true" aria-label="Loading timeline">
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-9 w-80" />
      <Skeleton className="h-52 w-full" />
      <Skeleton className="h-44 w-full" />
    </main>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<TimelineSkeleton />}>
      <TimelineLoader />
    </Suspense>
  );
}
