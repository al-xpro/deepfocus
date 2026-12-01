"use client";

import { useSyncExternalStore } from "react";

// The scene loads in two stages. First what the starting view needs: the sea,
// the promontory ahead, the volcano (small, and the next to turn into view); the
// loading panel waits for these alone. Then the rest, behind the starting view
// (the beach and its palms, the sea stacks) or arriving later (the dolphins,
// the gulls): their downloads start only once the first stage is in, so they
// don't share its bandwidth. On a slow phone the panel waited for every model.

let firstViewReady = false;
const listeners = new Set<() => void>();
const waiting: Array<() => void> = [];

/**
 * Runs `start` once the first stage is in (at once if it already is). A
 * second-stage model starts its download here, outside React's render: a
 * download started while rendering updates the loading progress mid-render.
 */
export function whenFirstViewReady(start: () => void) {
  if (firstViewReady) start();
  else waiting.push(start);
}

/** Called by the loading panel's reporter once the first stage is in. */
export function markFirstViewReady() {
  if (firstViewReady) return;
  firstViewReady = true;
  for (const start of waiting.splice(0)) start();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True once the first stage is in: the second may load. */
export function useFirstViewReady() {
  return useSyncExternalStore(
    subscribe,
    () => firstViewReady,
    () => false
  );
}
