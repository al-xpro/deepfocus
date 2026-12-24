import * as THREE from "three/webgpu";
import { clamp, dFdx, dFdy, dot, exp, float, floor, Fn, fract, If, length, Loop, max, mix, normalize, pow, select, sin, smoothstep, sqrt, step, uniform, uniformArray, vec2, vec3, vec4 } from "three/tsl";
import { MAX_RINGS } from "../fx/waterPools";
import { ICE_LOBES } from "../ice";
import { landSnow } from "../models";
import { SPOTS } from "../placements";
import { frontArcPosition } from "../random";
import { hash2, live, luma, noise, type Node } from "../nodes";

// What's on the water besides its waves:
//
// - Ripples from a splash or a gull: a packet of a few crests behind a front that
//   slows as it spreads, so it melts into the sea instead of being stamped on it.
// - Rain: tiny rings near the viewer, one drop per cell, each on its own clock.
// - Ice: winter's frozen bay, drift ice: floes, the smaller ones between them, and brash.
// - Summer's foam: long, lacy lines along the current, drifting with it.
// - Plankton: on summer nights, blue light where the water moves.

const shores = [SPOTS.cliffRock, SPOTS.seaStacks, SPOTS.seaStacksSmall].map((placement) => {
  const at = frontArcPosition(placement.radius, placement.angle, placement.y);
  return { x: at.x, z: at.z, radius: placement.halfExtent * placement.scale };
});

/** The snow settling on the land settles on the ice too. */
export const snowfall = live(landSnow);

/**
 * Ice in the light, the same for the frozen bay and for what drifts (SeasonDrift.tsx):
 * lit by the sky and the sun or the moon alone, so it's as dark as its sea at night and
 * under a storm. `height`, how far out of the water; `snowy`, 0 bare … 1 under snow.
 */
export const iceLight = ({ height, snowy, relief, view, ambient, sun, sunWay }: Record<"height" | "snowy" | "relief" | "view" | "ambient" | "sun" | "sunWay", Node>): Node => {
  const light = sun.mul(max(dot(relief, sunWay), 0)).toVar();
  const sky = mix(ambient, vec3(luma(ambient)), 0.35).toVar();
  // Bare, it's grey and lets the sea through; under snow, nearly white. Its edge is wet, and darker.
  const bare = mix(vec3(0.24, 0.33, 0.37), vec3(0.46, 0.54, 0.57), smoothstep(0.1, 0.6, height));
  const face = mix(bare, vec3(0.74, 0.775, 0.8), snowy);
  // The low places between hummocks see less of the sky.
  const open = smoothstep(-0.05, 0.55, height).mul(0.45).add(0.55);
  // A wet, glazed sheen at a low angle, where there's no snow.
  const sheen = sky.mul(pow(max(dot(relief, view), 0).oneMinus(), 5)).mul(snowy.oneMinus()).mul(0.5);
  return face.mul(sky.mul(open).add(light)).add(sheen);
};

/** Irregular plates (a Voronoi net): x, how far in from the edge (0 at it, about 1 in the middle); y and z, the plate's own random numbers. */
const plates: Node = Fn(([p]: Node[]) => {
  const cell = floor(p).toVar();
  const within = fract(p).toVar();
  const first = float(8).toVar();
  const second = float(8).toVar();
  const nearest = cell.toVar();
  for (let y = -1; y <= 1; y++) {
    for (let x = -1; x <= 1; x++) {
      const g = vec2(x, y);
      const r = g.add(hash2(cell.add(g))).sub(within).toVar();
      const d = dot(r, r).toVar();
      If(d.lessThan(first), () => {
        second.assign(first);
        first.assign(d);
        nearest.assign(cell.add(g));
      }).ElseIf(d.lessThan(second), () => {
        second.assign(d);
      });
    }
  }
  return vec3(sqrt(second).sub(sqrt(first)), hash2(nearest.mul(1.37).add(5.7)));
});

export class SeaExtras {
  /** x, z, the front's radius, its strength. */
  readonly rings = Array.from({ length: MAX_RINGS }, () => new THREE.Vector4());
  readonly ringing = uniform(0);
  readonly rain = uniform(0);
  readonly clock = uniform(0);
  readonly frozen = uniform(0);
  readonly foam = uniform(0);
  /** How far the current has carried the water, and the way it flows. */
  readonly drift = uniform(new THREE.Vector2());
  readonly flow = uniform(new THREE.Vector2(1, 0));
  /** The plankton's light, already divided by the exposure (it's light, not a reflection). */
  readonly glow = uniform(0);
  readonly iceSun = uniform(new THREE.Vector3());
  readonly iceSunWay = uniform(new THREE.Vector3(0, 1, 0));
  private readonly ringNodes: Node = uniformArray(this.rings);

  /** The slope the spreading rings add. */
  ripples(at: Node): Node {
    return Fn(() => {
      const sum = vec2(0).toVar();
      If((this.ringing as Node).greaterThan(0), () => {
        Loop(MAX_RINGS, ({ i }: { i: Node }) => {
          const ring = this.ringNodes.element(i).toVar();
          const offset = at.sub(ring.xy).toVar();
          const d = length(offset).toVar();
          const inside = ring.z.sub(d).toVar();
          const width = ring.z.mul(0.28).add(1.5).toVar();
          const x = inside.sub(width).div(width).toVar();
          const crest = sin(inside.mul(6.2832).div(ring.z.mul(0.06).add(2.4))).mul(exp(x.mul(x).negate())).mul(ring.w);
          sum.addAssign(offset.div(max(d, 0.001)).mul(crest).mul(step(x.abs(), 3)));
        });
      });
      return sum;
    })();
  }

  rainRings(at: Node, distance: Node): Node {
    return Fn(() => {
      const sum = vec2(0).toVar();
      const rain = this.rain as Node;
      If(rain.greaterThan(0.001).and(distance.lessThan(240)), () => {
        for (const [layer, size] of [[0, 2.6], [1, 3.9]]) {
          const p = at.div(size).add(layer * 17.31).toVar();
          const h = hash2(floor(p).add(layer * 41.7)).toVar();
          const t = fract((this.clock as Node).mul(h.x.mul(0.6).add(0.8)).add(h.y.mul(7))).toVar();
          const offset = fract(p).sub(0.5).sub(h.sub(0.5).mul(0.4)).toVar();
          const d = length(offset).toVar();
          const from = d.sub(t.mul(0.42)).toVar();
          const ring = sin(from.mul(48)).mul(smoothstep(0, 0.1, from.abs()).oneMinus());
          sum.addAssign(offset.div(max(d, 1e-3)).mul(ring).mul(t.oneMinus().mul(t.oneMinus())).mul(step(h.y, rain.mul(1.05))));
        }
        sum.mulAssign(smoothstep(50, 240, distance).oneMinus());
      });
      return sum;
    })();
  }

  /**
   * The frozen sea at a point, for a pixel this wide (metres): x, ice (0 … 1); y, how
   * high it stands out of the water; z, how much snow lies on it; w, the ledge of
   * clear ice under the water at its edge.
   *
   * Drift ice, as the wind breaks it: big floes, smaller ones filling the leads
   * between them, and brash, the rubble they grind off each other. Their edges are
   * worn, no two alike (one even net of cells read as a drawing).
   */
  ice(at: Node, pixel: Node): Node {
    return Fn(() => {
      const found = vec4(0).toVar();
      const frozen = this.frozen as Node;
      If(frozen.greaterThan(0.001), () => {
        const inside = float(-1e5).toVar();
        for (const lobe of ICE_LOBES) inside.assign(max(inside, float(lobe.radius).sub(length(at.sub(vec2(lobe.x, lobe.z))))));
        inside.addAssign(noise(at.div(150)).sub(0.5).mul(130).add(noise(at.div(38)).sub(0.5).mul(56)).sub(frozen.oneMinus().mul(380)));
        If(inside.greaterThan(-110), () => {
          const pack = smoothstep(-110, 70, inside).toVar();
          // Worn edges: the whole net bent by wide and fine noise.
          const bend = (scale: number, by: number) => vec2(noise(at.div(scale).add(3.1)), noise(at.div(scale).add(31.7))).sub(0.5).mul(by);
          const worn = at.add(bend(17, 13)).add(bend(4.1, 3.4)).add(bend(1.1, 0.8)).toVar();
          const soft = max(pixel.mul(1.1), 0.12).toVar();
          const left = float(1).toVar();
          const lay = (size: number, from: number, most: number, narrow: number, wide: number, thick: number) => {
            const cell = plates(worn.div(size).add(from)).toVar();
            const there = step(cell.y, pack.mul(most));
            // Metres in from the plate's edge; the lead around it, wider toward the open sea.
            const gap = mix(float(wide), float(narrow), pack).mul(cell.z.mul(0.9).add(0.55));
            const within = cell.x.mul(size * 0.55).sub(gap).toVar();
            const plate = smoothstep(0, soft, within).mul(there).mul(left).toVar();
            // Rounded shoulders, a ridge pushed up where floes have pressed together, a hummocky top.
            const shoulder = smoothstep(0, thick * 1.6, within);
            const ridge = smoothstep(0.2, 1, within).mul(smoothstep(1.2, 3.4, within).oneMinus()).mul(noise(at.div(2.7).add(from))).mul(0.55);
            const high = shoulder.mul(cell.z.mul(0.5).add(0.6)).add(ridge).mul(thick);
            const powder = smoothstep(0.3, 0.72, noise(at.div(13).add(cell.y.mul(40))).mul(0.55).add(noise(at.div(3.3)).mul(0.3)).add(cell.z.sub(0.42).mul(0.75))).mul(smoothstep(0.3, 2.2, within));
            const ledge = smoothstep(-1.9, -0.05, within).mul(there).mul(left).mul(plate.oneMinus());
            found.assign((vec4 as Node)(found.x.add(plate), found.y.add(high.mul(plate)), mix(found.z, powder, plate), max(found.w, ledge.mul(0.55 + thick * 0.4))));
            left.mulAssign(plate.oneMinus());
          };
          lay(40, 0, 0.8, 0.3, 5, 0.7);
          lay(12.5, 7.3, 0.97, 0.2, 2.2, 0.46);
          // Too fine to draw far off.
          If(pixel.lessThan(1.6), () => lay(2.9, 19.1, 0.82, 0.12, 0.7, 0.26));
          // Hoarfrost and wind-scour, close up.
          found.y.addAssign(found.x.mul(noise(at.mul(1.7)).mul(0.07).add(noise(at.mul(5.3)).mul(0.025))).mul(smoothstep(0.15, 0.6, pixel).oneMinus()));
        });
      });
      return found;
    })();
  }

  /** Summer's foam at a point, 0 … 1: windrows, broken here and there, bright filaments with the sea showing through. */
  private lines(at: Node, distance: Node): Node {
    const p = at.sub(this.drift).toVar();
    const flow = this.flow as Node;
    // Warped, so the lines wander and bend instead of running ruler-straight.
    const q = p.add(vec2(noise(p.div(45)), noise(p.div(45).add(17))).sub(0.5).mul(38)).toVar();
    const along = dot(q, flow).toVar();
    const across = dot(q, vec2(flow.y.negate(), flow.x));
    const lane = across.add(noise(vec2(along.div(160), across.div(300))).sub(0.5).mul(70)).div(70).toVar();
    const id = floor(lane).toVar();
    const row = fract(lane).sub(0.5).abs().mul(70);
    const width = noise(vec2(along.div(35), id.mul(3.1))).mul(1.5).add(0.4).toVar();
    const line = smoothstep(width.mul(0.3), width, row).oneMinus();
    const broken = smoothstep(0.45, 0.72, noise(vec2(along.div(30), id.mul(7.7)).add(11)));
    const ridge = (scale: number, from: number) => noise(p.div(scale).add(from)).mul(2).sub(1).abs().oneMinus();
    const lace = mix(pow(ridge(1.3, 0), 4).mul(0.75).add(pow(ridge(0.55, 7.3), 5).mul(0.45)), float(0.32), smoothstep(80, 400, distance));
    const near = smoothstep(30, 70, distance).mul(smoothstep(300, 700, distance).oneMinus());
    return clamp(line.mul(broken).mul(lace), 0, 1).mul(this.foam).mul(0.4).mul(near);
  }

  /** Plankton's light: sparks on the crests, drifting milky patches, the surf at the rocks, where waves break, the rain's rings. */
  private plankton(at: Node, distance: Node, crest: Node, rain: Node, breaking: Node): Node {
    const p = at.sub(this.drift).toVar();
    const clock = this.clock as Node;
    const spot = p.div(1.7).toVar();
    const h = hash2(floor(spot).add(13.7)).toVar();
    const offset = fract(spot).sub(0.5).sub(h.sub(0.5).mul(0.6));
    const flash = step(h.x, 0.4).mul(pow(max(0, sin(clock.mul(h.y.mul(1.3).add(0.5)).add(h.y.mul(40)))), 14));
    const spark = smoothstep(0, 0.24, length(offset)).oneMinus().mul(flash).mul(smoothstep(0.2, 0.6, crest)).mul(smoothstep(90, 260, distance).oneMinus());
    const milky = smoothstep(0.5, 0.85, noise(p.div(60).add(vec2(clock.mul(0.004), 0)))).mul(smoothstep(0.2, 0.75, crest).mul(0.65).add(0.35)).mul(smoothstep(150, 450, distance).oneMinus());
    const shore = float(1e5).toVar();
    for (const { x, z, radius } of shores) shore.assign(shore.min(length(at.sub(vec2(x, z))).sub(radius)));
    const surf = smoothstep(2, 26, shore).oneMinus().mul(smoothstep(-8, 1, shore))
      .mul(sin(clock.mul(0.9).sub(shore.mul(0.35)).add(noise(at.div(9)).mul(6))).mul(0.275).add(0.725))
      .mul(smoothstep(0.3, 0.7, noise(at.div(6).add(clock.mul(0.05)))));
    const drops = clamp(length(rain).mul(this.rain), 0, 1).mul(0.4);
    const light = spark.mul(2.2).add(milky.mul(0.1)).add(surf.mul(0.9)).add(drops).add(breaking.mul(1.4)).mul(smoothstep(300, 900, distance).oneMinus());
    return vec3(0.06, 0.55, 1).mul(light).mul(this.glow);
  }

  /** The water's color with all of it laid over. */
  over(color: Node, { rest, distance, ice, rain, slope, foam, ambient, view }: Record<"rest" | "distance" | "ice" | "rain" | "slope" | "foam" | "ambient" | "view", Node>): Node {
    // The ice's relief, from how its height changes across the pixel (asked for outside any branch).
    const acrossX = (dFdx(rest) as Node).toVar();
    const acrossY = (dFdy(rest) as Node).toVar();
    const riseX = (dFdx(ice.y) as Node).toVar();
    const riseY = (dFdy(ice.y) as Node).toVar();
    const area = acrossX.x.mul(acrossY.y).sub(acrossX.y.mul(acrossY.x)).toVar();
    const tilt: Node = (vec2 as Node)(riseX.mul(acrossY.y).sub(riseY.mul(acrossX.y)), riseY.mul(acrossX.x).sub(riseX.mul(acrossY.x))).div(select(area.abs().lessThan(1e-7), float(1e-7), area));
    const relief: Node = (normalize as Node)(vec3(clamp(tilt.x, -0.8, 0.8).negate(), 1, clamp(tilt.y, -0.8, 0.8).negate())).toVar();
    return Fn(() => {
      const c = color.toVar();
      If((this.foam as Node).greaterThan(0.001).and(distance.lessThan(700)), () => {
        const light = vec3(0.93, 0.95, 0.96).mul(ambient.mul(1.05).add((this.iceSun as Node).mul(0.5)));
        c.assign(mix(c, light, this.lines(rest, distance)));
      });
      If((this.glow as Node).greaterThan(0.001).and(distance.lessThan(900)), () => {
        c.addAssign(this.plankton(rest, distance, clamp(length(slope).mul(4), 0, 1), rain, foam));
      });
      If(ice.x.add(ice.w).greaterThan(0.001), () => {
        const sun = this.iceSun as Node;
        // Under the water at its edge, clear ice glows a pale green-blue.
        c.assign(mix(c, vec3(0.05, 0.2, 0.22).mul(ambient.add(sun.mul(max(dot(relief, this.iceSunWay), 0)))), ice.w.mul(0.75)));
        const snowy = max(ice.z, (snowfall as Node).mul(0.9)).toVar();
        const lit = iceLight({ height: ice.y, snowy, relief, view, ambient, sun, sunWay: this.iceSunWay });
        c.assign(mix(c, lit, ice.x.mul(mix(float(0.84), float(0.98), snowy))));
      });
      return c;
    })();
  }

}
