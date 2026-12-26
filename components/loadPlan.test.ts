import { describe, expect, it } from "vitest";
import { ALMOST, Bar, type Seen } from "./loadPlan";

/** Eight starts, measured (milliseconds): the panel painted, then the stages, then the ocean. */
const STARTS: Record<string, { panel: number; ready: number; touch: boolean } & Required<Omit<Seen, "shadersDone" | "noGpu">> & Pick<Seen, "noGpu">> = {
  "a desktop on a fast line": { panel: 63, page: 164, code: 242, network: 191, passes: 892, prepared: 1014, models: 1050, shaders: 1078, compiled: 1268, ready: 1462, touch: false },
  "a desktop at 20 Mbps": { panel: 130, page: 368, code: 680, network: 621, passes: 1089, prepared: 1225, models: 1250, shaders: 1287, compiled: 1464, ready: 1654, touch: false },
  "a phone at 9 Mbps": { panel: 207, page: 661, code: 1412, network: 1221, passes: 1635, prepared: 2003, models: 2560, shaders: 2595, compiled: 3408, ready: 3607, touch: true },
  "a phone at 3 Mbps": { panel: 358, page: 1540, code: 3260, network: 3080, passes: 3538, prepared: 3878, models: 6550, shaders: 6592, compiled: 7386, ready: 7578, touch: true },
  "a phone on slow 4G": { panel: 562, page: 2734, code: 5696, network: 5511, passes: 6046, prepared: 6392, models: 11750, shaders: 11790, compiled: 12532, ready: 12735, touch: true },
  "a phone, a second visit": { panel: 115, page: 361, code: 558, network: 0, passes: 871, prepared: 1189, models: 1240, shaders: 1285, compiled: 2037, ready: 2238, touch: true },
  "a desktop with no GPU": { panel: 110, page: 210, code: 464, network: 400, noGpu: 215, passes: 1735, prepared: 1876, models: 900, shaders: 4003, compiled: 4320, ready: 10105, touch: false },
  "a phone's screen with no GPU": { panel: 110, page: 200, code: 399, network: 340, noGpu: 205, passes: 1629, prepared: 1764, models: 850, shaders: 3912, compiled: 4278, ready: 9622, touch: true },
};
/** Before the page runs, the bar moves by itself (globals.css, loader-start). */
const alone = (ms: number) => 0.2 * (1 - Math.exp(-ms / 1300));

/** The bar at every 10 ms of a start, as the panel moves it. */
function run({ panel, ready, touch, ...stages }: (typeof STARTS)[string]) {
  const bar = new Bar(stages.page, alone(stages.page - panel));
  const shown: Array<[number, number]> = [];
  for (let now = panel; now <= ready; now += 10) {
    if (now < stages.page) {
      shown.push([now, alone(now - panel)]);
      continue;
    }
    const seen = Object.fromEntries(Object.entries(stages).filter(([name, at]) => (name === "network" ? stages.code <= now : at <= now))) as unknown as Seen;
    if (Math.round((now - panel) / 10) % 20 === 0 || Object.values(stages).some((at) => at > now - 10 && at <= now)) bar.aim(now, seen, touch);
    shown.push([now, bar.at(now)]);
  }
  return shown;
}

describe("the loading bar", () => {
  for (const [name, start] of Object.entries(STARTS)) {
    it(`fills at an even pace on ${name}`, () => {
      const shown = run(start);
      const furthest = Math.max(...shown.map(([now, at]) => Math.abs(at - (now - start.panel) / (start.ready - start.panel))));
      expect(furthest).toBeLessThan(0.17);
      // Never back, and nearly full as the ocean opens.
      for (let i = 1; i < shown.length; i++) expect(shown[i][1]).toBeGreaterThanOrEqual(shown[i - 1][1]);
      expect(shown.at(-1)![1]).toBeGreaterThan(0.85);
    });
  }

  it("slows down but never waits full when something takes far longer than expected", () => {
    const bar = new Bar(400, 0.05);
    const seen: Seen = { page: 400, code: 700, network: 600 };
    for (let now = 700; now < 9_000; now += 200) bar.aim(now, seen, true);
    const [then, later] = [bar.at(9_000), (bar.aim(9_000, seen, true), bar.at(9_800))];
    expect(later).toBeGreaterThan(then);
    expect(later).toBeLessThan(ALMOST);
  });

  it("stops halfway when the page stands still before the scene's code is in, and goes on evenly from there", () => {
    const bar = new Bar(185, 0.03);
    bar.aim(185, { page: 185 }, false);
    // Nothing runs for a second and a half; the browser goes on moving the line.
    expect(bar.at(1_700)).toBe(0.5);
    const { from, to, takes } = bar.aim(1_700, { page: 185, code: 1_690, network: 1_500 }, false);
    expect([from, to]).toEqual([0.5, ALMOST]);
    expect(takes).toBeGreaterThan(500);
  });
});
