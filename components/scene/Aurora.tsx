"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useReducedMotion } from "framer-motion";
import * as THREE from "three";
import { getFrameSnapshot, getSeason, getWeather } from "./sceneFrame";
import { sceneParams } from "./sceneParams";
import { vecFromSpherical } from "./timeUtils";
import { CLOUD_COVER_GLSL, skyClouds } from "./skyClouds";
import { auroraStrength } from "./skyLights";

// The aurora on winter nights: curtains of green light low over the pole
// (north, or south below the equator), violet toward their tops, folding and
// rippling slowly, with fine rays running up them. Strongest at high
// latitudes, faint at mid ones, none in the tropics; only on a dark winter
// night, hidden behind clouds (the sky's own, skyClouds.ts) and gone in fog.
// Drawn on a band of a sphere far out, past the volcano, which stands in front.

const RADIUS = 19_500;
/** Around the pole: ±80° of azimuth, from 5° to 52° above the horizon. */
const SPREAD = THREE.MathUtils.degToRad(160);
const LOW = THREE.MathUtils.degToRad(90 - 52);
const HEIGHT = THREE.MathUtils.degToRad(47);

const vertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vDirection;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4( position, 1.0 );
    vDirection = world.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragment = /* glsl */ `
  uniform float uAuroraTime;
  uniform float uStrength;
  varying vec2 vUv;
  varying vec3 vDirection;
  ${CLOUD_COVER_GLSL}
  float auroraHash( vec2 p ) {
    return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
  }
  float auroraNoise( vec2 p ) {
    vec2 i = floor( p );
    vec2 f = fract( p );
    vec2 u = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( auroraHash( i ), auroraHash( i + vec2( 1.0, 0.0 ) ), u.x ),
                mix( auroraHash( i + vec2( 0.0, 1.0 ) ), auroraHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
  }
  // One curtain: a bright lower edge that wanders up and down along the arc,
  // fading upward, with fine vertical rays.
  float curtain( vec2 uv, float offset, float t ) {
    float fold = auroraNoise( vec2( uv.x * 5.0 + offset, t * 0.07 ) ) * 0.6 + auroraNoise( vec2( uv.x * 13.0 - offset, t * 0.11 ) ) * 0.4;
    float base = 0.08 + 0.32 * fold;
    float above = uv.y - base;
    float edge = smoothstep( -0.025, 0.02, above );
    float rise = exp( -max( above, 0.0 ) * ( 3.2 + 2.0 * fold ) );
    float rays = 0.45 + 0.55 * auroraNoise( vec2( uv.x * 90.0 + offset * 7.0 + t * 0.25, t * 0.15 ) );
    float pulse = 0.65 + 0.35 * auroraNoise( vec2( uv.x * 2.5 - t * 0.05, offset ) );
    return edge * rise * rays * pulse;
  }
  void main() {
    vec2 uv = vUv;
    float t = uAuroraTime;
    float a = curtain( uv, 0.0, t ) + 0.6 * curtain( uv + vec2( 0.07, 0.06 ), 3.7, t * 0.8 );
    // Green low down, violet higher up.
    vec3 green = vec3( 0.18, 1.0, 0.52 );
    vec3 violet = vec3( 0.55, 0.22, 0.85 );
    vec3 color = mix( green, violet, smoothstep( 0.25, 0.75, uv.y ) );
    // Soft at the ends of the arc and at the horizon.
    float ends = smoothstep( 0.0, 0.2, uv.x ) * ( 1.0 - smoothstep( 0.8, 1.0, uv.x ) );
    vec3 direction = normalize( vDirection );
    float clear = 1.0 - cloudCover( direction );
    float horizon = smoothstep( 0.0, 0.06, direction.y );
    // In the sea's reflection (drawn from a camera under the water), only a faint glow.
    float mirrored = cameraPosition.y < 0.0 ? 0.3 : 1.0;
    gl_FragColor = vec4( color * a * ends * clear * horizon * uStrength * mirrored, 1.0 );
  }
`;

export default function Aurora() {
  const mesh = useRef<THREE.Mesh>(null);
  const reduceMotion = useReducedMotion();
  const geometry = useMemo(() => new THREE.SphereGeometry(RADIUS, 64, 24, -SPREAD / 2, SPREAD, LOW, HEIGHT), []);
  // Built here, not as JSX props: R3F copies uniforms passed as props, and this
  // one must share the sky's cloud uniforms.
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uAuroraTime: { value: 0 }, uStrength: { value: 0 }, ...skyClouds },
        vertexShader: vertex,
        fragmentShader: fragment,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        fog: false,
      }),
    []
  );
  const clock = useRef(0);
  const pole = useRef(new THREE.Vector3());

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );

  useFrame((state, delta) => {
    const band = mesh.current;
    if (!band) return;
    const snapshot = getFrameSnapshot();
    const weather = getWeather();
    const latitude = sceneParams.location?.latitude ?? 40;
    const strength = auroraStrength({
      sunElev: snapshot.sunElev,
      winter: getSeason().name === "winter",
      cloud: weather.cloud,
      fog: weather.fog,
      latitude,
    });
    band.visible = strength > 0.005;
    if (!band.visible) return;
    clock.current += Math.min(delta, 0.1) * (reduceMotion ? 0.2 : 1);
    const shader = band.material as THREE.ShaderMaterial;
    shader.uniforms.uAuroraTime.value = clock.current;
    shader.uniforms.uStrength.value = strength * 0.55;
    // Centered on the pole: north above the equator, south below it.
    vecFromSpherical(0, latitude >= 0 ? 0 : 180, pole.current);
    band.position.copy(state.camera.position);
    // The band is built centered on −x (north in the scene); turn it to face the pole.
    band.rotation.y = Math.atan2(pole.current.x, pole.current.z) + Math.PI / 2;
  });

  return <mesh ref={mesh} geometry={geometry} material={material} visible={false} frustumCulled={false} renderOrder={-1} />;
}
