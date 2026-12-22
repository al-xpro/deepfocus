// The outline of a glass panel and its arrow, as one path: a rounded rectangle
// whose edge rises into the arrow and comes back, so the glass, the light on its
// rim and the arrow are a single piece (GlassPanel). Pure and tested.

/** The arrow: its width at the base and its height, in pixels. */
export const ARROW = { width: 20, height: 10 };

/** How softly the panel's edge turns into the arrow, and the arrow's tip is rounded. */
const FLARE = 3;
const TIP = 2.5;

export interface PanelShape {
  /** The panel, without its arrow. */
  width: number;
  height: number;
  radius: number;
  /** The arrow's center, from the panel's left edge; null for a panel without one. */
  arrowX: number | null;
  /** The edge the arrow stands on. */
  edge: "top" | "bottom";
}

const n = (value: number) => Number(value.toFixed(2));

/**
 * The outline, clockwise from the end of the top left corner. Its box has room
 * for the arrow above and below the panel (`ARROW.height` each), whichever edge
 * the arrow stands on, so the panel itself starts at y = ARROW.height.
 */
export function panelPath({ width, height, radius, arrowX, edge }: PanelShape) {
  const top = ARROW.height;
  const bottom = top + height;
  const r = Math.min(radius, width / 2, height / 2);
  const half = ARROW.width / 2;
  // The arrow never reaches into a rounded corner.
  const reach = r + half + FLARE;
  const x = arrowX === null || width < 2 * reach ? null : Math.min(width - reach, Math.max(reach, arrowX));

  /** The arrow on a horizontal edge at `y`, drawn toward `direction` (1: left to right), pointing `out` (−1: up). */
  const arrow = (y: number, direction: 1 | -1, out: 1 | -1) => {
    if (x === null) return "";
    const at = (dx: number, dy: number) => `${n(x + direction * dx)} ${n(y + out * dy)}`;
    const slope = ARROW.height / half;
    const flare = FLARE * 0.7;
    return (
      `L${at(-half - FLARE, 0)}Q${at(-half, 0)} ${at(-half + flare, flare * slope)}` +
      `L${at(-TIP, ARROW.height - TIP * slope)}Q${at(0, ARROW.height)} ${at(TIP, ARROW.height - TIP * slope)}` +
      `L${at(half - flare, flare * slope)}Q${at(half, 0)} ${at(half + FLARE, 0)}`
    );
  };

  return (
    `M${n(r)} ${n(top)}` +
    (edge === "top" ? arrow(top, 1, -1) : "") +
    `L${n(width - r)} ${n(top)}A${n(r)} ${n(r)} 0 0 1 ${n(width)} ${n(top + r)}` +
    `L${n(width)} ${n(bottom - r)}A${n(r)} ${n(r)} 0 0 1 ${n(width - r)} ${n(bottom)}` +
    (edge === "bottom" ? arrow(bottom, -1, 1) : "") +
    `L${n(r)} ${n(bottom)}A${n(r)} ${n(r)} 0 0 1 0 ${n(bottom - r)}` +
    `L0 ${n(top + r)}A${n(r)} ${n(r)} 0 0 1 ${n(r)} ${n(top)}Z`
  );
}
