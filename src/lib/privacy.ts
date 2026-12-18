/**
 * De-identification for anything sent to an external AI service, and safe error descriptions for logs.
 * Provider names (e.g. "Dr. X") and free-form narrative names are NOT detected; see HIPAA_READINESS.md.
 */
const PLACEHOLDER = {
  name: "[name removed]",
  dob: "[date of birth removed]",
  id: "[id removed]",
  email: "[email removed]",
  phone: "[phone removed]",
  address: "[address removed]",
};

const BARE_YEAR = String.raw`\d{4}`;
const DATE_FORMS = String.raw`(?:\d{1,4}[\/.\-]\d{1,2}[\/.\-]\d{1,4}|[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\.?,?\s+\d{4})`;
const ID_LABEL = String.raw`(?:mrn|ssn|(?:specimen|lab|requisition|order|visit|encounter|claim)\s*(?:id|number|no\.?|#)|medical\s+record(?:\s+(?:number|no\.?|#))?|account(?:\s+(?:number|no\.?|#))?|acct\.?(?:\s*(?:no\.?|#))?|patient\s+id|member\s+id|insurance\s+id|policy(?:\s+(?:number|no\.?|#))?|accession(?:\s+(?:number|no\.?|#))?)`;
const US_STATE = String.raw`(?:AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)`;
const STREET = String.raw`(?:street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|ln|court|ct|way|place|pl|terrace|circle|highway|hwy)`;

const RULES: [RegExp, string | ((m: string) => string)][] = [
  [new RegExp(String.raw`(?<![A-Za-z])(?:date\s+of\s+birth|d\.\s?o\.\s?b\.?|dob|birth\s?date|born(?:\s+on)?)(?![A-Za-z])[\s:.\-]*(?:${DATE_FORMS}|${BARE_YEAR}\b)`, "gi"), PLACEHOLDER.dob],
  [/\b(?:[Pp]atient\s+[Nn]ame|PATIENT\s+NAME|[Ff]ull\s+[Nn]ame|FULL\s+NAME)\s*[-\u2013\u2014]?\s+(?:[A-Z][A-Za-z'\u2019-]*\.?\s?){1,4}/g, `patient: ${PLACEHOLDER.name}`],
  [/\b(?:patient\s+name|patient|pt\.?\s+name|full\s+name|name\s+of\s+patient)\s*[:=]\s*[^\n,;]{2,60}/gi, `patient: ${PLACEHOLDER.name}`],
  [/^[ \t]*name\s*[:=]\s*[^\n,;]{2,60}/gim, `name: ${PLACEHOLDER.name}`],
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, PLACEHOLDER.email],
  [/\b\d{3}-\d{2}-\d{4}\b/g, PLACEHOLDER.id],
  [/\+\d{1,3}[\s.-]?\d{1,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}\b/g, PLACEHOLDER.phone],
  [/\b\d{10}\b/g, PLACEHOLDER.phone],
  [/(?:\+?\d{1,3}[\s.-])?(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]\d{4}\b/g, PLACEHOLDER.phone],
  [new RegExp(String.raw`\b${ID_LABEL}\s*[:#]?\s*(?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{2,}\b`, "gi"), PLACEHOLDER.id],
  [
    new RegExp(String.raw`\b\d{1,6}[A-Za-z]?\s+(?:[A-Za-z0-9.'-]+\s+){1,4}${STREET}\b\.?(?:,?\s+(?:apt|unit|suite|ste|#)\.?\s*\w+)?`, "gi"),
    // Only a capitalised street name is an address ("221 Baker Street"), not prose like "3 days in the way".
    (m) => (/^\d+[A-Za-z]?\s+[A-Z]/.test(m) ? PLACEHOLDER.address : m),
  ],
  [/\bP\.?\s?O\.?\s+Box\s+\d+\b/gi, PLACEHOLDER.address],
  [new RegExp(String.raw`\b${US_STATE}\s+\d{5}(?:-\d{4})?\b`, "g"), PLACEHOLDER.address],
  [/\b(?:zip(?:\s+code)?|post(?:al)?\s*code)\s*[:#]\s*(?=[A-Z0-9 -]*\d)[A-Z0-9][A-Z0-9 -]{2,9}/gi, PLACEHOLDER.address],
];

export function redactText(text: string): string {
  let out = text;
  for (const [re, to] of RULES) out = out.replace(re, to as string);
  return out;
}

/** Deep copy with every string redacted. Numbers, booleans, nulls and object keys are untouched. */
export function deidentifyForAi<T>(value: T): T {
  if (typeof value === "string") return redactText(value) as T;
  if (Array.isArray(value)) return value.map((v) => deidentifyForAi(v)) as T;
  if (value && typeof value === "object") {
    // Fact ids and citation ids are identifiers the grounding guard matches exactly; they hold no personal data.
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, k === "id" || k === "citationIds" ? v : deidentifyForAi(v)])) as T;
  }
  return value;
}

/** Five-year age band so the model never sees a birth year or exact age. */
export function ageBand(birthYear: number, now: Date = new Date()): string {
  const age = now.getUTCFullYear() - birthYear;
  if (age < 20) return "under 20";
  if (age >= 90) return "90+";
  const lo = Math.floor(age / 5) * 5;
  return `${lo}-${lo + 4}`;
}

/** What is safe to log about an error: its kind, HTTP status and error code, never its message (which can echo data). */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return "non-error value";
  const e = error as Error & { status?: unknown; code?: unknown };
  const parts = [e.name === "Error" ? error.constructor.name : e.name];
  if (typeof e.status === "number") parts.push(`status ${e.status}`);
  if (typeof e.code === "string") parts.push(`code ${e.code}`);
  return parts.join(" ");
}
