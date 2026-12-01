"use client";

import { useSyncExternalStore } from "react";
import { SEASONS, type SeasonName } from "./scene/season";

// The visitor's season choice: today (null) or a season to preview, kept in
// localStorage like the time choice.

const KEY = "deepfocus:season";
const listeners = new Set<() => void>();
let cached: string | null | undefined;

function read() {
  if (cached === undefined) {
    try {
      cached = localStorage.getItem(KEY);
    } catch {
      cached = null;
    }
  }
  return cached;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The chosen season, or null for today's date. */
export function useSeasonPreference(): SeasonName | null {
  const value = useSyncExternalStore(subscribe, read, () => null);
  return value !== null && (SEASONS as string[]).includes(value) ? (value as SeasonName) : null;
}

export function setSeasonPreference(season: SeasonName | null) {
  cached = season;
  try {
    if (season === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, season);
  } catch {
    // Private mode: the choice holds for this page only.
  }
  listeners.forEach((listener) => listener());
}
