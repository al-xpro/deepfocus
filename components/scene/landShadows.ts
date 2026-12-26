import * as THREE from "three/webgpu";
import { clamp, dot, float, floor, Fn, fract, If, mix, normalWorld, positionWorld, step, texture, uniform, vec2 } from "three/tsl";
import type { Node } from "./nodes";
import { quality } from "./quality";

// The land's own shadows, and the ones it lays on the sea. Each stretch of land is drawn
// once from where the sun stands, and what the sun can't see is in shade. The land doesn't
// move: it's drawn again only when the sun has, by a tenth of a degree.

export type LandRegion = "stacks" | "beach" | "promontory";

const SIZE = quality.shadows;
/** The sun moving this far (radians) draws the shadows again. */
const TURN = 0.0018;
/** Seconds a shadow takes to come in once its land has arrived. */
const COMES_IN = 1.4;

class Region {
  readonly target = new THREE.RenderTarget(SIZE, SIZE, { depthTexture: new THREE.DepthTexture(SIZE, SIZE, THREE.FloatType), generateMipmaps: false });
  readonly casters = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  readonly drawnFor = new THREE.Vector3();
  ready = false;
  stale = true;
  /** The light's frame: the middle of the land, its axes, how wide it is. */
  private readonly middle = uniform(new THREE.Vector3());
  private readonly right = uniform(new THREE.Vector3(1, 0, 0));
  private readonly up = uniform(new THREE.Vector3(0, 0, 1));
  private readonly way = uniform(new THREE.Vector3(0, 1, 0));
  private readonly wide = uniform(1);
  /** How much its shadows show, 0 … 1. */
  readonly strength = uniform(0);
  private readonly depths: Node;
  private readonly sphere = new THREE.Sphere();

  constructor() {
    const { depthTexture } = this.target;
    depthTexture!.minFilter = depthTexture!.magFilter = THREE.NearestFilter;
    this.depths = texture(depthTexture!);
    this.casters.matrixAutoUpdate = false;
  }

  /** Measures its land again. */
  fit() {
    const box = new THREE.Box3();
    for (const caster of this.casters.children as THREE.Mesh[]) {
      caster.geometry.computeBoundingBox();
      box.union(caster.geometry.boundingBox!.clone().applyMatrix4(caster.matrixWorld));
    }
    // What's under the sea casts nothing that shows.
    box.min.y = Math.max(box.min.y, -2);
    box.getBoundingSphere(this.sphere);
    this.middle.value.copy(this.sphere.center);
    this.wide.value = Math.max(1, this.sphere.radius * 2);
    this.stale = true;
  }

  draw(renderer: THREE.WebGPURenderer, way: THREE.Vector3) {
    const { camera, sphere } = this;
    const radius = this.wide.value / 2;
    camera.position.copy(sphere.center).addScaledVector(way, radius);
    camera.up.set(0, 1, 0);
    camera.lookAt(sphere.center);
    camera.left = camera.bottom = -radius;
    camera.right = camera.top = radius;
    camera.far = radius * 2;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.right.value.setFromMatrixColumn(camera.matrixWorld, 0);
    this.up.value.setFromMatrixColumn(camera.matrixWorld, 1);
    this.way.value.copy(way);
    renderer.setRenderTarget(this.target);
    renderer.render(this.casters, camera);
    this.drawnFor.copy(way);
    this.stale = false;
  }

  /** How much of the sun reaches a point, 0 … 1. `lift`: how far off the surface it's asked for, as a share of a shadow's pixel. */
  reaches(point: Node, normal: Node | null): Node {
    return Fn(() => {
      const lit = float(1).toVar();
      If((this.strength as Node).greaterThan(0.001), () => {
        const texel = (this.wide as Node).div(SIZE).toVar();
        const from = point.sub(this.middle).toVar();
        // Off the surface by a pixel or two, or it would shade itself.
        if (normal) from.addAssign(normal.mul(texel).mul(2.2));
        // Down the picture is down for the light: a target's first row is its top.
        const at: Node = (vec2 as Node)(dot(from, this.right), dot(from, this.up).negate()).div(this.wide).add(0.5).toVar();
        const deep = float(0.5).sub(dot(from, this.way).div(this.wide)).sub(texel.mul(1.2).div(this.wide)).toVar();
        If(at.x.greaterThan(0.004).and(at.x.lessThan(0.996)).and(at.y.greaterThan(0.004)).and(at.y.lessThan(0.996)), () => {
          const pixel = at.mul(SIZE).sub(0.5).toVar();
          const corner = floor(pixel).toVar();
          const f = fract(pixel).toVar() as Node;
          const open = float(0).toVar();
          const along = [f.oneMinus(), vec2(1), f] as Node[];
          for (let y = 0; y < 3; y++) {
            for (let x = 0; x < 3; x++) {
              const found = this.depths.sample(corner.add(vec2(x - 0.5, y - 0.5)).div(SIZE)).level(0).x;
              // Nothing there (1), or it's farther from the sun than this point.
              open.addAssign(along[x].x.mul(along[y].y).mul(clamp(step(deep, found).add(step(0.99999, found)), 0, 1)));
            }
          }
          lit.assign(mix(float(1), open.div(4), this.strength));
        });
      });
      return lit;
    })();
  }
}

const regions: Record<LandRegion, Region> = { stacks: new Region(), beach: new Region(), promontory: new Region() };
const all = Object.values(regions);
if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") Object.assign(window, { landShadows: regions });

/** On the land, for the lights that come from the sun: each mesh asks its own region (`userData.landRegion`). */
export const landShade: Node = Fn((builder: { object: THREE.Object3D }) => {
  const region = builder.object.userData.landRegion as LandRegion | undefined;
  return region ? regions[region].reaches(positionWorld as Node, normalWorld as Node) : float(1);
})();

/** On the sea: the land's shadows across the water, however long. */
export const shadeOnSea = (point: Node): Node =>
  all.map((region) => region.reaches(point, null)).reduce((lit, more) => lit.mul(more));

/** The land's meshes, once they stand in their place. Returns how to take them away. */
export function castShadows(name: LandRegion, land: THREE.Object3D, compile: (scene: THREE.Scene, camera: THREE.Camera, target: THREE.RenderTarget) => Promise<unknown>) {
  const region = regions[name];
  const made: THREE.Mesh[] = [];
  land.updateWorldMatrix(true, true);
  land.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const source = mesh.material as THREE.MeshStandardMaterial;
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, map: source.alphaTest > 0 ? source.map : null, alphaTest: source.alphaTest > 0 ? 0.4 : 0 });
    const caster = new THREE.Mesh(mesh.geometry, material);
    caster.matrixAutoUpdate = false;
    caster.matrix.copy(mesh.matrixWorld);
    caster.matrixWorld.copy(mesh.matrixWorld);
    made.push(caster);
  });
  region.casters.add(...made);
  region.fit();
  region.ready = false;
  region.strength.value = 0;
  let here = true;
  void compile(region.casters, region.camera, region.target).finally(() => {
    if (here) region.ready = true;
  });
  return () => {
    here = false;
    region.casters.remove(...made);
    for (const caster of made) (caster.material as THREE.Material).dispose();
    if (region.casters.children.length > 0) region.fit();
    else region.strength.value = 0;
  };
}

/** Once a frame: one region drawn at most. `strength`: how sharp the sunlight is, 0 (none, or through a deck) … 1. */
export function updateShadows(renderer: THREE.WebGPURenderer, way: THREE.Vector3, strength: number, dt: number) {
  const before = renderer.getRenderTarget();
  let drawn = false;
  for (const region of all) {
    const shows = region.ready && region.casters.children.length > 0;
    if (shows && !drawn && strength > 0 && (region.stale || region.drawnFor.angleTo(way) > TURN)) {
      region.draw(renderer, way);
      drawn = true;
    }
    const wanted = shows && !region.stale ? strength : 0;
    region.strength.value += THREE.MathUtils.clamp(wanted - region.strength.value, -dt / COMES_IN, dt / COMES_IN);
  }
  renderer.setRenderTarget(before);
}
