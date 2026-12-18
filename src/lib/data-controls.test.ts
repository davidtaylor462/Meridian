import { describe, expect, it } from "vitest";
import { DATA_STREAMS, DELETE_PHRASE, csvCell, toCsv } from "./data-controls";
import { deleteRequestSchema, exportQuerySchema } from "./schemas";

describe("toCsv", () => {
  it("writes a header row and quotes commas, quotes and newlines", () => {
    const csv = toCsv([{ a: "x,y", b: 'say "hi"', c: "line\nbreak", d: 3, e: null, f: ["p", "q"] }]);
    expect(csv.split("\r\n")[0]).toBe("a,b,c,d,e,f");
    expect(csv).toContain('"x,y"');
    expect(csv).toContain('"say ""hi"""');
    expect(csv).toContain('"line\nbreak"');
    expect(csv).toContain(",3,,p; q");
  });
  it("neutralises spreadsheet formulas", () => {
    for (const bad of ["=SUM(A1)", "+1+1", "-2+3", "@cmd", "\tTAB", "\rCR"]) expect(csvCell(bad)).toMatch(/^"?'/);
    expect(csvCell("-4")).toBe("-4"); // a plain negative number is fine
    expect(csvCell(-4)).toBe("-4");
  });
  it("returns only the header-less empty string for no rows", () => {
    expect(toCsv([])).toBe("");
  });
});

describe("request schemas", () => {
  it("full delete and account delete need the exact typed phrase", () => {
    expect(DELETE_PHRASE).toBe("DELETE MY DATA");
    for (const scope of ["all", "account"]) {
      expect(deleteRequestSchema.safeParse({ scope }).success).toBe(false);
      expect(deleteRequestSchema.safeParse({ scope, confirm: "delete my data" }).success).toBe(false);
      expect(deleteRequestSchema.safeParse({ scope, confirm: DELETE_PHRASE }).success).toBe(true);
    }
  });
  it("stream delete accepts only known streams", () => {
    for (const stream of DATA_STREAMS) expect(deleteRequestSchema.safeParse({ scope: "stream", stream }).success).toBe(true);
    expect(deleteRequestSchema.safeParse({ scope: "stream", stream: "users" }).success).toBe(false);
    expect(deleteRequestSchema.safeParse({ scope: "everything" }).success).toBe(false);
  });
  it("export csv needs a stream; json takes none", () => {
    expect(exportQuerySchema.safeParse({}).data).toEqual({ format: "json" });
    expect(exportQuerySchema.safeParse({ format: "csv" }).success).toBe(false);
    expect(exportQuerySchema.safeParse({ format: "csv", stream: "labs" }).success).toBe(true);
    expect(exportQuerySchema.safeParse({ format: "xml" }).success).toBe(false);
  });
});
