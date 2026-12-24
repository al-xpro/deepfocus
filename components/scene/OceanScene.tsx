"use client";

import { Suspense, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useReducedMotion } from "framer-motion";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { Sky as SkyImpl } from "three/examples/jsm/objects/Sky.js";
import * as THREE from "three";
import Ocean from "./Ocean";
import SceneEncounters from "./SceneEncounters";
import { type SceneSnapshot, vecFromSpherical } from "./timeUtils";
import { publishSceneTone } from "./sceneTone";
import { daylightOf, getFrameSnapshot, getWeather, hazeColor, lightning, summerLights, updateFrameSnapshot, view } from "./sceneFrame";
import { motionPrefs } from "./motionPrefs";
import { EnvironmentBuilder } from "./envBuilder";
import { atmosphere, Haze, hazeFor, hazeMeasure, HAZE_RING_GLSL, HorizonProbe, installHaze, skyBehind, type HazeParams } from "./atmosphere";
import WallpaperCapture from "./WallpaperCapture";
import { addCloudMask, CLOUD_COVER_GLSL, skyClouds } from "./skyClouds";
import { CONSTELLATION_SETS } from "./constellations";
import Rainbow from "./Rainbow";
import Aurora from "./Aurora";
import HeatShimmer from "./HeatShimmer";
import { precompile, TARGETS_ONLY } from "./precompile";
import { useFirstViewReady } from "./loadStage";

// Fog is mixed in before tone mapping (atmosphere.ts): set up before any shader compiles.
installHaze();

const SKY_OBJECT_LAYER = 1;

function wrapAzimuth(value: number) {
  return ((value % 360) + 360) % 360;
}

function createSeededRandom(seedBase: number) {
  let seed = seedBase >>> 0 || 1;
  return () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed / 4_294_967_296;
  };
}

function createRandomCometPath(random: () => number) {
  const startAzimuth = random() * 360;
  const sweep = (18 + random() * 40) * (random() > 0.5 ? 1 : -1);
  const startElevation = 16 + random() * 26;
  const endElevation = Math.max(6, startElevation - (10 + random() * 18));

  return {
    start: vecFromSpherical(startElevation, startAzimuth, new THREE.Vector3()).multiplyScalar(7_080),
    end: vecFromSpherical(endElevation, wrapAzimuth(startAzimuth + sweep), new THREE.Vector3()).multiplyScalar(7_080),
    duration: 1.4 + random() * 1.4,
    delay: 15.8 + random() * 15.1,
  };
}

function createCometSeeds(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    seed: ((index + 1) * 0x9e3779b9) >>> 0,
    offset: index * 0.85 + (((index * 37) % 100) / 100) * 1.6,
  }));
}

export function createStarPositions(count: number, seedBase: number, phiMax = 0.46) {
  const arr = new Float32Array(count * 3);
  let seed = seedBase;

  const random = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed / 4_294_967_296;
  };

  for (let i = 0; i < count; i++) {
    const theta = random() * Math.PI * 2;
    const phi = random() * Math.PI * phiMax;
    const r = 7_500 + random() * 1_200;
    arr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    arr[i * 3 + 1] = r * Math.cos(phi);
    arr[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }

  return arr;
}

function createConstellationData(radius = 7_420) {
  const lineCoords: number[] = [];
  const pointCoords: number[] = [];
  const tempA = new THREE.Vector3();
  const tempB = new THREE.Vector3();
  const centroid = new THREE.Vector3();

  for (const constellation of CONSTELLATION_SETS) {
    const points = constellation.stars.map((star) => {
      return vecFromSpherical(star.elevation, star.azimuth, new THREE.Vector3())
        .multiplyScalar(radius)
        .clone();
    });

    centroid.set(0, 0, 0);
    for (const point of points) {
      centroid.add(point);
    }
    centroid.multiplyScalar(1 / points.length);

    for (const point of points) {
      point.lerp(centroid, 0.22);
    }

    for (const point of points) {
      pointCoords.push(point.x, point.y, point.z);
    }

    for (const [from, to] of constellation.segments) {
      tempA.copy(points[from]);
      tempB.copy(points[to]);
      lineCoords.push(tempA.x, tempA.y, tempA.z, tempB.x, tempB.y, tempB.z);
    }
  }

  return {
    lines: new Float32Array(lineCoords),
    stars: new Float32Array(pointCoords),
  };
}

function applySkyUniforms(
  material: THREE.ShaderMaterial,
  scene: SceneSnapshot,
  sunPosition: THREE.Vector3,
  elapsedTime: number
) {
  const uniforms = material.uniforms;

  uniforms["time"].value = elapsedTime;
  uniforms["sunPosition"].value.copy(sunPosition);
  uniforms["rayleigh"].value = scene.rayleigh;
  uniforms["turbidity"].value = scene.turbidity;
  uniforms["mieCoefficient"].value = scene.mieCoefficient;
  uniforms["mieDirectionalG"].value = scene.mieG;

  if (uniforms["cloudCoverage"] !== undefined) {
    uniforms["cloudScale"].value = scene.cloudScale;
    uniforms["cloudSpeed"].value = scene.cloudSpeed;
    uniforms["cloudCoverage"].value = scene.cloudCoverage;
    uniforms["cloudDensity"].value = scene.cloudDensity;
    uniforms["cloudElevation"].value = scene.cloudElevation;
  }
  if (uniforms["overcast"] !== undefined) uniforms["overcast"].value = scene.overcast;
}

/**
 * The light on clouds at night: skyglow (the clouds stand a little brighter
 * than the night sky behind them) and the moon when it's up, more near full.
 * Without it the clouds were as dark as the night sky, and a partly cloudy
 * night looked clear with stars missing; now they read as clouds drifting
 * across the stars.
 */
const moonOnClouds = { value: 0 };

function updateNightCloud(scene: SceneSnapshot) {
  moonOnClouds.value = THREE.MathUtils.smoothstep(scene.moonElev, -1, 8) * scene.moonFraction;
}

function replaceOnce(source: string, search: string, replacement: string) {
  if (!source.includes(search)) {
    console.warn(`OceanScene: the sky shader changed, "${search.slice(0, 40)}…" not found`);
    return source;
  }
  return source.replace(search, replacement);
}

/**
 * Our changes to three's sky shader (Preetham):
 *
 * - Twilight: the model drops the sun's light to nothing 2.3° below the
 *   horizon, so the scene went black a few minutes after sunset. Below the
 *   horizon the light now fades out smoothly by about −8°, through civil
 *   twilight.
 * - Night: the ambient term took the color of the air's extinction, a dark
 *   maroon; it's now a dark blue, brighter at dusk and dawn.
 * - Overcast: past half cover the clouds still leave blue gaps and a clear band
 *   at the horizon. The whole sky blends toward a grey of its own brightness
 *   (still brighter toward the sun), a little dimmed, and darker toward the
 *   horizon, as an overcast sky is.
 * - Haze: in fog, storms and snow, the lower sky fills with the haze color, so
 *   the sea's horizon disappears into it (`shared`: the visible sky; the sky the
 *   environment map is made from keeps its own, unfogged).
 */
function patchSky(sky: SkyImpl, shared: boolean) {
  const material = sky.material as THREE.ShaderMaterial;
  material.uniforms.overcast = { value: 0 };
  material.uniforms.uMoonOnClouds = moonOnClouds;
  material.uniforms.uHazeRing = shared ? atmosphere.uHazeRing : { value: atmosphere.uHazeRing.value.map((c) => c.clone()) };
  material.uniforms.uSkyFog = shared ? atmosphere.uSkyFog : { value: 0 };
  material.uniforms.uSkyFogTop = shared ? atmosphere.uSkyFogTop : { value: 0.05 };
  material.vertexShader = replaceOnce(
    material.vertexShader,
    "return EE * max( 0.0, 1.0 - pow( e, -( ( cutoffAngle - acos( zenithAngleCos ) ) / steepness ) ) );",
    `float zenithAngle = acos( zenithAngleCos );
      float day = EE * max( 0.0, 1.0 - pow( e, -( ( cutoffAngle - zenithAngle ) / steepness ) ) );
      float atHorizon = EE * ( 1.0 - pow( e, -( ( cutoffAngle - 1.5707963 ) / steepness ) ) );
      float below = 1.0 - smoothstep( 0.0, 0.14, zenithAngle - 1.5707963 );
      return max( day, atHorizon * below * below );`
  );
  let fragment = material.fragmentShader;
  fragment = replaceOnce(
    fragment,
    "uniform float cloudCoverage;",
    `uniform float cloudCoverage;\nuniform float overcast;\nuniform float uSkyFog;\nuniform float uSkyFogTop;\nuniform float uMoonOnClouds;\n${HAZE_RING_GLSL}`
  );
  fragment = replaceOnce(
    fragment,
    "cloudColor *= max( dayFactor, 0.03 );",
    `cloudColor *= max( dayFactor, 0.03 );
      // At night: skyglow and moonlight on the clouds, so they show against the stars.
      // Only once the sun is below the horizon: at sunset the clouds have their own light.
      float cloudNight = 1.0 - smoothstep( -0.12, -0.02, vSunDirection.y );
      cloudColor += ( texColor * 1.8 + vec3( 0.024, 0.028, 0.036 ) ) * ( 1.0 + 2.0 * uMoonOnClouds ) * cloudNight * shade;`
  );
  fragment = replaceOnce(
    fragment,
    "vec3 L0 = vec3( 0.1 ) * Fex;",
    `vec3 L0 = vec3( 0.1 ) * mix( Fex, vec3( 0.3, 0.45, 0.95 ), 0.8 );
      // Dusk and dawn: the sky away from the sun keeps a deep blue glow while the
      // sun is just below the horizon (toward the sun it would turn the glow green).
      float duskGlow = smoothstep( -0.19, -0.03, vSunDirection.y ) * ( 1.0 - smoothstep( -0.01, 0.06, vSunDirection.y ) );
      L0 *= 1.0 + 22.0 * duskGlow * smoothstep( 0.3, -0.5, cosTheta );`
  );
  fragment = replaceOnce(
    fragment,
    "gl_FragColor = vec4( texColor, 1.0 );",
    `float skyLuminance = dot( texColor, vec3( 0.2126, 0.7152, 0.0722 ) );
      // An overcast sky is darkest at the horizon (about a third of its zenith), not brightest as in clear air.
      float deckGradient = mix( 0.5, 1.0, smoothstep( 0.0, 0.45, direction.y ) );
      texColor = mix( texColor, vec3( skyLuminance ) * vec3( 0.95, 0.97, 1.0 ) * 0.82 * deckGradient, overcast );
      float hazeBand = uSkyFog * ( 1.0 - smoothstep( 0.0, max( uSkyFogTop, 0.001 ), direction.y ) );
      if ( hazeBand > 0.0 ) texColor = mix( texColor, hazeToward( direction ), hazeBand );
      gl_FragColor = vec4( texColor, 1.0 );`
  );
  material.fragmentShader = fragment;
  material.needsUpdate = true;
}

function roundToStep(value: number, step: number) {
  return Math.round(value / step) * step;
}

function buildEnvironmentKey(scene: SceneSnapshot) {
  return [
    roundToStep(scene.sunElev, 0.25).toFixed(2),
    roundToStep(scene.sunAz, 0.25).toFixed(2),
    roundToStep(scene.rayleigh, 0.05).toFixed(2),
    roundToStep(scene.turbidity, 0.05).toFixed(2),
    roundToStep(scene.mieCoefficient, 0.0001).toFixed(4),
    roundToStep(scene.mieG, 0.01).toFixed(2),
    // Coarse steps: a weather fade shouldn't rebuild the environment every frame.
    roundToStep(scene.cloudCoverage, 0.05).toFixed(2),
    roundToStep(scene.cloudDensity, 0.05).toFixed(2),
    roundToStep(scene.overcast, 0.05).toFixed(2),
  ].join("|");
}

/** The least time between two environment maps, in seconds. */
const ENV_MIN_INTERVAL = 0.125;
/**
 * How far the sun may move between two maps before the sky counts as jumped
 * (radians, half a degree): its own course takes two minutes for that, a new
 * time, season or place a frame.
 */
const SUN_JUMP = THREE.MathUtils.degToRad(0.5);

function setSceneEnvironment(scene: THREE.Scene, texture: THREE.Texture | null) {
  scene.environment = texture;
}

/**
 * Night light for the environment map. Below the horizon the sky shader turns a
 * dark maroon, and every model takes the environment as its ambient light, so
 * after sunset the volcano, the rocks and the animals all took a red-brown cast.
 * This dome lives only in the scene the environment map is rendered from (the
 * visible sky is untouched) and fades in to a dim moonlit blue as the daylight
 * goes. PMREM renders with a far plane of 100, hence the small radius.
 */
const NIGHT_ENVIRONMENT = new THREE.Color("#1c2638");

function createNightDome() {
  return new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.MeshBasicMaterial({
      color: NIGHT_ENVIRONMENT,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    })
  );
}

function updateNightDome(dome: THREE.Mesh, snapshot: SceneSnapshot) {
  const night = 1 - daylightOf(snapshot);
  (dome.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.smoothstep(night, 0.15, 0.85) * 0.95;
}

function createGlowTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext("2d");
  if (!context) {
    return new THREE.Texture();
  }

  const gradient = context.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2
  );

  gradient.addColorStop(0, "rgba(255, 255, 255, 1)");
  gradient.addColorStop(0.12, "rgba(255, 245, 220, 0.98)");
  gradient.addColorStop(0.35, "rgba(255, 215, 150, 0.46)");
  gradient.addColorStop(0.7, "rgba(255, 180, 110, 0.08)");
  gradient.addColorStop(1, "rgba(255, 180, 110, 0)");

  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function createStarGlowTexture() {
  const size = 192;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");

  if (!context) {
    return new THREE.Texture();
  }

  const gradient = context.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2
  );

  gradient.addColorStop(0, "rgba(255, 255, 255, 1)");
  gradient.addColorStop(0.22, "rgba(225, 236, 255, 0.95)");
  gradient.addColorStop(0.58, "rgba(175, 205, 255, 0.28)");
  gradient.addColorStop(1, "rgba(175, 205, 255, 0)");

  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

/**
 * The moon's face for a phase, drawn per pixel: a sphere lit from the right
 * (the sprite is turned so that side faces the sun), its dark side faintly lit
 * by the Earth, its limb a little darker. Redrawn only when the phase changes.
 */
function createMoonPhaseArt() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  let drawn = -1;
  return {
    texture,
    draw(phase: number) {
      if (!context || Math.abs(phase - drawn) < 0.004) return;
      drawn = phase;
      const angle = 2 * Math.PI * Math.min(phase, 1 - phase);
      const lx = Math.sin(angle);
      const lz = -Math.cos(angle);
      const image = context.createImageData(size, size);
      const radius = size * 0.23;
      for (let py = 0; py < size; py++) {
        for (let px = 0; px < size; px++) {
          const x = (px - size * 0.5) / radius;
          const y = (py - size * 0.5) / radius;
          const r2 = x * x + y * y;
          if (r2 > 1.02) continue;
          const z = Math.sqrt(Math.max(0, 1 - r2));
          const lit = THREE.MathUtils.smoothstep(x * lx + z * lz, -0.05, 0.05);
          const edge = 1 - THREE.MathUtils.smoothstep(r2, 0.96, 1.02);
          const brightness = (0.78 + 0.22 * z) * (0.07 + 0.93 * lit);
          const k = (py * size + px) * 4;
          image.data[k] = 238 * brightness;
          image.data[k + 1] = 236 * brightness;
          image.data[k + 2] = 221 * brightness;
          image.data[k + 3] = 255 * edge * (0.12 + 0.88 * lit);
        }
      }
      context.putImageData(image, 0, 0);
      texture.needsUpdate = true;
    },
  };
}

function createMoonGlowTexture() {
  const size = 224;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");

  if (!context) {
    return new THREE.Texture();
  }

  const gradient = context.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2
  );

  gradient.addColorStop(0, "rgba(222, 235, 255, 0.88)");
  gradient.addColorStop(0.28, "rgba(180, 212, 255, 0.34)");
  gradient.addColorStop(1, "rgba(180, 212, 255, 0)");

  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function CelestialLayer({ children }: { children: ReactNode }) {
  const groupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    if (!groupRef.current) {
      return;
    }

    groupRef.current.traverse((object) => {
      object.layers.set(SKY_OBJECT_LAYER);
    });
  }, []);

  return <group ref={groupRef}>{children}</group>;
}

const starVertex = /* glsl */ `
  uniform float uSize;
  uniform float uTime;
  uniform float uTwinkle;
  varying float vTwinkle;
  ${CLOUD_COVER_GLSL}
  void main() {
    // Each star twinkles at its own rhythm, from a hash of its position.
    float phase = fract(sin(dot(position.xyz, vec3(12.9898, 78.233, 45.164))) * 43758.5453);
    vTwinkle = 1.0 - uTwinkle * (0.5 + 0.5 * sin(uTime * (1.2 + phase * 2.6) + phase * 6.2832));
    // Hidden behind the clouds.
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vTwinkle *= 1.0 - cloudCover(normalize(worldPosition.xyz - cameraPosition));
    gl_PointSize = uSize * (0.8 + phase * 0.5);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const starFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vTwinkle;
  void main() {
    // A soft round disc, brightest at the center: no square points.
    float d = length(gl_PointCoord - 0.5);
    float core = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(uColor, pow(core, 1.8) * uOpacity * vTwinkle);
  }
`;

function StarPoints({ positions, color, size }: { positions: Float32Array; color: string; size: number }) {
  const pointsRef = useRef<THREE.Points>(null);
  // Built here, not as JSX props: R3F copies each uniform passed as a prop into
  // a new object, and the stars must share the sky's own cloud uniforms
  // (skyClouds) to hide behind the clouds as they move.
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(color) },
          uOpacity: { value: 0 },
          uSize: { value: size },
          uTime: { value: 0 },
          uTwinkle: { value: 0.35 },
          ...skyClouds,
        },
        vertexShader: starVertex,
        fragmentShader: starFragment,
        transparent: true,
        depthWrite: false,
      }),
    [color, size]
  );
  const reduceMotion = useReducedMotion();

  useEffect(() => () => material.dispose(), [material]);

  useFrame((state, delta) => {
    const shader = pointsRef.current?.material as THREE.ShaderMaterial | undefined;
    if (!shader) return;
    const scene = getFrameSnapshot();
    const glow = THREE.MathUtils.clamp(scene.starsOpacity * 1.25, 0, 1);
    const u = shader.uniforms;
    u.uOpacity.value = THREE.MathUtils.lerp(u.uOpacity.value, glow, Math.min(1, delta * 1.8));
    u.uTime.value = state.clock.elapsedTime;
    u.uTwinkle.value = reduceMotion ? 0.08 : 0.35;
    u.uSize.value = (size + glow * size * 0.5) * state.viewport.dpr;
  });

  return (
    <points ref={pointsRef} material={material}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
    </points>
  );
}

function Starfield() {
  const basePositions = useMemo(() => createStarPositions(3_500, 1_337), []);
  const brightPositions = useMemo(() => createStarPositions(240, 3_211, 0.42), []);
  return (
    <>
      <StarPoints positions={basePositions} color="#dde8ff" size={2.6} />
      <StarPoints positions={brightPositions} color="#f4f8ff" size={4.4} />
    </>
  );
}

function Constellations() {
  const lineMatRef = useRef<THREE.LineBasicMaterial>(null);
  const pointMatRef = useRef<THREE.PointsMaterial>(null);
  const constellationData = useMemo(() => createConstellationData(), []);

  // Behind a cloud, a constellation is hidden too.
  useEffect(() => {
    if (lineMatRef.current) addCloudMask(lineMatRef.current);
    if (pointMatRef.current) addCloudMask(pointMatRef.current);
  }, []);

  useFrame((state, delta) => {
    if (!lineMatRef.current || !pointMatRef.current) {
      return;
    }

    const safeDelta = Math.min(delta, 1 / 30);
    const scene = getFrameSnapshot();
    const starVisibility = THREE.MathUtils.clamp(scene.starsOpacity * 0.7, 0, 1);
    const pulse = 0.95 + Math.sin(state.clock.elapsedTime * 1.9) * 0.1;
    const constellationVisibility = THREE.MathUtils.clamp(scene.starsOpacity * 0.72, 0, 1);
    lineMatRef.current.opacity = THREE.MathUtils.lerp(
      lineMatRef.current.opacity,
      constellationVisibility * 0.22,
      safeDelta * 2
    );
    pointMatRef.current.opacity = THREE.MathUtils.lerp(
      pointMatRef.current.opacity,
      Math.min(0.62, starVisibility * 0.62 * pulse),
      safeDelta * 2.1
    );
    pointMatRef.current.size = THREE.MathUtils.lerp(
      pointMatRef.current.size,
      0.92 + constellationVisibility * 0.16,
      safeDelta * 2.1
    );
  });

  return (
    <>
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[constellationData.lines, 3]} />
        </bufferGeometry>
        <lineBasicMaterial
          fog={false}
          ref={lineMatRef}
          color="#7fe6ff"
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[constellationData.stars, 3]} />
        </bufferGeometry>
        <pointsMaterial
          fog={false}
          ref={pointMatRef}
          color="#dfffff"
          size={0.95}
          transparent
          opacity={0}
          sizeAttenuation={false}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </>
  );
}

function Comet({
  seed,
  offset,
}: {
  seed: number;
  offset: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Sprite>(null);
  const headMatRef = useRef<THREE.SpriteMaterial>(null);
  const trailMatRef = useRef<THREE.LineBasicMaterial>(null);
  const trailAttrRef = useRef<THREE.BufferAttribute>(null);
  const glowTexture = useMemo(() => createStarGlowTexture(), []);
  const trailPositions = useMemo(() => new Float32Array(6), []);
  const random = useMemo(() => createSeededRandom(seed), [seed]);
  const pathRef = useRef<ReturnType<typeof createRandomCometPath> | null>(null);
  const cycleStartRef = useRef(offset);
  const _headPos = useRef(new THREE.Vector3());
  const _tailPos = useRef(new THREE.Vector3());

  if (pathRef.current === null) {
    pathRef.current = createRandomCometPath(random);
  }

  useEffect(() => {
    return () => {
      glowTexture.dispose();
    };
  }, [glowTexture]);

  // A shooting star passes behind the clouds, like the stars (it showed over them).
  useEffect(() => {
    if (trailMatRef.current) addCloudMask(trailMatRef.current);
    if (headMatRef.current) addCloudMask(headMatRef.current);
  }, []);

  useFrame((state) => {
    if (
      !groupRef.current ||
      !headRef.current ||
      !headMatRef.current ||
      !trailMatRef.current ||
      !trailAttrRef.current
    ) {
      return;
    }

    const scene = getFrameSnapshot();
    const nightVisibility = THREE.MathUtils.clamp(scene.starsOpacity * 1.5, 0, 1);
    const path = pathRef.current ?? createRandomCometPath(random);
    pathRef.current = path;
    const elapsed = state.clock.elapsedTime;
    const localTime = elapsed - cycleStartRef.current;
    const cycle = path.delay + path.duration;

    if (localTime > cycle) {
      cycleStartRef.current = elapsed;
      pathRef.current = createRandomCometPath(random);
      groupRef.current.visible = false;
      return;
    }

    if (nightVisibility <= 0.05 || localTime < path.delay) {
      groupRef.current.visible = false;
      return;
    }

    const progress = (localTime - path.delay) / path.duration;
    const easedProgress = THREE.MathUtils.smootherstep(progress, 0, 1);
    const tailProgress = Math.max(0, easedProgress - 0.032);
    const fade = 0.8 + Math.sin(progress * Math.PI) * 0.2;

    _headPos.current.copy(path.start).lerp(path.end, easedProgress);
    _tailPos.current.copy(path.start).lerp(path.end, tailProgress);
    headRef.current.position.copy(_headPos.current);
    headRef.current.scale.setScalar(18 + fade * 8);

    const trailPositions = trailAttrRef.current.array as Float32Array;
    trailPositions[0] = _tailPos.current.x;
    trailPositions[1] = _tailPos.current.y;
    trailPositions[2] = _tailPos.current.z;
    trailPositions[3] = _headPos.current.x;
    trailPositions[4] = _headPos.current.y;
    trailPositions[5] = _headPos.current.z;
    trailAttrRef.current.needsUpdate = true;

    headMatRef.current.opacity = Math.min(1, fade * 1.35 * nightVisibility);
    trailMatRef.current.opacity = fade * 0.96 * nightVisibility;
    groupRef.current.visible = true;
  });

  return (
    <group ref={groupRef} visible={false} renderOrder={9}>
      <line>
        <bufferGeometry>
          <bufferAttribute
            ref={trailAttrRef}
            attach="attributes-position"
            args={[trailPositions, 3]}
          />
        </bufferGeometry>
        <lineBasicMaterial
          fog={false}
          ref={trailMatRef}
          color="#eff8ff"
          transparent
          opacity={0}
          depthWrite={false}
        />
      </line>
      <sprite ref={headRef}>
        <spriteMaterial
          fog={false}
          ref={headMatRef}
          map={glowTexture}
          color="#ffffff"
          transparent
          opacity={0}
          depthWrite={false}
          depthTest={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
    </group>
  );
}

function CometField() {
  const cometSeeds = useMemo(() => createCometSeeds(8), []);
  // Shooting stars are motion for its own sake: none under reduced motion.
  if (useReducedMotion()) return null;

  return (
    <>
      {cometSeeds.map((comet) => (
        <Comet
          key={comet.seed}
          seed={comet.seed}
          offset={comet.offset}
        />
      ))}
    </>
  );
}

export function Moon() {
  const groupRef = useRef<THREE.Group>(null);
  const crescentRef = useRef<THREE.Sprite>(null);
  const crescentMatRef = useRef<THREE.SpriteMaterial>(null);
  const glowMatRef = useRef<THREE.SpriteMaterial>(null);
  const phaseArt = useMemo(() => createMoonPhaseArt(), []);
  const crescentTexture = phaseArt.texture;
  const glowTexture = useMemo(() => createMoonGlowTexture(), []);
  const _pos = useRef(new THREE.Vector3());
  const _sun = useRef(new THREE.Vector3());
  const _moon = useRef(new THREE.Vector3());

  useEffect(() => {
    return () => {
      crescentTexture.dispose();
      glowTexture.dispose();
    };
  }, [crescentTexture, glowTexture]);

  useFrame((state, delta) => {
    if (!groupRef.current || !crescentRef.current || !crescentMatRef.current || !glowMatRef.current)
      return;
    const safeDelta = Math.min(delta, 1 / 30);
    const scene = getFrameSnapshot();
    vecFromSpherical(scene.moonElev, scene.moonAz, _pos.current);
    groupRef.current.position.copy(_pos.current).multiplyScalar(4_200);

    phaseArt.draw(scene.moonPhase);
    // Only above the horizon (it sets into the sea, it isn't drawn on it), and clouds hide it.
    const up = THREE.MathUtils.smoothstep(scene.moonElev, -0.6, 1.2);
    const moonVisibility = THREE.MathUtils.clamp(scene.moonOpacity * 1.05, 0.8, 1) * (1 - 0.92 * getWeather().cloud) * up;
    const glowVisibility =
      THREE.MathUtils.clamp(scene.nightFactor * 0.75 + scene.twilightFactor * 0.08, 0, 1) * up;
    // Turn the lit side toward the sun: the sun's direction, seen from the moon,
    // in the camera's view (wherever the sun is, even below the horizon).
    vecFromSpherical(scene.sunElev, scene.sunAz, _sun.current).transformDirection(state.camera.matrixWorldInverse);
    _moon.current.copy(_pos.current).transformDirection(state.camera.matrixWorldInverse);
    _sun.current.addScaledVector(_moon.current, -_sun.current.dot(_moon.current));
    const orientation = Math.atan2(_sun.current.y, _sun.current.x);

    crescentRef.current.scale.setScalar(150 + glowVisibility * 50);
    crescentMatRef.current.rotation = orientation;
    // Straight to hidden as it sets: a fade would leave it glowing on the water.
    crescentMatRef.current.opacity = up < 1 ? moonVisibility : THREE.MathUtils.lerp(crescentMatRef.current.opacity, moonVisibility, safeDelta * 2);
    glowMatRef.current.opacity = THREE.MathUtils.lerp(
      glowMatRef.current.opacity,
      // A soft halo: the texture's own gradient, not a saturated disc.
      glowVisibility * 0.45,
      safeDelta * 1
    );
    groupRef.current.visible = up > 0.001 && glowVisibility > 0.02;
  });

  // Depth-tested: the islands and rocks pass in front of the moon, not under it.
  return (
    <group ref={groupRef} visible={false} renderOrder={8}>
      <sprite scale={[280, 280, 1]}>
        <spriteMaterial
          fog={false}
          ref={glowMatRef}
          map={glowTexture}
          color="#cdc398"
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
      <sprite ref={crescentRef}>
        <spriteMaterial
          fog={false}
          ref={crescentMatRef}
          map={crescentTexture}
          color="#ebe7d6"
          transparent
          opacity={0}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>
    </group>
  );
}

export function SunGlow() {
  const groupRef = useRef<THREE.Group>(null);
  const haloRef = useRef<THREE.Sprite>(null);
  const coreRef = useRef<THREE.Sprite>(null);
  const haloMatRef = useRef<THREE.SpriteMaterial>(null);
  const coreMatRef = useRef<THREE.SpriteMaterial>(null);
  const glowTexture = useMemo(() => createGlowTexture(), []);
  const _pos = useRef(new THREE.Vector3());

  useEffect(() => {
    return () => {
      glowTexture.dispose();
    };
  }, [glowTexture]);

  useFrame((_, delta) => {
    if (!groupRef.current || !haloMatRef.current || !coreMatRef.current) return;
    const safeDelta = Math.min(delta, 1 / 30);
    const scene = getFrameSnapshot();
    vecFromSpherical(scene.sunElev, scene.sunAz, _pos.current);
    groupRef.current.position.copy(_pos.current).multiplyScalar(4_350);

    const visibleFactor = THREE.MathUtils.clamp((scene.sunElev + 3) / 10, 0, 1);
    const haloOpacity = scene.sunHaloOpacity * visibleFactor;
    // The disc itself only above the horizon; the halo lingers a little after sunset.
    const coreOpacity = 0.5 * THREE.MathUtils.smoothstep(scene.sunElev, -1.2, 1.5) * (0.32 + 0.68 * visibleFactor);

    if (haloRef.current) {
      haloRef.current.scale.setScalar(scene.sunHaloScale);
    }

    if (coreRef.current) {
      coreRef.current.scale.setScalar(scene.sunCoreScale);
    }

    haloMatRef.current.color.setHex(scene.sunGlowColorHex);
    haloMatRef.current.opacity = THREE.MathUtils.lerp(
      haloMatRef.current.opacity,
      haloOpacity,
      safeDelta * 3
    );
    coreMatRef.current.color.setHex(scene.sunColorHex);
    coreMatRef.current.opacity = THREE.MathUtils.lerp(
      coreMatRef.current.opacity,
      coreOpacity,
      safeDelta * 3
    );

    groupRef.current.visible = visibleFactor > 0.001;
  });

  return (
    <group ref={groupRef} renderOrder={10}>
      <sprite ref={haloRef}>
        <spriteMaterial
          fog={false}
          ref={haloMatRef}
          map={glowTexture}
          color="#fff1c8"
          transparent
          opacity={0}
          depthWrite={false}
          depthTest={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
      <sprite ref={coreRef}>
        <spriteMaterial
          fog={false}
          ref={coreMatRef}
          map={glowTexture}
          color="#fff7dc"
          transparent
          opacity={0}
          depthWrite={false}
          depthTest={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
    </group>
  );
}

// The view turns slowly and endlessly: a full turn in about four minutes. A drag
// pauses it; it picks up again, easing in, a few seconds after the drag ends.
// It opens still, on the starting view (the picture the page showed while the
// scene started), and starts turning a while after the scene is shown: turning
// at once, the opening view slid away under the visitor (and under a speed
// test's last frame, which then never matched the first). Under reduced motion
// it never turns on its own.
const TURNS_PER_MINUTE = 0.25;
const RESUME_AFTER = 5; // seconds
const FIRST_TURN_AFTER = 15; // seconds after the scene is shown
/** How far one press of an arrow key turns the view (radians); held down, it keeps turning. */
const KEY_TURN = 0.35;
/** Where the arrow keys already mean something else. */
const KEYS_TAKEN = "input, textarea, select, [contenteditable], [role=dialog]";

export function LookControls() {
  const controls = useRef<OrbitControlsImpl>(null);
  const dragging = useRef(false);
  const resumeAt = useRef(0);
  const speed = useRef(0);
  const reduceMotion = useReducedMotion();
  // Still until a while after the scene is first shown (FIRST_TURN_AFTER).
  const shown = useFirstViewReady();
  useEffect(() => {
    if (shown) resumeAt.current = Math.max(resumeAt.current, performance.now() / 1000 + FIRST_TURN_AFTER);
  }, [shown]);

  // The left and right arrow keys look around too, for whoever doesn't drag.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if ((event.target as HTMLElement | null)?.closest?.(KEYS_TAKEN)) return;
      const c = controls.current;
      if (!c) return;
      event.preventDefault();
      speed.current = 0;
      c.autoRotate = false;
      resumeAt.current = performance.now() / 1000 + RESUME_AFTER;
      // The controls ease into it (their damping).
      c.setAzimuthalAngle(c.getAzimuthalAngle() + (event.key === "ArrowLeft" ? KEY_TURN : -KEY_TURN));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useFrame((_, delta) => {
    const c = controls.current;
    if (!c) return;
    const dt = Math.min(delta, 0.1);
    const now = performance.now() / 1000;
    const target = !shown || reduceMotion || dragging.current || now < resumeAt.current ? 0 : TURNS_PER_MINUTE;
    speed.current += (target - speed.current) * (1 - Math.exp(-dt * 0.8));
    c.autoRotate = speed.current > 0.0005;
    // OrbitControls turns a fixed angle per update: scale it by the frame time,
    // so the speed is the same at 60 and 120 frames a second.
    c.autoRotateSpeed = speed.current * dt * 60;
  });

  return (
    <OrbitControls
      ref={controls}
      enablePan={false}
      enableZoom={false}
      enableDamping
      dampingFactor={0.06}
      rotateSpeed={0.45}
      minPolarAngle={Math.PI * 0.16}
      maxPolarAngle={Math.PI * 0.525}
      target={[0, 8, 0]}
      onStart={() => {
        dragging.current = true;
        speed.current = 0;
      }}
      onEnd={() => {
        dragging.current = false;
        resumeAt.current = performance.now() / 1000 + RESUME_AFTER;
      }}
    />
  );
}

/**
 * `?camera=x,y,z,tx,ty,tz[,fov]` in the URL fixes the camera at a position,
 * looking at a target, with a lens (vertical degrees), and turns looking around
 * off: how the field guide's pictures (/guide) are taken, from other places than
 * the visitor's spot. Anything malformed is ignored.
 */
export const photoCamera = (() => {
  if (typeof window === "undefined") return null;
  const values = (new URLSearchParams(window.location.search).get("camera") ?? "").split(",").map(Number);
  if (values.length < 6 || values.some((value) => !Number.isFinite(value))) return null;
  return { position: values.slice(0, 3) as [number, number, number], target: values.slice(3, 6) as [number, number, number], fov: values[6] };
})();

export function PhotoCamera({ shot }: { shot: NonNullable<typeof photoCamera> }) {
  const get = useThree((state) => state.get);
  useEffect(() => {
    const camera = get().camera;
    camera.position.set(...shot.position);
    if (shot.fov && camera instanceof THREE.PerspectiveCamera) {
      camera.fov = shot.fov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(...shot.target);
  }, [get, shot]);
  return null;
}

/** Computes the scene's state once per frame, before anything reads it. */
export function SceneClock() {
  useFrame((_, delta) => {
    updateFrameSnapshot(delta);
  }, -10);
  return null;
}

/** Where the view looks and which way it turns, for life that wants to be seen. */
export function ViewTracker() {
  const direction = useRef(new THREE.Vector3());
  useFrame((state) => {
    state.camera.getWorldDirection(direction.current);
    const bearing = Math.atan2(direction.current.x, -direction.current.z);
    const change = Math.atan2(Math.sin(bearing - view.bearing), Math.cos(bearing - view.bearing));
    if (Math.abs(change) > 1e-4) view.turning = change > 0 ? 1 : -1;
    view.bearing = bearing;
  });
  return null;
}

/**
 * The scene's haze (atmosphere.ts): its color is the sky's horizon (measured
 * with the environment map), its thickness comes from the weather, and the sea
 * and the sky take the same values.
 */
function updateHaze(haze: Haze, params: HazeParams, delta: number) {
  const p = hazeFor(getWeather(), params, summerLights.heat);
  atmosphere.uHeat.value = summerLights.heat;
  atmosphere.uHeatClock.value += Math.min(delta, 0.1) * (motionPrefs.reduced ? 0.25 : 1);
  haze.density = p.density;
  haze.mist = p.mist;
  haze.color.copy(atmosphere.uHazeColor.value);
  atmosphere.uSeaFog.value = p.seaFog;
  atmosphere.uMist.value = p.mist;
  atmosphere.uSkyFog.value = p.skyFog;
  atmosphere.uSkyFogTop.value = p.skyFogTop;
}

function SceneHaze() {
  const haze = useMemo(() => new Haze(), []);
  const params = useRef<HazeParams>({ density: 0, mist: 0, seaFog: 0, skyFog: 0, skyFogTop: 0 });
  useFrame((_, delta) => updateHaze(haze, params.current, delta), -5);
  return <primitive object={haze} attach="fog" />;
}

/**
 * The haze color: the sky's own horizon all around, measured without the night
 * dome. The measure lands a frame or two later (HorizonProbe.poll).
 */
function measureHaze(probe: HorizonProbe, renderer: THREE.WebGLRenderer, envScene: THREE.Scene, nightDome: THREE.Mesh, snapshot: SceneSnapshot) {
  if (probe.unavailable) {
    applyFallbackHaze(snapshot);
    hazeMeasure.settled = true;
  } else {
    probe.request(renderer, envScene, nightDome);
  }
}

function applyFallbackHaze(snapshot: SceneSnapshot) {
  fallbackHaze(snapshot, atmosphere.uHazeColor.value);
  for (const color of atmosphere.uHazeRing.value) color.copy(atmosphere.uHazeColor.value);
  for (const entry of skyBehind) entry.color.copy(atmosphere.uHazeColor.value);
}

/**
 * Where the browser can't read the sky back (no half-float readback), a haze
 * color from the old hand-tuned table, brought back into the sky's range.
 */
function fallbackHaze(snapshot: SceneSnapshot, target: THREE.Color) {
  hazeColor(snapshot, target);
  target.convertSRGBToLinear().multiplyScalar(1.6 / Math.max(snapshot.exposure, 0.05));
  return target;
}

export default function OceanScene({ showModels = true }: { showModels?: boolean }) {
  const { gl, scene: threeScene, camera } = useThree();

  const sky = useMemo(() => {
    const s = new SkyImpl();
    s.scale.setScalar(10_000);
    patchSky(s, true);
    const u = (s.material as THREE.ShaderMaterial).uniforms;
    // The stars read the same clouds (skyClouds.ts): they hide behind them.
    Object.assign(u, skyClouds);
    const scene = getFrameSnapshot();
    u["mieCoefficient"].value = scene.mieCoefficient;
    u["turbidity"].value = scene.turbidity;
    u["rayleigh"].value = scene.rayleigh;
    u["mieDirectionalG"].value = scene.mieG;

    if (u["cloudScale"] !== undefined) {
      u["cloudScale"].value = scene.cloudScale;
      u["cloudSpeed"].value = scene.cloudSpeed;
      u["cloudCoverage"].value = scene.cloudCoverage;
      u["cloudDensity"].value = scene.cloudDensity;
      u["cloudElevation"].value = scene.cloudElevation;
    }

    vecFromSpherical(scene.sunElev, scene.sunAz, u["sunPosition"].value);
    return s;
  }, []);

  // The sky the environment map and the horizon probe are made from, built
  // together: in development React runs each memo twice and keeps the first
  // result, and a scene built in its own memo from these lost them to the
  // second run's scene (add() moves an object): the probe measured an empty
  // sky, and the haze fell back to a hand-tuned table, far brighter than the
  // sky at dawn and dusk (the volcano glowed).
  const { envSky, nightDome, envScene } = useMemo(() => {
    const envSky = new SkyImpl();
    envSky.scale.setScalar(10_000);
    patchSky(envSky, false);
    const nightDome = createNightDome();
    const envScene = new THREE.Scene();
    envScene.add(envSky);
    envScene.add(nightDome);
    return { envSky, nightDome, envScene };
  }, []);
  const probe = useMemo(() => new HorizonProbe(), []);
  // The environment map's sky (and the probe's) compiled before it's first drawn:
  // the first frame waits for no compiler (precompile.ts).
  const envWarm = useRef(false);
  useEffect(() => {
    let alive = true;
    void precompile(gl, envScene, camera, [envScene], TARGETS_ONLY).then(() => {
      if (alive) envWarm.current = true;
    });
    return () => {
      alive = false;
    };
  }, [gl, envScene, camera]);
  const environment = useMemo(() => new EnvironmentBuilder(gl), [gl]);
  const envKeyRef = useRef("");
  const envBuiltAt = useRef(-Infinity);
  /** Where the sun was for the latest map. */
  const envSunRef = useRef(new THREE.Vector3());
  const hazeKeyRef = useRef("");
  const hazeMeasuredAt = useRef(-Infinity);
  const skyTimeRef = useRef(0);
  const _sunPos = useRef(new THREE.Vector3());

  useEffect(() => {
    camera.layers.enable(SKY_OBJECT_LAYER);

    return () => {
      environment.dispose();
      probe.dispose();
    };
  }, [camera, environment, probe]);

  useEffect(
    () => () => {
      nightDome.geometry.dispose();
      (nightDome.material as THREE.Material).dispose();
    },
    [nightDome]
  );

  useFrame((state, delta) => {
    const scene = getFrameSnapshot();
    const safeDelta = Math.min(delta, 1 / 30);
    const envKey = buildEnvironmentKey(scene);

    skyTimeRef.current += safeDelta;
    updateNightCloud(scene);

    vecFromSpherical(scene.sunElev, scene.sunAz, _sunPos.current);
    applySkyUniforms(
      sky.material as THREE.ShaderMaterial,
      scene,
      _sunPos.current,
      skyTimeRef.current
    );
    applySkyUniforms(
      envSky.material as THREE.ShaderMaterial,
      scene,
      _sunPos.current,
      skyTimeRef.current
    );

    // The environment map (envBuilder.ts): the first at once, then a draw per
    // frame, the light the models read easing toward each new one. A new map
    // starts once the last is done, at most eight times a second.
    // A sky that jumps (another time, season or place: the sun moves at once)
    // gets its map whole, on this frame, so the light on the land never trails it.
    environment.update(delta);
    const now = state.clock.elapsedTime;
    const jumped = environment.texture !== null && _sunPos.current.angleTo(envSunRef.current) > SUN_JUMP;
    const envDue = jumped
      ? now - envBuiltAt.current >= ENV_MIN_INTERVAL
      : !environment.building && (environment.texture === null || (envKey !== envKeyRef.current && now - envBuiltAt.current >= ENV_MIN_INTERVAL));
    if (envWarm.current && envDue) {
      envKeyRef.current = envKey;
      envBuiltAt.current = now;
      envSunRef.current.copy(_sunPos.current);
      updateNightDome(nightDome, scene);
      if (jumped) environment.rebuild(envScene);
      else environment.start(envScene);
    }
    if (threeScene.environment !== environment.texture) setSceneEnvironment(threeScene, environment.texture);
    // The haze's color: measured as often as the sky changes (eight times a
    // second at most), not only with each new map, which comes every half
    // second while the weather changes: the land's haze stepped with it.
    if (envWarm.current && envKey !== hazeKeyRef.current && now - hazeMeasuredAt.current >= ENV_MIN_INTERVAL) {
      hazeKeyRef.current = envKey;
      hazeMeasuredAt.current = now;
      measureHaze(probe, state.gl, envScene, nightDome, scene);
    }
    // The sky's measure, once it has landed; until there's a first one, or where
    // the browser can't read it back, the hand-tuned haze.
    const read = probe.poll(state.gl, atmosphere.uHazeColor.value);
    if (read !== "none") {
      if (!probe.ready) applyFallbackHaze(scene);
      hazeMeasure.settled = true;
    }

    state.gl.toneMappingExposure = scene.exposure * (1 + lightning.flash * 0.9);
    publishSceneTone(scene);
  });

  return (
    <>
      <SceneClock />
      <ViewTracker />
      <SceneHaze />
      <WallpaperCapture />
      <primitive object={sky} />
      <SunGlow />
      <CelestialLayer>
        <Starfield />
        <Constellations />
        <CometField />
      </CelestialLayer>
      <Moon />
      <Rainbow />
      <Aurora />
      {/* The sea has its own boundary, so it doesn't wait for the models. */}
      <Suspense fallback={null}>
        <Ocean />
      </Suspense>
      {showModels ? <SceneEncounters /> : null}
      <HeatShimmer />
      {photoCamera ? <PhotoCamera shot={photoCamera} /> : <LookControls />}
    </>
  );
}
