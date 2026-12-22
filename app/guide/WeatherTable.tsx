import { conditionAllowed, SEASON_LABELS, SEASONS } from "@/components/scene/season";
import { CONDITION_LABELS } from "@/components/scene/weather";
import { WEATHERS } from "./guide";

/** A season's column: the first cell of each row takes the rest. */
const SEASON = "w-12 text-center sm:w-19";

/**
 * The eight weathers and the seasons that bring them, from the scene's own
 * rule (conditionAllowed in season.ts): snow only in winter, hail only in
 * summer, no fog in summer. Each row's divider fades out at both ends (rule-b).
 */
export default function WeatherTable() {
  return (
    <table className="w-full table-fixed border-collapse text-left align-top">
      <caption className="caption-bottom pt-4 text-center text-[0.8125rem] font-light leading-relaxed text-white/60">
        The eight weathers, and the seasons that bring them. The time panel offers only these.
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
        {WEATHERS.map((weather) => (
          <tr key={weather.condition} className="relative">
            <th scope="row" className="rule-b py-3.5 pr-3 font-normal">
              <span className="block text-[0.9375rem]">{CONDITION_LABELS[weather.condition]}</span>
              <span className="mt-1 block max-w-[42ch] text-[0.8125rem] font-light leading-snug text-white/60">{weather.line}</span>
            </th>
            {SEASONS.map((season) => {
              const allowed = conditionAllowed(weather.condition, season);
              return (
                <td key={season} className={`${SEASON} py-3.5 align-top`}>
                  <span
                    className={`mt-1.5 inline-block h-2 w-2 rounded-full ${allowed ? "mark-fill bg-white" : "border border-white/25"}`}
                    aria-hidden="true"
                  />
                  <span className="sr-only">{allowed ? "Yes" : "No"}</span>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
