import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  auth: { requireUser: vi.fn() },
  data: { exportUserData: vi.fn(), deleteStream: vi.fn(), deleteAllHealthData: vi.fn(), deleteAccount: vi.fn() },
  db: { user: { update: vi.fn() }, consentRecord: { findFirst: vi.fn(), create: vi.fn() } },
}));
vi.mock("@/lib/auth", () => m.auth);
vi.mock("@/server/user-data", () => m.data);
vi.mock("@/lib/db", () => ({ prisma: m.db }));

import { GET as exportGet } from "./export/route";
import { POST as deletePost } from "./delete/route";
import { POST as settingsPost } from "./settings/route";
import { POST as consentPost } from "./consent/route";
import { NOTICE_VERSION } from "@/lib/notice";

const USER = { id: "u1", aiEnabled: true };
const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost:3000${url}`, { method: "POST", headers: { host: "localhost:3000", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
const signedOut = () => m.auth.requireUser.mockResolvedValue({ ok: false, response: Response.json({ ok: false, code: "unauthenticated", errors: {} }, { status: 401 }) });

beforeEach(() => {
  m.auth.requireUser.mockReset().mockResolvedValue({ ok: true, user: USER });
  for (const f of Object.values(m.data)) f.mockReset().mockResolvedValue(undefined);
  m.data.exportUserData.mockResolvedValue({ app: "meridian", schemaVersion: 1, exportedAt: "2026-12-18T00:00:00.000Z", profile: null, interventions: [], labs: [{ date: "2026-11-01", biomarker: "=HYPERLINK(1)", value: 4 }], wearables: [], symptoms: [], insights: [], consents: [] });
  m.data.deleteStream.mockResolvedValue({ labs: 3 });
  m.db.user.update.mockReset().mockResolvedValue({});
  m.db.consentRecord.findFirst.mockReset().mockResolvedValue(null);
  m.db.consentRecord.create.mockReset().mockResolvedValue({ acceptedAt: new Date("2026-12-18T10:00:00Z") });
});

describe("GET /api/privacy/export", () => {
  it("downloads the session user's data as versioned JSON, never cached", async () => {
    const r = await exportGet(new Request("http://x/api/privacy/export"));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-disposition")).toMatch(/^attachment; filename="meridian-export-\d{4}-\d{2}-\d{2}\.json"$/);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect((await r.json()).schemaVersion).toBe(1);
    expect(m.data.exportUserData).toHaveBeenCalledWith("u1");
  });
  it("downloads one stream as CSV with formula guarding", async () => {
    const r = await exportGet(new Request("http://x/api/privacy/export?format=csv&stream=labs"));
    expect(r.headers.get("content-type")).toMatch(/text\/csv/);
    expect(r.headers.get("content-disposition")).toContain("meridian-labs-");
    const text = await r.text();
    expect(text.split("\r\n")[0]).toBe("date,biomarker,value");
    expect(text).toContain("'=HYPERLINK(1)");
  });
  it("validates the query, and needs a signed-in user", async () => {
    expect((await exportGet(new Request("http://x/api/privacy/export?format=csv"))).status).toBe(400);
    expect((await exportGet(new Request("http://x/api/privacy/export?format=xml"))).status).toBe(400);
    signedOut();
    expect((await exportGet(new Request("http://x/api/privacy/export"))).status).toBe(401);
    expect(m.data.exportUserData).not.toHaveBeenCalled();
  });
});

describe("POST /api/privacy/delete", () => {
  it("deletes one stream for the session user", async () => {
    const r = await deletePost(post("/api/privacy/delete", { scope: "stream", stream: "labs", userId: "u2" }));
    expect(r.status).toBe(200);
    expect(m.data.deleteStream).toHaveBeenCalledWith("u1", "labs");
    expect((await r.json()).data).toMatchObject({ scope: "stream", stream: "labs" });
  });
  it("refuses a full delete without the exact typed phrase, and does nothing", async () => {
    for (const body of [{ scope: "all" }, { scope: "all", confirm: "yes" }, { scope: "account", confirm: "delete my data" }]) {
      expect((await deletePost(post("/api/privacy/delete", body))).status).toBe(400);
    }
    expect(m.data.deleteAllHealthData).not.toHaveBeenCalled();
    expect(m.data.deleteAccount).not.toHaveBeenCalled();
  });
  it("deletes all health data with the phrase", async () => {
    const r = await deletePost(post("/api/privacy/delete", { scope: "all", confirm: "DELETE MY DATA" }));
    expect(r.status).toBe(200);
    expect(m.data.deleteAllHealthData).toHaveBeenCalledWith("u1");
  });
  it("deletes the account with the phrase and clears the session cookie", async () => {
    const r = await deletePost(post("/api/privacy/delete", { scope: "account", confirm: "DELETE MY DATA" }));
    expect(m.data.deleteAccount).toHaveBeenCalledWith("u1");
    expect(r.headers.get("set-cookie")).toMatch(/meridian_session=;.*Max-Age=0/i);
  });
  it("rejects cross-origin requests, bad JSON, and signed-out users", async () => {
    expect((await deletePost(post("/api/privacy/delete", { scope: "stream", stream: "labs" }, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await deletePost(post("/api/privacy/delete", "{"))).status).toBe(400);
    signedOut();
    expect((await deletePost(post("/api/privacy/delete", { scope: "stream", stream: "labs" }))).status).toBe(401);
    expect(m.data.deleteStream).not.toHaveBeenCalled();
  });
  it("hides database errors", async () => {
    m.data.deleteStream.mockRejectedValueOnce(new Error("SQLITE_BUSY"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await deletePost(post("/api/privacy/delete", { scope: "stream", stream: "labs" }));
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain("SQLITE");
  });
});

describe("POST /api/privacy/settings", () => {
  it("turns AI processing on or off for the session user only", async () => {
    const r = await settingsPost(post("/api/privacy/settings", { aiEnabled: false, userId: "u2" }));
    expect(r.status).toBe(200);
    expect(m.db.user.update).toHaveBeenCalledWith({ where: { id: "u1" }, data: { aiEnabled: false } });
    expect((await r.json()).data).toEqual({ aiEnabled: false });
  });
  it("validates, checks origin, and needs a user", async () => {
    expect((await settingsPost(post("/api/privacy/settings", { aiEnabled: "no" }))).status).toBe(400);
    expect((await settingsPost(post("/api/privacy/settings", { aiEnabled: true }, { origin: "https://evil.example" }))).status).toBe(403);
    signedOut();
    expect((await settingsPost(post("/api/privacy/settings", { aiEnabled: true }))).status).toBe(401);
    expect(m.db.user.update).not.toHaveBeenCalled();
  });
});

describe("POST /api/privacy/consent", () => {
  it("records timestamped acceptance of the current notice version", async () => {
    const r = await consentPost(post("/api/privacy/consent", { notice: NOTICE_VERSION }));
    expect(r.status).toBe(200);
    expect(m.db.consentRecord.create).toHaveBeenCalledWith({ data: { userId: "u1", notice: NOTICE_VERSION }, select: { acceptedAt: true } });
    expect((await r.json()).data.acceptedAt).toBe("2026-12-18T10:00:00.000Z");
  });
  it("does not duplicate an existing acceptance", async () => {
    m.db.consentRecord.findFirst.mockResolvedValue({ acceptedAt: new Date("2026-12-01T00:00:00Z") });
    await consentPost(post("/api/privacy/consent", { notice: NOTICE_VERSION }));
    expect(m.db.consentRecord.create).not.toHaveBeenCalled();
  });
  it("rejects an unknown notice version, cross-origin and signed-out requests", async () => {
    expect((await consentPost(post("/api/privacy/consent", { notice: "old" }))).status).toBe(400);
    expect((await consentPost(post("/api/privacy/consent", { notice: NOTICE_VERSION }, { origin: "https://evil.example" }))).status).toBe(403);
    signedOut();
    expect((await consentPost(post("/api/privacy/consent", { notice: NOTICE_VERSION }))).status).toBe(401);
  });
});
