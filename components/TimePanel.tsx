"use client";

import { useMemo } from "react";
import { clockParts, formatMinutes, useMinuteClock } from "./sceneClock";
import Digits from "./Digits";
import { getSunTimes, sunElevationAt } from "./scene/timeUtils";
import { dayTrack } from "./timeTrack";
import { CLEAR, CONDITION_LABELS, conditionOf, type Condition } from "./scene/weather";
import { conditionAllowed, conditionNote, fallbackCondition, sceneSeasonName, seasonDate, SEASON_LABELS, SEASONS, type SeasonName } from "./scene/season";
import WindControl from "./WindControl";
import { setWindPreference, useWindPreference } from "./windPreference";
import { chooseWeather, locate, useSky, type SkyState } from "./skyStore";
import { setSeasonPreference, useSeasonPreference } from "./seasonPreference";

const WEATHER: Array<{ choice: Condition; label: string }> = [
  { choice: "clear", label: "Clear" },
  { choice: "partly-cloudy", label: "Partly" },
  { choice: "cloudy", label: "Cloudy" },
  { choice: "fog", label: "Fog" },
  { choice: "rain", label: "Rain" },
  { choice: "hail", label: "Hail" },
  { choice: "storm", label: "Storm" },
  { choice: "snow", label: "Snow" },
];

/** Where the sky is from, and the weather there now. */
function placeLine(sky: SkyState) {
  if (sky.status === "idle" || sky.status === "loading") return "Finding your sky…";
  if (!sky.place) return "Reference sky";
  const parts = [sky.place.city ?? (sky.place.source === "precise" ? "Your location" : "Your area")];
  if (sky.live) parts.push(CONDITION_LABELS[conditionOf(sky.live)]);
  if (sky.temperature !== null) parts.push(`${Math.round(sky.temperature)}°`);
  return parts.join(" · ");
}

const round5 = (minutes: number) => (Math.round(minutes / 5) * 5) % 1440;

const dayLabel = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

const PRESETS = [
  { label: "Sunrise", minutes: 5 * 60 },
  { label: "Noon", minutes: 12 * 60 },
  { label: "Sunset", minutes: 18 * 60 },
  { label: "Night", minutes: 0 },
];

function Sun() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" aria-hidden="true">
      <circle cx="8" cy="8" r="2.8" />
      <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" />
    </svg>
  );
}

/** The sun on the horizon with an arrow: up for sunrise, down for sunset. */
function HorizonSun({ rising }: { rising: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1.5 13h13" />
      <path d="M4.6 13a3.4 3.4 0 0 1 6.8 0" />
      <path d={rising ? "M8 2.2v5M6.1 4.1 8 2.2l1.9 1.9" : "M8 2.2v5M6.1 5.3 8 7.2l1.9-1.9"} />
    </svg>
  );
}

function Moon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" aria-hidden="true">
      <path d="M13 9.6A5.5 5.5 0 0 1 6.4 3a5.5 5.5 0 1 0 6.6 6.6Z" />
    </svg>
  );
}

/**
 * Whether the whole scene follows the live sky: the time, today's season and
 * the place's weather and wind. "Live" in the time panel brings them all back.
 */
export function isAllLive(time: number | null, season: SeasonName | null, weather: SkyState["choice"], wind: number | null) {
  return time === null && season === null && weather === "live" && wind === null;
}

/** Live: the time, the season, the weather and the wind all follow the visitor's sky again. */
function goLive(onChange: (hour: number | null) => void) {
  onChange(null);
  setSeasonPreference(null);
  chooseWeather("live");
  setWindPreference(null);
}

/**
 * The time panel: where the sky is from (and sharing a precise place), live or
 * custom, a 24-hour scrubber colored by the day's light (with its sunrise and
 * sunset marked), four presets (the real sunrise, noon and sunset
 * for the visitor's place, when known), a season to preview (its solstice or
 * equinox for the place's hemisphere) and a weather to preview. "Live" brings
 * back the live time, season and weather at once; while everything is live,
 * today's season and the live weather are marked in their rows. Some weathers
 * belong to a season: snow to winter, hail to summer, and fog to any but
 * summer. The wind has a slider of its
 * own, whatever the weather. Every change goes straight to the scene; the panel holds no state of
 * its own.
 */
export default function TimePanel({
  titleId,
  value,
  minutes,
  onChange,
}: {
  /** The panel's heading, which names the scrubber. */
  titleId: string;
  /** The chosen hour, or null for the live time. */
  value: number | null;
  /** Minutes since midnight currently shown by the scene. */
  minutes: number;
  onChange: (hour: number | null) => void;
}) {
  const sky = useSky();
  const season = useSeasonPreference();
  const now = useMinuteClock();
  const live = isAllLive(value, season, sky.choice, useWindPreference());
  const setMinutes = (next: number) => onChange(next / 60);
  // The day the scene shows: today, or the chosen season's solstice or equinox.
  const latitude = sky.place?.latitude ?? 40;
  const sceneDay = useMemo(() => {
    if (!now) return null;
    if (season === null) return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const chosen = seasonDate(season, latitude, now.getFullYear());
    return new Date(chosen.year, chosen.month, chosen.day);
  }, [now, season, latitude]);
  const day = sceneDay ? sceneDay.toDateString() : "";
  const shownSeason = now ? sceneSeasonName(season, latitude, now) : null;
  // What's live, marked in its row: today's season, the place's weather.
  const liveSeason = season === null ? shownSeason : null;
  const liveCondition = sky.choice === "live" ? conditionOf(sky.live ?? CLEAR) : null;
  const chooseSeason = (choice: SeasonName) => {
    setSeasonPreference(choice);
    // A preview that doesn't belong to the new season becomes the weather outside (or clear), chosen.
    if (sky.choice !== "live" && !conditionAllowed(sky.choice, choice)) {
      chooseWeather(fallbackCondition(conditionOf(sky.live ?? CLEAR), choice));
    }
  };
  // The scene's day at the place (or the reference sky): its sunrise, noon and
  // sunset, and the track colored by the sun through it. Both follow the season
  // and the place, so a long winter night shows as more blue.
  const place = sky.place;
  const sunDay = useMemo(() => {
    if (!day) return null;
    const date = new Date(day);
    const location = place ? { latitude: place.latitude, longitude: place.longitude } : null;
    const times = getSunTimes(date, location);
    const midnight = new Date(date);
    midnight.setHours(0, 0, 0, 0);
    return { ...times, polarDay: times.sunrise === null && sunElevationAt(midnight, location) > 0, track: dayTrack(date, location) };
  }, [place, day]);
  const presets = useMemo(() => {
    if (!sunDay) return PRESETS;
    return [
      { label: "Sunrise", minutes: sunDay.sunrise === null ? PRESETS[0].minutes : round5(sunDay.sunrise) },
      { label: "Noon", minutes: round5(sunDay.noon) },
      { label: "Sunset", minutes: sunDay.sunset === null ? PRESETS[2].minutes : round5(sunDay.sunset) },
      PRESETS[3],
    ];
  }, [sunDay]);
  /** A mark under the track, where the thumb's center is at that minute. */
  const mark = (minute: number) => ({ left: `calc(11px + (100% - 22px) * ${minute / 1440})` });
  const clock = clockParts(minutes);

  const segment = (active: boolean) =>
    `h-9 cursor-pointer rounded-full text-sm font-normal transition-colors duration-(--duration-fast) ${
      active ? "glass-selected" : "glass-control text-on-glass-muted"
    }`;
  /** A season or weather button: chosen (filled), live now (ringed), or neither. */
  const chip = (active: boolean, current: boolean) =>
    `h-8 cursor-pointer rounded-full text-[0.75rem] font-normal transition-colors duration-(--duration-fast) disabled:cursor-not-allowed disabled:opacity-35 ${
      active
        ? "glass-selected"
        : current
          ? "glass-control bg-(--glass-well) text-on-glass ring-1 ring-inset ring-(--glass-fg-muted)"
          : "glass-control bg-(--glass-well) text-on-glass-muted"
    }`;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex pt-1 min-h-5 select-none items-baseline justify-between gap-3 px-0.5 text-[0.75rem] font-light text-on-glass-muted">
        <span aria-live="polite">{placeLine(sky)}</span>
        {sky.place?.source !== "precise" && (
          <button
            type="button"
            onClick={locate}
            disabled={sky.locating}
            className="shrink-0 cursor-pointer rounded-full font-normal text-on-glass transition-colors duration-(--duration-fast) disabled:cursor-default disabled:text-on-glass-muted"
          >
            {sky.locating ? "Locating…" : "Use my location"}
          </button>
        )}
      </div>

      <div role="group" aria-label="Live or custom sky" className="grid grid-cols-2 gap-1 rounded-full bg-(--glass-well) p-1">
        <button
          type="button"
          aria-pressed={live}
          aria-label="Live: the time, season, weather and wind of your sky"
          onClick={() => goLive(onChange)}
          className={segment(live)}
        >
          Live
        </button>
        <button type="button" aria-pressed={!live} onClick={() => live && setMinutes(minutes)} className={segment(!live)}>
          Custom
        </button>
      </div>

      <p className="flex select-none items-baseline justify-center gap-2 text-5xl font-extralight" aria-hidden="true">
        <Digits value={clock.time} />
        <span className="text-base font-light tracking-[0.08em] text-on-glass-muted">{clock.period}</span>
      </p>

      <div className="flex flex-col gap-2">
        <input
          type="range"
          min={0}
          max={1435}
          step={5}
          value={minutes - (minutes % 5)}
          onChange={(event) => setMinutes(Number(event.target.value))}
          aria-labelledby={titleId}
          aria-valuetext={formatMinutes(minutes)}
          style={sunDay ? ({ "--time-track": sunDay.track } as React.CSSProperties) : undefined}
          className="time-range w-full"
        />
        {/* Night at both ends, the sun's rising, highest point and setting where they fall on the track. */}
        <div className="relative h-4 select-none text-on-glass-muted" aria-hidden="true">
          {!sunDay?.polarDay && (
            <>
              <span className="absolute top-0 -translate-x-1/2" style={mark(0)}>
                <Moon />
              </span>
              <span className="absolute top-0 -translate-x-1/2" style={mark(1440)}>
                <Moon />
              </span>
            </>
          )}
          {sunDay?.sunrise != null && (
            <span className="absolute top-0 -translate-x-1/2" style={mark(sunDay.sunrise)}>
              <HorizonSun rising />
            </span>
          )}
          {sunDay &&
            (sunDay.polarDay ||
              (sunDay.sunrise != null &&
                sunDay.sunset != null &&
                sunDay.noon - sunDay.sunrise > 100 &&
                sunDay.sunset - sunDay.noon > 100)) && (
              <span className="absolute top-0 -translate-x-1/2" style={mark(sunDay.noon)}>
                <Sun />
              </span>
            )}
          {sunDay?.sunset != null && (
            <span className="absolute top-0 -translate-x-1/2" style={mark(sunDay.sunset)}>
              <HorizonSun rising={false} />
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {presets.map((preset) => {
          const active = value !== null && minutes === preset.minutes;
          return (
            <button
              key={preset.label}
              type="button"
              aria-pressed={active}
              onClick={() => setMinutes(preset.minutes)}
              className={`flex h-14 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-control transition-colors duration-(--duration-fast) ${
                active ? "glass-selected" : "glass-control bg-(--glass-well)"
              }`}
            >
              <span className="text-[0.8125rem] font-normal">{preset.label}</span>
              <span className={`text-[0.6875rem] font-light tabular-nums ${active ? "" : "text-on-glass-muted"}`}>
                {formatMinutes(preset.minutes)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-2">
        <p className="select-none px-0.5 text-[0.75rem] font-light text-on-glass-muted" aria-live="polite">
          {sceneDay && shownSeason ? `${SEASON_LABELS[shownSeason]} · ${dayLabel(sceneDay)}${season === null ? " · today" : ""}` : "Season"}
        </p>
        <div role="group" aria-label="Season" className="grid grid-cols-4 gap-1">
          {SEASONS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={season === item}
              aria-current={liveSeason === item ? "date" : undefined}
              onClick={() => chooseSeason(item)}
              className={chip(season === item, liveSeason === item)}
            >
              {SEASON_LABELS[item]}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="select-none px-0.5 text-[0.75rem] font-light text-on-glass-muted" aria-live="polite">
          {sky.choice === "live" ? `Weather · ${CONDITION_LABELS[liveCondition ?? "clear"]} now` : "Weather"}
        </p>
        <div role="group" aria-label="Weather" className="grid grid-cols-4 gap-1">
          {WEATHER.map((item) => {
            const active = sky.choice === item.choice;
            const note = shownSeason ? conditionNote(item.choice, shownSeason) : null;
            const name = CONDITION_LABELS[item.choice];
            return (
              <button
                key={item.choice}
                type="button"
                aria-pressed={active}
                aria-current={liveCondition === item.choice ? "true" : undefined}
                aria-label={note ? `${name}, ${note}` : name}
                disabled={note !== null}
                onClick={() => chooseWeather(item.choice)}
                className={chip(active, liveCondition === item.choice)}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
      <WindControl />
    </div>
  );
}
