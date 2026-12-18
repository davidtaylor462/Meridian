import { describe, expect, it } from "vitest";
import { ageBand, deidentifyForAi, describeError, redactText } from "./privacy";

describe("redactText", () => {
  it("removes emails, phone numbers and SSNs", () => {
    const out = redactText("Contact jane.doe+lab@example.co.uk or (555) 123-4567, 555-123-4567, +1 555.123.4567; SSN 123-45-6789.");
    for (const s of ["jane.doe", "example.co.uk", "123-4567", "123.4567", "123-45-6789"]) expect(out).not.toContain(s);
  });
  it("removes labelled record, account, patient and member IDs", () => {
    const out = redactText("MRN: 00482913\nAccount No. AC-99812\nPatient ID #P7731\nMedical Record Number 88211A\nMember ID: X1234567");
    for (const s of ["00482913", "AC-99812", "P7731", "88211A", "X1234567"]) expect(out).not.toContain(s);
  });
  it("removes labelled names and dates of birth in several formats", () => {
    const out = redactText("Patient Name: Jane Q. Doe\nName: Jane Doe\nDOB: 03/14/1974\nDate of Birth: March 14, 1974\nBorn on 14 March 1974\nBirthdate 1974-03-14");
    for (const s of ["Jane", "Doe", "1974", "March"]) expect(out).not.toContain(s);
  });
  it("removes street addresses and postal codes", () => {
    const out = redactText("Lives at 221 Baker Street, Apt 4B, Springfield, IL 62704-1234. Also 9 MAIN ST and zip: 90210.");
    for (const s of ["221 Baker", "Apt 4B", "62704", "9 MAIN", "90210"]) expect(out).not.toContain(s);
  });
  it("leaves ordinary clinical text, doses, dates, values and ranges alone", () => {
    const text = "Estradiol patch 0.05 mg started 2026-11-19; Ferritin 28 ng/mL (30-200); hot flashes on 12 of the last 30 days; name of the test: ferritin; account for sleep changes; 3 days in the way.";
    expect(redactText(text)).toBe(text);
  });
});

describe("redactText: more identifier formats", () => {
  const gone = (text: string, ...secrets: string[]) => { const out = redactText(text); for (const x of secrets) expect(out, text).not.toContain(x); };
  it("dates of birth with punctuation variants or only a year", () => {
    gone("D.O.B. 01/02/1975", "1975");
    gone("D.O.B.: 01/02/1975", "1975");
    gone("DOB: 1975", "1975");
    gone("Date of birth - 14 March 1974", "1974");
  });
  it("labelled names without a colon", () => {
    gone("Patient Name Jane Doe", "Jane", "Doe");
    gone("Patient name - Jane Doe", "Jane", "Doe");
  });
  it("phones without separators or in international form", () => {
    gone("call 5551234567", "5551234567");
    gone("call +44 20 7946 0958", "7946");
  });
  it("short and extra-labelled identifiers", () => {
    gone("MRN: 123", "123");
    gone("Specimen ID: S99812", "S99812");
    gone("Lab ID 99887766", "99887766");
    gone("Requisition #: 123456", "123456");
    gone("SSN 123456789", "123456789");
  });
  it("alphanumeric house numbers and PO boxes", () => {
    gone("221B Baker Street", "221B");
    gone("PO Box 123", "123");
    gone("P.O. Box 4567", "4567");
  });
  it("still leaves lab and clinical text alone", () => {
    for (const t of ["Estradiol, Serum 85 pg/mL", "Vitamin D, 25-Hydroxy 20 ng/mL", "LH 12345 is not a postcode here", "born in a hospital", "lab results for order of care"]) expect(redactText(t)).toBe(t);
  });
});

describe("deidentifyForAi", () => {
  it("redacts every string deeply and keeps numbers, booleans, nulls and keys", () => {
    const input = { a: "mail me at a@b.com", n: 38.5, ok: true, none: null, list: ["MRN: 12345678", { deep: "call 555-123-4567" }] };
    const out = deidentifyForAi(input);
    expect(JSON.stringify(out)).not.toMatch(/a@b\.com|12345678|123-4567/);
    expect(out.n).toBe(38.5);
    expect(out.ok).toBe(true);
    expect(out.none).toBeNull();
    expect(Object.keys(out)).toEqual(Object.keys(input));
  });
  it("never rewrites fact ids or citation ids, so grounding cannot be broken by redaction", () => {
    const input = { facts: [{ id: "lab.LH 12345.latest", label: "MRN: 99887766" }], citationIds: ["lab.LH 12345.latest"] };
    const out = deidentifyForAi(input);
    expect(out.facts[0].id).toBe("lab.LH 12345.latest");
    expect(out.citationIds).toEqual(["lab.LH 12345.latest"]);
    expect(out.facts[0].label).not.toContain("99887766");
  });
  it("does not mutate its input", () => {
    const input = { a: "a@b.com" };
    deidentifyForAi(input);
    expect(input.a).toBe("a@b.com");
  });
});

describe("ageBand", () => {
  it("gives a five-year band, never the birth year", () => {
    const now = new Date("2026-12-18T00:00:00Z");
    expect(ageBand(1974, now)).toBe("50-54");
    expect(ageBand(1981, now)).toBe("45-49");
    expect(ageBand(1930, now)).toBe("90+");
    expect(ageBand(2015, now)).toBe("under 20");
  });
});

describe("describeError", () => {
  it("reports only the kind, status and code — never the message", () => {
    class Boom extends Error { status = 429; code = "P2002"; }
    const text = describeError(new Boom("Unique constraint failed on ferritin=28 for jane@example.com"));
    expect(text).toContain("Boom");
    expect(text).toContain("429");
    expect(text).toContain("P2002");
    expect(text).not.toMatch(/ferritin|jane|constraint/i);
    expect(describeError("a string with a@b.com")).toBe("non-error value");
  });
});
