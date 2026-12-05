import { useEffect, useState } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

// Shaders compile the first time something is drawn, and that frame stalls
// while the browser waits for the compiler: a flock that came from behind the
// viewer stopped dead for a third of a second as it entered the view
// (measured), the first look behind the starting view froze while the beach
// and the stacks compiled, and so did the first winter (its ice) and the first
// rain. Instead, every shader is compiled ahead, all at once, while nothing of
// it is on screen: the whole scene before its first frame (SceneStart), and
// what arrives later as it mounts (useWarmed, the life). The browser compiles
// them side by side (KHR_parallel_shader_compile), off the page's thread, and
// nothing is drawn with a shader that isn't ready. Each is compiled for the
// screen and for a render target (the sea's reflection, the environment map),
// which needs its own variant.

const offscreen = new THREE.WebGLRenderTarget(1, 1);

/** Where a shader may be drawn: the screen (null) and render targets. */
export const SCREEN_AND_TARGETS: ReadonlyArray<THREE.WebGLRenderTarget | null> = [null, offscreen];
/** Only into render targets (the environment map's sky). */
export const TARGETS_ONLY: ReadonlyArray<THREE.WebGLRenderTarget | null> = [offscreen];

/**
 * Compiles every material under `roots` (visible or not) against the scene's
 * lights, fog and environment, for each of `targets`. Resolves once the GPU
 * has the programs ready (`compileAsync`).
 */
export function precompile(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  roots: THREE.Object3D[],
  targets: ReadonlyArray<THREE.WebGLRenderTarget | null> = SCREEN_AND_TARGETS
) {
  const previous = gl.getRenderTarget();
  const ready: Array<Promise<unknown>> = [];
  // The render target only matters for the synchronous part of each call.
  for (const target of targets) {
    gl.setRenderTarget(target);
    for (const root of roots) ready.push(gl.compileAsync(root, camera, scene));
  }
  gl.setRenderTarget(previous);
  return Promise.all(ready);
}

/**
 * True once the shaders of `objects` are compiled (at once without `enabled`).
 * A model arriving after the first view stays hidden until then: drawn at
 * once, it would stall the frame it first comes into view, or into the sea's
 * reflection. Its own changes to its materials must be in place by the time
 * this hook's effect runs (declare it after them).
 */
export function useWarmed(objects: readonly (THREE.Object3D | null | undefined)[], enabled = true) {
  const gl = useThree((three) => three.gl);
  const scene = useThree((three) => three.scene);
  const camera = useThree((three) => three.camera);
  const [warm, setWarm] = useState(!enabled);

  useEffect(() => {
    if (!enabled) return;
    const roots = objects.filter((object): object is THREE.Object3D => Boolean(object));
    if (roots.length === 0) return;
    let alive = true;
    // Once mounting has settled: children add their parts in their own effects.
    const start = setTimeout(() => {
      void precompile(gl, scene, camera, roots).then(() => {
        if (alive) setWarm(true);
      });
    }, 0);
    return () => {
      alive = false;
      clearTimeout(start);
    };
    // The list's contents, not its identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, gl, scene, camera, ...objects]);

  return warm;
}
