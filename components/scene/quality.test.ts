import { describe, expect, it } from "vitest";
import { LONGEST_TRIAL, Pace, STEPS } from "./quality";

/** Runs a device for some seconds: `cost`, its milliseconds a frame at each step; `cap`, the fastest it may go. */
function run(cost: (step: number, second: number) => number, seconds: number, { cap = 1000 / 60, still = () => true }: { cap?: number; still?: (second: number) => boolean } = {}) {
  const pace = new Pace();
  const steps = [0];
  // The trial, behind the loading panel; the seconds count from when the scene is shown.
  let tried = 0;
  while (!pace.done && tried < LONGEST_TRIAL) {
    const ms = Math.max(cap, Math.ceil(cost(pace.step, 0) / (1000 / 60) - 1e-6) * (1000 / 60));
    tried += ms;
    const next = pace.frame(ms, true);
    if (next !== null) steps.push(next);
  }
  pace.shown();
  const opened = pace.step;
  for (let t = 0; t < seconds * 1000; ) {
    // The screen shows a frame only at its next refresh.
    const ms = Math.max(cap, Math.ceil(cost(pace.step, t / 1000) / (1000 / 60) - 1e-6) * (1000 / 60));
    t += ms;
    const next = pace.frame(ms, still(t / 1000));
    if (next !== null) steps.push(next);
  }
  return { pace, steps, tried, opened };
}
/** A chip that needs this long for everything: most of it goes with the pixels. */
const phone = (all: number) => (step: number) => all * (0.35 + 0.65 * (STEPS[step].dpr / 1.5) ** 2) * (STEPS[step].halfWaves ? 0.9 : 1);

describe("what gives way when a device can't keep up", () => {
  it("leaves a fast device alone", () => {
    expect(run(phone(8), 60).steps).toEqual([0]);
  });

  it("steps a phone that's nearly there down once, and stays there", () => {
    const { pace, steps } = run(phone(19), 90);
    expect(steps.length).toBe(2);
    expect(STEPS[pace.step].halfWaves).toBe(false);
    expect(phone(19)(pace.step)).toBeLessThan(1000 / 60);
  });

  it("gets a slow phone to 60 within a few seconds, one way only", () => {
    const { pace, steps } = run(phone(28), 7);
    expect(phone(28)(pace.step)).toBeLessThan(1000 / 60);
    expect([...steps].sort()).toEqual(steps);
  });

  it("goes as low as it can on one that gets faster but never makes it, and stops", () => {
    expect(run(phone(60), 60).pace.step).toBe(STEPS.length - 1);
  });

  it("gives the whole picture back when the least of it is no faster", () => {
    const { pace, steps } = run(() => 30, 60);
    expect(steps.length).toBeLessThanOrEqual(4);
    expect(pace.step).toBe(0);
  });

  it("isn't fooled by a phone saving its battery, held to 30 whatever is drawn", () => {
    const { pace, steps } = run(phone(9), 60, { cap: 1000 / 30 });
    expect(steps.length).toBeGreaterThan(1);
    expect(pace.step).toBe(0);
  });

  it("steps down again, later, when a phone gets hot", () => {
    const { pace } = run((step, second) => phone(second < 30 ? 14 : 30)(step), 90);
    expect(pace.step).toBeGreaterThan(0);
  });

  it("changes nothing while the view is being turned", () => {
    // Smooth in the trial, slow once it's shown.
    expect(run((step, second) => phone(second > 0 ? 28 : 14)(step), 10, { still: () => false }).steps).toEqual([0]);
  });

  it("opens a slow phone on a picture it keeps up with, and holds a fast one back for a blink", () => {
    for (const all of [19, 24, 28]) expect(phone(all)(run(phone(all), 1).opened)).toBeLessThan(1000 / 60);
    expect(run(phone(28), 1).tried).toBeLessThan(LONGEST_TRIAL);
    expect(run(phone(9), 1).tried).toBeLessThan(200);
  });

  it("steps down in view when the rest of the scene is too much for what the trial settled on", () => {
    const { pace, opened } = run((step, second) => phone(second > 0 ? 20 : 15)(step), 6);
    expect(opened).toBe(0);
    expect(phone(20)(pace.step)).toBeLessThan(1000 / 60);
  });
});
