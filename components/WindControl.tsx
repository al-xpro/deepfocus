"use client";

import { useId, type CSSProperties } from "react";
import { windSpeedOf } from "./scene/sea/spectrum";
import { setWindPreference, useWind, useWindPreference } from "./windPreference";

/** The sea a wind makes, in a sailor's words (the Beaufort scale's, up to each speed in m/s). */
const SEAS: Array<[number, string]> = [
  [1.6, "Calm"],
  [3.4, "Light breeze"],
  [5.5, "Gentle breeze"],
  [8, "Moderate breeze"],
  [10.8, "Fresh breeze"],
  [13.9, "Strong breeze"],
  [17.2, "Near gale"],
  [Infinity, "Gale"],
];

/** The wind slider, calm to choppy: live (the place's own wind) until it's moved, whatever the weather. */
export default function WindControl() {
  const id = useId();
  const wind = useWind();
  const live = useWindPreference() === null;
  const speed = windSpeedOf(wind);
  const name = SEAS.find(([limit]) => speed < limit)?.[1] ?? "Gale";
  const kmh = Math.round(speed * 3.6);
  return (
    <div className="flex flex-col gap-1">
      <p className="flex select-none items-baseline justify-between px-0.5 text-[0.75rem] font-light text-on-glass-muted">
        <span id={id}>Wind</span>
        <span className="tabular-nums" aria-hidden="true">{`${name} · ${kmh} km/h${live ? " now" : ""}`}</span>
      </p>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(wind * 100)}
        onChange={(event) => setWindPreference(Number(event.target.value) / 100)}
        aria-labelledby={id}
        aria-valuetext={`${name}, ${kmh} kilometers an hour${live ? ", live" : ""}`}
        style={{ "--time-track": "color-mix(in srgb, currentColor 24%, transparent)" } as CSSProperties}
        className="time-range w-full"
      />
      <div className="flex select-none justify-between px-0.5 text-[0.6875rem] font-light text-on-glass-muted" aria-hidden="true">
        <span>Calm</span>
        <span>Choppy</span>
      </div>
    </div>
  );
}
