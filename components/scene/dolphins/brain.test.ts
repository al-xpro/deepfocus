import { describe, expect, it } from "vitest";
import { createSeededRandom } from "../random";
import { createPod, formationSlot, GRAVITY, LEAP_HEIGHT, ROLL_PEAK, ROLL_TIME, stepDolphin, stepPod, type Dolphin, type World } from "./brain";

const DT = 1 / 60;

function makeWorld(overrides: Partial<World> = {}): World {
  return {
    time: 0,
    daylight: 1,
    reducedMotion: false,
    obstacles: [{ x: 600, z: -600, radius: 180 }],
    minRadius: 120,
    maxRadius: 2000,
    ...overrides,
  };
}

function simulate(seconds: number, world: World, seed = 7, onStep?: (pod: Dolphin[]) => void) {
  const random = createSeededRandom(seed);
  const pod = createPod(3, world, random);
  const counts = { exit: 0, entry: 0, breath: 0 };
  const events = {
    exit: () => counts.exit++,
    entry: () => counts.entry++,
    breath: () => counts.breath++,
  };
  for (let t = 0; t < seconds; t += DT) {
    world.time += DT;
    stepPod(pod, world, DT, random, events);
    onStep?.(pod);
  }
  return { pod, counts };
}

describe("a leap", () => {
  it("follows a ballistic arc to its planned height and lands after 2·v₀/g", () => {
    const world = makeWorld();
    const random = createSeededRandom(1);
    const [d] = createPod(1, world, random);
    d.phase = "airborne";
    d.phaseTime = 0;
    d.y = 0;
    d.kind = "leap";
    d.leapsLeft = 1;
    d.speed = 60;
    d.vy = Math.sqrt(2 * GRAVITY * LEAP_HEIGHT.leap);
    const v0 = d.vy;

    let apex = 0;
    let flight = 0;
    while (d.phase === "airborne" && flight < 10) {
      stepDolphin(d, [d], world, DT, random);
      flight += DT;
      apex = Math.max(apex, d.y);
    }

    expect(apex).toBeGreaterThan(LEAP_HEIGHT.leap - 0.3);
    expect(apex).toBeLessThanOrEqual(LEAP_HEIGHT.leap + 0.01);
    expect(flight).toBeCloseTo((2 * v0) / GRAVITY, 1);
    expect(d.phase).toBe("dive");
  });

  it("points the nose along the velocity: up on the way up, down on the way down", () => {
    const world = makeWorld();
    const random = createSeededRandom(2);
    const [d] = createPod(1, world, random);
    Object.assign(d, { phase: "airborne", y: 0, speed: 60, leapsLeft: 1, vy: Math.sqrt(2 * GRAVITY * 13) });
    stepDolphin(d, [d], world, DT, random);
    expect(d.pitch).toBeGreaterThan(0.3);
    while (d.vy > -10) stepDolphin(d, [d], world, DT, random);
    expect(d.pitch).toBeLessThan(-0.1);
  });
});

describe("leaving the water", () => {
  it("sweeps up and out on one smooth curve: no jump in height, speed or angle at the surface", () => {
    const world = makeWorld();
    const random = createSeededRandom(4);
    const [d] = createPod(1, world, random);
    let worstStep = 0;
    let worstTurn = 0;
    let lowest = 0;
    let exits = 0;
    let previous = { y: d.y, pitch: d.pitch, phase: d.phase };
    for (let t = 0; t < 240 && exits < 6; t += DT) {
      world.time += DT;
      stepDolphin(d, [d], world, DT, random, { exit: () => exits++ });
      worstStep = Math.max(worstStep, Math.abs(d.y - previous.y));
      if (previous.phase !== "cruise" || d.phase !== "cruise") worstTurn = Math.max(worstTurn, Math.abs(d.pitch - previous.pitch));
      if (d.phase === "burst") lowest = Math.min(lowest, d.y);
      previous = { y: d.y, pitch: d.pitch, phase: d.phase };
    }
    expect(exits).toBeGreaterThan(2);
    // The fastest it moves is about the breach's launch speed: under a frame's worth of it.
    expect(worstStep).toBeLessThan(Math.sqrt(2 * GRAVITY * LEAP_HEIGHT.breach) * DT * 1.2);
    expect(worstTurn).toBeLessThan(0.12);
    // The run-up dips below cruising depth, but not far.
    expect(lowest).toBeGreaterThan(-16);
  });

  it("throws a breach onto its side, and keeps a leap nearly upright", () => {
    const world = makeWorld();
    const random = createSeededRandom(8);
    const [d] = createPod(1, world, random);
    for (const [kind, twist] of [["breach", 1.4], ["leap", 0.2]] as const) {
      Object.assign(d, { phase: "airborne", kind, twist, bank: 0, y: 0, speed: 60, leapsLeft: 1, vy: Math.sqrt(2 * GRAVITY * LEAP_HEIGHT[kind]) });
      while (d.phase === "airborne") stepDolphin(d, [d], world, DT, random);
      expect(Math.abs(d.bank)).toBeGreaterThan(Math.abs(twist) * 0.8);
      expect(Math.abs(d.bank)).toBeLessThan(Math.abs(twist) * 1.05);
    }
  });
});

describe("a breath", () => {
  it("rolls up through the surface, nose up then down, and back under", () => {
    const world = makeWorld({ reducedMotion: true });
    const random = createSeededRandom(6);
    const [d] = createPod(1, world, random);
    d.breathAt = world.time + 1;
    let top = -Infinity;
    let noseUp = 0;
    let noseDown = 0;
    let breaths = 0;
    for (let t = 0; t < 1 + ROLL_TIME + 2; t += DT) {
      world.time += DT;
      stepDolphin(d, [d], world, DT, random, { breath: () => breaths++ });
      top = Math.max(top, d.y);
      noseUp = Math.max(noseUp, d.pitch);
      noseDown = Math.min(noseDown, d.pitch);
    }
    expect(breaths).toBe(1);
    expect(top).toBeCloseTo(ROLL_PEAK, 1);
    expect(noseUp).toBeGreaterThan(0.08);
    expect(noseDown).toBeLessThan(-0.08);
    expect(d.y).toBeLessThan(-3);
  });
});

describe("the pod", () => {
  it("never leaps under reduced motion", () => {
    const { counts } = simulate(300, makeWorld({ reducedMotion: true }));
    expect(counts.exit).toBe(0);
  });

  it("leaps by day, and much less at night", () => {
    const day = simulate(600, makeWorld({ daylight: 1 })).counts.exit;
    const night = simulate(600, makeWorld({ daylight: 0 })).counts.exit;
    expect(day).toBeGreaterThan(10);
    expect(night).toBeLessThan(day / 2);
  });

  it("meets the water once for every time it leaves it", () => {
    const { pod, counts } = simulate(600, makeWorld());
    const inTheAir = pod.filter((d) => d.phase === "airborne").length;
    expect(counts.entry).toBe(counts.exit - inTheAir);
  });

  it("keeps out of obstacles and inside its range", () => {
    const world = makeWorld();
    let worstObstacle = Infinity;
    let farthest = 0;
    simulate(900, world, 11, (pod) => {
      for (const d of pod) {
        for (const o of world.obstacles) worstObstacle = Math.min(worstObstacle, Math.hypot(d.x - o.x, d.z - o.z) - o.radius);
        farthest = Math.max(farthest, Math.hypot(d.x, d.z));
      }
    });
    expect(worstObstacle).toBeGreaterThan(0);
    expect(farthest).toBeLessThan(world.maxRadius * 1.05);
  });

  it("leans into its turns, never out of them", () => {
    let into = 0;
    let out = 0;
    simulate(300, makeWorld({ reducedMotion: true }), 5, (pod) => {
      for (const d of pod) {
        if (Math.abs(d.turnRate) < 0.15 || Math.abs(d.bank) < 0.05) continue;
        if (Math.sign(d.bank) === Math.sign(d.turnRate)) into++;
        else out++;
      }
    });
    expect(into).toBeGreaterThan(100);
    expect(out / (into + out)).toBeLessThan(0.1);
  });

  it("keeps to the water in view when it knows where the viewer looks", () => {
    const eye = { bearing: 0, x: 0, z: 90 };
    const world = makeWorld({ view: eye, maxRadius: 800 });
    let inView = 0;
    let all = 0;
    simulate(600, world, 9, (pod) => {
      for (const d of pod) {
        if (d.phase !== "airborne") continue;
        all++;
        const bearing = Math.atan2(d.x - eye.x, -(d.z - eye.z));
        if (Math.abs(bearing) < 0.9) inView++;
      }
    });
    expect(all).toBeGreaterThan(100);
    expect(inView / all).toBeGreaterThan(0.7);
  });

  it("breathes at the surface", () => {
    expect(simulate(120, makeWorld()).counts.breath).toBeGreaterThan(3);
  });

  it("is deterministic for a seed", () => {
    const a = simulate(60, makeWorld(), 42).pod.map((d) => [d.x, d.y, d.z]);
    const b = simulate(60, makeWorld(), 42).pod.map((d) => [d.x, d.y, d.z]);
    expect(a).toEqual(b);
  });
});

describe("pod leaps", () => {
  it("keeps the followers in formation beside the leader nearly all the time", () => {
    const world = makeWorld({ reducedMotion: true });
    const offsets: number[] = [];
    simulate(300, world, 3, (pod) => {
      if (world.time < 20) return; // time to gather
      for (const d of pod.slice(1)) {
        const [x, z] = formationSlot(d, pod[0]);
        offsets.push(Math.hypot(d.x - x, d.z - z));
      }
    });
    offsets.sort((a, b) => a - b);
    // Sharp turns open the formation for a moment; it closes again.
    expect(offsets[Math.floor(offsets.length * 0.5)]).toBeLessThan(25);
    expect(offsets[Math.floor(offsets.length * 0.95)]).toBeLessThan(90);
  });

  it("leaves the water together: the whole pod within a fifth of a second", () => {
    const world = makeWorld();
    const random = createSeededRandom(21);
    const pod = createPod(3, world, random);
    const exits: Array<{ id: number; time: number }> = [];
    const events = { exit: (d: Dolphin) => exits.push({ id: d.id, time: world.time }) };
    for (let t = 0; t < 600; t += DT) {
      world.time += DT;
      stepPod(pod, world, DT, random, events);
    }
    const together = exits.filter((e) => e.id === 0).filter((lead) =>
      [1, 2].every((id) => exits.some((e) => e.id === id && Math.abs(e.time - lead.time) < 0.2))
    );
    expect(together.length).toBeGreaterThan(3);
  });

  it("stays out of sight when the world isn't calm: no leaps, no breaths at the surface", () => {
    const world = makeWorld({ calm: false });
    let highest = -Infinity;
    const { counts } = simulate(300, world, 5, (pod) => {
      if (world.time < 6) return; // time to sink from wherever it was
      for (const d of pod) highest = Math.max(highest, d.y);
    });
    expect(counts.exit).toBe(0);
    expect(counts.breath).toBe(0);
    expect(highest).toBeLessThan(-2.5);
  });

  it("keeps clear of a spot to avoid (gulls on the water)", () => {
    const spot = { x: 0, z: -500, radius: 30 };
    const world = makeWorld({ obstacles: [spot], minRadius: 150, maxRadius: 800, view: { bearing: 0, x: 0, z: 0 } });
    let closest = Infinity;
    simulate(400, world, 9, (pod) => {
      for (const d of pod) closest = Math.min(closest, Math.hypot(d.x - spot.x, d.z - spot.z));
    });
    expect(closest).toBeGreaterThan(spot.radius + 20);
  });
});
