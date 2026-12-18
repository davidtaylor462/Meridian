import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { SignInRequired } from "@/components/auth/sign-in-required";
import { SettingsClient } from "@/components/settings/settings-client";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth";
import { encryptionStatus } from "@/lib/crypto";
import { NOTICE_VERSION } from "@/lib/notice";
import { prisma } from "@/lib/db";
import { countUserData } from "@/server/user-data";

export const metadata: Metadata = { title: "Privacy & data · Meridian" };

async function SettingsLoader() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return <SignInRequired />;
  const [counts, consent] = await Promise.all([
    countUserData(user.id),
    prisma.consentRecord.findFirst({ where: { userId: user.id, notice: NOTICE_VERSION }, select: { acceptedAt: true } }),
  ]);
  return <SettingsClient aiEnabled={user.aiEnabled} consentedAt={consent?.acceptedAt.toISOString() ?? null} encryption={encryptionStatus()} counts={counts} />;
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-3xl space-y-4 px-6 py-10" aria-busy="true"><Skeleton className="h-10 w-56" /><Skeleton className="h-32 w-full" /><Skeleton className="h-40 w-full" /></main>}>
      <SettingsLoader />
    </Suspense>
  );
}
