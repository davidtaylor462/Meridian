export const DATA_STREAMS = ["profile", "interventions", "labs", "wearables", "symptoms", "insights"] as const;
export type DataStream = (typeof DATA_STREAMS)[number];

export const STREAM_LABELS: Record<DataStream, string> = {
  profile: "Medical profile",
  interventions: "Interventions and HRT",
  labs: "Lab results",
  wearables: "Wearable data",
  symptoms: "Symptom check-ins",
  insights: "Saved insights",
};

/** Typed by the person before everything (or their account) is deleted. */
export const DELETE_PHRASE = "DELETE MY DATA";
export const EXPORT_SCHEMA_VERSION = 1;

/** A cell that a spreadsheet could run as a formula gets a leading apostrophe; plain numbers are left alone. */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : Array.isArray(value) ? value.join("; ") : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return [columns.join(","), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(","))].join("\r\n");
}
