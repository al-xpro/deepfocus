import { DolphinShape, Label, Sea } from "./drawing";

// The pod, drawn from the side: three dolphins leaping together, each on its
// own ballistic arc (the dolphin brain, components/scene/dolphins/brain.ts,
// flies them as real parabolas), the leader landing first in a crown of spray,
// and one breathing at the surface. No script.

const W = 600;
const H = 260;
const SEA = 180;

/** A leap: a parabola from the water back to the water. */
function leap(x0: number, length: number, height: number) {
  const point = (t: number) => ({ x: x0 + t * length, y: SEA - 4 * height * t * (1 - t) });
  // The angle of the path at t, in degrees (SVG's y points down).
  const angle = (t: number) => (Math.atan2((-4 * height * (1 - 2 * t)) / length, 1) * 180) / Math.PI;
  const path = `M${x0} ${SEA} Q${x0 + length / 2} ${SEA - 2 * height} ${x0 + length} ${SEA}`;
  return { point, angle, path };
}

const POD = [
  { arc: leap(200, 140, 76), t: 0.62 },
  { arc: leap(280, 132, 68), t: 0.5 },
  { arc: leap(360, 124, 60), t: 0.38 },
];

export default function DolphinsDrawing({ titleId }: { titleId: string }) {
  const splash = POD[0].arc.point(1);
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} className="block h-auto w-full text-white">
        <title id={titleId}>Three dolphins leaping together on arcs, the first landing in a crown of spray, and another breathing at the surface.</title>
        <Sea id="dolphins-sea" width={W} y={SEA} />
        {POD.map(({ arc }, i) => (
          <path key={i} d={arc.path} fill="none" stroke="currentColor" strokeOpacity={0.28} strokeWidth={0.75} strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
        ))}
        {POD.map(({ arc, t }, i) => {
          const p = arc.point(t);
          return <DolphinShape key={i} x={p.x} y={p.y} angle={arc.angle(t)} />;
        })}
        {/* The leader's landing: a crown of spray. */}
        <g stroke="currentColor" strokeOpacity={0.6} strokeWidth={1} strokeLinecap="round">
          {[-14, -7, 0, 7, 14].map((dx) => (
            <line key={dx} x1={splash.x + dx * 0.4} y1={SEA - 2} x2={splash.x + dx} y2={SEA - 10 - (14 - Math.abs(dx)) * 0.5} vectorEffect="non-scaling-stroke" />
          ))}
        </g>
        {/* Breathing at the surface: a back and a fin. */}
        <g fill="currentColor">
          <path d="M82 180C90 171 108 169 122 180Z" />
          <path d="M98 172.5C100 167 103 164 107 163C106 166.5 106.5 169 108 171.5Z" />
        </g>
      </svg>
      <div aria-hidden="true" className="pointer-events-none select-none">
        <Label x={340} y={64} width={W} height={H}>Leaping together</Label>
        <Label x={102} y={204} width={W} height={H}>Breathing in turn</Label>
        <Label x={340} y={204} width={W} height={H}>The leader lands first</Label>
      </div>
    </div>
  );
}
