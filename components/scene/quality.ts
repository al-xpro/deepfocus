// What the scene spends, by device: how much of it is drawn, decided before the first
// frame; and what gives way if the device still can't keep up (Pace).

/** Touch devices: a chip a tenth as fast as a laptop's, or less, behind a small screen. */
const light = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

export const quality = {
  /** The sea's rings around the eye, and the points on each. */
  rings: light ? 190 : 260,
  segments: light ? 288 : 384,
  /** The facets that scatter the sky's reflection. */
  facets: (light ? [[0.7, 0.7], [-0.7, -0.7]] : [[1, 0], [0, 1], [-1, 0], [0, -1]]) as Array<[number, number]>,
  /** The mirror's size, as a share of the picture's. */
  mirror: light ? 0.4 : 0.5,
  /** The clouds' map (clouds.ts). */
  clouds: light ? { width: 1024, height: 256 } : { width: 1536, height: 384 },
  /** Each of the land's shadow maps (landShadows.ts). */
  shadows: light ? 768 : 1024,
};

/** A step down: pixels drawn for each CSS pixel, and whether the waves move every other frame. */
export interface Step {
  dpr: number;
  halfWaves: boolean;
}
/** From everything to the least: a softer picture first, then the waves. */
export const STEPS: Step[] = [
  { dpr: 1.5, halfWaves: false },
  { dpr: 1.25, halfWaves: false },
  { dpr: 1.1, halfWaves: false },
  { dpr: 1, halfWaves: true },
  { dpr: 0.85, halfWaves: true },
];

/** Slower than this (milliseconds a frame, about 55 a second) and something gives way. */
const SMOOTH = 18.2;
/** Later on, once it has settled, only when it's this slow: a phone gone hot. */
const TOO_SLOW = 23;
const FIRST = 800;
const LATER = 5_000;
/** After a step the picture is made anew: these milliseconds don't count. */
const SETTLES = 500;
/** Behind the loading panel the same is settled in less: nothing else is going on, and nobody sees it. */
const TRIAL = { window: 160, frames: 8, settles: 100 };
/** The longest that may hold the scene back, in milliseconds; the rest is settled in view. */
export const LONGEST_TRIAL = 1_600;

/**
 * Watches the frames and says when to step down: first in a short trial behind the loading
 * panel, so a phone doesn't open on a picture it can't keep up with and lag until it has
 * stepped down; then in view. One way only: following the frame rate
 * both ways changed the picture's sharpness back and forth as the view turned. If even the
 * least is no faster than everything was, the rate isn't the scene's to change (a phone
 * saving its battery holds every page to 30): it goes back to everything, and stays.
 */
export class Pace {
  step = 0;
  private times: number[] = [];
  private spent = 0;
  private skip = 0;
  private settled = false;
  private slowWindows = 0;
  private capped = false;
  private trial = true;
  /** Shown, and the rest of the scene has joined: is what the trial settled on still smooth? */
  private review = false;
  /** The median with everything on. */
  private first = 0;

  /** The trial is over: it keeps up, or nothing it can give up would help. */
  get done() {
    return this.settled || this.capped;
  }

  /** The scene is shown: from here on it's watched in view. */
  shown() {
    this.trial = false;
    this.review = this.settled;
    this.times = [];
    this.spent = 0;
    this.skip = 0;
  }

  /** One frame, this many milliseconds after the last; `still`: the visitor isn't turning the view. Returns the new step, or null. */
  frame(ms: number, still: boolean): number | null {
    // The tab was hidden, or something loaded: not the frame rate.
    if (ms > 250 || this.capped) return null;
    if (this.skip > 0) {
      this.skip -= ms;
      return null;
    }
    this.times.push(ms);
    this.spent += ms;
    const [window, frames] = this.trial ? [TRIAL.window, TRIAL.frames] : [this.settled && !this.review ? LATER : FIRST, 12];
    if (this.spent < window || this.times.length < frames || !still) {
      // Turned for long: keep the latest frames only.
      if (this.times.length > 1_200) this.spent -= this.times.shift()!;
      return null;
    }
    const median = this.times.sort((a, b) => a - b)[Math.floor(this.times.length / 2)];
    this.times = [];
    this.spent = 0;
    return this.decide(median);
  }

  private decide(median: number) {
    if (this.review) {
      this.review = median > SMOOTH && this.step < STEPS.length - 1;
      return this.review ? this.to(this.step + 1) : null;
    }
    if (this.settled) {
      this.slowWindows = median > TOO_SLOW ? this.slowWindows + 1 : 0;
      return this.slowWindows >= 2 && this.step < STEPS.length - 1 ? this.to(this.step + 1) : null;
    }
    if (median <= SMOOTH) {
      this.settled = true;
      return null;
    }
    if (this.step === 0) this.first = median;
    if (this.step >= STEPS.length - 1) {
      this.settled = true;
      if (median < this.first * 0.93) return null;
      this.capped = true;
      return this.to(0);
    }
    // At 30 or less, two steps at once: between 60 and 30 a screen shows nothing.
    return this.to(Math.min(STEPS.length - 1, this.step + (median > SMOOTH * 1.6 ? 2 : 1)));
  }

  private to(step: number) {
    this.step = step;
    this.skip = this.trial ? TRIAL.settles : SETTLES;
    this.slowWindows = 0;
    return step;
  }
}
