import * as THREE from "three/webgpu";
import { exp, float, Fn, fract, length, max, mix, pow, round, saturate, select, smoothstep, sqrt, step, texture, textureLoad, uniform, uv, vec2, vec3, vec4, ivec2, dot, cos, sin } from "three/tsl";
import type { Node } from "../nodes";
import { createSeededRandom } from "../random";
import { sheltered } from "./shelter";
import { BANDS, GRAVITY, PATCHES, seaFor, type Sea } from "./spectrum";
import { quality } from "../quality";

// The moving sea, computed on the GPU (after J. Tessendorf, "Simulating Ocean
// Water", and vgpu's realistic-ocean example): hundreds of thousands of waves, each
// at its own speed, summed by a fast Fourier transform every frame. Everything is
// drawn into textures with ordinary passes, no compute shaders, so it runs the
// same on WebGPU and on its WebGL 2 fallback.
//
// The wind only changes the waves' heights, never where they are in their course:
// the weather can fade from calm to storm and the sea grows with it, no jump.

const N = 256;
const FIELDS = PATCHES.length;
const WIDTH = N * FIELDS;
const FOAM_SIZE = 512;
/** Seconds until the whole sea repeats: each wave's speed is rounded to fit it, so time never grows. */
const LOOP = 1200;
const TAU = Math.PI * 2;
/** The sea's mesh (sea.ts): rings around the eye, each this much wider than the last. */
export const RING_GROWTH = Math.exp(6.674 / quality.rings);
export const RING_SCALE = 25;
/** A buoy feels the water's slope over this many meters. */
const BESIDE = 2;
/** How many floating things can ask how high the water is under them. */
const BUOYS = 64;
const place: () => Node = () => uv();

function target(width: number, height: number, options: THREE.RenderTargetOptions = {}) {
  return new THREE.RenderTarget(width, height, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
    ...options,
  });
}

function tiled(size: number, mips: boolean) {
  const made = target(size, size, {
    minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    generateMipmaps: mips,
  });
  made.texture.anisotropy = mips ? 8 : 1;
  return made;
}

/** One full-target pass writing `node` (four raw values). */
export function pass(node: Node) {
  const material = new THREE.NodeMaterial();
  material.fragmentNode = node;
  material.fog = false;
  material.depthTest = false;
  material.depthWrite = false;
  material.blending = THREE.NoBlending;
  return new THREE.QuadMesh(material);
}

/** Random numbers for each wave and for the one running against it (their Gaussian pairs), the same on every visit. */
function gaussians() {
  const random = createSeededRandom(20_261_224);
  const pairs = new Float32Array(WIDTH * N * 2);
  for (let i = 0; i < pairs.length; i += 2) {
    const r = Math.sqrt(-2 * Math.log(Math.max(random(), 1e-7)));
    const a = TAU * random();
    pairs[i] = r * Math.cos(a);
    pairs[i + 1] = r * Math.sin(a);
  }
  const data = new Float32Array(WIDTH * N * 4);
  for (let field = 0; field < FIELDS; field++) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const at = y * WIDTH + field * N + x;
        const against = ((N - y) % N) * WIDTH + field * N + ((N - x) % N);
        data[at * 4] = pairs[at * 2];
        data[at * 4 + 1] = pairs[at * 2 + 1];
        data[at * 4 + 2] = pairs[against * 2];
        data[at * 4 + 3] = pairs[against * 2 + 1];
      }
    }
  }
  const made = new THREE.DataTexture(data, WIDTH, N, THREE.RGBAFormat, THREE.FloatType);
  made.needsUpdate = true;
  return made;
}

const perField = (field: Node, values: readonly number[]) => select(field.lessThan(0.5), float(values[0]), select(field.lessThan(1.5), float(values[1]), float(values[2])));

export class Waves {
  /** Where the water moves to: xyz, metres, before `choppy`. One per field. */
  readonly displacement = PATCHES.map(() => tiled(N, false));
  /** The surface's slopes (x, z) and how much it is squeezed along each axis. One per field. */
  readonly slopes = PATCHES.map(() => tiled(N, true));
  /** Foam left by breaking waves, over the first field's patch. */
  readonly foam: Node;
  readonly choppy = uniform(1);
  readonly slopeVariance = uniform(new THREE.Vector3());
  /** How much foam there may be, 0 … 1: none under a breeze. */
  readonly whitecaps = uniform(0);
  /** How high the crests stand, metres. */
  readonly crest = uniform(1);
  sea: Sea;

  /** Where the eye is, over the water. */
  readonly eye = uniform(new THREE.Vector2());
  private readonly buoys: Array<{ x: number; z: number; y: number; slope: { x: number; z: number }; found: number[]; wanted: boolean }> = [];
  private askedAt = 0;
  private readonly asked = new THREE.DataTexture(new Float32Array(BUOYS * 4), BUOYS, 1, THREE.RGBAFormat, THREE.FloatType);
  private readonly answers = target(BUOYS, 1);
  private readonly ask = pass(Fn(() => {
    const at = (textureLoad as Node)(this.asked, (ivec2 as Node)(place().mul(vec2(BUOYS, 1)).floor())).xy.toVar();
    const high = this.heightAt(at).toVar();
    const rise = (x: number, z: number) => this.heightAt(at.add(vec2(x, z))).sub(high).div(BESIDE);
    return (vec4 as Node)(high, rise(BESIDE, 0), rise(0, BESIDE), 1);
  })());
  private asking = false;

  private wind = -1;
  private clock = 0;
  private readonly random = gaussians();
  private readonly initial = target(WIDTH, N);
  private readonly ping = target(WIDTH, N);
  private readonly pong = target(WIDTH, N);
  private readonly foams = [tiled(FOAM_SIZE, true), tiled(FOAM_SIZE, true)];
  private foamNow = 0;
  private foamLeft = 0;

  private readonly uAlpha = uniform(0);
  private readonly uPeak = uniform(1);
  private readonly uShort = uniform(1);
  private readonly uSwell = uniform(new THREE.Vector3());
  private readonly uLoop = uniform(0);
  private readonly uDelta = uniform(0);

  private readonly start: THREE.QuadMesh;
  private readonly steps: Array<{ quad: THREE.QuadMesh; to: THREE.RenderTarget }> = [];
  private readonly foamSteps: THREE.QuadMesh[];

  /** `heading`: where the wind blows to (x, z). */
  constructor(readonly heading: THREE.Vector2) {
    this.sea = seaFor(0);
    const towards = heading.clone().normalize();
    const swellTowards = towards.clone().rotateAround(new THREE.Vector2(), 0.6);
    this.start = pass(this.initialWaves(towards, swellTowards));

    this.steps.push({ quad: pass(this.wavesNow()), to: this.ping });
    let from = this.ping;
    let to = this.pong;
    for (const axis of [0, 1]) {
      for (const span of [1, 4, 16, 64]) {
        this.steps.push({ quad: pass(this.transform(from, axis, span)), to });
        [from, to] = [to, from];
      }
    }
    PATCHES.forEach((patch, field) => {
      this.steps.push({ quad: pass(this.displacementOf(from, field)), to: this.displacement[field] });
      this.steps.push({ quad: pass(this.slopesOf(from, field, patch)), to: this.slopes[field] });
    });
    this.foam = texture(this.foams[0].texture);
    this.foamSteps = this.foams.map((_, i) => pass(this.foamFrom(this.foams[1 - i])));
  }

  /** How much of a field moves the water at this distance from the eye: only where the sea's rings are fine enough to follow it. */
  moves(field: number, distance: Node): Node {
    const texel = PATCHES[field] / N;
    return smoothstep(texel * 2, texel * 6, distance.add(RING_SCALE).mul(RING_GROWTH - 1)).oneMinus();
  }

  /** Where a point of the sea at rest is carried to. */
  carried(rest: Node, distance: Node): Node {
    const moved = vec3(0).toVar();
    [0, 1].forEach((field) => {
      const at = rest.div(PATCHES[field]).add(0.5 / N);
      moved.addAssign((texture(this.displacement[field].texture, at) as Node).level(0).xyz.mul(this.moves(field, distance)));
    });
    return moved.mul(vec3(this.choppy, 1, this.choppy)).mul(sheltered(rest));
  }

  /** How high the water stands at a place, now. The waves push it sideways too: found by stepping back once. */
  heightAt(place: Node): Node {
    const distance = length(place.sub(this.eye)).toVar();
    return this.carried(place.sub(this.carried(place, distance).xz), distance).y;
  }

  /**
   * For something afloat: `at(x, z)` says how high the water is there (a moment ago, eased),
   * and `slope` how it leans (its rise along x and along z). Ask only while it's afloat.
   */
  buoy() {
    const slot = { x: 0, z: 0, y: 0, slope: { x: 0, z: 0 }, found: [0, 0, 0], wanted: false };
    if (this.buoys.length < BUOYS) this.buoys.push(slot);
    return {
      slope: slot.slope as Readonly<{ x: number; z: number }>,
      at: (x: number, z: number) => {
        slot.x = x;
        slot.z = z;
        slot.wanted = true;
        return slot.y;
      },
    };
  }

  /** Reading back from the GPU costs a frame on some: a few times a second is enough for a swell. */
  private askHeights(renderer: THREE.WebGPURenderer, delta: number) {
    const ease = 1 - Math.exp(-delta * 9);
    for (const slot of this.buoys) {
      slot.y += (slot.found[0] - slot.y) * ease;
      slot.slope.x += (slot.found[1] - slot.slope.x) * ease;
      slot.slope.z += (slot.found[2] - slot.slope.z) * ease;
    }
    this.askedAt += delta;
    if (this.asking || this.askedAt < 0.09 || !this.buoys.some((slot) => slot.wanted)) return;
    this.askedAt = 0;
    const to = this.asked.image.data as Float32Array;
    this.buoys.forEach((slot, i) => {
      to.set([slot.x, slot.z], i * 4);
      slot.wanted = false;
    });
    this.asked.needsUpdate = true;
    renderer.setRenderTarget(this.answers);
    this.ask.render(renderer);
    this.asking = true;
    renderer
      .readRenderTargetPixelsAsync(this.answers, 0, 0, BUOYS, 1)
      .then((raw) => {
        const half = raw as unknown as Uint16Array;
        this.buoys.forEach((slot, i) => slot.found.forEach((_, j) => (slot.found[j] = THREE.DataUtils.fromHalfFloat(half[i * 4 + j]))));
      })
      .catch(() => {})
      .finally(() => (this.asking = false));
  }

  /** This texel: its place in the whole target, its field, and its wave (x, z cycles per patch). */
  private wave() {
    const at = place().mul(vec2(WIDTH, N)).floor().toVar();
    const field = at.x.div(N).floor().toVar();
    const cell = vec2(at.x.sub(field.mul(N)), at.y).toVar();
    const cycles = cell.sub(step(N / 2, cell).mul(N)).toVar();
    const patch = perField(field, PATCHES);
    const k = cycles.mul(TAU).div(patch).toVar();
    return { at, field, cell, k, patch };
  }

  /** Each wave's height at time zero, for this wind; and that of the wave against it. */
  private initialWaves(towards: THREE.Vector2, swellTowards: THREE.Vector2) {
    return Fn(() => {
      const { at, field, cell, k, patch } = this.wave();
      const size = max(length(k), 1e-5).toVar();
      const direction = k.div(size).toVar();
      const omega = sqrt(size.mul(GRAVITY)).toVar();
      const off = omega.sub(this.uPeak).div(this.uPeak.mul(0.08));
      const ratio = this.uPeak.div(omega);
      const wind = this.uAlpha
        .mul(GRAVITY * GRAVITY)
        .div(pow(omega, 5))
        .mul(exp(pow(ratio, 4).mul(-1.25)))
        .mul(pow(float(3.3), exp(off.mul(off).mul(-0.5))))
        .mul(float(GRAVITY / 2).div(omega))
        .mul(mix(float(1), this.uShort, smoothstep(0.15, 2.5, size)))
        .toVar();
      const swellOff = size.sub(this.uSwell.x).div(this.uSwell.y);
      const swell = this.uSwell.z.div(this.uSwell.y.mul(Math.sqrt(TAU))).mul(exp(swellOff.mul(swellOff).mul(-0.5))).toVar();
      // Long waves run with the wind; short ones go every way.
      const aligned = mix(float(0.94), float(0.5), smoothstep(1.5, 5, omega.div(this.uPeak))).toVar();
      const energyTowards = Fn(([way]: Node[]) => {
        const along = max(dot(way, vec2(towards.x, towards.y)), 0);
        const swellAlong = max(dot(way, vec2(swellTowards.x, swellTowards.y)), 0);
        const spread = mix(float(1 / TAU), along.mul(along).mul(2 / Math.PI), aligned);
        const swellSpread = pow(swellAlong, 8).mul(128 / (35 * Math.PI));
        return wind.mul(spread).add(swell.mul(swellSpread)).div(size);
      });
      const inBand = step(perField(field, [BANDS[0], BANDS[1], BANDS[2]]), size)
        .mul(float(1).sub(step(perField(field, [BANDS[1], BANDS[2], BANDS[3]]), size)))
        // The middle row and column have no wave against them.
        .mul(step(0.5, cell.x.sub(N / 2).abs()))
        .mul(step(0.5, cell.y.sub(N / 2).abs()));
      const unit = float(TAU).div(patch).mul(0.5).mul(inBand).toVar();
      const random = textureLoad(this.random, ivec2(at)).toVar();
      const one = random.xy.mul(sqrt(energyTowards(direction))).mul(unit);
      const other = random.zw.mul(sqrt(energyTowards(direction.negate()))).mul(unit).toVar();
      return vec4(one, other.x, other.y.negate());
    })();
  }

  /** Every wave at this moment: its height, and how far it pushes the water sideways, toward its crest. */
  private wavesNow() {
    return Fn(() => {
      const { at, k } = this.wave();
      const size = max(length(k), 1e-5).toVar();
      const way = k.div(size).toVar();
      const turns = round(sqrt(size.mul(GRAVITY)).mul(LOOP / TAU));
      const phase = fract(turns.mul(this.uLoop)).mul(TAU).toVar();
      const c = cos(phase).toVar();
      const s = sin(phase).toVar();
      const h0 = textureLoad(this.initial.texture, ivec2(at)).toVar();
      const h = vec2(
        h0.x.mul(c).sub(h0.y.mul(s)).add(h0.z.mul(c)).add(h0.w.mul(s)),
        h0.x.mul(s).add(h0.y.mul(c)).sub(h0.z.mul(s)).add(h0.w.mul(c))
      ).toVar();
      const push = vec2(h.y.negate(), h.x).toVar();
      // Two real fields in each complex number: the two pushes together, the height alone.
      return vec4(push.x.mul(way.x).sub(push.y.mul(way.y)), push.y.mul(way.x).add(push.x.mul(way.y)), h);
    })();
  }

  /** One step of the Fourier transform (radix 4, Stockham's order) along x or y. */
  private transform(from: THREE.RenderTarget, axis: number, span: number) {
    return Fn(() => {
      const at = place().mul(vec2(WIDTH, N)).floor().toVar();
      const field = at.x.div(N).floor().mul(N).toVar();
      const here = (axis === 0 ? at.x.sub(field) : at.y).toVar();
      const rest = here.mod(span * 4).toVar();
      const first = here.sub(rest).div(4).add(rest.mod(span)).toVar();
      const read = (q: number): Node => {
        const from4 = first.add((q * N) / 4);
        return textureLoad(from.texture, ivec2(axis === 0 ? vec2(from4.add(field), at.y) : vec2(at.x, from4)));
      };
      const sum = read(0).toVar();
      for (let q = 1; q < 4; q++) {
        const angle = rest.mul((TAU * q) / (span * 4)).toVar();
        const c = cos(angle).toVar();
        const s = sin(angle).toVar();
        const v = read(q).toVar();
        sum.addAssign(vec4(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)), v.z.mul(c).sub(v.w.mul(s)), v.z.mul(s).add(v.w.mul(c))));
      }
      return sum;
    })();
  }

  private displacementOf(from: THREE.RenderTarget, field: number) {
    return Fn(() => {
      const at = place().mul(N).floor();
      const v = textureLoad(from.texture, ivec2(at.add(vec2(field * N, 0)))).toVar();
      return vec4(v.x, v.z, v.y, v.w);
    })();
  }

  private slopesOf(from: THREE.RenderTarget, field: number, patch: number) {
    return Fn(() => {
      const at = place().mul(N).floor().toVar();
      const read = (dx: number, dz: number): Node => {
        const near = at.add(vec2(dx, dz)).add(N).mod(N);
        return textureLoad(from.texture, ivec2(near.add(vec2(field * N, 0))));
      };
      // Fourth-order differences: second-order ones flatten the shortest waves.
      const scale = N / (12 * patch);
      const alongX = read(1, 0).sub(read(-1, 0)).mul(8).sub(read(2, 0).sub(read(-2, 0))).mul(scale).toVar();
      const alongZ = read(0, 1).sub(read(0, -1)).mul(8).sub(read(0, 2).sub(read(0, -2))).mul(scale).toVar();
      return vec4(alongX.z, alongZ.z, alongX.x, alongZ.y);
    })();
  }

  /** Where the crests fold, foam; it fades over a few seconds. */
  private foamFrom(before: THREE.RenderTarget) {
    return Fn(() => {
      const at = place().toVar();
      const swell = (texture(this.slopes[0].texture, at) as Node).level(0);
      const waves = (texture(this.slopes[1].texture, at.mul(PATCHES[0] / PATCHES[1])) as Node).level(1);
      const squeeze = swell.zw.add(waves.zw).mul(this.choppy).add(1).toVar();
      const breaking = saturate(float(0.74).sub(squeeze.x.mul(squeeze.y)).div(0.24)).mul(this.whitecaps);
      const kept = (texture(before.texture, at) as Node).level(0).x.mul(exp(this.uDelta.div(-6)));
      return vec4(vec3(max(kept, breaking)), 1);
    })();
  }

  /** Moves the sea on by `delta` seconds, under this much wind (0 … 1). */
  update(renderer: THREE.WebGPURenderer, delta: number, wind: number) {
    const target = renderer.getRenderTarget();
    if (Math.abs(wind - this.wind) > 0.0015 || this.wind < 0) {
      this.wind = wind;
      const sea = (this.sea = seaFor(wind));
      this.uAlpha.value = sea.alpha;
      this.uPeak.value = sea.peak;
      this.uShort.value = sea.shortGain;
      this.uSwell.value.set(sea.swellK, sea.swellWidth, sea.swellVariance);
      this.choppy.value = sea.choppy;
      this.crest.value = sea.height * 0.45;
      this.slopeVariance.value.set(...sea.slopeVariance);
      this.whitecaps.value = THREE.MathUtils.smoothstep(sea.windSpeed, 5.5, 11);
      renderer.setRenderTarget(this.initial);
      this.start.render(renderer);
    }
    this.clock = (this.clock + delta) % LOOP;
    this.uLoop.value = this.clock / LOOP;
    this.uDelta.value = delta;
    for (const { quad, to } of this.steps) {
      renderer.setRenderTarget(to);
      quad.render(renderer);
    }
    // The foam's map only while there is any (or some still fading).
    if (this.whitecaps.value > 0) this.foamLeft = 20;
    if (this.foamLeft > 0) {
      this.foamLeft -= delta;
      this.foamNow = 1 - this.foamNow;
      renderer.setRenderTarget(this.foams[this.foamNow]);
      this.foamSteps[this.foamNow].render(renderer);
      this.foam.value = this.foams[this.foamNow].texture;
    }
    this.askHeights(renderer, delta);
    renderer.setRenderTarget(target);
  }

  dispose() {
    for (const made of [...this.displacement, ...this.slopes, ...this.foams, this.initial, this.ping, this.pong, this.answers]) made.dispose();
    this.asked.dispose();
    this.random.dispose();
    for (const quad of [this.start, this.ask, ...this.steps.map((entry) => entry.quad), ...this.foamSteps]) (quad.material as THREE.Material).dispose();
  }
}
