import { describe, expect, it } from "vitest";
import { NOTICE_BODY, NOTICE_VERSION } from "./notice";

describe("Non-Diagnostic Health Notice", () => {
  const text = NOTICE_BODY.join(" ");
  it("tells the person AI is on by default and where to turn it off", () => {
    expect(text).toMatch(/on by default/i);
    expect(text).toMatch(/Settings/);
  });
  it("says uploaded reports go to the AI service as the document itself, with any identifiers printed on it", () => {
    expect(text).toMatch(/upload/i);
    expect(text).toMatch(/as the document itself/i);
    expect(text).toMatch(/name|date of birth|record number/i);
  });
  it("versions the wording so a changed notice is accepted again", () => {
    expect(NOTICE_VERSION).not.toBe("non-diagnostic-2026-12");
  });
});
