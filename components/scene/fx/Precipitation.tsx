"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { motionPrefs } from "../motionPrefs";
import { getFrameSnapshot, getWeather, hazeColor, lightning } from "../sceneFrame";

// Rain, snow, hail and lightning around the viewer, from the weather on
// screen. They move entirely in the vertex shader (no work per frame on the
// CPU): each drop, flake or stone falls through a box around the camera and
// wraps around. Under reduced motion they fall slower and thinner, and
// lightning doesn't flash.
//
// Rain and a storm are different weathers, not one at two strengths: rain falls
// steady and nearly straight; a storm is a downpour, more than three times the
// drops, longer and faster, slanting in gusts, in curtains that sweep past.
// Snow in a blizzard: dense flakes driven sideways by the wind, each a small
// six-armed crystal turning as it falls (a soft dot when it's only a few
// pixels across). Hail: white stones falling fast and nearly straight, each
// bouncing once off the sea in a little hop before it's gone.

const RAIN = 9000;
const SNOW = 6000;
const HAIL = 3500;
const BOX = 150; // half the width of the box around the camera
const HEIGHT = 95;

const rainVertex = /* glsl */ `
  attribute vec3 aSeed;
  attribute float aEnd;
  uniform float uTime;
  uniform float uSpeed;
  uniform vec3 uCenter;
  uniform vec2 uWind;
  uniform float uLength;
  uniform float uCurtains;
  varying float vFade;
  void main() {
    float speed = uSpeed * (0.85 + 0.3 * fract(aSeed.x * 7.13 + aSeed.z * 3.7));
    float y = mod(aSeed.y - uTime * speed, ${HEIGHT}.0);
    vec3 p = vec3(uCenter.x + aSeed.x, y, uCenter.z + aSeed.z);
    vec3 dir = normalize(vec3(uWind.x, -1.0, uWind.y));
    p -= dir * aEnd * uLength;
    float d = length(p.xz - uCenter.xz);
    // Curtains: bands of heavier and lighter rain sweeping past with the wind.
    float band = 0.5 + 0.5 * sin((p.x * 0.9 + p.z * 0.45) * 0.045 - uTime * 1.6) * sin((p.z - p.x * 0.3) * 0.021 + uTime * 0.7);
    float curtain = mix(1.0, 0.25 + 1.1 * band, uCurtains);
    vFade = (1.0 - smoothstep(${BOX * 0.55}, ${BOX}.0, d)) * smoothstep(0.0, 3.0, y) * mix(1.0, 0.15, aEnd) * curtain;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const snowVertex = /* glsl */ `
  attribute vec3 aSeed;
  uniform float uTime;
  uniform float uSpeed;
  uniform vec3 uCenter;
  uniform vec2 uWind;
  uniform float uScale;
  uniform float uDrift;
  varying float vFade;
  varying float vSpin;
  varying float vSize;
  void main() {
    float phase = fract(aSeed.x * 3.17 + aSeed.z * 1.31) * 6.2831;
    // Each flake turns slowly as it falls, one way or the other.
    vSpin = phase + uTime * (fract(phase * 5.3) - 0.5) * 1.4;
    float y = mod(aSeed.y - uTime * uSpeed * (0.8 + 0.4 * fract(phase)), ${HEIGHT}.0);
    // Driven sideways by the wind, wrapping around the box.
    vec2 xz = mod(aSeed.xz + ${BOX}.0 + uWind * uDrift, ${BOX * 2}.0) - ${BOX}.0;
    vec3 p = vec3(uCenter.x + xz.x, y, uCenter.z + xz.y);
    p.x += sin(uTime * 0.7 + phase) * 1.6 + uWind.x * (${HEIGHT}.0 - y) * 0.15;
    p.z += cos(uTime * 0.53 + phase) * 1.6 + uWind.y * (${HEIGHT}.0 - y) * 0.15;
    float d = length(p.xz - uCenter.xz);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    // Flakes right at the camera would fill the screen: they fade, and no flake grows past a few pixels.
    vFade = (1.0 - smoothstep(${BOX * 0.55}, ${BOX}.0, d)) * smoothstep(0.0, 3.0, y) * smoothstep(6.0, 16.0, -mv.z);
    gl_PointSize = clamp(0.5 * uScale / max(-mv.z, 1.0), 1.0, 16.0);
    vSize = gl_PointSize;
    gl_Position = projectionMatrix * mv;
  }
`;

/** A snowflake: six arms, each with two pairs of side branches and a small hexagon at the heart. */
const snowFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vFade;
  varying float vSpin;
  varying float vSize;
  float segment(vec2 p, vec2 from, vec2 dir, float len, float width) {
    float t = clamp(dot(p - from, dir), 0.0, len);
    return smoothstep(width, width * 0.35, length(p - from - dir * t));
  }
  void main() {
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    float r = length(p);
    float disc = smoothstep(1.0, 0.3, r);
    // Fold the plane into one arm's sector (60°), mirrored across the arm.
    float a = atan(p.y, p.x) + vSpin;
    a = mod(a + 0.5236, 1.0472) - 0.5236;
    vec2 q = vec2(cos(a), abs(sin(a))) * r;
    float width = 0.13;
    float arm = segment(q, vec2(0.0), vec2(1.0, 0.0), 0.86, width);
    float twig1 = segment(q, vec2(0.42, 0.0), vec2(0.5, 0.866), 0.3, width * 0.85);
    float twig2 = segment(q, vec2(0.66, 0.0), vec2(0.5, 0.866), 0.17, width * 0.8);
    float heart = smoothstep(0.24, 0.14, r);
    // Arms thinner (more see-through) than the heart.
    float crystal = max(max(arm * 0.8, heart), max(twig1, twig2) * 0.7) * smoothstep(1.0, 0.88, r);
    // Too small to draw its arms: a soft dot.
    float shape = mix(disc, crystal, smoothstep(5.0, 10.0, vSize));
    gl_FragColor = vec4(uColor, uOpacity * vFade * shape);
  }
`;

/**
 * Hail: stones fall fast (a short streak), hit the sea and hop once, round and
 * fading, before they're gone. Each stone has its own cycle: the fall, then the hop.
 */
const hailVertex = /* glsl */ `
  attribute vec3 aSeed;
  uniform float uTime;
  uniform float uSpeed;
  uniform vec3 uCenter;
  uniform vec2 uWind;
  uniform float uScale;
  varying float vFade;
  varying float vHop;
  void main() {
    float jitter = fract(aSeed.x * 5.71 + aSeed.z * 2.29);
    float speed = uSpeed * (0.85 + 0.3 * jitter);
    float fall = ${HEIGHT}.0 / speed;
    float hopTime = 0.38;
    float t = mod(aSeed.y / ${HEIGHT}.0 * (fall + hopTime) + uTime, fall + hopTime);
    float y;
    vHop = 0.0;
    if (t < fall) {
      y = ${HEIGHT}.0 - speed * t;
    } else {
      // The hop: up a body length or so and down, quick.
      float h = t - fall;
      y = 7.0 * h - 18.5 * h * h;
      vHop = h / hopTime;
    }
    vec3 p = vec3(uCenter.x + aSeed.x, max(y, 0.0), uCenter.z + aSeed.z);
    p.xz += uWind * (${HEIGHT}.0 - p.y) * 0.08;
    float d = length(p.xz - uCenter.xz);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vFade = (1.0 - smoothstep(${(BOX * 0.45).toFixed(1)}, ${(BOX * 0.9).toFixed(1)}, d)) * smoothstep(5.0, 12.0, -mv.z) * (1.0 - vHop);
    gl_PointSize = clamp(0.42 * uScale / max(-mv.z, 1.0), 1.5, 12.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const hailFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vFade;
  varying float vHop;
  void main() {
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    // Falling, a short vertical streak; hopping off the sea, a round stone.
    float stretch = mix(3.2, 1.0, step(0.001, vHop));
    float d = length(vec2(p.x * stretch, p.y));
    float shape = smoothstep(1.0, 0.45, d) * smoothstep(1.0, 0.7, abs(p.y));
    gl_FragColor = vec4(uColor, uOpacity * vFade * shape);
  }
`;

const rainFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vFade;
  void main() {
    gl_FragColor = vec4(uColor, uOpacity * vFade);
  }
`;

function seeds(count: number, perItem: number) {
  const seed = new Float32Array(count * perItem * 3);
  for (let i = 0; i < count; i++) {
    const x = (Math.random() * 2 - 1) * BOX;
    const y = Math.random() * HEIGHT;
    const z = (Math.random() * 2 - 1) * BOX;
    for (let j = 0; j < perItem; j++) seed.set([x, y, z], (i * perItem + j) * 3);
  }
  return seed;
}

/** A jagged bolt from the cloud base down to the sea, by midpoint displacement. */
function boltPoints() {
  let points = [new THREE.Vector3(0, 620, 0), new THREE.Vector3((Math.random() - 0.5) * 160, 0, (Math.random() - 0.5) * 60)];
  let spread = 110;
  for (let level = 0; level < 6; level++) {
    const next: THREE.Vector3[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const mid = points[i].clone().lerp(points[i + 1], 0.5);
      mid.x += (Math.random() - 0.5) * spread;
      mid.z += (Math.random() - 0.5) * spread * 0.4;
      next.push(points[i], mid);
    }
    next.push(points[points.length - 1]);
    points = next;
    spread *= 0.55;
  }
  return points;
}

export default function Precipitation() {
  const rainRef = useRef<THREE.LineSegments>(null);
  const snowRef = useRef<THREE.Points>(null);
  const hailRef = useRef<THREE.Points>(null);
  const boltRef = useRef<THREE.Line>(null);
  const storm = useRef({ next: 6, start: -10, drift: 0 });
  const scratch = useRef({ color: new THREE.Color(), white: new THREE.Color(0xffffff) });

  const rain = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds(RAIN, 2), 3));
    geometry.setAttribute("aEnd", new THREE.BufferAttribute(new Float32Array(RAIN * 2).map((_, i) => i % 2), 1));
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(RAIN * 2 * 3), 3));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const material = new THREE.ShaderMaterial({
      vertexShader: rainVertex,
      fragmentShader: rainFragment,
      uniforms: {
        uTime: { value: 0 },
        uSpeed: { value: 70 },
        uCenter: { value: new THREE.Vector3() },
        uWind: { value: new THREE.Vector2() },
        uLength: { value: 6 },
        uCurtains: { value: 0 },
        uColor: { value: new THREE.Color() },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
    });
    return { geometry, material };
  }, []);

  const snow = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds(SNOW, 1), 3));
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SNOW * 3), 3));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const material = new THREE.ShaderMaterial({
      vertexShader: snowVertex,
      fragmentShader: snowFragment,
      uniforms: {
        uTime: { value: 0 },
        uSpeed: { value: 8 },
        uCenter: { value: new THREE.Vector3() },
        uWind: { value: new THREE.Vector2() },
        uScale: { value: 600 },
        uDrift: { value: 0 },
        uColor: { value: new THREE.Color() },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
    });
    return { geometry, material };
  }, []);

  const hail = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds(HAIL, 1), 3));
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(HAIL * 3), 3));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const material = new THREE.ShaderMaterial({
      vertexShader: hailVertex,
      fragmentShader: hailFragment,
      uniforms: {
        uTime: { value: 0 },
        uSpeed: { value: 140 },
        uCenter: { value: new THREE.Vector3() },
        uWind: { value: new THREE.Vector2() },
        uScale: { value: 600 },
        uColor: { value: new THREE.Color() },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
    });
    return { geometry, material };
  }, []);

  const bolt = useMemo(() => {
    const geometry = new THREE.BufferGeometry().setFromPoints(boltPoints());
    const material = new THREE.LineBasicMaterial({ color: "#dfe8ff", transparent: true, opacity: 0, fog: false, toneMapped: false });
    const line = new THREE.Line(geometry, material);
    line.frustumCulled = false;
    return { geometry, material, line };
  }, []);

  useEffect(
    () => () => {
      [rain.geometry, rain.material, snow.geometry, snow.material, hail.geometry, hail.material, bolt.geometry, bolt.material].forEach((item) =>
        item.dispose()
      );
    },
    [rain, snow, hail, bolt]
  );

  useFrame((state, delta) => {
    const weather = getWeather();
    const time = state.clock.elapsedTime;
    const reduced = motionPrefs.reduced;
    const s = scratch.current;
    // The drops take the air's color, a little lighter: grey by day, dark at night.
    hazeColor(getFrameSnapshot(), s.color).lerp(s.white, 0.3);
    // Gusts: in a storm the slant swells and eases every few seconds.
    const gust = reduced ? 0 : weather.storm * (0.5 + 0.5 * Math.sin(time * 0.61) * Math.sin(time * 0.23 + 1.3));
    const windX = weather.wind * (0.45 + 0.5 * gust);

    const rainLines = rainRef.current;
    if (rainLines) {
      const amount = Math.min(1, reduced ? weather.rain * 0.4 : weather.rain);
      const heavy = amount * amount;
      rainLines.visible = amount > 0.02;
      // Light rain: a few thousand drops; a downpour: all of them.
      rainLines.geometry.setDrawRange(0, Math.floor(RAIN * Math.pow(amount, 1.35)) * 2);
      const u = (rainLines.material as THREE.ShaderMaterial).uniforms;
      u.uTime.value = time;
      u.uSpeed.value = reduced ? 28 : 55 + 50 * heavy;
      u.uLength.value = 4 + 10 * heavy;
      u.uCurtains.value = reduced ? 0 : weather.storm * 0.9;
      (u.uCenter.value as THREE.Vector3).copy(state.camera.position);
      (u.uWind.value as THREE.Vector2).set(windX, 0.15 * weather.wind);
      (u.uColor.value as THREE.Color).copy(s.color);
      u.uOpacity.value = 0.24 + 0.3 * amount + lightning.flash * 0.4;
    }

    const flakes = snowRef.current;
    if (flakes) {
      const amount = Math.min(1, reduced ? weather.snow * 0.4 : weather.snow);
      flakes.visible = amount > 0.02;
      flakes.geometry.setDrawRange(0, Math.floor(SNOW * Math.pow(amount, 1.3)));
      const u = (flakes.material as THREE.ShaderMaterial).uniforms;
      u.uTime.value = time;
      u.uSpeed.value = reduced ? 4 : 8 + 5 * weather.wind;
      // The drift accumulates, so a change of wind doesn't jump the flakes.
      storm.current.drift += Math.min(delta, 0.1) * (reduced ? 2 : 6 + 22 * weather.wind);
      u.uDrift.value = storm.current.drift;
      (u.uCenter.value as THREE.Vector3).copy(state.camera.position);
      (u.uWind.value as THREE.Vector2).set(windX, 0.1 * weather.wind);
      u.uScale.value = state.size.height / Math.tan(THREE.MathUtils.degToRad(((state.camera as THREE.PerspectiveCamera).fov ?? 55) / 2));
      // Translucent, in the air's own color: the sea and the sky show through each flake.
      (u.uColor.value as THREE.Color).copy(s.color).lerp(s.white, 0.15);
      u.uOpacity.value = 0.36 + 0.18 * Math.min(1, amount);
    }

    const stones = hailRef.current;
    if (stones) {
      const amount = Math.min(1, reduced ? weather.hail * 0.4 : weather.hail);
      stones.visible = amount > 0.02;
      stones.geometry.setDrawRange(0, Math.floor(HAIL * Math.pow(amount, 1.2)));
      const u = (stones.material as THREE.ShaderMaterial).uniforms;
      u.uTime.value = time;
      u.uSpeed.value = reduced ? 50 : 140;
      (u.uCenter.value as THREE.Vector3).copy(state.camera.position);
      (u.uWind.value as THREE.Vector2).set(windX, 0.1 * weather.wind);
      u.uScale.value = state.size.height / Math.tan(THREE.MathUtils.degToRad(((state.camera as THREE.PerspectiveCamera).fov ?? 55) / 2));
      // Clear ice: a little lighter than the rain, the sea showing through it.
      (u.uColor.value as THREE.Color).copy(s.color).lerp(s.white, 0.2);
      u.uOpacity.value = 0.42 + lightning.flash * 0.3;
    }

    // Lightning: now and then a distant bolt and a double flash, while it storms
    // (rarely in a hailstorm: its thunder is further off).
    const st = storm.current;
    let flash = 0;
    if (weather.storm > 0.25 && !reduced) {
      if (time >= st.next) {
        st.start = time;
        st.next = time + (4 + Math.random() * 10) / Math.max(weather.storm, 0.3);
        const line = boltRef.current;
        if (line) {
          line.geometry.setFromPoints(boltPoints());
          const bearing = Math.random() * Math.PI * 2;
          const distance = 1500 + Math.random() * 2500;
          line.position.set(state.camera.position.x + Math.sin(bearing) * distance, 0, state.camera.position.z - Math.cos(bearing) * distance);
        }
      }
      const t = time - st.start;
      if (t < 0.08) flash = 1;
      else if (t < 0.15) flash = 0.15;
      else if (t < 0.24) flash = 0.8;
      else if (t < 0.9) flash = 0.8 * Math.exp(-(t - 0.24) * 6);
      flash *= weather.storm;
    }
    lightning.flash = flash;
    const line = boltRef.current;
    if (line) (line.material as THREE.LineBasicMaterial).opacity = flash > 0.3 ? flash : 0;
  });

  return (
    <>
      <lineSegments ref={rainRef} geometry={rain.geometry} material={rain.material} frustumCulled={false} visible={false} />
      <points ref={snowRef} geometry={snow.geometry} material={snow.material} frustumCulled={false} visible={false} />
      <points ref={hailRef} geometry={hail.geometry} material={hail.material} frustumCulled={false} visible={false} />
      <primitive ref={boltRef} object={bolt.line} />
    </>
  );
}
