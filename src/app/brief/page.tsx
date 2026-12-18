import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { SignInRequired } from "@/components/auth/sign-in-required";
import { BriefClient } from "@/components/brief/brief-client";
import { ConsentGate } from "@/components/consent/consent-gate";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser, hasConsent } from "@/lib/auth";

export const metadata: Metadata = { title: "Clinician visit brief · Meridian" };

async function BriefLoader() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return <SignInRequired />;
  if (!(await hasConsent(user.id))) return <ConsentGate />;
  return <BriefClient />;
}

export default function BriefPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-3xl space-y-4 px-6 py-10" aria-busy="true"><Skeleton className="h-10 w-64" /><Skeleton className="h-40 w-full" /></main>}>
      <BriefLoader />
    </Suspense>
  );
}
