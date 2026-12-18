import type { ClinicianBrief } from "@/lib/brief";

const f = (v: number | null, d = 1) => (v === null ? "–" : v.toFixed(d));
const signed = (v: number | null, d = 1) => (v === null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}`);
const pct = (v: number | null) => (v === null ? "" : ` (${signed(v, 0)}%)`);
const DIRECTION = { up: "higher than prior period", down: "lower than prior period", steady: "about the same", insufficient: "no comparison (too little earlier data)" } as const;
const FLAG = { low: "below range", normal: "in range", high: "above range" } as const;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="break-inside-avoid border-t border-[#d9d3c7] pt-3">
      <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#52606d]">{title}</h2>
      {children}
    </section>
  );
}

export function BriefDocument({ brief: b }: { brief: ClinicianBrief }) {
  const win = b.windowDays;
  const dates = (s: string, e: string | null) => `${s} to ${e ?? "ongoing"}`;
  return (
    <article className="brief-doc space-y-4 rounded-lg border border-[#e7e2d9] bg-white p-6 text-[13px] leading-snug text-[#1f1d1a] print:rounded-none print:border-0 print:p-0">
      <header className="flex items-end justify-between gap-4 pb-1">
        <div>
          <h1 className="font-serif text-2xl">Clinician visit brief</h1>
          <p className="text-xs text-[#52606d]">
            Last {win} days{b.hasData ? ` (${b.period.from} to ${b.period.to})` : ""} · Focus: {b.focusLabel}
          </p>
        </div>
        <p className="text-right text-xs text-[#7a746b]">Prepared {new Date(b.generatedAt).toLocaleDateString()}</p>
      </header>

      {!b.hasData && <p className="rounded-md bg-[#f6f2ea] px-3 py-2 text-[#52606d]">No tracked data was found. Add wearable days, check-ins or labs to fill in this brief.</p>}

      <Section title="Patient context">
        {b.context.stageLabel ? (
          <dl className="grid grid-cols-[9rem_1fr] gap-y-0.5">
            <dt className="text-[#7a746b]">Reproductive stage</dt>
            <dd>{b.context.stageLabel}{b.context.approxAge !== null ? ` · about ${b.context.approxAge}` : ""}</dd>
            <dt className="text-[#7a746b]">Surgical history</dt>
            <dd>{b.context.surgicalHistory.length ? b.context.surgicalHistory.join("; ") : "None recorded"}</dd>
            <dt className="text-[#7a746b]">Family risks</dt>
            <dd>{b.context.familyRisks.length ? b.context.familyRisks.join("; ") : "None recorded"}</dd>
            {b.context.notes && (<><dt className="text-[#7a746b]">Notes</dt><dd className="whitespace-pre-wrap">{b.context.notes}</dd></>)}
          </dl>
        ) : <p className="text-[#7a746b]">No medical profile on file.</p>}
      </Section>

      <Section title="Intervention & HRT timeline">
        {b.interventions.length === 0 ? <p className="text-[#7a746b]">None recorded.</p> : (
          <ul className="space-y-0.5">
            {b.interventions.map((i, n) => (
              <li key={n}>
                <strong className="font-medium">{i.name}{i.dose ? ` ${i.dose}` : ""}</strong>{" "}
                <span className="text-[#7a746b]">({i.category === "hrt" ? "hormone therapy" : i.category}) · {i.status === "current" ? "current" : "past"} · {dates(i.start, i.end)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Top symptoms">
        {b.symptoms.length === 0 ? <p className="text-[#7a746b]">No symptoms logged in this period.</p> : (
          <table className="w-full text-left">
            <thead className="text-[11px] text-[#7a746b]"><tr><th className="py-0.5 font-medium">Symptom</th><th className="font-medium">Days logged</th><th className="font-medium">Avg / peak (of 5)</th><th className="font-medium">Compared with prior {win} days</th></tr></thead>
            <tbody>
              {b.symptoms.map((s) => (
                <tr key={s.type} className="border-t border-[#efe9dd]">
                  <td className="py-0.5">{s.label}</td>
                  <td>{s.daysLogged} of {win}</td>
                  <td>{f(s.avgSeverity)} / {s.peak} <span className="text-[#7a746b]">(peak {s.peakDate})</span></td>
                  <td>{DIRECTION[s.direction]}{s.direction === "insufficient" ? "" : s.priorDaysLogged > 0 ? ` (${s.priorDaysLogged} days, avg ${f(s.priorAvgSeverity)})` : " (not logged before)"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title="Wearable biometric summary">
        {b.wearables.every((w) => w.recent === null) ? <p className="text-[#7a746b]">No wearable data in this period.</p> : (
          <table className="w-full text-left">
            <thead className="text-[11px] text-[#7a746b]"><tr><th className="py-0.5 font-medium">Metric</th><th className="font-medium">Prior {win} days</th><th className="font-medium">Last {win} days</th><th className="font-medium">Change</th></tr></thead>
            <tbody>
              {b.wearables.map((w) => (
                <tr key={w.key} className="border-t border-[#efe9dd]">
                  <td className="py-0.5">{w.label} <span className="text-[#7a746b]">({w.unit})</span></td>
                  <td>{f(w.prior, w.digits)}</td><td>{f(w.recent, w.digits)}</td><td>{signed(w.delta, w.digits)}{pct(w.pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title="Key lab trends">
        {b.labs.length === 0 ? <p className="text-[#7a746b]">No lab results on file.</p> : (
          <table className="w-full text-left">
            <thead className="text-[11px] text-[#7a746b]"><tr><th className="py-0.5 font-medium">Biomarker</th><th className="font-medium">Latest</th><th className="font-medium">Printed range</th><th className="font-medium">Position</th><th className="font-medium">Previous draw</th></tr></thead>
            <tbody>
              {b.labs.slice(0, 9).map((l) => (
                <tr key={l.biomarker} className="border-t border-[#efe9dd]">
                  <td className="py-0.5">{l.biomarker}</td>
                  <td>{l.latest} {l.unit} <span className="text-[#7a746b]">({l.date})</span></td>
                  <td>{l.reference}</td>
                  <td>{l.reference === "none printed" && l.flag === "normal" ? "–" : FLAG[l.flag]}</td>
                  <td>{l.previous === null ? "single draw" : `${l.previous} (${l.previousDate}), ${signed(l.delta, 1)}${pct(l.pct)}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {b.labs.length > 9 && <p className="mt-1 text-[11px] text-[#7a746b]">+{b.labs.length - 9} more results on file, not shown.</p>}
      </Section>

      <Section title="Questions for your clinician">
        <ol className="list-decimal space-y-1 pl-5">
          {b.questions.map((q, n) => <li key={n}>{q}</li>)}
        </ol>
      </Section>

      <p className="border-t border-[#d9d3c7] pt-2 text-[11px] text-[#7a746b]">{b.disclaimer}</p>
    </article>
  );
}
