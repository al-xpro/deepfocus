import * as THREE from "three/webgpu";
import { clamp, dot, exp, float, floor, Fn, fract, If, max, mix, normalize, normalWorld, positionWorld, pow, sin, smoothstep, texture, uniform, vec2, vec3, vec4 } from "three/tsl";
import { noise, type Node } from "../nodes";
import { cellsOf, decode, exposure, FAR, shores, SURGE, SWELL_WAY, type ShoreName } from "./shore";

// Surf, in the shaders: foam and breakers on the water (sea.ts), wet rock, white water
// and the swash on the sand (landMaterial.ts). Everything moves with one surge (shore.ts).

export const surf = {
  clock: uniform(0),
  /** How strong the sea comes in: a little in a calm (there's always swell) … 1 in a gale; none under ice. */
  power: uniform(0.3),
  /** Plankton's light in it, on summer nights (extras.ts). */
  glow: uniform(0),
  /** 0 under a blue sky … 1 under a deck: the water goes as grey as its sky. */
  grey: uniform(0),
};

const REGIONS: ShoreName[] = ["stacks", "beach"];

/** The waterlines' map as a texture, side by side: the distance, the way out to sea, how exposed. */
const map = (() => {
  const fields = REGIONS.map((name) => shores.fields[name]);
  const width = fields.reduce((sum, field) => sum + field.nx, 0);
  const height = Math.max(...fields.map((field) => field.nz));
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([255, 128, 128, 0], i);
  let from = 0;
  const places = fields.map((field, f) => {
    const cells = cellsOf(REGIONS[f]);
    const at = (i: number, j: number) => decode(cells[Math.min(field.nz - 1, Math.max(0, j)) * field.nx + Math.min(field.nx - 1, Math.max(0, i))]);
    for (let j = 0; j < field.nz; j++) {
      for (let i = 0; i < field.nx; i++) {
        const gx = at(i + 2, j) - at(i - 2, j), gz = at(i, j + 2) - at(i, j - 2);
        const long = Math.hypot(gx, gz) || 1;
        const exposed = exposure(gx / long, gz / long);
        data.set([cells[j * field.nx + i], 127.5 + (127.5 * gx) / long, 127.5 + (127.5 * gz) / long, 255 * exposed], (j * width + from + i) * 4);
      }
    }
    const place = { ...field, from };
    from += field.nx;
    return place;
  });
  const image = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  image.minFilter = image.magFilter = THREE.LinearFilter;
  image.needsUpdate = true;
  return { image, width, height, places };
})();

/** At a point on the water: x, metres to the waterline; y and z, the way out to sea; w, how exposed the shore is. */
const shoreAt: Node = Fn(([p]: Node[]) => {
  const found = vec4(FAR, 0, 0, 0).toVar();
  for (const { x0, z0, step, nx, nz, from } of map.places) {
    const cell = p.sub(vec2(x0, z0)).div(step).toVar();
    If(cell.x.greaterThan(0).and(cell.y.greaterThan(0)).and(cell.x.lessThan(nx - 1)).and(cell.y.lessThan(nz - 1)), () => {
      const read: Node = (texture(map.image, cell.add(vec2(from + 0.5, 0.5)).div(vec2(map.width, map.height))) as Node).level(0).toVar();
      found.assign(vec4(read.x.mul(FAR - decode(0)).add(decode(0)), read.yz.mul(2).sub(1), read.w));
    });
  }
  return found;
});

/** The surge at a place (shore.ts, surgeAt), `ago` seconds back. */
const surge: Node = Fn(([p, ago]: Node[]) => {
  const clock = (surf.clock as Node).sub(ago);
  const phase = dot(p, vec2(SWELL_WAY.x, SWELL_WAY.y)).mul(SURGE.k).sub(clock.mul(SURGE.omega)).add(sin(p.x.mul(0.071).add(1.7)).mul(1.1)).add(sin(p.y.mul(0.083).add(p.x.mul(0.037))).mul(0.9));
  const set = sin(clock.mul(SURGE.set).add(p.x.mul(0.011))).mul(0.28).add(0.72);
  return pow(sin(phase).mul(0.5).add(0.5), 1.7).mul(set);
});

/** The breakers off the beach come this far apart, one after another, as often as the swell. */
const BREAKERS = 17;
const beat = (p: Node): Node => (surf.clock as Node).mul(SURGE.omega / (2 * Math.PI)).add(noise(p.div(46)).mul(1.5));

/**
 * Surf on the water at a point: x, foam (0 … 1); y and z, the slope it adds; w, how near
 * the land is, stirred by it (1 at its foot, fading out to sea).
 *
 * Off the rocks the water is deep: each surge climbs them and pours back, a collar of
 * foam widens and frays, and ripples run back out to sea. Off the beach it shoals: the
 * swell rears into lines of breakers, foam trailing behind each.
 */
export const surfOn: Node = Fn(([p, pixel]: Node[]) => {
  const out = vec4(0).toVar();
  const power = surf.power as Node;
  const shore = shoreAt(p).toVar();
  const d = shore.x.toVar();
  If(d.lessThan(FAR - 4).and(power.greaterThan(0.001)), () => {
    const clock = surf.clock as Node;
    If(p.x.lessThan(shores.fields.beach.x0), () => {
      const rough = noise(p.div(4.3).add(clock.mul(0.09))).toVar();
      const fine = noise(p.div(1.3).sub(clock.mul(0.13))).toVar();
      const rise = surge(p, float(0)).mul(shore.w).toVar();
      const past = surge(p, float(1.7)).mul(shore.w).toVar();
      const reach = max(rise, past.mul(0.85)).mul(power.mul(11).add(1.4)).add(power.mul(2.4).add(0.5)).toVar();
      // Ragged: tongues of it reach out, and in a calm it's only lace.
      const collar = smoothstep(reach.mul(0.1), reach, d.add(rough.sub(0.5).mul(power.mul(6).add(3))).add(fine.sub(0.5).mul(1.6))).oneMinus().mul(power.mul(0.5).add(0.42)).mul(fine.mul(0.5).add(max(rise, past).mul(0.5)).add(0.4));
      // What earlier surges left, drawn out in lines that ride the backwash.
      const lines = pow(sin(d.mul(0.55).sub(clock.mul(0.8)).add(rough.mul(7)).add(fine.mul(1.5))).mul(0.5).add(0.5), 2.5);
      const left = lines.mul(exp(d.div(power.mul(17).add(3.5)).negate())).mul(shore.w).mul(power.mul(0.85).add(0.14));
      const ripple = sin(d.mul(1.25).sub(clock.mul(2.4)).add(rough.mul(2))).mul(exp(d.div(-9))).mul(power.mul(0.13).add(0.03)).mul(shore.w).mul(smoothstep(0.6, 2.4, pixel).oneMinus());
      out.assign((vec4 as Node)(clamp(collar.add(left), 0, 1), shore.yz.mul(ripple), exp(max(d, 0).div(-15)).mul(max(rise, past).mul(0.4).add(0.6))));
    }).Else(() => {
      const wave = d.div(BREAKERS).add(beat(p)).toVar();
      const id = floor(wave).toVar();
      const behind = fract(wave).toVar();
      const breaks = smoothstep(6, power.mul(34).add(13), d).oneMinus().toVar();
      const strong = smoothstep(power.mul(-0.35).add(0.42), 0.85, noise(p.div(23).add(id.mul(3.7)))).mul(shore.w).toVar();
      const roller = exp(behind.mul(power.mul(-3).add(7)).negate()).mul(smoothstep(0, 0.02, behind));
      const lace = noise(p.div(2.3).add(id.mul(1.7))).mul(0.5).add(0.55);
      const swash = smoothstep(0.4, 3.6, d).oneMinus().mul(0.55);
      // Its steep face looks at the beach, its back slopes away.
      const face = exp(behind.mul(-9)).sub(behind.oneMinus().mul(behind).mul(0.6)).mul(breaks).mul(power.mul(0.4).add(0.12));
      out.assign((vec4 as Node)(clamp(roller.mul(breaks).mul(strong).mul(lace).mul(1.25).add(swash.mul(lace)), 0, 1), shore.yz.mul(face).mul(smoothstep(1.5, 6, pixel).oneMinus()), exp(max(d, 0).div(-12)).mul(0.6)));
    });
  });
  return out;
});

export type ShoreKind = "rock" | "headland" | "sand";

/**
 * What the sea does to the land at this point: x, how wet it is; y, the water on it; z, how thick with foam.
 * Rock takes the surge up its face and sheds it in streams; on sand it runs up as a film
 * with a lip of foam and draws back.
 */
export const surfOnLand = (kind: ShoreKind): Node =>
  Fn(() => {
    const at = (positionWorld as Node).toVar();
    const p = at.xz;
    const y = at.y.toVar();
    const power = surf.power as Node;
    const clock = surf.clock as Node;
    const out = vec3(0).toVar();
    if (kind === "sand") {
      If(y.lessThan(0.9), () => {
        const now = fract(beat(p)).toVar();
        const run = smoothstep(0, 0.24, now).mul(smoothstep(0.3, 1, now).oneMinus());
        const high = power.mul(0.2).add(0.09).toVar();
        const level = run.mul(high).add(noise(p.div(2.6)).sub(0.5).mul(0.07)).toVar();
        const lip = smoothstep(level.sub(0.075), level.sub(0.01), y).mul(smoothstep(level, level.add(0.025), y).oneMinus());
        const film = smoothstep(level.sub(0.03), level.add(0.02), y).oneMinus().mul(smoothstep(0.5, 0.8, noise(p.div(0.9).add(clock.mul(0.12))))).mul(0.55);
        out.assign((vec3 as Node)(smoothstep(high.add(0.05), high.add(0.3), y.add(noise(p.div(5)).sub(0.5).mul(0.12))).oneMinus(), clamp(lip.mul(noise(p.div(0.7)).mul(0.5).add(0.6)).add(film), 0, 1), lip.mul(0.8)));
      });
    } else {
      const scale = kind === "headland" ? 2.4 : 1;
      const high = power.mul(3.1).add(0.55).mul(scale).toVar();
      If(y.lessThan(high.mul(1.9)).and(power.greaterThan(0.001)), () => {
        const facing = dot(normalize((normalWorld as Node).xz.add(vec2(1e-4, 0))), vec2(-SWELL_WAY.x, -SWELL_WAY.y));
        const taken = smoothstep(-0.9, 0.7, facing).mul(0.65).add(0.35).toVar();
        const along = p.x.sub(p.y).div(scale).toVar();
        const ragged = noise(vec2(along.mul(0.42), p.x.add(p.y).div(scale).mul(0.3))).toVar();
        const reach = ragged.mul(1.25).add(0.4).mul(high).mul(taken).toVar();
        const run = (scale: number, fall: number) => noise(vec2(along.mul(scale), y.div(scale > 3 ? 1.6 * Math.sqrt(kind === "headland" ? 2.4 : 1) : 2.2).add(clock.mul(fall))));
        const strands = run(1.7, 0.9).mul(0.4).add(run(4.6, 1.5).mul(0.34)).add(run(11, 2.2).mul(0.26)).toVar();
        // Solid at its foot, torn into strands toward its top.
        const up = surge(p, float(0)).mul(reach).add(0.05).toVar();
        const crash = smoothstep(0.62, 0.74, strands.mul(0.72).add(clamp(up.sub(y).div(up.mul(0.75).add(0.12)), -1, 1).mul(0.5)).add(0.2));
        // Then it streams off the rock, for a couple of seconds.
        const down = surge(p, float(2)).mul(reach).add(0.05).toVar();
        const shed = smoothstep(0.66, 0.76, strands.add(clamp(down.sub(y).div(down.mul(0.6).add(0.1)), -1, 1).mul(0.16))).mul(0.8);
        const wet = smoothstep(reach.mul(0.75), reach.mul(1.2).add(0.3), y).oneMinus();
        // Thick with foam in threads, not all over.
        const thick = smoothstep(0.42, 0.95, run(9, 1.6).mul(0.5).add(run(19, 2.8).mul(0.5))).mul(crash).mul(0.7);
        out.assign((vec3 as Node)(wet, clamp(max(crash, shed), 0, 1).mul(smoothstep(0.02, 0.12, power)), thick));
      });
    }
    return out;
  })();

/** The sea's own color, full of air: what breaks on the land is water, not paint. Paler only where it's thickest. */
const BROKEN_WATER = vec3(0.13, 0.29, 0.35) as Node;
const THICKEST = vec3(0.52, 0.65, 0.69) as Node;

/** Wet land is darker; the water over it is seen through. */
export const underSurf = (color: Node, water: Node): Node => {
  const sea = mix(BROKEN_WATER, THICKEST, water.z.mul(0.55)).toVar();
  return mix(color.mul(water.x.mul(-0.6).add(1)), mix(sea, vec3(0.27, 0.31, 0.32).add(water.z.mul(0.2)), (surf.grey as Node).mul(0.8)), water.y.mul(water.z.mul(0.25).add(0.6)));
};
