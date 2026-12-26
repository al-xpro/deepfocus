"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { registerWallpaperCapture } from "../wallpaper";
import { uncullGulls } from "./life/Gulls";
import { useRenderer } from "./precompile";
import { useWorld } from "./world";

/**
 * Lets the interface capture one frame of the scene at any size: the drawing
 * buffer is resized, one frame rendered and copied into a 2D canvas, and the
 * canvas put back and redrawn at once, all in the same task (the copy is taken
 * before the browser clears the buffer, so `preserveDrawingBuffer` stays off).
 * The interface is HTML over the canvas, so it's never in the image.
 */
export default function WallpaperCapture() {
  const gl = useRenderer();
  const scene = useThree((state) => state.scene) as unknown as THREE.Scene;
  const camera = useThree((state) => state.camera);
  const world = useWorld();

  useEffect(() => {
    registerWallpaperCapture((width, height) => {
      const view = camera as THREE.PerspectiveCamera;
      const size = gl.getSize(new THREE.Vector2());
      const ratio = gl.getPixelRatio();
      const aspect = view.aspect;
      // Within what any GPU can draw in full light.
      const limit = 4096;
      const scale = Math.min(1, limit / Math.max(width, height));
      const w = Math.round(width * scale);
      const h = Math.round(height * scale);
      const frame = document.createElement("canvas");
      frame.width = w;
      frame.height = h;
      const context = frame.getContext("2d");
      if (!context) return null;
      try {
        gl.setPixelRatio(1);
        gl.setSize(w, h, false);
        view.aspect = w / h;
        view.updateProjectionMatrix();
        // Its own frame sees more or less than the screen: every gull out is drawn.
        uncullGulls();
        world.render(gl, scene, view, w, h);
        context.drawImage(gl.domElement, 0, 0, w, h);
      } finally {
        gl.setPixelRatio(ratio);
        gl.setSize(size.x, size.y, false);
        view.aspect = aspect;
        view.updateProjectionMatrix();
        world.render(gl, scene, view, gl.domElement.width, gl.domElement.height);
      }
      return frame;
    });
    return () => registerWallpaperCapture(null);
  }, [gl, scene, camera, world]);

  return null;
}
