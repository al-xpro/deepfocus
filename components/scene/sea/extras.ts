import * as THREE from "three/webgpu";
import { clamp, dot, exp, float, floor, Fn, fract, If, length, Loop, max, mix, normalize, pow, sin, smoothstep, sqrt, step, uniform, uniformArray, vec2, vec3 } from "three/tsl";
import { MAX_RINGS } from "../fx/waterPools";
import { ICE_LOBES, ICE_OPACITY, ICE_TINTS } from "../ice";
import { SPOTS } from "../placements";
import { frontArcPosition } from "../random";
import { hash2, luma, noise, type Node } from "../nodes";

// What's on the water besides its waves:
//
// - Ripples from a splash or a gull: a packet of a few crests behind a front that
//   slows as it spreads, so it melts into the sea instead of being stamped on it.
// - Rain: tiny rings near the viewer, one drop per cell, each on its own clock.
// - Ice: winter's frozen bay, plates breaking into floes toward its edge.
// - Summer's foam: long, lacy lines along the current, drifting with it.
// - Plankton: on summer nights, blue light where the water moves.

const shores = [SPOTS.cliffRock, SPOTS.seaStacks, SPOTS.seaStacksSmall].map((placement) => {
  const at = frontArcPosition(placement.radius, placement.angle, placement.y);
  return { x: at.x, z: at.z, radius: placement.halfExtent * placement.scale };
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

  /** The frozen sea at a point: x, ice (0 … 1); y, the plate's rim; z, the plate's own random value. */
  ice(at: Node): Node {
    return Fn(() => {
      const found = vec3(0).toVar();
      const frozen = this.frozen as Node;
      If(frozen.greaterThan(0.001), () => {
        const inside = float(-1e5).toVar();
        for (const lobe of ICE_LOBES) inside.assign(max(inside, float(lobe.radius).sub(length(at.sub(vec2(lobe.x, lobe.z))))));
        inside.addAssign(noise(at.div(160)).sub(0.5).mul(100).add(noise(at.div(42)).sub(0.5).mul(40)).sub(frozen.oneMinus().mul(380)));
        If(inside.greaterThan(-70), () => {
          // Floes: Voronoi cells about 21 units across.
          const p = at.div(21).toVar();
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
          const edge = sqrt(second).sub(sqrt(first)).toVar();
          const own = hash2(nearest.mul(1.37)).x.toVar();
          // Deep inside, plates with thin seams of new ice; toward the edge, floes, fewer and fewer.
          const pack = smoothstep(-70, 50, inside).toVar();
          const present = step(own, pack.mul(1.25).sub(0.1)).toVar();
          const gap = mix(float(0.26), float(0.025), pack).toVar();
          const floe = present.mul(smoothstep(gap, gap.add(0.05), edge)).toVar();
          found.assign(vec3(max(floe, present.mul(pack).mul(0.6)), floe.mul(smoothstep(gap.add(0.04), gap.add(0.16), edge).oneMinus()), own));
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
  over(color: Node, { rest, distance, ice, rain, slope, foam, ambient, normal }: Record<"rest" | "distance" | "ice" | "rain" | "slope" | "foam" | "ambient" | "normal", Node>): Node {
    return Fn(() => {
      const c = color.toVar();
      If((this.foam as Node).greaterThan(0.001).and(distance.lessThan(700)), () => {
        const light = vec3(0.93, 0.95, 0.96).mul(ambient.mul(1.05).add((this.iceSun as Node).mul(0.5)));
        c.assign(mix(c, light, this.lines(rest, distance)));
      });
      If((this.glow as Node).greaterThan(0.001).and(distance.lessThan(900)), () => {
        c.addAssign(this.plankton(rest, distance, clamp(length(slope).mul(4), 0, 1), rain, foam));
      });
      If(ice.x.greaterThan(0), () => {
        // Clear ice the color of the water it floats in, each plate a little lighter or
        // darker, paler along its rim, lit by the sky and the sun; the sea shows through.
        const [a, b, d] = ICE_TINTS.map((hex) => {
          const t = new THREE.Color(hex);
          return vec3(t.r, t.g, t.b) as Node;
        });
        const tint = mix(mix(a, b, step(0.34, ice.z)), d, step(0.67, ice.z)).mul(fract(ice.z.mul(7.13)).mul(0.17).add(0.88)).toVar();
        tint.assign(mix(tint, vec3(0.84, 0.92, 0.95), ice.y.mul(0.4)));
        const facing = normalize(vec3(noise(rest.div(5)).sub(0.5).mul(0.3), 1, noise(rest.div(19)).sub(0.5).mul(0.3)).add(normal.mul(0.2)));
        const sky = mix(vec3(luma(ambient)), ambient, 0.45).mul(vec3(0.9, 0.96, 1));
        const lit = tint.mul(sky.mul(1.1).add((this.iceSun as Node).mul(max(dot(facing, this.iceSunWay), 0))));
        c.assign(mix(c, lit, ice.x.mul(ICE_OPACITY)));
      });
      return c;
    })();
  }

}
