import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";
import { contentSecurityPolicy, securityHeaders } from "./security-headers";

const byKey = (h: { key: string; value: string }[]) => Object.fromEntries(h.map((x) => [x.key, x.value]));

describe("securityHeaders", () => {
  it("sets the required clickjacking, sniffing and referrer protections", () => {
    const h = byKey(securityHeaders(false));
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["Permissions-Policy"]).toMatch(/camera=\(\)/);
    expect(h["Content-Security-Policy"]).toBeTruthy();
  });
  it("adds HSTS in production only", () => {
    expect(byKey(securityHeaders(false))["Strict-Transport-Security"]).toMatch(/max-age=\d+/);
    expect(byKey(securityHeaders(true))["Strict-Transport-Security"]).toBeUndefined();
  });
});

describe("contentSecurityPolicy", () => {
  const prod = contentSecurityPolicy(false);
  const dev = contentSecurityPolicy(true);
  const directive = (csp: string, name: string) => csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? "";

  it("locks framing, plugins, base URI and form targets", () => {
    expect(directive(prod, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(prod, "object-src")).toBe("object-src 'none'");
    expect(directive(prod, "base-uri")).toBe("base-uri 'self'");
    expect(directive(prod, "form-action")).toBe("form-action 'self'");
    expect(directive(prod, "default-src")).toBe("default-src 'self'");
  });
  it("allows no third-party origins, so health data cannot be sent from the browser elsewhere", () => {
    expect(directive(prod, "connect-src")).toBe("connect-src 'self'");
    expect(prod).not.toMatch(/https?:\/\//);
    expect(prod).toContain("upgrade-insecure-requests");
  });
  it("allows eval and websockets only in development", () => {
    expect(directive(prod, "script-src")).not.toContain("unsafe-eval");
    expect(directive(dev, "script-src")).toContain("'unsafe-eval'");
    expect(directive(dev, "connect-src")).toContain("ws:");
    expect(directive(prod, "connect-src")).not.toContain("ws:");
    expect(dev).not.toContain("upgrade-insecure-requests");
  });
});

describe("next.config", () => {
  it("applies the headers to every path and hides the framework header", async () => {
    const rules = await nextConfig.headers!();
    expect(rules).toHaveLength(1);
    expect(rules[0].source).toBe("/:path*");
    expect(rules[0].headers.map((h) => h.key)).toEqual(expect.arrayContaining(["Content-Security-Policy", "X-Frame-Options", "X-Content-Type-Options", "Referrer-Policy"]));
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});
