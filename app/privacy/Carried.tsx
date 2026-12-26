"use client";

import { useEffect, useRef } from "react";
import { GullInFlight, Label, Sea } from "../guide/drawing";

// What leaves the browser and how far it goes, drawn over the sea: two gulls carry the
// rough place from the browser to this site, and from there to the weather service. What
// the visitor chose stays on its own shore. Still for anyone who prefers reduced motion.

const W = 600;
const H = 210;
const SEA = 132;
const STOPS = [92, 300, 508];
const arc = (from: number, to: number) => `M${from} ${SEA - 12}Q${(from + to) / 2} ${SEA - 104} ${to} ${SEA - 12}`;
const FLIGHTS = [arc(STOPS[0], STOPS[1]), arc(STOPS[1], STOPS[2])];

export default function Carried({ titleId }: { titleId: string }) {
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      if (!query.matches) return element.unpauseAnimations();
      // Held in mid-flight.
      element.setCurrentTime(4.5);
      element.pauseAnimations();
    };
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  return (
    <div className="relative">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} className="block h-auto w-full text-white">
        <title id={titleId}>
          Your browser sends this site a rough place, about 11 kilometers wide. This site sends the weather service only that. Your choices stay in your browser.
        </title>
        <Sea id="carried-sea" width={W} y={SEA} swells={false} />
        {FLIGHTS.map((path, i) => (
          <g key={path}>
            <path d={path} fill="none" stroke="currentColor" strokeOpacity={0.3} strokeWidth={0.75} strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
            <g>
              <GullInFlight x={0} y={0} size={0.8} />
              <animateMotion path={path} dur="9s" begin={`${i * -4.5}s`} repeatCount="indefinite" calcMode="spline" keyTimes="0;1" keySplines="0.45 0 0.55 1" />
              <animate attributeName="opacity" dur="9s" begin={`${i * -4.5}s`} repeatCount="indefinite" values="0;1;1;0" keyTimes="0;0.12;0.88;1" />
            </g>
          </g>
        ))}
        {STOPS.map((x) => (
          <circle key={x} cx={x} cy={SEA} r={3} fill="currentColor" />
        ))}
      </svg>
      <div aria-hidden="true" className="pointer-events-none select-none">
        <Label x={196} y={36} width={W} height={H} className="text-[0.75rem] font-light text-white/60 md:text-[0.8125rem]">A rough place</Label>
        <Label x={404} y={36} width={W} height={H} className="text-[0.75rem] font-light text-white/60 md:text-[0.8125rem]">Only that</Label>
        <Label x={STOPS[0]} y={158} width={W} height={H}>Your browser</Label>
        <Label x={STOPS[1]} y={158} width={W} height={H}>This site</Label>
        <Label x={STOPS[2]} y={158} width={W} height={H}>Weather service</Label>
        <Label x={STOPS[0]} y={186} width={W} height={H} className="text-[0.75rem] font-light text-white/60 md:text-[0.8125rem]">Your choices stay</Label>
      </div>
    </div>
  );
}
