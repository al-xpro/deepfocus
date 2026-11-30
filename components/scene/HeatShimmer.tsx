"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { atmosphere } from "./atmosphere";

// Summer's heat shimmer (skyLights.ts decides when): the air over a sun-warmed
// ocean makes everything far off tremble. A strip of the finished frame around
// the horizon, tall enough for the promontory, is copied just before this quad
// draws (last of all) and drawn back wavering: sideways in thin rows that
// flicker, with a little vertical boil, gone at the strip's edges. The quad sits
// at a depth of FAR_ENOUGH units, so it only replaces what's farther than that:
// the promontory, the beach and its palms, the volcano and the far ocean waver;
// the rocks near the viewer and the water at their feet stay still. Only the
// strip is copied, and only while there's heat. Not seen by the mirror camera.

/** A layer the sea's mirror camera doesn't render (it draws layer 0 only). */
const SHIMMER_LAYER = 3;
/** The strip, in CSS pixels: how far below and above the horizon it reaches. */
const BELOW = 40;
const ABOVE = 140;
/** Only what's farther than this (units) shimmers. */
const FAR_ENOUGH = 700;

const vertexShader = /* glsl */ `
  uniform vec4 uRect;
  uniform vec2 uViewport;
  uniform float uDepth;
  void main() {
    vec2 corner = uRect.xy + ( position.xy * 0.5 + 0.5 ) * uRect.zw;
    gl_Position = vec4( corner / uViewport * 2.0 - 1.0, uDepth, 1.0 );
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D uStrip;
  uniform vec4 uRect;
  uniform float uHorizon;
  uniform float uPixel;
  uniform float uTime;
  uniform float uStrength;
  void main() {
    float above = ( gl_FragCoord.y - uHorizon ) / uPixel;
    // Full strength from just under the horizon to well up the promontory, fading at the edges.
    float k = smoothstep( -${BELOW.toFixed(1)}, -${(BELOW - 14).toFixed(1)}, above ) * ( 1.0 - smoothstep( ${(ABOVE - 50).toFixed(1)}, ${ABOVE.toFixed(1)}, above ) ) * uStrength;
    float x = gl_FragCoord.x / uPixel;
    float dx = sin( above * 0.8 + uTime * 6.0 + x * 0.006 ) * 0.55 + sin( above * 2.1 - uTime * 9.5 + x * 0.013 ) * 0.3 + sin( above * 4.7 + uTime * 13.0 ) * 0.15;
    float dy = sin( above * 1.3 + uTime * 7.3 + x * 0.02 ) * 0.6;
    vec2 offset = vec2( dx * 3.6, dy * 1.4 ) * k * uPixel;
    vec2 at = ( gl_FragCoord.xy - uRect.xy + offset ) / uRect.zw;
    vec2 edge = 0.5 / uRect.zw;
    gl_FragColor = texture2D( uStrip, clamp( at, edge, 1.0 - edge ) );
  }
`;

export default function HeatShimmer() {
  const camera = useThree((state) => state.camera);
  const ref = useRef<THREE.Mesh>(null);
  const resources = useMemo(() => {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uStrip: { value: null as THREE.FramebufferTexture | null },
        uRect: { value: new THREE.Vector4(0, 0, 0, 0) },
        uViewport: { value: new THREE.Vector2(1, 1) },
        uHorizon: { value: 0 },
        uPixel: { value: 1 },
        uTime: { value: 0 },
        uStrength: { value: 0 },
        uDepth: { value: 0.99 },
      },
      vertexShader,
      fragmentShader,
      depthTest: true,
      depthWrite: false,
      transparent: true,
      blending: THREE.NoBlending,
      toneMapped: false,
      fog: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10_000;
    mesh.layers.set(SHIMMER_LAYER);
    mesh.visible = false;
    const state = {
      strip: null as THREE.FramebufferTexture | null,
      buffer: new THREE.Vector2(),
      forward: new THREE.Vector3(),
      point: new THREE.Vector3(),
      at: new THREE.Vector2(),
    };
    // Just before it draws, the frame so far holds everything else: copy the strip.
    mesh.onBeforeRender = (renderer, _scene, view) => {
      const uniforms = material.uniforms;
      const target = renderer.getRenderTarget();
      if (target) state.buffer.set(target.width, target.height);
      else renderer.getDrawingBufferSize(state.buffer);
      const pixel = state.buffer.y / Math.max(1, renderer.domElement.clientHeight || state.buffer.y);
      // The horizon of a flat sea: far ahead, at the eye's own height.
      view.getWorldDirection(state.forward);
      state.forward.y = 0;
      if (state.forward.lengthSq() < 1e-6) {
        uniforms.uRect.value.set(0, 0, 0, 0);
        return;
      }
      state.forward.normalize();
      state.point.copy(view.position).addScaledVector(state.forward, 15_000);
      state.point.y = view.position.y;
      state.point.project(view);
      const horizon = (state.point.y * 0.5 + 0.5) * state.buffer.y;
      const bottom = Math.max(0, Math.floor(horizon - BELOW * pixel));
      const top = Math.min(state.buffer.y, Math.ceil(horizon + ABOVE * pixel));
      const height = top - bottom;
      const width = Math.floor(state.buffer.x);
      if (height < 4 || width < 4) {
        uniforms.uRect.value.set(0, 0, 0, 0);
        return;
      }
      // A new strip only when its size changes (a resize, a wallpaper).
      if (!state.strip || state.strip.image.width !== width || state.strip.image.height !== height) {
        state.strip?.dispose();
        state.strip = new THREE.FramebufferTexture(width, height);
        state.strip.minFilter = THREE.LinearFilter;
        state.strip.magFilter = THREE.LinearFilter;
        uniforms.uStrip.value = state.strip;
      }
      state.at.set(0, bottom);
      renderer.copyFramebufferToTexture(state.strip, state.at);
      uniforms.uRect.value.set(0, bottom, width, height);
      uniforms.uViewport.value.copy(state.buffer);
      uniforms.uHorizon.value = horizon;
      uniforms.uPixel.value = pixel;
      // The quad's depth: a point FAR_ENOUGH ahead, through this camera's projection.
      const e = view.projectionMatrix.elements;
      uniforms.uDepth.value = (e[10] * -FAR_ENOUGH + e[14]) / FAR_ENOUGH;
    };
    return { mesh, material, state };
  }, []);

  useEffect(() => {
    camera.layers.enable(SHIMMER_LAYER);
  }, [camera]);

  useEffect(
    () => () => {
      resources.mesh.geometry.dispose();
      resources.material.dispose();
      resources.state.strip?.dispose();
    },
    [resources]
  );

  useFrame(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const heat = atmosphere.uHeat.value;
    mesh.visible = heat > 0.01;
    const uniforms = (mesh.material as THREE.ShaderMaterial).uniforms;
    uniforms.uStrength.value = heat;
    // The heat's own clock (slower under reduced motion).
    uniforms.uTime.value = atmosphere.uHeatClock.value;
  });

  return <primitive ref={ref} object={resources.mesh} />;
}
