"use client";

import { useEffect, useRef } from "react";
import { Label } from "../guide/drawing";

// How the sea is made, drawn: a long swell, the waves of today's wind and the ripples on
// them, each running at its own pace (as at sea: the longer the faster), and under them
// their sum, which is the water, with a gull riding it. Still for anyone who prefers
// reduced motion.

const W = 600;
const H = 330;
/** Each wave: its line's height, its length and its height, in the drawing's units. */
const WAVES = [
  { y: 26, long: 310, high: 11 },
  { y: 104, long: 118, high: 6.5 },
  { y: 172, long: 41, high: 2.6 },
];
const SEA = 268;
const GULL = 330;
const STEP = 5;
/** Deep water: a wave's pace goes with the square root of its length. */
const heightOf = ({ long, high }: { long: number; high: number }, x: number, t: number) =>
  Math.sin((2 * Math.PI * x) / long - t * Math.sqrt((2 * Math.PI * 95) / long)) * high;
const sumAt = (x: number, t: number) => WAVES.reduce((sum, wave) => sum + heightOf(wave, x, t), 0);

function line(y: number, height: (x: number) => number) {
  let path = "";
  for (let x = 0; x <= W; x += STEP) path += `${x ? "L" : "M"}${x} ${(y - height(x)).toFixed(1)}`;
  return path;
}

export default function Making({ titleId }: { titleId: string }) {
  const paths = useRef<Array<SVGPathElement | null>>([]);
  const sea = useRef<SVGPathElement>(null);
  const gull = useRef<SVGGElement>(null);
  const figure = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const draw = (t: number) => {
      WAVES.forEach((wave, i) => paths.current[i]?.setAttribute("d", line(wave.y, (x) => heightOf(wave, x, t))));
      sea.current?.setAttribute("d", line(SEA, (x) => sumAt(x, t)));
      const slope = (sumAt(GULL + 8, t) - sumAt(GULL - 8, t)) / 16;
      gull.current?.setAttribute("transform", `translate(${GULL} ${(SEA - sumAt(GULL, t) - 3).toFixed(1)}) rotate(${((-Math.atan(slope) * 180) / Math.PI).toFixed(1)})`);
    };
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let shown = false;
    const run = (now: number) => {
      draw(now / 1000);
      frame = requestAnimationFrame(run);
    };
    // Only while it's on screen.
    const apply = () => {
      cancelAnimationFrame(frame);
      if (shown && !query.matches) frame = requestAnimationFrame(run);
    };
    const watch = new IntersectionObserver(([entry]) => {
      shown = entry.isIntersecting;
      apply();
    });
    if (figure.current) watch.observe(figure.current);
    query.addEventListener("change", apply);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      query.removeEventListener("change", apply);
    };
  }, []);

  return (
    <div ref={figure} className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} className="block h-auto w-full text-white">
        <title id={titleId}>A long swell, shorter waves raised by the wind and small ripples, one above the other; under them their sum, the sea, with a gull floating on it.</title>
        <defs>
          <linearGradient id="making-fade" gradientUnits="userSpaceOnUse" x1={0} x2={W} y1={0} y2={0}>
            <stop offset="0" stopColor="currentColor" stopOpacity={0} />
            <stop offset="0.14" stopColor="currentColor" />
            <stop offset="0.86" stopColor="currentColor" />
            <stop offset="1" stopColor="currentColor" stopOpacity={0} />
          </linearGradient>
        </defs>
        {WAVES.map((wave, i) => (
          <path
            key={wave.long}
            ref={(path) => {
              paths.current[i] = path;
            }}
            d={line(wave.y, (x) => heightOf(wave, x, 0))}
            fill="none"
            stroke="url(#making-fade)"
            strokeOpacity={0.5}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <path ref={sea} d={line(SEA, (x) => sumAt(x, 0))} fill="none" stroke="url(#making-fade)" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {/* A gull at rest on the water, facing right. */}
        <g ref={gull} transform={`translate(${GULL} ${(SEA - sumAt(GULL, 0) - 3).toFixed(1)})`} fill="currentColor">
          <ellipse cx={0} cy={0} rx={8.5} ry={3.8} />
          <circle cx={7.6} cy={-4.6} r={2.7} />
          <path d="M10-5L13.6-4.2L10-3.6Z" />
          <path d="M-7-0.6L-14-2.6L-7.5 1.6Z" />
        </g>
      </svg>
      <div aria-hidden="true" className="pointer-events-none select-none">
        <Label x={W / 2} y={64} width={W} height={H} className="text-[0.75rem] font-light text-white/60 md:text-[0.8125rem]">The swell, from far away</Label>
        <Label x={W / 2} y={136} width={W} height={H} className="text-[0.75rem] font-light text-white/60 md:text-[0.8125rem]">The waves of today’s wind</Label>
        <Label x={W / 2} y={198} width={W} height={H} className="text-[0.75rem] font-light text-white/60 md:text-[0.8125rem]">Ripples</Label>
        <Label x={W / 2} y={314} width={W} height={H}>All together, the sea</Label>
      </div>
    </div>
  );
}
