import type { Row } from "@/lib/series";

interface Handlers {
  onHover: (ts: number | null) => void;
  onSelect: (ts: number) => void;
}

/** Resolve the hovered/clicked date of a Recharts event to the nearest row timestamp. */
function resolve(rows: Row[], state: unknown): number | null {
  if (rows.length === 0 || typeof state !== "object" || state === null) return null;
  const s = state as { isTooltipActive?: boolean; activeLabel?: unknown; activeTooltipIndex?: unknown; activeIndex?: unknown };
  if (s.isTooltipActive === false) return null;
  if (typeof s.activeLabel === "number") {
    const label = s.activeLabel;
    return rows.reduce((best, r) => (Math.abs(r.ts - label) < Math.abs(best - label) ? r.ts : best), rows[0].ts);
  }
  const idx = Number(s.activeTooltipIndex ?? s.activeIndex);
  return Number.isInteger(idx) && rows[idx] ? rows[idx].ts : null;
}

/** `fallbackTs` is the currently hovered date, used when a click arrives before Recharts has registered the pointer. */
export function trackHandlers(rows: Row[], h: Handlers, fallbackTs: number | null = null) {
  return {
    onMouseMove: (state: unknown) => h.onHover(resolve(rows, state)),
    onMouseLeave: () => h.onHover(null),
    onClick: (state: unknown) => {
      const ts = resolve(rows, state) ?? fallbackTs;
      if (ts !== null) h.onSelect(ts);
    },
  };
}
