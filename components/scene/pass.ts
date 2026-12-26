import * as THREE from "three/webgpu";
import type { Node } from "./nodes";

// Passes: a shader over a whole target, once. The waves, the air, the clouds, the sky's
// maps and the picture are made of them, about forty in all. Compiled on their first draw,
// most of them in the first frame, they were the longest the page stood still as it opened;
// so they're compiled ahead, one after the other (compilePasses).

/** A pass, and what it draws into. */
export type Pass = [quad: THREE.QuadMesh, target: THREE.RenderTarget];

/**
 * The vertices three gives a quad's material, but only while it draws, and then takes back:
 * compiled ahead without them, it was another shader, compiled again at the first draw.
 */
export function keepVertices(quad: THREE.QuadMesh) {
  const material = quad.material as THREE.NodeMaterial;
  quad.render({ render: () => void (keepVertices.node = material.vertexNode) } as unknown as THREE.WebGPURenderer);
  material.vertexNode = keepVertices.node;
  return quad;
}
keepVertices.node = null as THREE.NodeMaterial["vertexNode"];

/** One full-target pass writing `node` (four raw values). */
export function pass(node: Node) {
  const material = new THREE.NodeMaterial();
  material.fragmentNode = node;
  material.fog = false;
  material.depthTest = false;
  material.depthWrite = false;
  material.blending = THREE.NoBlending;
  return keepVertices(new THREE.QuadMesh(material));
}

/** Compiles them one after the other, letting the page breathe in between. */
export async function compilePasses(renderer: THREE.WebGPURenderer, passes: Pass[]) {
  for (const [quad, target] of passes) {
    const before = renderer.getRenderTarget();
    const { depth, stencil } = renderer;
    renderer.setRenderTarget(target);
    // A compilation goes by the renderer's depth, a draw by its target's: they have to agree,
    // or on WebGPU it's another pipeline, made again at the first draw.
    renderer.depth = target.depthBuffer;
    renderer.stencil = target.stencilBuffer;
    // What's to compile is gathered at once; only the waiting comes after.
    const ready = renderer.compileAsync(quad, quad.camera);
    Object.assign(renderer, { depth, stencil });
    renderer.setRenderTarget(before);
    await ready;
  }
}
