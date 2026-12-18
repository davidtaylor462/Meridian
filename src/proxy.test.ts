import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { proxy } from "./proxy";
import { signSession } from "./lib/session";

const env = process.env as Record<string, string | undefined>;
const req = (cookie?: string) => new NextRequest("http://localhost/api/symptoms", { method: "POST", headers: cookie ? { cookie: `meridian_session=${cookie}` } : {} });
beforeEach(() => { env.SESSION_SECRET = "a-test-secret-that-is-long-enough-1234567890"; env.NODE_ENV = "test"; delete env.MERIDIAN_DEMO_USER; });

describe("proxy", () => {
  it("rejects API requests without a valid session cookie", async () => {
    for (const r of [proxy(req()), proxy(req("forged.1.x"))]) {
      expect(r.status).toBe(401);
      expect((await r.json()).code).toBe("unauthenticated");
    }
  });
  it("lets API requests with a valid cookie through", () => {
    expect(proxy(req(signSession("u1"))).headers.get("x-middleware-next")).toBe("1");
  });
  it("lets API requests through in development demo mode", () => {
    env.NODE_ENV = "development";
    expect(proxy(req()).headers.get("x-middleware-next")).toBe("1");
  });
  it("rejects cross-origin writes even with a valid cookie or in demo mode, and ignores reads", async () => {
    const cross = (cookie?: string, method = "POST") => new NextRequest("http://localhost:3000/api/symptoms", { method, headers: { origin: "https://evil.example", host: "localhost:3000", ...(cookie ? { cookie: `meridian_session=${cookie}` } : {}) } });
    const r = proxy(cross(signSession("u1")));
    expect(r.status).toBe(403);
    expect((await r.json()).code).toBe("cross_origin");
    env.NODE_ENV = "development";
    expect(proxy(cross()).status).toBe(403); // demo mode needs no cookie, so this is the case that matters
    expect(proxy(cross(undefined, "GET")).headers.get("x-middleware-next")).toBe("1");
    const same = new NextRequest("http://localhost:3000/api/symptoms", { method: "POST", headers: { origin: "http://localhost:3000", host: "localhost:3000" } });
    expect(proxy(same).headers.get("x-middleware-next")).toBe("1");
  });
});
