"use client";

import { useSyncExternalStore } from "react";

// The wind over the sea, the visitor's own choice, whatever the weather: 0, almost
// still, to 1, a gale. Kept in localStorage like the time and the season.

const KEY = "deepfocus:wind";
/** A light breeze: long, low waves, the island still mirrored. */
export const DEFAULT_WIND = 0.22;

const listeners = new Set<() => void>();
let cached: number | undefined;

export function getWindPreference(): number {
  if (cached === undefined) {
    cached = DEFAULT_WIND;
    try {
      const saved = localStorage.getItem(KEY);
      const value = Number(saved);
      if (saved !== null && Number.isFinite(value) && value >= 0 && value <= 1) cached = value;
    } catch {
      // Private mode: the default, for this page only.
    }
  }
  return cached;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useWindPreference() {
  return useSyncExternalStore(subscribe, getWindPreference, () => DEFAULT_WIND);
}

export function setWindPreference(wind: number) {
  cached = Math.min(1, Math.max(0, wind));
  try {
    localStorage.setItem(KEY, String(cached));
  } catch {
    // As above.
  }
  listeners.forEach((listener) => listener());
}
