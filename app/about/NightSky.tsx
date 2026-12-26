import { CONSTELLATION_SETS } from "@/components/scene/constellations";
import { PALMS as STANDING } from "@/components/scene/palms";
import { Label } from "./drawing";

// The night sky all the way round, as the scene draws it: the constellations
// (components/scene/constellations.ts) by bearing and height above the horizon,
// the starting view in the middle, and on the horizon, where they stand, the
// promontory, the beach and its palms, the sea stacks and the volcano (their
// places and heights from landscape.tsx, seen from the viewer's spot, drawn twice
// as wide), in front of the stars. Server-rendered SVG, its words laid over it.

const W = 720; // two units per degree of bearing
const H = 284;
const HORIZON = 238;
const UP = 8; // units per degree above the horizon
/** The landmarks are drawn twice their true width: at two units a degree they were slivers. */
const WIDEN = 2;

/** Degrees round from behind you (0) through left (90), ahead (180) and right (270). */
const around = (azimuth: number) => ((((azimuth - 270 + 180) % 360) + 360) % 360);
/** The drawing's x for a bearing from the starting view (0° ahead, clockwise). */
const fromBearing = (bearing: number) => ((((bearing + 180) % 360) + 360) % 360) * 2;

/** Each constellation's stars in the drawing, drawn closer together as the scene draws them (by 22%). */
const DRAWN = CONSTELLATION_SETS.map((set) => {
  let xs = set.stars.map((star) => around(star.azimuth));
  // One straddles the seam behind you: keep it in one piece, drawn at both edges.
  const wraps = Math.max(...xs) - Math.min(...xs) > 180;
  if (wraps) xs = xs.map((x) => (x < 180 ? x + 360 : x));
  const ys = set.stars.map((star) => star.elevation);
  const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
  const points = xs.map((x, i) => ({
    x: (x + (cx - x) * 0.22) * 2,
    y: HORIZON - (ys[i] + (cy - ys[i]) * 0.22) * UP,
  }));
  return { points, segments: set.segments, wraps };
});

/** A silhouette on the horizon: a path of [degrees from its bearing, degrees up] points. */
function outline(bearing: number, points: Array<[number, number]>) {
  const x0 = fromBearing(bearing);
  return points.map(([dx, up], i) => `${i ? "L" : "M"}${(x0 + dx * 2 * WIDEN).toFixed(1)} ${(HORIZON - up * UP).toFixed(1)}`).join(" ") + " Z";
}

// The landmarks as they stand around the viewer (bearing; width and height in degrees).
const PROMONTORY = outline(20, [[-11, 0], [-10, 1.2], [-7, 2.6], [-3, 3.5], [1, 3.8], [5, 3.3], [8, 2.2], [10.5, 1], [11, 0]]);
const STACK_TALL = outline(200, [[-3.4, 0], [-2.6, 6], [-1.6, 11], [-0.4, 14], [0.6, 13.4], [1.8, 9], [2.8, 4], [3.4, 0]]);
const STACK_SMALL = outline(210, [[-4, 0], [-3, 4], [-1.5, 7], [0.5, 8], [2, 6], [3.4, 3], [4, 0]]);
const COLUMNS = outline(180, [[-3.6, 0], [-3.4, 3.6], [-1, 4.2], [1.2, 4], [3.2, 3.4], [3.6, 0]]);
const BEACH = outline(150, [[-5.6, 0], [-4.8, 0.3], [-2, 0.45], [1.5, 0.4], [4.8, 0.25], [5.6, 0]]);
const VOLCANO = outline(275, [[-3.4, 0], [-0.7, 2.6], [0.5, 2.6], [3.4, 0]]);
/** The palms on the beach, as they stand on it (scene/palms.ts): a group and one alone. How far across, and how tall. */
const PALMS = STANDING.map(({ across, tree, size }) => ({ x: fromBearing(150) + (across / 15.7) * 2 * WIDEN, tall: size * (tree ? 16 : 10.5) })).sort((a, b) => a.x - b.x);
const TOP = HORIZON - 0.4 * UP;

const DIRECTIONS = [
  { x: 4, label: "Behind", anchor: "start" },
  { x: 180, label: "Left", anchor: "middle" },
  { x: 360, label: "Ahead", anchor: "middle" },
  { x: 540, label: "Right", anchor: "middle" },
  { x: 716, label: "Behind", anchor: "end" },
] as const;

const LANDMARKS = [
  { x: fromBearing(20), label: "Promontory" },
  { x: fromBearing(150), label: "Beach" },
  { x: fromBearing(275), label: "Volcano" },
  { x: fromBearing(200) + 14, label: "Sea stacks" },
];

export default function NightSky({ titleId }: { titleId: string }) {
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} className="block h-auto w-full text-white">
        <title id={titleId}>
          The constellations all the way round the horizon, as the night sky draws them, a shooting star above the starting
          view, and on the horizon the promontory ahead, the beach and its palms behind on the right, the sea stacks behind
          you and the volcano on the left.
        </title>
        <defs>
          <linearGradient id="shooting-star" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity={0} />
            <stop offset="1" stopColor="currentColor" stopOpacity={0.95} />
          </linearGradient>
        </defs>

        {DRAWN.map((set, i) =>
          (set.wraps ? [0, -W] : [0]).map((shift) => (
            <g key={`${i}:${shift}`} transform={shift ? `translate(${shift} 0)` : undefined}>
              {set.segments.map(([from, to], k) => (
                <line
                  key={k}
                  x1={set.points[from].x}
                  y1={set.points[from].y}
                  x2={set.points[to].x}
                  y2={set.points[to].y}
                  stroke="currentColor"
                  strokeOpacity={0.32}
                  strokeWidth={0.6}
                />
              ))}
              {set.points.map((point, k) => (
                <circle key={k} cx={point.x} cy={point.y} r={1.25} fill="currentColor" />
              ))}
            </g>
          ))
        )}

        {/* A shooting star above the starting view. */}
        <line x1={348} y1={12} x2={410} y2={42} stroke="url(#shooting-star)" strokeWidth={1.2} strokeLinecap="round" />
        <circle cx={410} cy={42} r={1.5} fill="currentColor" />

        {/* The land, in front of the stars: dark shapes with a faint edge. */}
        <g fill="var(--color-ink)" stroke="currentColor" strokeOpacity={0.45} strokeWidth={0.75} strokeLinejoin="round">
          <path d={PROMONTORY} vectorEffect="non-scaling-stroke" />
          <path d={BEACH} vectorEffect="non-scaling-stroke" />
          <path d={VOLCANO} vectorEffect="non-scaling-stroke" />
          {/* The stacks behind you, drawn at both edges: the seam runs through them. */}
          {[0, W].map((shift) => (
            <g key={shift} transform={shift ? `translate(${shift} 0)` : undefined}>
              <path d={COLUMNS} vectorEffect="non-scaling-stroke" />
            </g>
          ))}
          <path d={STACK_SMALL} vectorEffect="non-scaling-stroke" />
          <path d={STACK_TALL} vectorEffect="non-scaling-stroke" />
        </g>
        {/* The palms: a trunk and a crown of fronds. */}
        <g stroke="currentColor" strokeOpacity={0.55} strokeWidth={0.8} fill="none" strokeLinecap="round">
          {PALMS.map(({ x, tall }) => {
            const top = TOP - tall;
            return (
              <g key={x}>
                <path d={`M${x} ${TOP} Q${x + 1.2} ${(TOP + top) / 2} ${x + 0.6} ${top}`} vectorEffect="non-scaling-stroke" />
                <path d={`M${x + 0.6} ${top} l-4.6 2.4 M${x + 0.6} ${top} l4.6 2.2 M${x + 0.6} ${top} l-2.4 -2.2 M${x + 0.6} ${top} l2.6 -1.9`} vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}
        </g>

        <line x1={0} y1={HORIZON} x2={W} y2={HORIZON} stroke="currentColor" strokeOpacity={0.3} strokeWidth={0.75} vectorEffect="non-scaling-stroke" />
      </svg>

      <div aria-hidden="true" className="pointer-events-none select-none">
        {LANDMARKS.map((landmark) => (
          <Label key={landmark.label} x={landmark.x} y={HORIZON + 12} width={W} height={H} className="text-[0.75rem] font-light text-white/75 md:text-[0.8125rem]">
            {landmark.label}
          </Label>
        ))}
        {DIRECTIONS.map((direction, i) => (
          <Label key={i} x={direction.x} y={H - 10} width={W} height={H} anchor={direction.anchor} className="text-[0.6875rem] font-light text-white/45 md:text-[0.75rem]">
            {direction.label}
          </Label>
        ))}
      </div>
    </div>
  );
}
