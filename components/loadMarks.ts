import type { Seen } from "./loadPlan";

// What the scene says of its start, for the loading panel (SceneLoader.tsx, loadPlan.ts):
// each stage, when it's reached. Kept outside React: the scene is in a bundle of its own,
// and nothing on the page has to render again for it.

let began = 0;
let visits = 0;
let seen: Seen = { page: 0 };
const listeners = new Set<() => void>();

/** Milliseconds since this start began: the visit's own, or coming back to the ocean from another page. */
export const loadNow = () => performance.now() - began;
export const loadSeen = (): Readonly<Seen> => seen;

/** The panel is up and counting. */
export function beginLoad() {
  if (visits++ > 0) began = performance.now() - 100;
  seen = { page: loadNow() };
}

/** A stage is reached (or, for a share, how much of it is done). It shows in the browser's own timeline too. */
export function markLoad(stage: keyof Seen, value = loadNow()) {
  if (stage !== "shadersDone") performance.mark(`ocean: ${stage}`);
  seen = { ...seen, [stage]: value };
  for (const listener of listeners) listener();
}

export function onLoadMark(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The scene's code runs: how long the site's scripts took to come, or 0 from the browser's cache. */
export function markCode() {
  const scripts = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter(({ name }) => name.includes("/_next/") && name.includes(".js"));
  const cached = visits > 1 || (scripts.length > 0 && scripts.every((script) => script.transferSize === 0 && script.encodedBodySize > 0));
  seen = { ...seen, network: cached ? 0 : Math.max(0, ...scripts.map((script) => script.responseEnd)) };
  markLoad("code");
}
