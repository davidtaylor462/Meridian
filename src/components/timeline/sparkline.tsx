import { COLORS } from "./theme";

export function Sparkline({ values, width = 84, height = 24 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = 3;
  const pts = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (width - pad * 2);
    const y = max === min ? height / 2 : height - pad - ((v - min) / (max - min)) * (height - pad * 2);
    return [x, y] as const;
  });
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} role="img" aria-label={`Trend across ${values.length} draws: ${values.join(", ")}`}>
      <polyline points={pts.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke={COLORS.slate} strokeWidth={1.5} />
      <circle cx={last[0]} cy={last[1]} r={2.5} fill={COLORS.ink} />
    </svg>
  );
}
