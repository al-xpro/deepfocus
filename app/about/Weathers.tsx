"use client";

import Image, { type StaticImageData } from "next/image";
import { useState } from "react";
import { conditionAllowed, SEASON_LABELS, SEASONS } from "@/components/scene/season";
import { CONDITION_LABELS, type Condition } from "@/components/scene/weather";
import { WEATHERS } from "./guide";
import clear from "./photos/weather-clear.webp";
import cloudy from "./photos/weather-cloudy.webp";
import fog from "./photos/weather-fog.webp";
import hail from "./photos/weather-hail.webp";
import partlyCloudy from "./photos/weather-partly-cloudy.webp";
import rain from "./photos/weather-rain.webp";
import snow from "./photos/weather-snow.webp";
import storm from "./photos/weather-storm.webp";

const PICTURES: Record<Condition, StaticImageData> = { clear, "partly-cloudy": partlyCloudy, cloudy, fog, rain, hail, storm, snow };
/** A season's column: the first cell of each row takes the rest. */
const SEASON = "w-12 text-center sm:w-19";
const SIZES = "(min-width: 896px) 832px, 100vw";

/**
 * The eight weathers over the same place, and the seasons that bring them, from the
 * scene's own rule (conditionAllowed in season.ts). One picture above the table: a row
 * chooses its weather. Still pictures: a live scene here would slow the whole page. The
 * first loads with the page, the others once someone reaches for the table. The picture
 * stays in view while the table scrolls under it on a phone.
 */
export default function Weathers() {
  const [chosen, setChosen] = useState<Condition>("clear");
  /** What's on screen: the chosen weather once its picture is in, until then the one before. */
  const [shown, setShown] = useState<Condition>("clear");
  const [loaded, setLoaded] = useState<ReadonlySet<Condition>>(new Set());
  const [reached, setReached] = useState(false);
  const reach = () => setReached(true);

  const choose = (condition: Condition) => {
    reach();
    setChosen(condition);
    if (loaded.has(condition)) setShown(condition);
  };
  const arrived = (condition: Condition) => {
    setLoaded((all) => new Set(all).add(condition));
    if (condition === chosen) setShown(condition);
  };

  return (
    <div onPointerEnter={reach} onFocus={reach} onTouchStart={reach}>
      <div className="sticky top-12 z-10 -mx-5 overflow-hidden bg-ink sm:-mx-10 md:static md:mx-0">
        <div className="relative aspect-[16/10] bg-white/5" role="img" aria-label={`The sea stacks ${WEATHERS.find(({ condition }) => condition === chosen)!.seen}`}>
          {WEATHERS.filter(({ condition }) => reached || condition === "clear").map(({ condition }) => (
            <Image
              key={condition}
              src={PICTURES[condition]}
              alt=""
              fill
              sizes={SIZES}
              quality={88}
              loading={reached ? "eager" : "lazy"}
              placeholder={condition === "clear" ? "blur" : "empty"}
              onLoad={() => arrived(condition)}
              className={`object-cover transition-opacity duration-700 ease-(--ease-glass) ${condition === shown ? "opacity-100" : "opacity-0"}`}
            />
          ))}
        </div>
      </div>
      <table className="mt-2 w-full table-fixed border-collapse text-left align-top md:mt-4">
        <caption className="caption-bottom pt-4 text-center text-[0.8125rem] font-light leading-relaxed text-white/60">
          The eight weathers over the sea stacks, and the seasons that bring them. Choose one to see it.
        </caption>
        <thead>
          <tr className="relative text-[0.6875rem] text-white/60 sm:text-[0.75rem]">
            <th scope="col" className="rule-b rule-strong py-3 font-light">
              Weather
            </th>
            {SEASONS.map((season) => (
              <th key={season} scope="col" className={`${SEASON} py-3 font-light`}>
                {SEASON_LABELS[season]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {WEATHERS.map((weather) => {
            const active = weather.condition === chosen;
            return (
              <tr key={weather.condition} className="group relative">
                <th scope="row" className="rule-b py-3.5 pr-3 font-normal">
                  {/* The button's area is its whole row; reached by keyboard, it stops clear of the picture. */}
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => choose(weather.condition)}
                    className={`scroll-mt-[calc(62.5vw+5rem)] cursor-pointer rounded-sm text-left text-[0.9375rem] transition-colors duration-(--duration-fast) after:absolute after:inset-0 md:scroll-mt-20 ${
                      active ? "text-white" : "text-white/70 group-hover:text-white"
                    }`}
                  >
                    <span className={`mark-fill mr-2.5 inline-block h-1.5 w-1.5 rounded-full bg-accent align-middle ${active ? "" : "opacity-0"}`} aria-hidden="true" />
                    {CONDITION_LABELS[weather.condition]}
                  </button>
                  <span className="mt-1 block max-w-[42ch] pl-4 text-[0.8125rem] font-light leading-snug text-white/60">{weather.line}</span>
                </th>
                {SEASONS.map((season) => {
                  const allowed = conditionAllowed(weather.condition, season);
                  return (
                    <td key={season} className={`${SEASON} py-3.5 align-top`}>
                      <span className={`mt-1.5 inline-block h-2 w-2 rounded-full ${allowed ? "mark-fill bg-white" : "border border-white/25"}`} aria-hidden="true" />
                      <span className="sr-only">{allowed ? "Yes" : "No"}</span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
