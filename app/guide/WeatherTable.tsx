import { conditionAllowed, SEASON_LABELS, SEASONS } from "@/components/scene/season";
import { CONDITION_LABELS } from "@/components/scene/weather";
import { WEATHERS } from "./guide";

// Each row is a grid line, so its divider can fade out at both ends (rule-b);
// the roles keep it a table for assistive technology, whatever the display.
const ROW = "grid grid-cols-[minmax(0,1fr)_repeat(4,2.75rem)] gap-x-1 px-5 sm:grid-cols-[minmax(0,1fr)_repeat(4,4.5rem)] sm:px-10 md:px-0";

/**
 * The eight weathers and the seasons that bring them, from the scene's own
 * rule (conditionAllowed in season.ts): snow only in winter, hail only in
 * summer, no fog in summer. Edge to edge below medium screens.
 */
export default function WeatherTable() {
  return (
    <table role="table" className="-mx-5 flex flex-col text-left sm:-mx-10 md:mx-0">
      <caption className="order-last block px-5 pt-4 text-center text-[0.8125rem] font-light leading-relaxed text-white/60 sm:px-10 md:px-0">
        The eight weathers, and the seasons that bring them. The time panel offers only these.
      </caption>
      <thead role="rowgroup" className="block">
        <tr role="row" className={`${ROW} rule-b rule-strong text-[0.6875rem] font-light text-white/60 sm:text-[0.75rem]`}>
          <th role="columnheader" scope="col" className="py-3 font-light">
            Weather
          </th>
          {SEASONS.map((season) => (
            <th key={season} role="columnheader" scope="col" className="py-3 text-center font-light">
              {SEASON_LABELS[season]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block">
        {WEATHERS.map((weather) => (
          <tr key={weather.condition} role="row" className={`${ROW} rule-b items-start`}>
            <th role="rowheader" scope="row" className="py-3.5 pr-3 font-normal">
              <span className="block text-[0.9375rem]">{CONDITION_LABELS[weather.condition]}</span>
              <span className="mt-1 block max-w-[42ch] text-[0.8125rem] font-light leading-snug text-white/60">{weather.line}</span>
            </th>
            {SEASONS.map((season) => {
              const allowed = conditionAllowed(weather.condition, season);
              return (
                <td key={season} role="cell" className="py-3.5 text-center">
                  <span
                    className={`mt-1.5 inline-block h-2 w-2 rounded-full ${allowed ? "bg-white" : "border border-white/25"}`}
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
