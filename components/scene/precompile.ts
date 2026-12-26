import { useEffect, useState } from "react";
import { useThree } from "@react-three/fiber";
import type * as THREE from "three/webgpu";
import { useWorld } from "./world";

// Shaders compile the first time something is drawn, and that frame stalls
// while the browser waits for the compiler: a flock that came from behind the
// viewer stopped dead as it entered the view, the first look behind the starting
// view froze while the beach and the stacks compiled, and so did the first rain.
// Instead, every shader is compiled ahead while nothing of it is on screen: the
// whole scene before its first frame (SceneStart), and what arrives later as it
// mounts (useWarmed). The browser compiles them side by side, off the page's
// thread, and nothing is drawn with a shader that isn't ready.

/** The renderer: React Three Fiber's types still name the old one. */
export function useRenderer() {
  return useThree((three) => three.gl) as unknown as THREE.WebGPURenderer;
}

/**
 * True once the shaders of `objects` are compiled (at once without `enabled`).
 * A model arriving after the first view stays hidden until then. Its own changes
 * to its materials must be in place by the time this hook's effect runs (declare
 * it after them).
 */
export function useWarmed(objects: readonly (THREE.Object3D | null | undefined)[], enabled = true) {
  const renderer = useRenderer();
  const scene = useThree((three) => three.scene) as unknown as THREE.Scene;
  const camera = useThree((three) => three.camera);
  const world = useWorld();
  const [warm, setWarm] = useState(!enabled);

  useEffect(() => {
    if (!enabled) return;
    const roots = objects.filter((object): object is THREE.Object3D => Boolean(object));
    if (roots.length === 0) return;
    let alive = true;
    // Once mounting has settled: children add their parts in their own effects.
    const start = setTimeout(() => {
      void world.compile(renderer, scene, camera, roots).finally(() => {
        if (alive) setWarm(true);
      });
    }, 0);
    return () => {
      alive = false;
      clearTimeout(start);
    };
    // The list's contents, not its identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, renderer, scene, camera, world, ...objects]);

  return warm;
}
