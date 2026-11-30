// The bay from above: you at the centre, the starting view facing up, each
// landmark at its bearing and distance (PLACEMENTS in components/scene/
// landscape.tsx; one scene unit is about a metre). Distances run from 170 m to
// 18.5 km, so the rings are on a log scale. The lines are SVG; the labels are
// text laid over it, so they read at the same size at any width. No script.

const SCALE = 78; // units of the drawing per tenfold distance, from 100 m
const BOX = { x: -212, y: -222, width: 424, height: 430 };

const radius = (metres: number) => SCALE * Math.log10(metres / 100);

/** A point at a bearing (0° = the starting view, clockwise) and a distance. */
function at(bearing: number, metres: number) {
  const r = radius(metres);
  const theta = (bearing * Math.PI) / 180;
  return { x: r * Math.sin(theta), y: -r * Math.cos(theta) };
}

const RINGS = [
  { metres: 200, label: "200 m" },
  { metres: 1000, label: "1 km" },
  { metres: 5000, label: "5 km" },
  { metres: 20000, label: "20 km" },
];

const STACKS = [at(200, 200), at(210, 170), at(180, 230)];
const BEACH = at(150, 900);
const PROMONTORY = at(20, 2000);
const VOLCANO = at(275, 18500);
/** Half the starting view's width, in degrees. */
const VIEW = 34;
const VIEW_REACH = 196;

type Anchor = "start" | "middle" | "end";

/** A label over the drawing at a point in its units, beside the point (anchor) and centered on it vertically. */
function Label({ x, y, anchor, className, children }: { x: number; y: number; anchor: Anchor; className: string; children: string }) {
  const shift = anchor === "start" ? "0" : anchor === "end" ? "-100%" : "-50%";
  return (
    <span
      className={`absolute whitespace-nowrap leading-none ${className}`}
      style={{
        left: `${(((x - BOX.x) / BOX.width) * 100).toFixed(2)}%`,
        top: `${(((y - BOX.y) / BOX.height) * 100).toFixed(2)}%`,
        transform: `translate(${shift}, -50%)`,
      }}
    >
      {children}
    </span>
  );
}

const LANDMARK = "text-[0.8125rem] font-light text-white md:text-[0.9375rem]";
const RING = "text-[0.6875rem] font-light text-white/50 md:text-[0.75rem]";

export default function BayPlan({ titleId }: { titleId: string }) {
  const edge = (sign: number) => at(sign * VIEW, 10 ** (VIEW_REACH / SCALE) * 100);
  const left = edge(-1);
  const right = edge(1);
  return (
    <div className="relative">
      <svg viewBox={`${BOX.x} ${BOX.y} ${BOX.width} ${BOX.height}`} role="img" aria-labelledby={titleId} className="block h-auto w-full text-white">
        <title id={titleId}>
          A plan of the bay: the promontory 2 km ahead and a little right, the sea stacks 170 to 230 m behind you, the
          beach and its palms 900 m behind on the right, and the volcano 18.5 km to the left.
        </title>

        {/* The starting view: what you see before you turn. */}
        <path
          d={`M0 0 L${left.x.toFixed(1)} ${left.y.toFixed(1)} A${VIEW_REACH} ${VIEW_REACH} 0 0 1 ${right.x.toFixed(1)} ${right.y.toFixed(1)} Z`}
          fill="currentColor"
          fillOpacity={0.045}
          stroke="currentColor"
          strokeOpacity={0.22}
          strokeWidth={0.75}
          vectorEffect="non-scaling-stroke"
        />
        {RINGS.map((ring) => (
          <circle
            key={ring.metres}
            r={radius(ring.metres)}
            fill="none"
            stroke="currentColor"
            strokeOpacity={0.16}
            strokeWidth={0.75}
            vectorEffect="non-scaling-stroke"
          />
        ))}

        <g fill="currentColor">
          {STACKS.map((stack, i) => (
            <circle key={i} cx={stack.x} cy={stack.y} r={2.4} />
          ))}
          <circle cx={BEACH.x} cy={BEACH.y} r={3.2} />
          <circle cx={PROMONTORY.x} cy={PROMONTORY.y} r={4.2} />
          <path d={`M${VOLCANO.x - 7} ${VOLCANO.y + 4} L${VOLCANO.x} ${VOLCANO.y - 6} L${VOLCANO.x + 7} ${VOLCANO.y + 4} Z`} />
        </g>

        {/* You: the point of focus. */}
        <circle r={4} fill="var(--color-accent)" />
      </svg>

      {/* The words, at one size whatever the drawing's. */}
      <div aria-hidden="true" className="pointer-events-none select-none">
        <Label x={0} y={-VIEW_REACH - 10} anchor="middle" className="text-[0.75rem] font-light text-white/60 md:text-[0.8125rem]">
          Starting view
        </Label>
        {RINGS.map((ring) => (
          <Label key={ring.metres} x={-4} y={-radius(ring.metres) - 6} anchor="end" className={RING}>
            {ring.label}
          </Label>
        ))}
        <Label x={7} y={38} anchor="start" className={LANDMARK}>
          Sea stacks
        </Label>
        <Label x={BEACH.x + 8} y={BEACH.y} anchor="start" className={LANDMARK}>
          Beach and palms
        </Label>
        <Label x={PROMONTORY.x + 9} y={PROMONTORY.y} anchor="start" className={LANDMARK}>
          Promontory
        </Label>
        <Label x={VOLCANO.x + 2} y={VOLCANO.y - 17} anchor="middle" className={LANDMARK}>
          Volcano
        </Label>
        <Label x={-9} y={0} anchor="end" className="text-[0.8125rem] font-normal text-accent-text md:text-[0.9375rem]">
          You
        </Label>
      </div>
    </div>
  );
}
