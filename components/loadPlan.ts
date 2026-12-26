// How long the ocean still takes to open, worked out as it loads, for the loading panel's
// bar (SceneLoader.tsx). Counting files, the bar stood still, jumped, and then waited full:
// there are two models, and nothing said how long the shaders take. So it goes by time, as
// an arrival time does: each stage tells what the next ones will take on this connection
// and this device. Pure, tested against eight measured starts (loadPlan.test.ts).
//
// The stages: the page is there; the scene's code is in, and the models start to download
// as fast as it did; meanwhile the scene's passes are compiled; then all its shaders, in
// about twice the time the passes took; then a few frames, to see how fast the device is.

/** What has happened so far, in milliseconds since the visit began. */
export interface Seen {
  /** The page could run: its panel is counting. */
  page: number;
  /** The scene's code is in; how long all the code took to come, or 0 from the browser's cache. */
  code?: number;
  network?: number;
  /** The passes: when they began, and when all were done. */
  passes?: number;
  prepared?: number;
  models?: number;
  /** The shaders: when they began, how many are done (0 … 1), and when all were. */
  shaders?: number;
  shadersDone?: number;
  compiled?: number;
  /** There's no GPU (softwareGpu.ts): the first pictures alone take seconds. */
  noGpu?: number;
}

/** The models' download against the code's, by weight. */
const MODELS = 1.1;
/** From the scene's code to its first pass: the renderer starts. */
const RENDERER_STARTS = 400;
const PASSES = { touch: 350, desk: 130 };
/** All the shaders against the passes. */
const SHADERS = 2.1;
const LAST_FRAMES = 200;
/** Without a GPU, against the passes: the sky's and the sea's first maps, and those last frames. */
const NO_GPU = { maps: 15, lastFrames: 41 };

/** What's left of a stage; past its time, always some more, so the bar slows down and doesn't wait. */
const left = (takes: number, spent: number) => Math.max(takes - spent, 0.4 * spent, 30);

/** Milliseconds until the ocean opens. */
export function timeLeft(now: number, seen: Seen, touch: boolean) {
  const passes = seen.prepared !== undefined && seen.passes !== undefined ? Math.max(40, seen.prepared - seen.passes) : touch ? PASSES.touch : PASSES.desk;
  const shaders = SHADERS * passes;
  const maps = seen.noGpu ? NO_GPU.maps * passes : 0;
  const lastFrames = seen.noGpu ? NO_GPU.lastFrames * passes : LAST_FRAMES;
  if (seen.compiled !== undefined) return left(lastFrames, now - seen.compiled);
  if (seen.shaders !== undefined) {
    const share = seen.shadersDone ?? 0;
    const spent = now - seen.shaders;
    // Past a third of them, their own pace says it better.
    return (share > 0.33 ? (spent / share) * (1 - share) : left(shaders, spent)) + lastFrames;
  }
  const after = shaders + lastFrames;
  if (seen.code === undefined) {
    // The rest of the code takes about as long as the page did, and the models as long as both.
    const code = left(0.95 * seen.page, now - seen.page);
    return code + Math.max(now + code, RENDERER_STARTS + passes) + after;
  }
  const models = seen.models !== undefined ? 0 : left(MODELS * (seen.network ?? seen.code), now - seen.code);
  const prepared = seen.prepared === undefined ? left(RENDERER_STARTS + passes, now - seen.code) + maps : maps && left(maps, now - seen.prepared);
  return Math.max(models, prepared) + after;
}

/** As far as the bar goes before the ocean is really there. */
export const ALMOST = 0.97;
/** And before the scene's code is in: what's known by then is a guess, and the page may stand still. */
const HALFWAY = 0.5;

/** The bar: from where it is toward the end, at an even pace, in the time that's left. */
export class Bar {
  private from: number;
  /** Still until it first sets off. */
  private takes = Infinity;
  private to = ALMOST;

  constructor(
    private since: number,
    at: number
  ) {
    this.from = at;
  }

  at(now: number) {
    return Math.min(Math.max(this.to, this.from), this.from + (ALMOST - this.from) * Math.max(0, (now - this.since) / this.takes));
  }

  /** Sets off again from where it is: how far it may go now, and in how long. */
  aim(now: number, seen: Seen, touch: boolean) {
    this.from = Math.min(ALMOST, this.at(now));
    this.since = now;
    this.takes = Math.max(timeLeft(now, seen, touch), 1);
    this.to = seen.code === undefined ? Math.max(HALFWAY, this.from) : ALMOST;
    const share = this.from < ALMOST ? (this.to - this.from) / (ALMOST - this.from) : 0;
    return { from: this.from, to: this.to, takes: Math.max(1, this.takes * share) };
  }
}
