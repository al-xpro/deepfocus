import * as THREE from "three/webgpu";
import { dot, float, Fn, log, max, mix, pow, saturate, select, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
import { pass } from "./waves";

// The picture: the scene drawn in its full range of light, the sun's glare spread
// around it (J. Jimenez, SIGGRAPH 2014), then graded and developed like the
// realistic-ocean example's (vgpu, MIT, © 2025 Vercel, Inc.): richer mid-tones, a
// little warmth, highlights that roll off instead of clipping, S. Hill's ACES curve.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any;

const LEVELS = 6;
const GLARE = 0.025;
const SATURATION = 1.25;
const BALANCE = [1.02, 1, 0.98] as const;
const VIGNETTE = 0.25;
const KNEE = 1.2;

const layer = () => new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });

export class Picture {
  readonly exposure = uniform(0.3);
  private readonly scene = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  private readonly down = Array.from({ length: LEVELS }, layer);
  private readonly up = Array.from({ length: LEVELS - 1 }, layer);
  private readonly texels = Array.from({ length: LEVELS }, () => uniform(new THREE.Vector2(1, 1)));
  private readonly steps: Array<{ quad: THREE.QuadMesh; to: THREE.RenderTarget }> = [];
  private readonly develop: THREE.RenderPipeline;
  private width = 0;
  private height = 0;

  constructor(renderer: THREE.WebGPURenderer) {
    for (let i = 0; i < LEVELS; i++) this.steps.push({ quad: pass(this.shrink(i === 0 ? this.scene : this.down[i - 1], this.texels[i])), to: this.down[i] });
    for (let i = LEVELS - 2; i >= 0; i--) this.steps.push({ quad: pass(this.spread(i === LEVELS - 2 ? this.down[i + 1] : this.up[i + 1], this.down[i], this.texels[i + 1])), to: this.up[i] });
    this.develop = new THREE.RenderPipeline(renderer, this.developed());
    this.develop.outputColorTransform = false;
  }

  /** Half the size, 13 taps: no flicker as a glint moves. */
  private shrink(from: THREE.RenderTarget, texel: Node) {
    return Fn(() => {
      const at = (uv() as Node).toVar();
      const tap = (x: number, y: number): Node => (texture(from.texture, at.add(vec2(x, y).mul(texel))) as Node).level(0).rgb;
      return vec4(
        tap(0, 0)
          .mul(0.125)
          .add(tap(-2, -2).add(tap(2, -2)).add(tap(-2, 2)).add(tap(2, 2)).mul(0.03125))
          .add(tap(0, -2).add(tap(-2, 0)).add(tap(2, 0)).add(tap(0, 2)).mul(0.0625))
          .add(tap(-1, -1).add(tap(1, -1)).add(tap(-1, 1)).add(tap(1, 1)).mul(0.125)),
        1
      );
    })();
  }

  private spread(from: THREE.RenderTarget, onto: THREE.RenderTarget, texel: Node) {
    return Fn(() => {
      const at = (uv() as Node).toVar();
      const tap = (x: number, y: number): Node => (texture(from.texture, at.add(vec2(x, y).mul(texel).mul(2))) as Node).level(0).rgb;
      const soft = tap(0, 0).mul(4).add(tap(-1, 0).add(tap(1, 0)).add(tap(0, -1)).add(tap(0, 1)).mul(2)).add(tap(-1, -1)).add(tap(1, -1)).add(tap(-1, 1)).add(tap(1, 1)).div(16);
      return vec4(soft.add((texture(onto.texture, at) as Node).level(0).rgb), 1);
    })();
  }

  private developed() {
    return Fn(() => {
      const at = (uv() as Node).toVar();
      const luma = (c: Node): Node => dot(c, vec3(0.2126, 0.7152, 0.0722));
      const glare = (texture(this.up[0].texture, at) as Node).level(0).rgb.div(LEVELS);
      // Three's own ACES divides the exposure by 0.6: the land's light is tuned to that.
      const c = mix((texture(this.scene.texture, at) as Node).level(0).rgb, glare, GLARE).mul(vec3(...BALANCE)).mul(this.exposure).div(0.6).toVar();
      const raw = max(luma(c), 1e-6).toVar();
      c.mulAssign(select(raw.greaterThan(KNEE), log(raw.div(KNEE)).add(1).mul(KNEE).div(raw), float(1)));
      const bright = luma(c).toVar();
      c.assign(max(mix(vec3(bright), c, mix(float(SATURATION), float(1), smoothstep(0.6, 3, bright))), vec3(0)));
      const off = at.sub(0.5).mul(vec2(1, 0.75)).toVar();
      c.mulAssign(dot(off, off).mul(VIGNETTE * 2).oneMinus());
      const v = vec3(dot(c, vec3(0.59719, 0.35458, 0.04823)), dot(c, vec3(0.076, 0.90834, 0.01566)), dot(c, vec3(0.0284, 0.13383, 0.83777))).toVar();
      const f = v.mul(v.add(0.0245786)).sub(0.000090537).div(v.mul(v.mul(0.983729).add(0.432951)).add(0.238081)).toVar();
      const seen = saturate(vec3(dot(f, vec3(1.60475, -0.53108, -0.07367)), dot(f, vec3(-0.10208, 1.10813, -0.00605)), dot(f, vec3(-0.00327, -0.07276, 1.07602)))).toVar();
      const encoded: Node = (select as Node)(seen.lessThanEqual(vec3(0.0031308)), seen.mul(12.92), pow(max(seen, vec3(0.0031308)), vec3(1 / 2.4)).mul(1.055).sub(0.055));
      // A grain finer than a step of 8-bit color: long, dark gradients don't band.
      const grain = (dot((uv() as Node).mul(vec2(1719.13, 2147.71)), vec2(12.9898, 78.233)).sin().mul(43758.5453) as Node).fract().sub(0.5).div(255);
      return (vec4 as Node)(encoded.add(grain), 1);
    })();
  }

  render(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera, width: number, height: number) {
    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      this.scene.setSize(width, height);
      let [w, h] = [width, height];
      for (let i = 0; i < LEVELS; i++) {
        this.texels[i].value.set(1 / w, 1 / h);
        w = Math.max(1, w >> 1);
        h = Math.max(1, h >> 1);
        this.down[i].setSize(w, h);
        if (i < LEVELS - 1) this.up[i].setSize(w, h);
      }
    }
    renderer.setRenderTarget(this.scene);
    renderer.render(scene, camera);
    for (const { quad, to } of this.steps) {
      renderer.setRenderTarget(to);
      quad.render(renderer);
    }
    renderer.setRenderTarget(null);
    this.develop.render();
  }

  dispose() {
    for (const made of [this.scene, ...this.down, ...this.up]) made.dispose();
    for (const { quad } of this.steps) (quad.material as THREE.Material).dispose();
    this.develop.dispose();
  }
}
