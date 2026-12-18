"use client";

import type { DayDetail } from "@/lib/analysis";
import { formatDay, tsOf } from "@/lib/series";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatMetric } from "./format";
import { ALL_METRICS, METRIC_DEFS, SYMPTOM_LABELS } from "./theme";

const FLAG_TEXT = { low: "below reference range", normal: "within reference range", high: "above reference range" } as const;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5 border-t border-[#e7e2d9] pt-3">
      <h3 className="text-xs font-medium uppercase tracking-wide text-[#7a746b]">{title}</h3>
      {children}
    </section>
  );
}

export function DayInspector({ open, onOpenChange, detail, onLogCheckIn }: { open: boolean; onOpenChange: (o: boolean) => void; detail: DayDetail | null; onLogCheckIn: (date: string) => void }) {
  const day = detail?.day ?? null;
  const hasWearables = day !== null && day.hrv !== null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        {detail && (
          <>
            <SheetHeader>
              <SheetTitle className="font-serif text-xl font-normal">{formatDay(tsOf(detail.date), true)}</SheetTitle>
              <SheetDescription>Everything recorded for this day. Observations only.</SheetDescription>
            </SheetHeader>
            <div className="space-y-4 px-4 pb-6 text-sm">
              <Section title="Wearable metrics">
                {hasWearables ? (
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
                    {ALL_METRICS.map((m) => (
                      <div key={m} className="contents">
                        <dt className="text-[#7a746b]">{METRIC_DEFS[m].label}</dt>
                        <dd>{formatMetric(day, m)}</dd>
                      </div>
                    ))}
                    <dt className="text-[#7a746b]">Total sleep</dt>
                    <dd>{day.sleepMinutes === null ? "–" : `${Math.floor(day.sleepMinutes / 60)} h ${day.sleepMinutes % 60} min`}</dd>
                  </dl>
                ) : (
                  <p className="text-[#7a746b]">No wearable data recorded for this day.</p>
                )}
              </Section>

              <Section title="Symptoms">
                {day && day.symptoms.length > 0 ? (
                  <ul className="space-y-2">
                    {day.symptoms.map((s) => (
                      <li key={s.type}>
                        <p>
                          {SYMPTOM_LABELS[s.type]} <strong>{s.severity}/5</strong>
                          {s.cycleBleeding ? <span className="text-[#7a746b]"> · bleeding day</span> : null}
                        </p>
                        {s.triggers.length > 0 && <p className="text-xs text-[#7a746b]">Noted that day: {s.triggers.map((t) => t.replace("_", " ")).join(", ")}</p>}
                        {s.notes && <p className="text-xs italic text-[#52606d]">“{s.notes}”</p>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[#7a746b]">No symptoms logged.</p>
                )}
                <Button variant="outline" size="sm" onClick={() => onLogCheckIn(detail.date)}>
                  {day && day.symptoms.length > 0 ? "Edit check-in for this day" : "Log check-in for this day"}
                </Button>
              </Section>

              <Section title="Interventions on this day">
                {detail.activeInterventions.length > 0 ? (
                  <ul className="space-y-1">
                    {detail.activeInterventions.map((i) => (
                      <li key={i.id}>
                        {i.name}{i.dose ? ` ${i.dose}` : ""}
                        <span className="text-xs text-[#7a746b]"> · since {formatDay(tsOf(i.start), true)}{i.end ? `, until ${formatDay(tsOf(i.end), true)}` : ", ongoing"}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[#7a746b]">No recorded interventions were active.</p>
                )}
              </Section>

              <Section title="Lab results">
                {detail.labs.length > 0 ? (
                  <ul className="space-y-1">
                    {detail.labs.map((l) => (
                      <li key={l.biomarker}>
                        {l.biomarker} <strong>{l.value} {l.unit}</strong>
                        <span className="text-xs text-[#7a746b]">
                          {" "}· {l.refLow === null && l.refHigh === null ? "no reference range recorded" : `reference ${l.refLow ?? "–"}–${l.refHigh ?? "–"}, ${FLAG_TEXT[l.flag]}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[#7a746b]">No lab results on this day.</p>
                )}
              </Section>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
