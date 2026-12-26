import * as THREE from "three/webgpu";
import { abs, acos, clamp, cos, dot, exp, float, Fn, length, Loop, max, min, normalize, saturate, select, sin, sqrt, step, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
import type { Node } from "./nodes";
import { pass, type Pass } from "./pass";

// The air: how sunlight scatters through a real atmosphere, from S. Hillaire, "A
// Scalable and Production Ready Sky and Atmosphere Rendering Technique" (EGSR 2020).
// Ported to three's node language from vgpu's sky-view-lut (MIT, © 2025 Vercel, Inc.),
// with the clear sea air of its realistic-ocean example: that sky's blue, and its gold
// when the sun is low. Three small tables: what light survives the air, what bounces
// about in it (both once), and the whole sky for the sun's height (when the sun moves).
//
// Distances are kilometres from the planet's center; light is relative to the sun's.

const GROUND = 6360;
const TOP = 6460;
const RAYLEIGH = [0.005802, 0.013558, 0.0331];
const RAYLEIGH_HEIGHT = 8;
const MIE_SCATTERING = 0.001998;
const MIE_ABSORPTION = 0.0022;
const MIE_HEIGHT = 1.2;
const MIE_G = 0.8;
const OZONE = [0.00065, 0.001881, 0.000085];
const OZONE_CENTER = 25;
const OZONE_WIDTH = 15;
const ALBEDO = 0.3;
/** The eye, 20 m up. */
const EYE = GROUND + 0.02;
const SUN_RADIUS = 0.004651;
const MULTI = 32;
const VIEW = [192, 108] as const;

const table = (width: number, height: number) =>
  new THREE.RenderTarget(width, height, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
const read = (from: THREE.RenderTarget, at: Node): Node => (texture(from.texture, at) as Node).level(0);
const inner = (u: Node, size: number): Node => u.add(0.5 / size).mul(size / (size + 1));
const outer = (u: Node, size: number): Node => u.sub(0.5 / size).mul(size / (size - 1));

/** How far along a ray, from radius `r` at this cosine from straight up, to a sphere; −1 if it misses. */
const reach: Node = Fn(([r, up, radius]: Node[]) => {
  const b = r.mul(up).toVar();
  const c = r.sub(radius).mul(r.add(radius)).toVar();
  const delta = b.mul(b).sub(c).toVar();
  const root = sqrt(max(delta, 0)).toVar();
  const q = b.add(select(b.greaterThanEqual(0), root, root.negate())).negate().toVar();
  const other = select(abs(q).lessThan(1e-9), float(0), c.div(select(abs(q).lessThan(1e-9), float(1), q))).toVar();
  const near = min(q, other).toVar();
  const far = max(q, other).toVar();
  return select(delta.lessThan(0).or(far.lessThan(0)), float(-1), select(near.lessThan(0), far, near));
});

const densities = (height: Node) => ({
  rayleigh: exp(height.div(-RAYLEIGH_HEIGHT)).toVar() as Node,
  mie: exp(height.div(-MIE_HEIGHT)).toVar() as Node,
  ozone: max(0, float(1).sub(abs(height.sub(OZONE_CENTER)).div(OZONE_WIDTH))).toVar() as Node,
});
const color = (values: number[]): Node => vec3(values[0], values[1], values[2]);
const extinctionOf = ({ rayleigh, mie, ozone }: ReturnType<typeof densities>): Node =>
  color(RAYLEIGH).mul(rayleigh).add(mie.mul(MIE_SCATTERING + MIE_ABSORPTION)).add(color(OZONE).mul(ozone));

export class Air {
  /** The sun's height, as the cosine of its angle from straight up. */
  private readonly sunUp = uniform(0.5);
  private readonly survives = table(256, 64);
  private readonly bounced = table(MULTI, MULTI);
  private readonly view = table(...VIEW);
  private readonly drawSurvives = pass(this.survivesTable());
  private readonly drawBounced = pass(this.bouncedTable());
  private readonly drawView = pass(this.viewTable());
  private ready = false;
  private drawn = NaN;

  /** The light left after the air above radius `r`, looking at this cosine from straight up. */
  private through(r: Node, up: Node): Node {
    const h = Math.sqrt((TOP - GROUND) * (TOP + GROUND));
    const rho = sqrt(max(0, r.sub(GROUND).mul(r.add(GROUND)))).toVar();
    const d = max(0, r.mul(up).negate().add(sqrt(max(0, r.mul(r).mul(up.mul(up).sub(1)).add(TOP * TOP)))));
    const least = float(TOP).sub(r).toVar();
    return read(this.survives, vec2(d.sub(least).div(rho.add(h).sub(least)), rho.div(h))).rgb;
  }

  private survivesTable() {
    return Fn(() => {
      const at = (uv() as Node).toVar();
      const h = Math.sqrt((TOP - GROUND) * (TOP + GROUND));
      const rho = at.y.mul(h).toVar();
      const r = sqrt(rho.mul(rho).add(GROUND * GROUND)).toVar();
      const least = float(TOP).sub(r).toVar();
      const d = least.add(at.x.mul(rho.add(h).sub(least))).toVar();
      const up = clamp(float(h * h).sub(rho.mul(rho)).sub(d.mul(d)).div(r.mul(max(d, 1e-4)).mul(2)), -1, 1).toVar();
      const stride = max(reach(r, up, float(TOP)), 0).div(40).toVar();
      const depth = vec3(0).toVar();
      Loop(40, ({ i }: { i: Node }) => {
        const t = float(i).add(0.5).mul(stride);
        const height = max(0, sqrt(r.mul(r).add(t.mul(t)).add(r.mul(t).mul(up).mul(2))).sub(GROUND)).toVar();
        depth.addAssign(extinctionOf(densities(height)).mul(stride));
      });
      return vec4(exp(depth.negate()), 1);
    })();
  }

  /** Follows a ray from radius `r` and gathers the sun's light scattered toward it. */
  private follow(r: Node, way: Node, sun: Node, steps: number, { whole }: { whole: boolean }) {
    const ground = reach(r, way.y, float(GROUND)).toVar();
    const top = reach(r, way.y, float(TOP)).toVar();
    const hits = ground.greaterThanEqual(0).toVar();
    const stride = max(select(hits, ground, top), 0).div(steps).toVar();
    const angle = dot(way, sun).toVar();
    const g2 = MIE_G * MIE_G;
    const lobe = float(1 + g2).sub(angle.mul(2 * MIE_G)).toVar();
    const miePhase = whole ? angle.mul(angle).add(1).mul((3 / (8 * Math.PI)) * ((1 - g2) / (2 + g2))).div(lobe.mul(sqrt(lobe))).toVar() : float(1 / (4 * Math.PI));
    const rayleighPhase = whole ? angle.mul(angle).add(1).mul(3 / (16 * Math.PI)).toVar() : float(1 / (4 * Math.PI));
    const left = vec3(1).toVar();
    const light = vec3(0).toVar();
    const share = vec3(0).toVar();
    Loop(steps, ({ i }: { i: Node }) => {
      const t = float(i).add(0.3).mul(stride);
      const at = vec3(way.x.mul(t), r.add(way.y.mul(t)), way.z.mul(t)).toVar();
      const here = length(at).toVar();
      const sunHere = dot(sun, at.div(here)).toVar();
      const air = densities(max(0, here.sub(GROUND)));
      const mie = air.mie.mul(MIE_SCATTERING).toVar();
      const rayleigh = color(RAYLEIGH).mul(air.rayleigh).toVar();
      const lit = step(reach(here.add(0.01), sunHere, float(GROUND)), -0.5);
      const scattered = this.through(here, sunHere).mul(lit).mul(rayleigh.mul(rayleighPhase).add(mie.mul(miePhase))).toVar();
      if (whole) {
        const place = saturate(vec2(sunHere.mul(0.5).add(0.5), here.sub(GROUND).div(TOP - GROUND)));
        scattered.addAssign(read(this.bounced, vec2(inner(place.x, MULTI), inner(place.y, MULTI))).rgb.mul(rayleigh.add(mie)));
      }
      const extinction = max(extinctionOf(air), vec3(1e-7)).toVar();
      const kept = exp(extinction.mul(stride).negate()).toVar();
      light.addAssign(left.mul(scattered).mul(kept.oneMinus()).div(extinction));
      share.addAssign(left.mul(rayleigh.add(mie)).mul(kept.oneMinus()).div(extinction));
      left.mulAssign(kept);
    });
    if (!whole) {
      const at = vec3(way.x.mul(ground), r.add(way.y.mul(ground)), way.z.mul(ground));
      const sunHere = dot(sun, normalize(at)).toVar();
      light.addAssign(select(hits, this.through(float(GROUND), sunHere).mul(left).mul(max(sunHere, 0)).mul(ALBEDO / Math.PI), vec3(0)));
    }
    return { light, left, share };
  }

  private bouncedTable() {
    return Fn(() => {
      const at = (uv() as Node).toVar();
      const up = clamp(outer(at.x, MULTI).mul(2).sub(1), -1, 1).toVar();
      const r = saturate(outer(at.y, MULTI).add(0.01)).mul(TOP - GROUND).add(GROUND).toVar();
      const sun = vec3(0, up, sqrt(saturate(up.mul(up).oneMinus())).negate()).toVar();
      const light = vec3(0).toVar();
      const share = vec3(0).toVar();
      Loop(64, ({ i }: { i: Node }) => {
        const n = float(i).toVar();
        const row = n.div(8).floor().toVar();
        const around = n.sub(row.mul(8)).add(0.5).mul(Math.PI / 4).toVar();
        const cosine = row.add(0.5).div(4).oneMinus().toVar();
        const sine = sqrt(saturate(cosine.mul(cosine).oneMinus())).toVar();
        const found = this.follow(r, vec3(cos(around).mul(sine), cosine, sin(around).mul(sine)).toVar(), sun, 20, { whole: false });
        light.addAssign(found.light.div(64));
        share.addAssign(found.share.div(64));
      });
      return vec4(light.div(max(share.oneMinus(), vec3(1e-4))), 1);
    })();
  }

  /** The angles that fold the sky into its table, the horizon in the middle row (most texels go there). */
  private static readonly horizon = Math.PI - Math.acos(Math.sqrt((EYE - GROUND) * (EYE + GROUND)) / EYE);

  private viewTable() {
    return Fn(() => {
      const at = vec2(outer((uv() as Node).x, VIEW[0]), outer((uv() as Node).y, VIEW[1])).toVar();
      const fold = at.y.mul(2).sub(1).toVar();
      const below = Math.PI - Air.horizon;
      const angle = select(at.y.lessThan(0.5), fold.mul(fold).oneMinus().mul(Air.horizon), fold.mul(fold).mul(below).add(Air.horizon)).toVar();
      const up = cos(angle).toVar();
      const across = sqrt(saturate(up.mul(up).oneMinus())).toVar();
      const toward = at.x.mul(at.x).mul(-2).add(1).toVar();
      const way = vec3(across.mul(toward), up, across.mul(sqrt(saturate(toward.mul(toward).oneMinus())))).toVar();
      const sunUp = this.sunUp as Node;
      const { light, left } = this.follow(float(EYE), way, vec3(sqrt(saturate(sunUp.mul(sunUp).oneMinus())), sunUp, 0).toVar(), 30, { whole: true });
      return vec4(light, dot(left, vec3(1 / 3)));
    })();
  }

  /** The sky in a direction: rgb, its light; a, how much of what's behind it comes through. */
  sample(direction: Node, sun: Node): Node {
    const flat = direction.xz.div(max(length(direction.xz), 1e-5));
    const sunFlat = sun.xz.div(max(length(sun.xz), 1e-5));
    const toward = clamp(dot(flat, sunFlat), -1, 1);
    const angle = acos(clamp(direction.y, -1, 1)).toVar();
    const v = select(
      angle.lessThan(Air.horizon),
      sqrt(saturate(angle.div(Air.horizon).oneMinus())).oneMinus().mul(0.5),
      sqrt(saturate(angle.sub(Air.horizon).div(Math.PI - Air.horizon))).mul(0.5).add(0.5)
    );
    return read(this.view, vec2(inner(sqrt(saturate(toward.mul(-0.5).add(0.5))), VIEW[0]), inner(v, VIEW[1])));
  }

  /** The sun's disc in a direction, before the air dims it: about 14,700 times its light on the ground. */
  static disc(direction: Node, sun: Node): Node {
    // The angle from a chord: a cosine this close to 1 has no digits left.
    const apart = length(direction.sub(sun));
    return saturate(float(SUN_RADIUS).sub(apart).div(SUN_RADIUS * 0.1)).mul(1 / (4 * Math.PI * Math.sin(SUN_RADIUS / 2) ** 2));
  }

  /** Sunlight at the eye, through the air, fading as the disc sets (on the CPU: the lights need it too). */
  static sunlight(sunUp: number, target: THREE.Vector3) {
    const horizon = Math.cos(Air.horizon);
    const up = Math.max(sunUp, horizon);
    const b = EYE * up;
    const far = -b + Math.sqrt(b * b - (EYE - TOP) * (EYE + TOP));
    let rayleigh = 0, mie = 0, ozone = 0;
    for (let i = 0; i < 40; i++) {
      const t = ((i + 0.5) / 40) * far;
      const height = Math.max(0, Math.sqrt(EYE * EYE + t * t + 2 * EYE * t * up) - GROUND);
      rayleigh += Math.exp(-height / RAYLEIGH_HEIGHT);
      mie += Math.exp(-height / MIE_HEIGHT);
      ozone += Math.max(0, 1 - Math.abs(height - OZONE_CENTER) / OZONE_WIDTH);
    }
    const seen = THREE.MathUtils.smoothstep(sunUp, horizon - SUN_RADIUS, horizon + SUN_RADIUS);
    const left = (i: number) => seen * Math.exp(-(RAYLEIGH[i] * rayleigh + (MIE_SCATTERING + MIE_ABSORPTION) * mie + OZONE[i] * ozone) * (far / 40));
    return target.set(left(0), left(1), left(2));
  }

  update(renderer: THREE.WebGPURenderer, sunUp: number) {
    if (this.ready && Math.abs(sunUp - this.drawn) < 2e-5) return;
    const target = renderer.getRenderTarget();
    if (!this.ready) {
      renderer.setRenderTarget(this.survives);
      this.drawSurvives.render(renderer);
      renderer.setRenderTarget(this.bounced);
      this.drawBounced.render(renderer);
      this.ready = true;
    }
    this.drawn = this.sunUp.value = sunUp;
    renderer.setRenderTarget(this.view);
    this.drawView.render(renderer);
    renderer.setRenderTarget(target);
  }

  /** Its passes, to compile ahead. */
  passes(): Pass[] {
    return [[this.drawSurvives, this.survives], [this.drawBounced, this.bounced], [this.drawView, this.view]];
  }

  dispose() {
    for (const made of [this.survives, this.bounced, this.view]) made.dispose();
    for (const quad of [this.drawSurvives, this.drawBounced, this.drawView]) (quad.material as THREE.Material).dispose();
  }
}
