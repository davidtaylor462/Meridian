"use client";

import { Button } from "@/components/ui/button";
import { STAGES } from "@/lib/profile";
import type { InterventionBar, ProfileDTO } from "@/lib/timeline";
import { COLORS, INTERVENTION_COLOR } from "./theme";

export function activeAsOf(interventions: InterventionBar[], asOf: string): InterventionBar[] {
  return interventions.filter((i) => i.start <= asOf && (i.end === null || i.end >= asOf));
}

interface Props {
  profile: ProfileDTO | null;
  interventions: InterventionBar[];
  asOf: string; // latest date with data
  onOpenHistory: () => void;
  onSelectIntervention: (iv: InterventionBar) => void;
}

const chip = "rounded-full border px-2.5 py-0.5 text-xs";

export function BaselineBar({ profile, interventions, asOf, onOpenHistory, onSelectIntervention }: Props) {
  const active = activeAsOf(interventions, asOf);
  const stage = STAGES.find((s) => s.value === profile?.reproductiveStage)?.label;
  const age = profile ? Number(asOf.slice(0, 4)) - profile.birthYear : null;
  const risks = profile?.familyRisks ?? [];

  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-[#e7e2d9] bg-[#fffdf9] px-4 py-3" aria-label="Medical baseline summary">
      {!profile ? (
        <p className="text-sm text-[#7a746b]">No medical profile on file.</p>
      ) : (
        <>
          <div>
            <p className="text-[10px] uppercase tracking-[0.14em] text-[#7a746b]">Stage</p>
            <p className="text-sm font-medium">
              {stage ?? profile.reproductiveStage}
              {age !== null && <span className="font-normal text-[#7a746b]"> · about {age}</span>}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.14em] text-[#7a746b]">Active now</p>
            <div className="flex flex-wrap gap-1.5">
              {active.length === 0 && <span className="text-sm text-[#7a746b]">None recorded</span>}
              {active.map((iv) => (
                <button
                  key={iv.id}
                  type="button"
                  onClick={() => onSelectIntervention(iv)}
                  className={`${chip} cursor-pointer`}
                  style={{ borderColor: INTERVENTION_COLOR[iv.category] ?? COLORS.slate, background: `${INTERVENTION_COLOR[iv.category] ?? COLORS.slate}14` }}
                  aria-label={`${iv.name}${iv.dose ? ` ${iv.dose}` : ""}: open before and after summary`}
                >
                  {iv.name}
                  {iv.dose ? ` · ${iv.dose}` : ""}
                </button>
              ))}
            </div>
          </div>
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.14em] text-[#7a746b]">Baseline risks on file</p>
            <div className="flex flex-wrap gap-1.5">
              {risks.length === 0 && <span className="text-sm text-[#7a746b]">None recorded</span>}
              {risks.slice(0, 3).map((r) => (
                <span key={r} className={`${chip} border-[#e7e2d9] text-[#52606d]`}>{r}</span>
              ))}
              {risks.length > 3 && <span className={`${chip} border-transparent text-[#7a746b]`}>+{risks.length - 3} more</span>}
            </div>
          </div>
        </>
      )}
      <Button variant="outline" size="sm" className="ml-auto" onClick={onOpenHistory} disabled={!profile}>
        View / Edit History
      </Button>
    </div>
  );
}
