"use client";

import type { ReactNode } from "react";
import { DAY_MS, padDomain } from "@/lib/series";
import { AXIS_W, COLORS } from "./theme";

interface Props {
  minTs: number;
  maxTs: number;
  height: number;
  hoverTs: number | null;
  onHover: (ts: number | null) => void;
  onSelect: (ts: number) => void;
  ariaLabel: string;
  children: ReactNode;
}

/** Percent position of a timestamp inside the plot area, on the same padded domain as the charts. */
export function lanePct(ts: number, minTs: number, maxTs: number): number {
  const [d0, d1] = padDomain(minTs, maxTs);
  return ((ts - d0) / (d1 - d0)) * 100;
}

/** A DOM lane whose plot area lines up with the Recharts tracks (same axis gutters and domain). */
export function TimeLane({ minTs, maxTs, height, hoverTs, onHover, onSelect, ariaLabel, children }: Props) {
  const snap = (clientX: number, el: HTMLElement): number => {
    const rect = el.getBoundingClientRect();
    const [d0, d1] = padDomain(minTs, maxTs);
    const raw = d0 + ((clientX - rect.left) / rect.width) * (d1 - d0);
    const day = Math.round((raw - minTs) / DAY_MS);
    return Math.min(maxTs, Math.max(minTs, minTs + day * DAY_MS));
  };

  return (
    <div style={{ paddingLeft: AXIS_W, paddingRight: AXIS_W }}>
      <div
        role="group"
        aria-label={ariaLabel}
        className="relative cursor-crosshair rounded-sm bg-[#f3efe6]/60"
        style={{ height }}
        onMouseMove={(e) => onHover(snap(e.clientX, e.currentTarget))}
        onMouseLeave={() => onHover(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) onSelect(snap(e.clientX, e.currentTarget));
        }}
      >
        {children}
        {hoverTs !== null && (
          <div
            className="pointer-events-none absolute inset-y-0 w-px"
            style={{ left: `${lanePct(hoverTs, minTs, maxTs)}%`, background: COLORS.ink, opacity: 0.45 }}
          />
        )}
      </div>
    </div>
  );
}
