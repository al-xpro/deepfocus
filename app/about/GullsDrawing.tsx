import { GullInFlight, Label, Sea } from "./drawing";

// The gulls, drawn from the side: a loose group passing, one feeding on the
// water with its head under, and one resting on the flat top of a sea stack.
// No script.

const W = 600;
const H = 260;
const SEA = 180;

export default function GullsDrawing({ titleId }: { titleId: string }) {
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} className="block h-auto w-full text-white">
        <title id={titleId}>Three gulls passing in a loose group, one feeding on the water with its head under, and one standing on the flat top of a sea stack.</title>
        <Sea id="gulls-sea" width={W} y={SEA} />

        {/* Passing, high on the left. */}
        <GullInFlight x={96} y={74} size={1.3} />
        <GullInFlight x={130} y={58} size={1.15} />
        <GullInFlight x={156} y={86} size={1.25} />

        {/* Feeding: on the water, tail up, head under; rings around it. */}
        <g fill="currentColor">
          <ellipse cx={290} cy={177} rx={9} ry={3.6} />
          <path d="M297 175L305 169L301 177Z" />
        </g>
        <ellipse cx={286} cy={181} rx={17} ry={2.6} fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={0.75} vectorEffect="non-scaling-stroke" />
        <ellipse cx={286} cy={182} rx={28} ry={4.2} fill="none" stroke="currentColor" strokeOpacity={0.18} strokeWidth={0.75} vectorEffect="non-scaling-stroke" />

        {/* A sea stack with a flat top, a gull resting on it. */}
        <path
          d="M478 180L485 134L493 101L502 74L506 66L520 66L525 80L533 111L541 148L548 180Z"
          fill="currentColor"
          fillOpacity={0.08}
          stroke="currentColor"
          strokeOpacity={0.5}
          strokeWidth={0.75}
          vectorEffect="non-scaling-stroke"
        />
        <g fill="currentColor">
          <ellipse cx={512} cy={59.5} rx={6.5} ry={3.2} />
          <circle cx={518} cy={56} r={2.3} />
          <path d="M506 59L500 57.5L506 61Z" />
          <rect x={511} y={62} width={0.9} height={4} />
          <rect x={513.5} y={62} width={0.9} height={4} />
        </g>
      </svg>
      <div aria-hidden="true" className="pointer-events-none select-none">
        <Label x={126} y={30} width={W} height={H}>Passing in a loose group</Label>
        <Label x={290} y={204} width={W} height={H}>Feeding, head under</Label>
        <Label x={494} y={40} width={W} height={H} anchor="end">Resting on a flat top</Label>
      </div>
    </div>
  );
}
