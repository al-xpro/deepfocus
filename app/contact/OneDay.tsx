"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { Label } from "../about/drawing";
import { apart, datesAhead, dayFraction, offsetMinutes } from "./hours";

// One day as a line of water, from midnight to midnight: the sun over midday, the moon at
// both ends. Two dots float on it, the visitor and Alex, each at the time it is where they
// are; one dot, of both colors, when it's the same. Worked out in the browser from its own clock: nothing is
// asked or sent. Still for anyone who prefers reduced motion.

const W = 600;
const H = 236;
const SEA = 142;
const SKY = 40;
const LEFT = 44;
const RIGHT = 556;
const ITALY = "Europe/Rome";

const xOf = (fraction: number) => LEFT + fraction * (RIGHT - LEFT);
/** The water's height at a place and a moment: a swell, and a shorter wave on it. */
const waterAt = (x: number, t: number) => Math.sin((2 * Math.PI * x) / 150 - t * 0.9) * 5.5 + Math.sin((2 * Math.PI * x) / 58 - t * 1.5) * 1.8;
const floating = (x: number, t: number) => `translate(${x.toFixed(1)} ${(SEA - waterAt(x, t)).toFixed(1)})`;

function line(y: number, t: number, share = 1) {
  let path = "";
  for (let x = 0; x <= W; x += 5) path += `${x ? "L" : "M"}${x} ${(y - waterAt(x, t) * share).toFixed(1)}`;
  return path;
}

const clock = (now: Date, timeZone?: string) => new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(now);

const subscribe = (tick: () => void) => {
  const timer = setInterval(tick, 1_000);
  return () => clearInterval(timer);
};
/** The minute it is; none on the server, whose clock isn't the visitor's. */
const useMinute = () => useSyncExternalStore(subscribe, () => Math.floor(Date.now() / 60_000), () => null);

/** Stars by the two midnights: [x, y, size]. */
const STARS: Array<[number, number, number]> = [[84, 26, 1.2], [118, 62, 0.9], [150, 30, 1], [22, 78, 1], [516, 24, 1], [482, 60, 1.2], [446, 32, 0.9], [580, 74, 1.1]];

/** A label's place: over its dot, never past the drawing's edges. */
const within = (x: number) => Math.min(W - 72, Math.max(72, x));

export default function OneDay({ titleId }: { titleId: string }) {
  const minute = useMinute();
  const now = minute === null ? null : new Date(minute * 60_000);
  const between = now ? apart(offsetMinutes(now, ITALY), datesAhead(now, ITALY)) : null;
  const you = now ? xOf(dayFraction(now)) : null;
  const alex = now ? xOf(dayFraction(now, ITALY)) : null;
  const said = !now
    ? "The time where you are, and in Italy."
    : between
      ? `It’s ${clock(now, ITALY)} in Italy, where I am: ${between}.`
      : `It’s ${clock(now)} for both of us.`;

  const figure = useRef<HTMLDivElement>(null);
  const waters = useRef<Array<SVGPathElement | null>>([]);
  const dots = useRef<Array<SVGGElement | null>>([]);

  useEffect(() => {
    const draw = (t: number) => {
      waters.current[0]?.setAttribute("d", line(SEA, t));
      waters.current[1]?.setAttribute("d", line(SEA + 15, t * 0.8 + 2, 0.7));
      for (const dot of dots.current) dot?.setAttribute("transform", floating(Number(dot.dataset.x), t));
    };
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let shown = false;
    const run = (time: number) => {
      draw(time / 1000);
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

  const small = "text-[0.75rem] font-light text-white/60 md:text-[0.8125rem]";
  const time = "text-[1.0625rem] font-normal tabular-nums text-white md:text-[1.25rem]";

  return (
    <figure>
      <div ref={figure} className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} className="block h-auto w-full text-white">
          <title id={titleId}>{`A day drawn as a line of water, midnight to midnight, the sun over midday and the moon at both ends. ${said}`}</title>
          <defs>
            <linearGradient id="day-light" gradientUnits="userSpaceOnUse" x1={0} x2={W} y1={0} y2={0}>
              <stop offset="0" stopColor="currentColor" stopOpacity={0} />
              <stop offset="0.12" stopColor="currentColor" stopOpacity={0.4} />
              <stop offset="0.5" stopColor="currentColor" />
              <stop offset="0.88" stopColor="currentColor" stopOpacity={0.4} />
              <stop offset="1" stopColor="currentColor" stopOpacity={0} />
            </linearGradient>
            {/* The moon: a disc with another one bitten out of it. */}
            <mask id="day-moon" maskUnits="userSpaceOnUse" x={-12} y={-12} width={24} height={24}>
              <circle r={9} fill="white" />
              <circle cx={4.6} cy={-2.4} r={8} fill="black" />
            </mask>
          </defs>
          <circle cx={W / 2} cy={SKY} r={24} fill="currentColor" className="sun-glow" style={{ transformOrigin: `${W / 2}px ${SKY}px` }} />
          <circle cx={W / 2} cy={SKY} r={10} fill="currentColor" />
          {[LEFT, RIGHT].map((x) => (
            <circle key={x} r={9} transform={`translate(${x} ${SKY})`} fill="currentColor" fillOpacity={0.85} mask="url(#day-moon)" />
          ))}
          {STARS.map(([x, y, size]) => (
            <circle key={x} cx={x} cy={y} r={size} fill="currentColor" className="star-glint" style={{ animationDelay: `${-(x % 7)}s` }} />
          ))}
          <path
            ref={(path) => {
              waters.current[1] = path;
            }}
            d={line(SEA + 15, 2, 0.7)}
            fill="none"
            stroke="url(#day-light)"
            strokeOpacity={0.28}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
          <path
            ref={(path) => {
              waters.current[0] = path;
            }}
            d={line(SEA, 0)}
            fill="none"
            stroke="url(#day-light)"
            strokeWidth={1.75}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          {[you, between ? alex : null].map((x, i) =>
            x === null ? null : (
              <g
                key={i}
                ref={(dot) => {
                  dots.current[i] = dot;
                }}
                data-x={x}
                transform={floating(x, 0)}
              >
                <circle r={11} fill="var(--color-ink)" />
                <circle r={6.5} fill={i ? "var(--color-accent)" : "currentColor"} />
                {between ? null : <circle r={3.2} fill="var(--color-accent)" />}
              </g>
            )
          )}
        </svg>
        <div aria-hidden="true" className="select-none">
          {you !== null && now ? (
            <>
              <Label x={within(you)} y={SEA - 61} width={W} height={H} className={small}>You</Label>
              <Label x={within(you)} y={SEA - 33} width={W} height={H} className={time}>{clock(now)}</Label>
            </>
          ) : null}
          {alex !== null && now ? (
            <>
              <Label x={within(alex)} y={SEA + 40} width={W} height={H} className={time}>{clock(now, ITALY)}</Label>
              <Label x={within(alex)} y={SEA + 67} width={W} height={H} className={small}>Alex, in Italy</Label>
            </>
          ) : null}
        </div>
      </div>
      {/* Its height is kept from the start, so nothing moves when the time comes in. */}
      <figcaption className="mt-2 min-h-[1.5em] text-center text-[1.0625rem] font-light leading-relaxed text-white/80">{now ? said : null}</figcaption>
    </figure>
  );
}
