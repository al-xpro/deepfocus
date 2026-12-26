import * as THREE from "three/webgpu";
import { dot, float, Fn, If, log, max, min, mix, pow, saturate, select, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
import { atmosphere } from "./atmosphere";
import { live, type Node } from "./nodes";
import { pass, type Pass } from "./pass";
import { isSoftwareRenderer } from "./softwareGpu";

// The picture: the scene drawn in its full range of light, the sun's glare spread
// around it (J. Jimenez, SIGGRAPH 2014), then graded and developed like the
// realistic-ocean example's (vgpu, MIT, © 2025 Vercel, Inc.): richer mid-tones, a
// little warmth, highlights that roll off instead of clipping, S. Hill's ACES curve.

const LEVELS = 6;
const GLARE = 0.025;
const SATURATION = 1.25;
const BALANCE = [1.02, 1, 0.98] as const;
const VIGNETTE = 0.25;
const KNEE = 1.2;
/** The heat shimmer's strip, in CSS pixels below and above the horizon. */
const BELOW = 40;
const ABOVE = 140;

const layer = () => new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });

/** The layer an object is alone on while it's drawn for the first time (drawOnce). */
const ALONE = 30;
/** A camera, and what it draws into. */
export interface View {
  camera: THREE.Camera;
  target: THREE.RenderTarget;
}

/** WebGL on a GPU. With none (softwareGpu.ts), a first draw nobody sees costs more than it saves. */
function finishesOnDraw(renderer: THREE.WebGPURenderer) {
  const { gl } = renderer.backend as unknown as { gl?: WebGL2RenderingContext };
  return Boolean(gl) && !isSoftwareRenderer(gl!);
}

export class Picture {
  readonly exposure = uniform(0.3);
  /** The horizon's height on the picture (0 top … 1 bottom), and the picture's size in CSS pixels. */
  private readonly horizon = uniform(0.5);
  private readonly size = uniform(new THREE.Vector2(1, 1));
  private readonly forward = new THREE.Vector3();
  private readonly scene = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  private readonly down = Array.from({ length: LEVELS }, layer);
  private readonly up = Array.from({ length: LEVELS - 1 }, layer);
  private readonly texels = Array.from({ length: LEVELS }, () => uniform(new THREE.Vector2(1, 1)));
  private readonly steps: Array<{ quad: THREE.QuadMesh; to: THREE.RenderTarget }> = [];
  private readonly develop: THREE.RenderPipeline;
  private compiling: Promise<unknown> = Promise.resolve();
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
      // Summer's heat shimmer: everything far off trembles in a strip around the horizon
      // (the picture's alpha says how far each pixel is), the rocks near the viewer stand still.
      const heat = live(atmosphere.uHeat);
      If(heat.greaterThan(0.01), () => {
        const clock = live(atmosphere.uHeatClock);
        const above = this.horizon.sub(at.y).mul(this.size.y).toVar() as Node;
        const x = at.x.mul(this.size.x).toVar();
        const strength = smoothstep(-BELOW, -(BELOW - 14), above).mul(smoothstep(ABOVE - 50, ABOVE, above).oneMinus()).mul(heat);
        const sway = sin(above.mul(0.8).add(clock.mul(6)).add(x.mul(0.006))).mul(0.55).add(sin(above.mul(2.1).sub(clock.mul(9.5)).add(x.mul(0.013))).mul(0.3)).add(sin(above.mul(4.7).add(clock.mul(13))).mul(0.15));
        const boil = sin(above.mul(1.3).add(clock.mul(7.3)).add(x.mul(0.02))).mul(0.6);
        const moved = vec2(sway.mul(3.6), boil.mul(1.4)).mul(strength).div(this.size).toVar();
        const far = (from: Node): Node => (texture(this.scene.texture, from) as Node).level(0).a;
        at.addAssign(moved.mul(min(far(at), far(at.add(moved)))));
      });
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

  render(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, width: number, height: number) {
    this.draw(renderer, scene, camera, width, height);
    this.present(renderer);
  }

  /** The finished picture, onto the canvas (or the target set before). */
  present(renderer: THREE.WebGPURenderer) {
    renderer.setRenderTarget(null);
    this.develop.render();
  }

  /** Everything but the canvas: the scene and the sun's glare, into targets of their own. */
  draw(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, width: number, height: number) {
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
    const ratio = renderer.getPixelRatio();
    this.size.value.set(width / ratio, height / ratio);
    // Where a flat sea ends: straight ahead at the eye's own height.
    camera.getWorldDirection(this.forward);
    const flat = Math.max(Math.hypot(this.forward.x, this.forward.z), 1e-4);
    this.horizon.value = 0.5 + (0.5 * (this.forward.y / flat)) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    renderer.setRenderTarget(this.scene);
    renderer.render(scene, camera);
    for (const { quad, to } of this.steps) {
      renderer.setRenderTarget(to);
      quad.render(renderer);
    }
    renderer.setRenderTarget(null);
  }

  /** Its passes, to compile ahead. */
  passes(): Pass[] {
    return this.steps.map(({ quad, to }): Pass => [quad, to]);
  }

  /** Compiles what's under `roots` for this picture, hidden or not; nothing of it is seen. `mirror`: the sea's, which draws the land too. */
  compile(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera, roots: THREE.Object3D[], mirror: View, onProgress?: (share: number) => void) {
    // One at a time: the renderer keeps one compilation's state.
    return this.inTurn(async () => {
      const land = await this.compileNow(renderer, scene, camera, roots, onProgress);
      if (finishesOnDraw(renderer)) await this.drawOnce(renderer, scene, land, [{ camera, target: this.scene }, mirror]);
    });
  }

  private inTurn<T>(task: () => Promise<T>) {
    const turn = this.compiling.then(task);
    this.compiling = turn.catch(() => {});
    return turn;
  }

  /** Compiles a scene of its own for a target of its own (the land's shadows), in turn with the rest. */
  compileFor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.RenderTarget) {
    return this.inTurn(() => {
      const before = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      const ready = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(before);
      return ready;
    });
  }

  /**
   * WebGL finishes a shader only when something is first drawn with it, ready or not: a model behind
   * the viewer froze the first turn toward it. So each is drawn once, alone on a layer of its own, under
   * a picture that's drawn over it at once; one a frame.
   */
  private async drawOnce(renderer: THREE.WebGPURenderer, scene: THREE.Scene, objects: THREE.Object3D[], views: View[]) {
    scene.traverse((object) => {
      if ((object as THREE.Light).isLight) object.layers.enable(ALONE);
    });
    for (const object of objects) {
      await new Promise(requestAnimationFrame);
      const hidden: THREE.Object3D[] = [];
      let top = object;
      for (let at: THREE.Object3D | null = object; at; at = at.parent) {
        if (!at.visible) hidden.push(at);
        at.visible = true;
        top = at;
      }
      // The palms: only copies of the ones that are compiled stand in the scene.
      const visits = top !== scene;
      if (visits) scene.add(top);
      const { frustumCulled, layers } = object;
      const { mask } = layers;
      object.frustumCulled = false;
      layers.set(ALONE);
      const before = renderer.getRenderTarget();
      for (const { camera, target } of views) {
        const seen = camera.layers.mask;
        camera.layers.set(ALONE);
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        camera.layers.mask = seen;
      }
      renderer.setRenderTarget(before);
      layers.mask = mask;
      object.frustumCulled = frustumCulled;
      if (visits) scene.remove(top);
      for (const at of hidden) at.visible = false;
    }
  }

  /** Returns an object for each material that the view may not have drawn yet. */
  private async compileNow(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera, roots: THREE.Object3D[], onProgress?: (share: number) => void) {
    const unseen = new Map<THREE.Material, THREE.Object3D>();
    for (const root of roots) {
      const hidden: THREE.Object3D[] = [];
      // The renderer leaves out of a compilation what the camera doesn't see: the stacks, the beach
      // and the volcano, behind the starting view, then compiled on the first turn toward them, which froze.
      const culled: THREE.Object3D[] = [];
      const show = (object: THREE.Object3D) => {
        // Whatever is drawn: meshes, and the volcano's plume, which is sprites.
        const { material } = object as THREE.Mesh;
        // In the whole scene, the land: what else is hidden there (rain, snow) comes with the weather.
        if (material && !Array.isArray(material) && (root !== scene || object.frustumCulled)) unseen.set(material, object);
        if (object.frustumCulled) {
          culled.push(object);
          object.frustumCulled = false;
        }
        if (object.visible) return;
        hidden.push(object);
        object.visible = true;
      };
      root.traverse(show);
      root.traverseAncestors(show);
      const before = renderer.getRenderTarget();
      renderer.setRenderTarget(this.scene);
      // What's to compile is gathered at once; only the waiting comes after.
      const ready = renderer.compileAsync(root, camera, scene, onProgress && (({ loaded, total }: ProgressEvent) => onProgress(loaded / total)));
      renderer.setRenderTarget(before);
      for (const object of hidden) object.visible = false;
      for (const object of culled) object.frustumCulled = true;
      await ready;
    }
    return [...unseen.values()];
  }

  dispose() {
    for (const made of [this.scene, ...this.down, ...this.up]) made.dispose();
    for (const { quad } of this.steps) (quad.material as THREE.Material).dispose();
    this.develop.dispose();
  }
}
