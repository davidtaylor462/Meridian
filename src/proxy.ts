import { NextResponse, type NextRequest } from "next/server";
import { crossOriginResponse, sameOrigin } from "@/lib/api";
import { SESSION_COOKIE, demoUserEnabled, verifySession } from "@/lib/session";

/**
 * First line of defence for the API: no valid session cookie, no request (except local-development demo mode).
 * Every route still calls requireUser() and scopes its queries; this only stops anonymous traffic early.
 */
export function proxy(request: NextRequest) {
  // Browsers attach Origin to cross-site writes. Rejecting a mismatch here covers every state-changing route,
  // including local-development demo mode where no cookie is needed.
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method) && !sameOrigin(request)) return crossOriginResponse();
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if ((token && verifySession(token)) || demoUserEnabled()) return NextResponse.next();
  return NextResponse.json({ ok: false, code: "unauthenticated", errors: { form: "Sign in to continue." } }, { status: 401 });
}

export const config = { matcher: ["/api/:path*"] };
