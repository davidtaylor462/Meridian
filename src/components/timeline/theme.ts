export const COLORS = {
  ink: "#1f1d1a",
  muted: "#7a746b",
  grid: "#e7e2d9",
  sage: "#5f7f6b",
  clay: "#b5654a",
  slate: "#52606d",
  gold: "#b8923a",
  plum: "#7b5a7a",
};

export const INTERVENTION_COLOR: Record<string, string> = {
  hrt: COLORS.sage,
  medication: COLORS.slate,
  supplement: COLORS.gold,
  lifestyle: COLORS.plum,
};

/** Shared layout so every panel's plot area lines up on the X-axis. */
export const AXIS_W = 56;
export const MARGIN = { top: 8, right: 0, left: 0, bottom: 0 };
export const SYNC_ID = "meridian-timeline";
