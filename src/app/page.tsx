import { Suspense } from "react";
import { connection } from "next/server";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ingest/empty-state";
import { TimelineDashboard } from "@/components/timeline/dashboard";
import { loadTimeline } from "@/lib/timeline";
import { loadInsights } from "@/server/insights-load";

async function TimelineLoader() {
  await connection(); // read the database per request, never at build time
  const timeline = await loadTimeline();

  if (timeline.days.length === 0) {
    return <EmptyState interventions={timeline.interventions} />;
  }

  return <TimelineDashboard timeline={timeline} insights={await loadInsights(timeline)} />;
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
