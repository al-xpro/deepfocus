"use client";

import { useId, useState, type ReactNode, type Ref } from "react";
import GlassPanel from "./GlassPanel";
import TimePanel, { isAllLive } from "./TimePanel";
import WallpaperPanel from "./WallpaperPanel";
import AlbumPanel from "./AlbumPanel";
import Digits from "./Digits";
import { clockParts, formatMinutes, sceneMinutes, useMinuteClock } from "./sceneClock";
import { useSeasonPreference } from "./seasonPreference";
import { useSky } from "./skyStore";

function FocusIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={1.4} aria-hidden="true">
      <circle cx="10" cy="10" r="7" />
      <circle cx="10" cy="10" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

/**
 * The control dock, top right: the scene time (opens the time panel), the album
 * (music to pick from), saving the sky as an image, and focus mode.
 */
export default function Dock({
  timeOverride,
  onTimeChange,
  onFocus,
  focusButtonRef,
  skyControls,
}: {
  timeOverride: number | null;
  onTimeChange: (hour: number | null) => void;
  onFocus: () => void;
  focusButtonRef?: Ref<HTMLButtonElement>;
  /** More controls at the end of the time panel. */
  skyControls?: ReactNode;
}) {
  const now = useMinuteClock();
  const minutes = sceneMinutes(timeOverride, now);
  const label = minutes === null ? "12:00 PM" : formatMinutes(minutes);
  const clock = clockParts(minutes ?? 720);
  const [timeOpen, setTimeOpen] = useState(false);
  const timeTitleId = useId();
  // The dot by the time: something in the sky is chosen, not live (the time, the season or the weather).
  const live = isAllLive(timeOverride, useSeasonPreference(), useSky().choice);

  return (
    // The panels of the dock line up with its right edge (GlassPanel: data-panel-edge).
    <div data-panel-edge className="glass flex items-center gap-0.5 rounded-full p-1">
      <GlassPanel
        title="Scene time"
        titleId={timeTitleId}
        open={timeOpen}
        onOpenChange={setTimeOpen}
        trigger={
          <button
            type="button"
            className="glass-control flex h-10 cursor-pointer items-center gap-1.5 pl-3 pr-3.5 text-sm font-normal"
          >
            <span className="sr-only">{`Scene time, ${label}${live ? ", live" : ""}. Change the time, season or weather`}</span>
            {/* The custom-sky dot keeps its space when hidden, so the time never moves. */}
            <span
              className={`mark-fill h-1 w-1 rounded-full bg-current transition-opacity duration-(--duration-base) ${
                live ? "opacity-0" : "opacity-60"
              }`}
              aria-hidden="true"
            />
            <span className={`flex items-baseline gap-1 ${minutes === null ? "opacity-0" : ""}`}>
              <Digits value={clock.time} />{" "}
              <span className="text-[0.6875rem] font-normal tracking-[0.06em]" aria-hidden="true">
                {clock.period}
              </span>
            </span>
          </button>
        }
      >
        <TimePanel titleId={timeTitleId} value={timeOverride} minutes={minutes ?? 0} onChange={onTimeChange}>
          {skyControls}
        </TimePanel>
      </GlassPanel>

      <AlbumPanel />

      <WallpaperPanel />

      <button
        ref={focusButtonRef}
        type="button"
        aria-keyshortcuts="F"
        onClick={onFocus}
        className="glass-control flex h-10 w-10 cursor-pointer items-center justify-center"
      >
        <FocusIcon />
        <span className="sr-only">Focus mode</span>
      </button>
    </div>
  );
}
