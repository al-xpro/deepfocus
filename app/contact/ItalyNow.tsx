"use client";

import { useSyncExternalStore } from "react";
import { Label, Sea } from "../guide/drawing";
import { dayFraction, offsetMinutes, sunHeight } from "./hours";

// What time it is where the email arrives, and where the visitor is: the sun over the sea
// in Italy now, at its real height, and how far apart the two clocks are. Drawn like the
// guide's drawings. Worked out in the browser: nothing is asked or sent.

const W = 600;
const H = 186;
const SEA = 116;
const LEFT = 60;
const RIGHT = 540;
/** The drawing's height for a sun this high, degrees. */
const heightOf = (degrees: number) => SEA - degrees * (degrees > 0 ? 1.32 : 0.58);

const ITALY = "Europe/Rome";
const clock = (now: Date, timeZone?: string) => new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(now);

/** "6 hours ahead of you", "30 minutes behind you", "the same as yours". */
function apart(minutes: number) {
  if (minutes === 0) return "the same time as yours";
  const [h, m] = [Math.floor(Math.abs(minutes) / 60), Math.abs(minutes) % 60];
  const parts = [h ? `${h} hour${h > 1 ? "s" : ""}` : "", m ? `${m} minutes` : ""].filter(Boolean).join(" and ");
  return `${parts} ${minutes > 0 ? "ahead of" : "behind"} you`;
}

const subscribe = (tick: () => void) => {
  const timer = setInterval(tick, 5_000);
  return () => clearInterval(timer);
};
/** The minute it is; none on the server, whose clock isn't the visitor's. */
const useMinute = () => useSyncExternalStore(subscribe, () => Math.floor(Date.now() / 60_000), () => null);

export default function ItalyNow({ titleId }: { titleId: string }) {
  const minute = useMinute();
  const now = minute === null ? null : new Date(minute * 60_000);
  const italy = now ? dayFraction(now, ITALY) : null;
  const height = now ? sunHeight(now) : 0;
  const up = height > -0.8;
  const day = now ? Array.from({ length: 73 }, (_, i) => {
    const at = new Date(now.getTime() + (i / 72 - italy!) * 86_400_000);
    return `${i ? "L" : "M"}${(LEFT + (i / 72) * (RIGHT - LEFT)).toFixed(1)} ${heightOf(sunHeight(at)).toFixed(1)}`;
  }).join("") : "";
  const x = LEFT + (italy ?? 0) * (RIGHT - LEFT);
  const y = heightOf(height);
  const said = now ? `It's ${clock(now, ITALY)} in Italy, ${apart(offsetMinutes(now, ITALY))}. ${up ? "The sun is up there." : "It's night there."}` : "The time in Italy now.";

  return (
    <figure>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} className="block h-auto w-full text-white">
          <title id={titleId}>{said}</title>
          <Sea id="hours-sea" width={W} y={SEA} swells={false} />
          {now ? (
            <>
              <path d={day} fill="none" stroke="currentColor" strokeOpacity={0.3} strokeWidth={0.75} strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
              {/* The sun, breathing slowly; under the horizon, only where it is. */}
              {up ? <circle cx={x} cy={y} r={17} fill="currentColor" className="sun-glow" style={{ transformOrigin: `${x}px ${y}px` }} /> : null}
              <circle cx={x} cy={y} r={7} fill={up ? "currentColor" : "var(--color-ink)"} stroke="currentColor" strokeOpacity={up ? 1 : 0.6} strokeWidth={1} vectorEffect="non-scaling-stroke" />
              {up ? null : STARS.map(([sx, sy, size]) => <circle key={sx} cx={sx} cy={sy} r={size} fill="currentColor" className="star-glint" style={{ animationDelay: `${-(sx % 7)}s` }} />)}
            </>
          ) : null}
        </svg>
        <div aria-hidden="true" className="pointer-events-none select-none">
          {[
            [0, "Midnight"],
            [0.5, "Midday"],
            [1, "Midnight"],
          ].map(([at, label]) => (
            <Label key={at} x={LEFT + (at as number) * (RIGHT - LEFT)} y={172} width={W} height={H} className="text-[0.75rem] font-light text-white/60 md:text-[0.8125rem]">
              {label as string}
            </Label>
          ))}
        </div>
      </div>
      {/* Its height is kept from the start, so nothing moves when the time comes in. */}
      <figcaption className="mt-4 min-h-[1.5em] text-[1.0625rem] font-light leading-relaxed text-white/80">
        {now ? (
          <>
            It’s <time dateTime={now.toISOString()} className="tabular-nums text-white">{clock(now, ITALY)}</time> where your email arrives, in Italy: {apart(offsetMinutes(now, ITALY))}.
          </>
        ) : null}
      </figcaption>
    </figure>
  );
}

/** A few stars, for when it's night there: [x, y, size]. */
const STARS: Array<[number, number, number]> = [[92, 34, 1.2], [151, 66, 0.9], [203, 22, 1.4], [268, 50, 1], [322, 16, 1.1], [381, 58, 1.3], [436, 28, 0.9], [497, 44, 1.2]];
