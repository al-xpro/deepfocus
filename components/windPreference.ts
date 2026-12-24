"use client";

import { useSyncExternalStore } from "react";
import { windFor } from "./scene/sea/spectrum";
import { getSky, useSky } from "./skyStore";

// The wind over the sea: live, the visitor's real wind from the forecast for their
// place, or their own, from the slider: 0, almost still, to 1, a gale. A weather
// chosen to preview doesn't change it. The choice is kept in localStorage like the
// time and the season.

const KEY = "deepfocus:wind";
/** A light breeze, before the forecast is in (or where there's none). */
export const DEFAULT_WIND = 0.22;

const listeners = new Set<() => void>();
let cached: number | null | undefined;

/** The chosen wind, or null for the live one. */
function chosen(): number | null {
  if (cached === undefined) {
    cached = null;
    try {
      const saved = localStorage.getItem(KEY);
      const value = Number(saved);
      if (saved !== null && Number.isFinite(value) && value >= 0 && value <= 1) cached = value;
    } catch {
      // Private mode: live.
    }
  }
  return cached;
}

/** The place's own wind now, on the slider's scale. */
function liveWind(live: { windSpeed: number | null }) {
  return live.windSpeed === null ? DEFAULT_WIND : windFor(live.windSpeed);
}

/** The wind the sea follows, 0 … 1. */
export function getWind(): number {
  return chosen() ?? liveWind(getSky());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The visitor's own wind, or null while it's live. */
export function useWindPreference(): number | null {
  return useSyncExternalStore(subscribe, chosen, () => null);
}

/** The wind shown on the slider: chosen, or live. */
export function useWind() {
  const own = useWindPreference();
  const sky = useSky();
  return own ?? liveWind(sky);
}

/** Chooses a wind; null follows the live one again. */
export function setWindPreference(wind: number | null) {
  cached = wind === null ? null : Math.min(1, Math.max(0, wind));
  try {
    if (cached === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(cached));
  } catch {
    // As above.
  }
  listeners.forEach((listener) => listener());
}
