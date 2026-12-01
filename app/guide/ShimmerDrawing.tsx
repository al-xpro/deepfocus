"use client";

import { useEffect, useRef } from "react";
import { Label, Sea } from "./drawing";

// Heat shimmer, drawn: the far island, the volcano and the line of the horizon
// waver in the warm air (an SVG displacement, its noise changing slowly), the
// stack nearby stands still, as in the scene (scene/HeatShimmer.tsx). Still for
// anyone who prefers reduced motion.

const W = 600;
const H = 240;
const SEA = 170;

export default function ShimmerDrawing({ titleId }: { titleId: string }) {
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => (query.matches ? element.pauseAnimations() : element.unpauseAnimations());
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  return (
    <div className="relative">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} className="block h-auto w-full text-white">
        <title id={titleId}>A far island, a volcano and the horizon wavering in warm air, while a sea stack nearby stands still.</title>
        <defs>
          {/* The warm air: noise stretched along the horizon, slowly changing, bending what lies behind it. */}
          <filter id="heat" x="-5%" y="-40%" width="110%" height="180%">
            <feTurbulence type="fractalNoise" baseFrequency="0.012 0.22" numOctaves={2} seed={3} result="air">
              <animate attributeName="baseFrequency" dur="3.2s" values="0.012 0.22;0.014 0.27;0.011 0.24;0.012 0.22" repeatCount="indefinite" />
            </feTurbulence>
            <feDisplacementMap in="SourceGraphic" in2="air" scale={7} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>

        {/* Far off, in the warm air: the horizon, the island and the volcano. */}
        <g filter="url(#heat)">
          <Sea id="shimmer-sea" width={W} y={SEA} swells={false} />
          <path
            d="M200 170C206 160 216 151 232 146C250 140 268 139 284 142C300 145 312 152 320 160C324 164 326 167 328 170Z"
            fill="currentColor"
            fillOpacity={0.14}
            stroke="currentColor"
            strokeOpacity={0.55}
            strokeWidth={0.75}
            vectorEffect="non-scaling-stroke"
          />
          <path d="M80 170L94 160L98 160L112 170Z" fill="currentColor" fillOpacity={0.3} />
        </g>
        {/* The swells nearer don't shimmer: the air over them is the same as everywhere. */}
        {[
          { dy: 30, inset: 0.2, opacity: 0.16 },
          { dy: 48, inset: 0.3, opacity: 0.1 },
        ].map((swell) => (
          <line key={swell.dy} x1={W * swell.inset} y1={SEA + swell.dy} x2={W * (1 - swell.inset)} y2={SEA + swell.dy} stroke="currentColor" strokeOpacity={swell.opacity} strokeWidth={0.75} vectorEffect="non-scaling-stroke" />
        ))}

        {/* Near you, still: a sea stack. */}
        <path
          d="M452 200L458 160L465 128L474 102L478 94L490 94L495 108L503 138L510 172L516 200Z"
          fill="currentColor"
          fillOpacity={0.08}
          stroke="currentColor"
          strokeOpacity={0.5}
          strokeWidth={0.75}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div aria-hidden="true" className="pointer-events-none select-none">
        <Label x={264} y={118} width={W} height={H}>Far off: wavering</Label>
        <Label x={96} y={140} width={W} height={H}>The volcano</Label>
        <Label x={484} y={72} width={W} height={H}>Near you: still</Label>
      </div>
    </div>
  );
}
