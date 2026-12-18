import { cookies } from "next/headers";
import { failResponse } from "@/lib/api";
import { prisma } from "@/lib/db";
import { DEMO_USER_ID, NOTICE_VERSION } from "@/lib/notice";
import { SESSION_COOKIE, demoUserEnabled, verifySession } from "@/lib/session";

export interface AuthedUser {
  id: string;
  aiEnabled: boolean;
}
const SELECT = { id: true, aiEnabled: true } as const;

/**
 * The signed-in user, from the session cookie only. A user id sent by the client is never read.
 * In local development, with nobody signed in, this is the seeded demo user (MERIDIAN_DEMO_USER=off disables that).
 */
export async function getCurrentUser(): Promise<AuthedUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const id = token ? verifySession(token) : null;
  if (id) {
    const user = await prisma.user.findUnique({ where: { id }, select: SELECT });
    if (user) return user;
  }
  if (demoUserEnabled()) return prisma.user.upsert({ where: { id: DEMO_USER_ID }, update: {}, create: { id: DEMO_USER_ID }, select: SELECT });
  return null;
}

export async function hasConsent(userId: string): Promise<boolean> {
  return !!(await prisma.consentRecord.findFirst({ where: { userId, notice: NOTICE_VERSION }, select: { id: true } }));
}

export type AuthResult = { ok: true; user: AuthedUser } | { ok: false; response: Response };

/** Gate for API routes. `consent: true` is for anything that sends data to an external AI service. */
export async function requireUser(opts: { consent?: boolean } = {}): Promise<AuthResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, response: failResponse(401, { form: "Sign in to continue." }, "unauthenticated") };
  if (opts.consent && !(await hasConsent(user.id))) {
    return { ok: false, response: failResponse(403, { form: "Please accept the Non-Diagnostic Health Notice first." }, "consent_required") };
  }
  return { ok: true, user };
}
