import * as THREE from "three/webgpu";
import { cameraPosition, cos, dot, float, Fn, fract, mix, output, positionView, select, sin, smoothstep, uniform, vec2, vec3, vec4 } from "three/tsl";

// What the scene's shaders share. They're written as three's nodes (TSL), which
// become WGSL on WebGPU and GLSL on its WebGL 2 fallback: one shader, both.

/** A shader node. TSL's own types don't follow swizzles and overloads, so nodes are untyped here. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Node = any;

/** A number kept in `{ value }` elsewhere, read each time something is drawn. */
export const live = (source: { value: number }): Node => (uniform(source.value) as Node).onRenderUpdate(() => source.value);

/** A value of the object being drawn: one material serves many objects, each with its own. */
export function perObject<T extends number | THREE.Vector2 | THREE.Vector3>(start: T, read: (object: THREE.Object3D) => T): Node {
  return (uniform(start as never) as Node).onObjectUpdate(({ object }: { object: THREE.Object3D }) => read(object));
}

/**
 * How far a point is, 0 near … 1 far: what a material leaves in the picture's
 * alpha, so that the summer's heat shimmer moves only what's far off
 * (picture.ts). In the sea's mirror (drawn from under the water) alpha says that
 * something is there: 1.
 */
export const farness: Node = Fn(() => select(cameraPosition.y.lessThan(0), float(1), smoothstep(900, 1700, (positionView as Node).z.negate())))();

/** For a standard material: its color as it is, its distance in the alpha. */
export function markDistance(material: THREE.NodeMaterial) {
  material.outputNode = vec4((output as Node).rgb, farness);
}

/** Blending that leaves the picture's alpha (the distance of what's behind) alone. */
export function blendOver(material: THREE.Material, additive = false) {
  material.blending = THREE.CustomBlending;
  material.blendSrc = THREE.SrcAlphaFactor;
  material.blendDst = additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor;
  material.blendSrcAlpha = THREE.ZeroFactor;
  material.blendDstAlpha = THREE.OneFactor;
}

export const luma = (color: Node): Node => dot(color, vec3(0.2126, 0.7152, 0.0722));

/** Two and one random numbers for a place, 0 … 1: no sine, the same on every GPU. */
export const hash2: Node = Fn(([p]: Node[]) => {
  const q = (fract(p.xyx.mul(vec3(0.1031, 0.103, 0.0973))) as Node).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return fract(q.xx.add(q.yz).mul(q.zy));
});
const hash1: Node = Fn(([p]: Node[]) => {
  const q = (fract(p.xyx.mul(vec3(0.1031, 0.103, 0.0973))) as Node).toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return fract(q.x.add(q.y).mul(q.z));
});

/** Smooth noise, 0 … 1. */
export const noise: Node = Fn(([p]: Node[]) => {
  const i = p.floor().toVar();
  const f = (fract(p) as Node).toVar();
  const w = f.mul(f).mul(f.mul(-2).add(3)).toVar();
  const at = (x: number, y: number) => hash1(i.add(vec2(x, y)));
  return mix(mix(at(0, 0), at(1, 0), w.x), mix(at(0, 1), at(1, 1), w.x), w.y);
});

/** A standard material as its node version, ready to be given nodes. `skip`: what the caller sets itself. */
export function toNodeMaterial(source: THREE.MeshStandardMaterial, skip: string[] = []) {
  const material = new THREE.MeshStandardNodeMaterial();
  const from = source as unknown as Record<string, unknown>;
  const to = material as unknown as Record<string, unknown>;
  for (const key in from) {
    if (["uuid", "type", "userData", "onBeforeCompile", "customProgramCacheKey", ...skip].includes(key)) continue;
    to[key] = from[key];
  }
  return material;
}

/** Turns about each axis, for posing in a shader. */
export const turnX = (v: Node, a: Node): Node => {
  const c = cos(a), s = sin(a);
  return vec3(v.x, v.y.mul(c).sub(v.z.mul(s)), v.y.mul(s).add(v.z.mul(c)));
};
export const turnY = (v: Node, a: Node): Node => {
  const c = cos(a), s = sin(a);
  return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
};
export const turnZ = (v: Node, a: Node): Node => {
  const c = cos(a), s = sin(a);
  return vec3(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)), v.z);
};

/** Many soft points drawn as one: `at` their places, `size` in CSS pixels, one per instance. */
export function points(count: number, { at, size, color, opacity, additive = false }: { at: Node; size: Node; color: Node; opacity: Node; additive?: boolean }) {
  const material = new THREE.PointsNodeMaterial({ transparent: true, depthWrite: false, sizeAttenuation: false });
  material.fog = false;
  material.positionNode = at;
  material.sizeNode = typeof size === "number" ? (float(size) as Node) : size;
  material.colorNode = color;
  material.opacityNode = opacity;
  blendOver(material, additive);
  const sprite = new THREE.Sprite(material as unknown as THREE.SpriteMaterial);
  sprite.count = count;
  sprite.frustumCulled = false;
  return sprite;
}
