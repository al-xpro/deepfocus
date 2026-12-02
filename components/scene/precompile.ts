import * as THREE from "three";

// Shaders compile the first time something is drawn, and that frame stalls:
// a flock that came from behind the viewer stopped dead for a third of a
// second as it entered the view (measured), and a dolphin's first leap, the
// first time it's seen in the sea's reflection. Life that arrives after the
// first view compiles its shaders as it mounts instead, while nothing of it
// is on screen: for the screen, and for the reflection (drawn into a render
// target, which needs its own variant of each shader).

const offscreen = new THREE.WebGLRenderTarget(1, 1);

/**
 * Compiles every material under `roots` (visible or not) against the scene's
 * lights, fog and environment, for the screen and for a render target.
 * Resolves once the GPU has the programs ready (`compileAsync`).
 */
export function precompile(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, roots: THREE.Object3D[]) {
  const previous = gl.getRenderTarget();
  const ready: Array<Promise<unknown>> = [];
  // The render target only matters for the synchronous part of each call.
  for (const target of [null, offscreen]) {
    gl.setRenderTarget(target);
    for (const root of roots) ready.push(gl.compileAsync(root, camera, scene));
  }
  gl.setRenderTarget(previous);
  return Promise.all(ready);
}
