import * as THREE from "three/webgpu";
import { asin, atan, Break, clamp, cos, dot, exp, float, floor, Fn, fract, If, length, Loop, max, min, mix, mod, normalize, pow, sin, smoothstep, sqrt, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
import { hash2, noise, type Node } from "./nodes";
import { quality } from "./quality";
import { pass, type Pass } from "./pass";

// The clouds, with their volume: a layer of air over the sea filled with billows, and a
// ray marched through it in every direction. Too much to do for each pixel in each frame,
// so it's done into a map of the sky, a strip a frame: a whole new map every second or so.
// Two finished maps are always on show, the older melting into the newer, each moved along
// by the wind since it was made, so the clouds drift and change without a step.
//
// The map doesn't hold colors but what the light does in there: how much of the sun gets
// through to what's seen (r), how much of the sky (g), how thick it is (b), how much it
// hides (a); all but the last two times (a). The sky gives them their light (skyLight.ts),
// so the clouds turn gold the moment the sun is low.

const { width: WIDTH, height: HEIGHT } = quality.clouds;
/** Seconds a map takes. */
const TAKES = 1.4;
const HURRIES = 0.3;
/** The layer: its flat floor and how high the tallest heap stands on it, meters. */
const FLOOR = 900;
const DEEP = 1700;
/** Where the layer is taken to be when a single height will do. */
const MIDDLE = 1350;
const EARTH = 6_371_000;
const STEPS = 52;
const LIGHT_STEPS = 5;
/** How quickly cloud stops light, per meter at its densest. */
const THICKNESS = 0.03;

// ── Billows: a block of noise that repeats, as slices side by side ───────────

const BLOCK = 64;
const TILE = BLOCK + 2;
const ACROSS = 8;
const SHEET = TILE * ACROSS;

const hash3: Node = Fn(([p]: Node[]) => {
  const q = (fract(p.mul(vec3(0.1031, 0.103, 0.0973))) as Node).toVar();
  q.addAssign(dot(q, q.yxz.add(33.33)));
  return fract(q.xxy.add(q.yxx).mul(q.zyx));
});

/** Rounded cells, 1 in their middles … 0 between them; `cells` across the block. */
const billows: Node = Fn(([p, cells]: Node[]) => {
  const at = p.mul(cells).toVar();
  const cell = (floor(at) as Node).toVar();
  const within = (fract(at) as Node).toVar();
  const nearest = float(1).toVar();
  Loop(27, ({ i }: { i: Node }) => {
    const n = float(i);
    const beside = vec3(mod(n, 3), mod(floor(n.div(3)), 3), floor(n.div(9))).sub(1).toVar();
    const offset = beside.add(hash3(mod(cell.add(beside).add(cells), cells).add(cells.mul(7.7)))).sub(within).toVar();
    nearest.assign(min(nearest, dot(offset, offset)));
  });
  return sqrt(nearest).oneMinus();
});

/** Smooth noise that repeats after `cells`. */
const soft: Node = Fn(([p, cells]: Node[]) => {
  const at = p.mul(cells).toVar();
  const cell = (floor(at) as Node).toVar();
  const f = (fract(at) as Node).toVar();
  const w = f.mul(f).mul(f.mul(-2).add(3)).toVar();
  const corner = (x: number, y: number, z: number): Node => hash3(mod(cell.add(vec3(x, y, z)), cells).add(cells.mul(3.3))).x;
  const face = (z: number): Node => mix(mix(corner(0, 0, z), corner(1, 0, z), w.x), mix(corner(0, 1, z), corner(1, 1, z), w.x), w.y);
  return mix(face(0), face(1), w.z);
});

/** r, the heaps; g, the small billows that wear their edges. */
const blockNoise = Fn(() => {
  const pixel = floor((uv() as Node).mul(SHEET)).toVar();
  const tile = floor(pixel.div(TILE)).toVar();
  const p = (vec3(pixel.sub(tile.mul(TILE)).sub(0.5), (tile as Node).y.mul(ACROSS).add((tile as Node).x).add(0.5)) as Node).div(BLOCK).toVar();
  const smooth = soft(p, float(4)).mul(0.5).add(soft(p, float(8)).mul(0.28)).add(soft(p, float(16)).mul(0.15)).add(soft(p, float(32)).mul(0.07));
  const round = billows(p, float(4)).mul(0.6).add(billows(p, float(8)).mul(0.28)).add(billows(p, float(16)).mul(0.12)).toVar();
  // Smooth noise, its lows raised where a billow stands: heaps, joined up.
  const heaps = clamp(mix(round, float(1), smooth).sub(0.42).div(0.58), 0, 1);
  const small = billows(p, float(6)).mul(0.55).add(billows(p, float(12)).mul(0.3)).add(billows(p, float(24)).mul(0.15));
  return (vec4 as Node)(heaps, small, 0, 1);
});

const sheet = new THREE.RenderTarget(SHEET, SHEET, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });

/** The block at a point (it repeats every 1). */
const block: Node = Fn(([p]: Node[]) => {
  const q = (fract(p) as Node).toVar();
  const depth = q.z.mul(BLOCK).sub(0.5).toVar();
  const slice = floor(depth).toVar();
  const read = (z: Node): Node => {
    const n = mod(z.add(BLOCK), BLOCK).toVar();
    const tile = vec2(mod(n, ACROSS), floor(n.div(ACROSS)));
    return (texture(sheet.texture, tile.mul(TILE).add(1).add(q.xy.mul(BLOCK)).div(SHEET)) as Node).level(0).xy;
  };
  return mix(read(slice), read(slice.add(1)), depth.sub(slice));
});

// ── The map ─────────────────────────────────────────────────────────────────

const u = {
  /** 0 a clear sky … 1 a deck from end to end. */
  cover: uniform(0),
  /** Toward the light: the sun, or at night the moon. */
  light: uniform(new THREE.Vector3(0, 1, 0)),
  /** How far the wind had carried them when the map was begun, meters; and how far they've churned. */
  carried: uniform(new THREE.Vector2()),
  churn: uniform(0),
  jitter: uniform(0),
  /** The wind since each map on show was begun, and how far the older has melted into the newer. */
  sinceOld: uniform(new THREE.Vector2()),
  sinceNew: uniform(new THREE.Vector2()),
  now: uniform(new THREE.Vector2()),
  melt: uniform(0),
};

/** A place for a map in the shaders. */
const slot = (): Node => {
  const blank = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  blank.minFilter = blank.magFilter = THREE.LinearFilter;
  blank.wrapS = THREE.RepeatWrapping;
  blank.needsUpdate = true;
  return texture(blank);
};
const older = slot();
const newer = slot();

/** More rows near the horizon, where a degree holds more cloud. */
const RISE = 1.4;
const wayOf = (at: Node): Node => {
  const around = at.x.sub(0.5).mul(Math.PI * 2).toVar();
  const up = pow(at.y, RISE).mul(Math.PI / 2).toVar();
  return vec3(cos(around).mul(cos(up)), sin(up), sin(around).mul(cos(up)));
};
const placeOf = (way: Node): Node => vec2(atan(way.z, way.x).div(Math.PI * 2).add(0.5), pow(asin(clamp(way.y, 0, 1)).div(Math.PI / 2), 1 / RISE));

/** How dense the cloud is, 0 … 1, at a place (meters; y over the layer's floor). */
const denseAt = (at: Node, worn: boolean): Node => {
  const high = at.y.div(DEEP).toVar();
  const still = vec3(at.x.sub(u.carried.x), at.y, at.z.sub(u.carried.y)).toVar();
  // Here more, there less: fair-weather heaps come in fields, a deck has thinner places.
  const field = noise(still.xz.div(6900)).mul(0.62).add(noise(still.xz.div(2300).add(19.7)).mul(0.38)).sub(0.5);
  const cover = clamp(u.cover.add(field.mul(mix(float(0.75), float(0.5), smoothstep(0.7, 0.95, u.cover)))), 0, 1).toVar();
  const top = mix(cover.mul(1.15).add(0.14), cover.mul(0.62), smoothstep(0.75, 0.95, u.cover));
  const profile = smoothstep(0, 0.06, high).mul(smoothstep(top.mul(0.35), top, high).oneMinus());
  const heaps = block(still.add(vec3(0, u.churn, 0)).xzy.div(vec3(5200, 5200, 3400))).x;
  const dense = clamp(heaps.mul(profile).sub(cover.oneMinus()).div(max(cover, 0.05)), 0, 1).toVar();
  if (!worn) return dense;
  const small = block(still.add(vec3(0, u.churn.mul(1.7), 0)).xzy.div(vec3(1150, 1150, 1000))).y;
  // Wispy at the foot, billowy on top.
  return clamp(dense.sub(mix(small, small.oneMinus(), smoothstep(0.05, 0.25, high)).mul(0.46).mul(dense.oneMinus())).mul(1.3), 0, 1);
};

/** Meters along a ray at this sine of its elevation to a height over the sea, the Earth round. */
const reach = (rise: Node, height: number): Node => {
  const b = rise.mul(EARTH).toVar();
  return sqrt(b.mul(b).add(2 * EARTH * height + height * height)).sub(b);
};

const march = Fn(() => {
  const at = (uv() as Node).toVar();
  const way = wayOf(at).toVar();
  const out = vec4(0).toVar();
  If(u.cover.greaterThan(0.01), () => {
    const from = reach(way.y, FLOOR).toVar();
    const stride = min(reach(way.y, FLOOR + DEEP).sub(from), 26_000).div(STEPS).toVar();
    const start = hash2(floor(at.mul(vec2(WIDTH, HEIGHT))).add(u.jitter)).x.toVar();
    const left = float(1).toVar();
    const lit = float(0).toVar();
    const open = float(0).toVar();
    const passed = float(0).toVar();
    Loop(STEPS, ({ i }: { i: Node }) => {
      const t = from.add(float(i).add(start).mul(stride)).toVar();
      const p = way.mul(t).toVar();
      p.y.assign(p.y.add(dot(p.xz, p.xz).div(2 * EARTH)).sub(FLOOR));
      const dense = denseAt(p, true).toVar();
      If(dense.greaterThan(0.004), () => {
        // How much cloud lies between here and the sun.
        const between = float(0).toVar();
        const gap = float(45).toVar();
        const along = float(20).toVar();
        Loop(LIGHT_STEPS, () => {
          between.addAssign(denseAt(p.add(u.light.mul(along)), false).mul(gap));
          along.addAssign(gap.mul(1.35));
          gap.mulAssign(1.9);
        });
        between.mulAssign(THICKNESS);
        // Light that has bounced about gets deeper than light that comes straight.
        const sun = exp(between.negate()).mul(0.8).add(exp(between.mul(-0.25)).mul(0.26)).add(exp(between.mul(-0.05)).mul(0.08));
        const sky = clamp(p.y.div(DEEP * 0.7), 0, 1).mul(0.66).add(0.3);
        const stops = dense.mul(THICKNESS);
        const hides = exp(stops.mul(stride).negate()).oneMinus().toVar();
        const share = left.mul(hides).toVar();
        lit.addAssign(share.mul(sun));
        open.addAssign(share.mul(sky));
        passed.addAssign(stops.mul(stride));
        left.mulAssign(hides.oneMinus());
      });
      If(left.lessThan(0.012), () => {
        Break();
      });
    });
    const hidden = left.oneMinus().toVar();
    out.assign((vec4 as Node)(lit, open, exp(passed.mul(way.y.mul(0.8).add(0.2)).mul(-0.045)).oneMinus(), hidden));
  });
  return out;
});

/** A direction as it was when a map was begun: the wind has carried the clouds since. */
const before = (way: Node, since: Node): Node => {
  const over = way.xz.div(max(way.y, 0.015)).mul(MIDDLE).sub(since).toVar();
  return normalize(vec3(over.x, MIDDLE, over.y));
};

/** The clouds in a direction above the horizon: r, sunlight; g, skylight; b, thickness; a, how much they hide. */
export const cloudsAt: Node = Fn(([way]: Node[]) => {
  const old = older.sample(placeOf(before(way, u.sinceOld))).level(0);
  const fresh = newer.sample(placeOf(before(way, u.sinceNew))).level(0);
  return mix(old, fresh, u.melt);
});

/** The same with finer edges than the map holds, for the sky itself. */
export const fineCloudsAt: Node = Fn(([way]: Node[]) => {
  const found: Node = cloudsAt(way).toVar();
  const edge = found.w.mul(found.w.oneMinus()).mul(4).toVar();
  If(edge.greaterThan(0.02), () => {
    const over = way.xz.div(max(way.y, 0.03)).mul(MIDDLE).sub(u.now).toVar();
    const near = smoothstep(0.04, 0.2, way.y).toVar();
    const small = block(vec3(over.div(760), 0.37)).y.mul(0.6).add(block(vec3(over.div(270), 0.71)).y.mul(0.4)).sub(0.42);
    const hidden = clamp(found.w.add(small.mul(edge).mul(near).mul(0.75)), 0, 1).toVar();
    found.assign((vec4 as Node)(found.xy.mul(hidden.div(max(found.w, 1e-3))), found.z, hidden));
  });
  return found;
});

/** How much sunlight reaches a place on the sea, 0 … 1: the clouds' shadows, soft-edged, drifting over it. */
export const cloudShade = (place: Node, eye: Node, sun: Node): Node =>
  Fn(() => {
    const out = float(1).toVar();
    If(u.cover.greaterThan(0.01).and(sun.y.greaterThan(0.03)), () => {
      const over = place.sub(eye).add(sun.xz.div(max(sun.y, 0.12)).mul(MIDDLE)).toVar();
      const hidden = cloudsAt(normalize(vec3(over.x, MIDDLE, over.y))).w;
      out.assign(hidden.mul(0.82).mul(smoothstep(0.03, 0.16, sun.y)).mul(smoothstep(16_000, 6_000, length(over))).oneMinus());
    });
    return out;
  })();

interface Kept {
  target: THREE.RenderTarget;
  carried: THREE.Vector2;
}

export class Clouds {
  private readonly maps: Kept[] = Array.from({ length: 3 }, () => {
    const target = new THREE.RenderTarget(WIDTH, HEIGHT, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, depthBuffer: false, generateMipmaps: false });
    target.scissorTest = true;
    return { target, carried: new THREE.Vector2() };
  });
  private readonly makeSheet = pass(blockNoise());
  private readonly draw = pass(march());
  private readonly now = new THREE.Vector2();
  /** Two maps from the start: three takes two slots that hold the same one for the same, for good. */
  private old = 0;
  private fresh = 1;
  private next = 2;
  private rows = 0;
  private made = false;

  /** Its passes, to compile ahead. */
  passes(): Pass[] {
    return [[this.makeSheet, sheet], [this.draw, this.maps[0].target]];
  }

  /** `cloud`, the weather's, 0 … 1; `light`, toward the sun or the moon; `carried`, how far the wind has taken them, meters. */
  update(renderer: THREE.WebGPURenderer, dt: number, cloud: number, light: THREE.Vector3, windX: number, windZ: number) {
    // Fair weather is mostly blue, a few heaps in it; a deck keeps thinner places.
    const cover = THREE.MathUtils.lerp(cloud * 0.84, 0.567 + (cloud - 0.45) * 0.68, THREE.MathUtils.smoothstep(cloud, 0.45, 0.85));
    this.now.x += windX * dt;
    this.now.y += windZ * dt;
    u.churn.value += dt * 2.2;
    u.now.value.copy(this.now);
    if (!this.made) {
      renderer.setRenderTarget(sheet);
      this.makeSheet.render(renderer);
      for (const map of [0, 1]) {
        this.begin(map, cover, light);
        this.strip(renderer, 0, HEIGHT);
      }
      this.made = true;
      this.begin(2, cover, light);
    }
    // The weather or the light changing fast: the maps hurry after it.
    const behind = Math.max(Math.abs(cover - u.cover.value) * 5, u.light.value.angleTo(light) * 3);
    const rows = Math.min(HEIGHT - this.rows, Math.max(2, Math.ceil((HEIGHT * dt) / THREE.MathUtils.lerp(TAKES, HURRIES, Math.min(1, behind)))));
    this.strip(renderer, this.rows, rows);
    this.rows += rows;
    if (this.rows >= HEIGHT) {
      this.old = this.fresh;
      this.fresh = this.next;
      this.begin(3 - this.old - this.fresh, cover, light);
    }
    older.value = this.maps[this.old].target.texture;
    newer.value = this.maps[this.fresh].target.texture;
    u.sinceOld.value.copy(this.now).sub(this.maps[this.old].carried);
    u.sinceNew.value.copy(this.now).sub(this.maps[this.fresh].carried);
    u.melt.value = this.rows / HEIGHT;
  }

  private begin(map: number, cover: number, light: THREE.Vector3) {
    this.next = map;
    this.rows = 0;
    this.maps[map].carried.copy(this.now);
    u.cover.value = cover;
    u.light.value.copy(light);
    u.carried.value.copy(this.now);
    u.jitter.value = Math.random() * 100;
  }

  private strip(renderer: THREE.WebGPURenderer, from: number, rows: number) {
    const { target } = this.maps[this.next];
    target.scissor.set(0, from, WIDTH, rows);
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    this.draw.render(renderer);
    renderer.autoClear = autoClear;
  }

  dispose() {
    for (const { target } of this.maps) target.dispose();
    for (const quad of [this.makeSheet, this.draw]) (quad.material as THREE.Material).dispose();
  }
}
