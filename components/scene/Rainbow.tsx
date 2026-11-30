"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { getFrameSnapshot, getWeather } from "./sceneFrame";
import { vecFromSpherical } from "./timeUtils";
import { rainbowStrength } from "./skyLights";

// A rainbow when rain clears with the sun low enough: one bow, 40–42° around
// the point opposite the sun (violet inside, red outside), the sky a little
// brighter inside it. It needs rain lately (it lingers a minute or two after
// the rain stops) and sun on the rain (a sky not overcast), and the sun below
// 42° (higher, the bow is under the horizon). Drawn on a sphere far out around
// the viewer, in the sky only, behind the islands and the volcano. One bow
// only: no secondary bow, and none mirrored in the sea, where it read
// as a second rainbow.

const RADIUS = 19_000;
/** Seconds the rain's memory takes to fade once it stops. */
const AFTER_RAIN = 110;

const vertex = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vec4 world = modelMatrix * vec4( position, 1.0 );
    vDirection = world.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragment = /* glsl */ `
  uniform vec3 uAntiSun;
  uniform float uStrength;
  varying vec3 vDirection;
  // Violet (0) to red (1), soft and a little pastel, as a rainbow is.
  vec3 spectrum( float t ) {
    return vec3(
      smoothstep( 0.45, 0.85, t ) + 0.3 * ( 1.0 - smoothstep( 0.0, 0.2, t ) ),
      smoothstep( 0.12, 0.42, t ) * ( 1.0 - smoothstep( 0.6, 0.88, t ) ),
      1.0 - smoothstep( 0.25, 0.55, t )
    ) * 0.85 + 0.15;
  }
  float band( float x ) {
    return smoothstep( -0.18, 0.15, x ) * ( 1.0 - smoothstep( 0.85, 1.18, x ) );
  }
  void main() {
    vec3 direction = normalize( vDirection );
    // Not in the sea's reflection (drawn from a camera under the water).
    if ( direction.y <= 0.0 || cameraPosition.y < 0.0 ) discard;
    float angle = degrees( acos( clamp( dot( direction, uAntiSun ), -1.0, 1.0 ) ) );
    float p = ( angle - 40.4 ) / 2.0;
    vec3 color = spectrum( clamp( p, 0.0, 1.0 ) ) * band( p );
    // Inside the bow the sky is brighter.
    color += vec3( 0.16 ) * ( 1.0 - smoothstep( 25.0, 40.4, angle ) );
    // Rising out of the sea: faint at its feet.
    float feet = smoothstep( 0.0, 0.08, direction.y );
    gl_FragColor = vec4( color * uStrength * feet, 1.0 );
  }
`;

export default function Rainbow() {
  const mesh = useRef<THREE.Mesh>(null);
  const afterRain = useRef(0);
  const geometry = useMemo(() => new THREE.SphereGeometry(RADIUS, 96, 48, 0, Math.PI * 2, 0, Math.PI / 2), []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uAntiSun: { value: new THREE.Vector3(0, 1, 0) }, uStrength: { value: 0 } },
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

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material]
  );

  useFrame((state, delta) => {
    const bow = mesh.current;
    if (!bow) return;
    const weather = getWeather();
    const snapshot = getFrameSnapshot();
    // The rain's memory: full while it rains, fading over a minute or two after.
    const raining = THREE.MathUtils.smoothstep(weather.rain, 0.05, 0.25);
    afterRain.current = Math.max(raining, afterRain.current - Math.min(delta, 0.1) / AFTER_RAIN);
    const strength = rainbowStrength({ afterRain: afterRain.current, cloud: weather.cloud, fog: weather.fog, sunElev: snapshot.sunElev });
    bow.visible = strength > 0.005;
    if (!bow.visible) return;
    const shader = bow.material as THREE.ShaderMaterial;
    vecFromSpherical(snapshot.sunElev, snapshot.sunAz, shader.uniforms.uAntiSun.value).negate();
    // Gentle: added to the sky, a little more against a darker one.
    shader.uniforms.uStrength.value = strength * 0.2;
    bow.position.copy(state.camera.position);
  });

  return <mesh ref={mesh} geometry={geometry} material={material} visible={false} frustumCulled={false} renderOrder={-1} />;
}
