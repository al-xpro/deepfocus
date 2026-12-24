"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useReducedMotion } from "framer-motion";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three/webgpu";
import { cameraPosition, float, fract, instancedBufferAttribute, length, modelWorldMatrix, normalize, positionLocal, pow, sin, smoothstep, texture, uniform, uv, varying, vec3, vec4 } from "three/tsl";
import { CONSTELLATION_SETS } from "./constellations";
import { useFirstViewReady } from "./loadStage";
import { motionPrefs } from "./motionPrefs";
import { points, type Node } from "./nodes";
import { useRenderer } from "./precompile";
import SceneEncounters from "./SceneEncounters";
import { getFrameSnapshot, updateFrameSnapshot, view } from "./sceneFrame";
import { cloudCover } from "./skyLight";
import { vecFromSpherical } from "./timeUtils";
import WallpaperCapture from "./WallpaperCapture";
import { SKY_LAYER, useWorld, type World } from "./world";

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

function createStarPositions(count: number, seedBase: number, phiMax = 0.46) {
  const arr = new Float32Array(count * 3);
  let seed = seedBase;

  const random = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed / 4_294_967_296;
  };

  for (let i = 0; i < count; i++) {
    const theta = random() * Math.PI * 2;
    // Spread evenly over the dome (evenly by angle, they crowded overhead).
    const phi = Math.acos(1 - random() * (1 - Math.cos(Math.PI * phiMax)));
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

function CelestialLayer({ children }: { children: ReactNode }) {
  const groupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    if (!groupRef.current) {
      return;
    }

    groupRef.current.traverse((object) => {
      object.layers.set(SKY_LAYER);
    });
  }, []);

  return <group ref={groupRef}>{children}</group>;
}

const NIGHT_STARS = { count: 3_500, seed: 1_337, size: 2.4 };
const BRIGHT_STARS = { count: 240, seed: 3_211, size: 4.4 };

/** How much of what's far out shows between the clouds, at a place in the sky. */
const between = (at: Node): Node => cloudCover(normalize(at.sub(cameraPosition))).oneMinus();

/** The stars and the constellations: soft round points twinkling, each to its own rhythm, hidden behind the clouds. */
class NightSky {
  readonly objects: THREE.Object3D[];
  private readonly clock = uniform(0);
  private readonly twinkle = uniform(0.35);
  private readonly glow = uniform(0);
  private readonly figures = uniform(0);

  constructor() {
    const { lines, stars } = createConstellationData();
    const field = ({ count, seed, size }: typeof NIGHT_STARS, light: Node, phiMax?: number) =>
      this.points(createStarPositions(count, seed, phiMax), size, light, this.glow);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(lines, 3));
    const material = new THREE.LineBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    material.fog = false;
    material.colorNode = vec3(0.21, 0.79, 1) as Node;
    material.opacityNode = (this.figures as Node).mul(0.16).mul(varying(between((positionLocal as Node).toVar())));
    this.objects = [
      field(NIGHT_STARS, vec3(0.72, 0.8, 1).mul(2.6)),
      field(BRIGHT_STARS, vec3(0.9, 0.94, 1).mul(4.5), 0.42),
      new THREE.LineSegments(geometry, material),
      this.points(stars, 3, vec3(0.74, 1, 1).mul(3), this.figures),
    ];
  }

  private points(positions: Float32Array, size: number, light: Node, shown: Node) {
    const at: Node = instancedBufferAttribute(new THREE.InstancedBufferAttribute(positions, 3));
    const phase = fract(sin(at.x.mul(12.9898).add(at.y.mul(78.233)).add(at.z.mul(45.164))).mul(43758.5453)) as Node;
    const beat = sin((this.clock as Node).mul(phase.mul(2.6).add(1.2)).add(phase.mul(6.2832))).mul(0.5).add(0.5).mul(this.twinkle).oneMinus();
    return points(positions.length / 3, {
      at,
      size: float(size).mul(phase.mul(0.5).add(0.8)),
      color: light,
      opacity: pow(smoothstep(0, 0.5, length((uv() as Node).sub(0.5))).oneMinus(), 1.8).mul(shown).mul(varying(beat.mul(between(at)))),
    });
  }

  update(time: number, delta: number) {
    const { starsOpacity } = getFrameSnapshot();
    this.clock.value = time;
    this.twinkle.value = motionPrefs.reduced ? 0.08 : 0.35;
    this.glow.value += (Math.min(1, starsOpacity * 1.25) - this.glow.value) * Math.min(1, delta * 1.8);
    this.figures.value += (Math.min(1, starsOpacity * 0.72) * (0.95 + 0.1 * Math.sin(time * 1.9)) - this.figures.value) * Math.min(1, delta * 2);
    for (const object of this.objects) object.visible = this.glow.value > 0.005;
  }

  dispose() {
    for (const object of this.objects) ((object as THREE.Sprite).material as THREE.Material).dispose();
  }
}

function Stars() {
  const sky = useMemo(() => new NightSky(), []);
  useEffect(() => () => sky.dispose(), [sky]);
  useFrame((state, delta) => {
    sky.update(state.clock.elapsedTime, Math.min(delta, 0.1));
  });
  return sky.objects.map((object, i) => <primitive key={i} object={object} />);
}

/** A shooting star's trail and head, behind the clouds like the stars. */
function cometMaterials(glow: THREE.Texture) {
  const opacity = uniform(0);
  const trail = new THREE.LineBasicNodeMaterial({ transparent: true, depthWrite: false });
  trail.fog = false;
  trail.colorNode = vec3(0.86, 0.94, 1).mul(4) as Node;
  trail.opacityNode = (opacity as Node).mul(varying(between((positionLocal as Node).toVar())));
  const head = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
  head.fog = false;
  head.colorNode = (texture(glow) as Node).rgb.mul(5);
  head.opacityNode = (texture(glow) as Node).a.mul(opacity).mul(varying(between((modelWorldMatrix as Node).mul(vec4(0, 0, 0, 1)).xyz)));
  return { trail, head, show: (amount: number) => void (opacity.value = amount) };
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
  const trailAttrRef = useRef<THREE.BufferAttribute>(null);
  const looks = useMemo(() => cometMaterials(createStarGlowTexture()), []);
  const trailPositions = useMemo(() => new Float32Array(6), []);
  const random = useMemo(() => createSeededRandom(seed), [seed]);
  const pathRef = useRef<ReturnType<typeof createRandomCometPath> | null>(null);
  const cycleStartRef = useRef(offset);
  const _headPos = useRef(new THREE.Vector3());
  const _tailPos = useRef(new THREE.Vector3());

  if (pathRef.current === null) {
    pathRef.current = createRandomCometPath(random);
  }

  useEffect(
    () => () => {
      looks.trail.dispose();
      looks.head.dispose();
    },
    [looks]
  );

  useFrame((state) => {
    if (
      !groupRef.current ||
      !headRef.current ||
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

    looks.show(Math.min(1, fade * nightVisibility));
    groupRef.current.visible = true;
  });

  return (
    <group ref={groupRef} visible={false} renderOrder={9}>
      <line>
        <primitive attach="material" object={looks.trail} />
        <bufferGeometry>
          <bufferAttribute
            ref={trailAttrRef}
            attach="attributes-position"
            args={[trailPositions, 3]}
          />
        </bufferGeometry>
      </line>
      <sprite ref={headRef} material={looks.head} />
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

function LookControls() {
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
      // Never so low that a tall wave would swallow the eye.
      maxPolarAngle={Math.PI * 0.512}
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
const photoCamera = (() => {
  if (typeof window === "undefined") return null;
  const values = (new URLSearchParams(window.location.search).get("camera") ?? "").split(",").map(Number);
  if (values.length < 6 || values.some((value) => !Number.isFinite(value))) return null;
  return { position: values.slice(0, 3) as [number, number, number], target: values.slice(3, 6) as [number, number, number], fov: values[6] };
})();

function PhotoCamera({ shot }: { shot: NonNullable<typeof photoCamera> }) {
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
function SceneClock() {
  useFrame((_, delta) => {
    updateFrameSnapshot(delta);
  }, -10);
  return null;
}

/** Where the view looks and which way it turns, for life that wants to be seen. */
function ViewTracker() {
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

/** The sky and the sea, moved on once a frame, before anything that floats or flies on them. */
function WorldClock({ world }: { world: World }) {
  const renderer = useRenderer();
  const scene = useThree((state) => state.scene) as unknown as THREE.Scene;
  const camera = useThree((state) => state.camera);
  useEffect(() => world.attach(scene, camera), [world, scene, camera]);
  useFrame((state, delta) => {
    world.update(renderer, state.camera as THREE.PerspectiveCamera, state.size.height * state.viewport.dpr, delta, state.clock.elapsedTime);
  }, -6);
  return (
    <>
      <primitive object={world.sky.dome} />
      <primitive object={world.sun} />
      <primitive object={world.sea.level} />
      <primitive object={world.sea.mesh} />
    </>
  );
}

export default function OceanScene({ showModels = true }: { showModels?: boolean }) {
  const world = useWorld();
  return (
    <>
      <SceneClock />
      <ViewTracker />
      <WorldClock world={world} />
      <WallpaperCapture />
      <CelestialLayer>
        <Stars />
        <CometField />
      </CelestialLayer>
      {showModels ? <SceneEncounters /> : null}
      {photoCamera ? <PhotoCamera shot={photoCamera} /> : <LookControls />}
    </>
  );
}
