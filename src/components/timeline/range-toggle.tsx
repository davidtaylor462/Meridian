"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { RangeDays } from "@/lib/timeline";

const OPTIONS: RangeDays[] = [30, 90, 120];

export function RangeToggle({ value, onChange }: { value: RangeDays; onChange: (r: RangeDays) => void }) {
  return (
    <ToggleGroup
      value={[String(value)]}
      onValueChange={(v) => v[0] && onChange(Number(v[0]) as RangeDays)}
      variant="outline"
      aria-label="Date range"
    >
      {OPTIONS.map((r) => (
        <ToggleGroupItem key={r} value={String(r)} aria-label={`Last ${r} days`} className="data-[pressed]:bg-[#1f1d1a] data-[pressed]:text-[#faf8f4]">
          {r}d
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
