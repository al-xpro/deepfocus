"use client";

import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { useReducedMotion } from "framer-motion";
import * as THREE from "three";
import { addSnow, createSoftTexture, extendShader, preloadModel, useClonedModel, useFadeIn, type MaterialTuning } from "./models";
import { frontArcPosition, createSeededRandom } from "./random";
import { daylightOf, getFrameSnapshot, getWeather } from "./sceneFrame";
import { hazeToward, watchSkyBehind } from "./atmosphere";
import { whenFirstViewReady } from "./loadStage";
import type { Obstacle } from "./dolphins/brain";

// The landscape around the camera: where each model sits, the footprints the
// dolphins avoid, the distant active volcano with its plume, and palms on the
// beach. Nature only.

const PROMONTORY_TUNING: MaterialTuning = { envMapIntensity: 1.1, roughness: 0.92, metalness: 0, colorBoost: 1.1, snow: true };
/** The beach: a scan with its light baked in; its pale sand warmed a little, so by day it reads as sand, not snow. */
const BEACH_TUNING: MaterialTuning = { envMapIntensity: 1, roughness: 1, metalness: 0, colorBoost: 0.85, tint: "#eadbbf", snow: true };
// The rocks near the viewer: a natural light grey by day. Seen from the camera,
// their faces turn from the sun, so they get almost only sky light: the color is
// lifted (each texture by its own darkness), the baked occlusion softened, and
// they're made matte (their roughness maps left them shiny, mirroring the white
// sky like ice). The light from the viewer's side (SceneEncounters) does the rest.
/** The tall stack (`cliff_rock.glb`): the lightest texture. */
const CLIFF_TUNING: MaterialTuning = { envMapIntensity: 1.15, roughness: 0.92, metalness: 0, colorBoost: 1.5, aoIntensity: 0.3, matte: true, snow: true };
/** The small stack beside it (`group_of_cliff_1.glb`): a dark texture. */
const SMALL_STACK_TUNING: MaterialTuning = { envMapIntensity: 1.15, roughness: 0.92, metalness: 0, colorBoost: 3.2, matte: true, snow: true };
/** The group of basalt columns (`group_of_cliff_2.glb`): the darkest texture. */
const COLUMNS_TUNING: MaterialTuning = { envMapIntensity: 1.15, roughness: 0.92, metalness: 0, colorBoost: 6.5, aoIntensity: 0.2, matte: true, snow: true };
/** Dark basalt with a little green: 18,500 units out, the haze gives it its color. */
const VOLCANO_TUNING: MaterialTuning = { envMapIntensity: 0.6, roughness: 0.95, metalness: 0, colorBoost: 0.42, tint: "#8f9a8c", snow: true };

/**
 * The stacks in the low sun: lit head-on by its deep orange (the sun behind the
 * viewer as they face them at sunset), their texture (raised up to 6.5× for the
 * day) went a flat, glowing orange-brown, saturation 0.68 against 0.09 at noon,
 * and lost its light and dark. Their own lit color is held under this saturation
 * (in linear light; about 0.4 as seen): still warm, the rock's detail kept. By
 * day they're far under it.
 */
const ROCK_CHROMA = 0.4;

/**
 * `radius` and `angle` place a model on the water (0° straight ahead of the
 * starting view, 90° to its right). `halfExtent` is half the model's widest
 * horizontal size at scale 1 (measured), so the dolphins' obstacles come from
 * the real footprint. `night` scales how much its color is raised at night
 * (landNight): the promontory's canopy faces the sky and gathers more of its
 * light than the steep rocks; the volcano is far out in the haze.
 */
export interface Placement {
  url: string;
  tuning: MaterialTuning;
  radius: number;
  angle: number;
  y: number;
  scale: number;
  rotationY: number;
  halfExtent: number;
  night?: number;
  /** The most saturated its own lit color may be (LocalHazeOptions.chroma). */
  chroma?: number;
}

export const PLACEMENTS = {
  // Its base under the sea is cut off in the file at 7 of its units, where y −14 and
  // scale 2 put the sea (optimize-models.mjs, cutBelow): move one, move the other.
  promontory: { url: "/models/promontory.glb", tuning: PROMONTORY_TUNING, radius: 2000, angle: 20, y: -14, scale: 2, rotationY: -0.2, halfExtent: 190, night: 0.5 },
  // DEEP C's "Beach 003": a round scan 0.69 units across, about 175 m here. A bare
  // sheet of sand (no sides), its dunes 0.008–0.026 above its lowest point, its rim
  // as high as its middle: shapeBeach lifts its hollows out of the sea and runs its
  // edge down under it. `y` puts the sea at BEACH_WATERLINE on it. Its pale sand is
  // kept darker than the rocks at night.
  beach: { url: "/models/beach.glb", tuning: BEACH_TUNING, radius: 900, angle: 150, y: -2.75, scale: 250, rotationY: 1, halfExtent: 0.35, night: 0.3 },
  // The stacks near the viewer: their color held back in the low sun (ROCK_CHROMA).
  cliffRock: { url: "/models/cliff_rock.glb", tuning: CLIFF_TUNING, radius: 200, angle: 200, y: -2, scale: 1, rotationY: 0, halfExtent: 12, chroma: ROCK_CHROMA },
  seaStacks: { url: "/models/group_of_cliff_1.glb", tuning: SMALL_STACK_TUNING, radius: 170, angle: 210, y: 0, scale: 0.01, rotationY: 0, halfExtent: 1200, chroma: ROCK_CHROMA },
  seaStacksSmall: { url: "/models/group_of_cliff_2.glb", tuning: COLUMNS_TUNING, radius: 230, angle: 180, y: 0, scale: 0.01, rotationY: 1, halfExtent: 1370, chroma: ROCK_CHROMA },
  // An active volcano very far out, a small silhouette in the haze (the camera sees 20,000 units).
  volcano: { url: "/models/volcano.glb", tuning: VOLCANO_TUNING, radius: 18500, angle: 275, y: -2, scale: 22, rotationY: 0.6, halfExtent: 50, night: 60 },
} satisfies Record<string, Placement>;

/** The volcano's summit, in model units above its base (measured). */
const VOLCANO_SUMMIT = 23.5;

/** Room the dolphins keep around a model's footprint. */
const OBSTACLE_MARGIN = 40;

export const OBSTACLES: Obstacle[] = Object.values(PLACEMENTS).map((placement) => {
  const position = frontArcPosition(placement.radius, placement.angle, placement.y);
  return { x: position.x, z: position.z, radius: placement.halfExtent * placement.scale + OBSTACLE_MARGIN };
});

export function placementPosition(placement: Placement) {
  return frontArcPosition(placement.radius, placement.angle, placement.y);
}

/**
 * The land at night (set each frame by the light rig): `gain` raises its own lit
 * color as the eye adapts (1 by day, no effect); `haze`, how much of the haze it
 * takes then (the night horizon is near black: the full haze made it black again).
 */
export const landNight = { gain: { value: 1 }, haze: { value: 0.6 } };

const NO_CAP = { value: 1 };
const NO_CEILING = { value: 100 };
const NO_SILHOUETTE = { value: 0 };
const FULL_NIGHT = { value: 1 };
const NO_FLOOR = { value: 0 };
const NIGHT_CAP = { value: 0.012 };
const ANY_CHROMA = { value: 1 };

/**
 * A landmark takes the haze of the sky behind it (the haze ring), not the
 * average all around: the horizon is far brighter toward the sun, and an
 * island away from it would fade into a sky brighter than its own. `cap` is
 * the most haze it takes; `ceiling`, the brightest it may look, as a fraction of
 * that sky's brightness on screen (a distant mountain is never brighter than the
 * sky behind it, whatever lights it). `silhouette`, 0 … 1: how much it's drawn in
 * the sky's own color, only shaded by its light (the volcano: lit by a low sun
 * it read as a brown or pale solid against a blue-grey sky).
 *
 * At night the land keeps a dark version of its own color (`landNight`): the
 * night's exposure put every landmark under the toe of the tone curve, which
 * maps the darkest values to exactly zero, and the caps above pinned the palms
 * and the volcano to a black sky; they read as cut-outs while their reflections
 * (drawn on the water's brighter base) kept their color. The night look is the
 * model's own lit color, raised as the eye adapts, hazed, and tone mapped; the
 * landmark shows whichever is brighter. It acts only on screen (the sea's
 * mirror has no tone mapping), so the reflections stay as they are.
 */
export interface LocalHazeOptions {
  cap?: { value: number };
  ceiling?: { value: number };
  silhouette?: { value: number };
  /** Scales the night look (landNight) for this model. */
  night?: { value: number };
  /** The brightest its night look may be (linear luminance on screen): 0.012 is about 30/255. */
  nightCap?: { value: number };
  /**
   * The darkest it may look by day, as a fraction of its sky's brightness on
   * screen (perceived, like the ceiling): far away, air lies between it and the
   * eye. The palms, backlit on the beach, read as black cut-outs without it.
   */
  floor?: { value: number };
  /**
   * The most saturated its own lit color may be, before the haze (linear light:
   * (max − min) / max of its channels). 1 leaves it as it is.
   */
  chroma?: { value: number };
}

export function addLocalHaze(model: THREE.Object3D, haze: { value: THREE.Color }, options: LocalHazeOptions = {}) {
  const { cap = NO_CAP, ceiling = NO_CEILING, silhouette = NO_SILHOUETTE, night = FULL_NIGHT, floor = NO_FLOOR, nightCap = NIGHT_CAP, chroma = ANY_CHROMA } = options;
  model.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    extendShader(mesh.material as THREE.Material, "localHaze", (shader) => {
      shader.uniforms.uLocalHaze = haze;
      shader.uniforms.uHazeCap = cap;
      shader.uniforms.uHazeCeiling = ceiling;
      shader.uniforms.uHazeFloor = floor;
      shader.uniforms.uSilhouette = silhouette;
      shader.uniforms.uNightGain = landNight.gain;
      shader.uniforms.uNightHaze = landNight.haze;
      shader.uniforms.uNightScale = night;
      shader.uniforms.uNightCap = nightCap;
      shader.uniforms.uChroma = chroma;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform vec3 uLocalHaze;\nuniform float uHazeCap;\nuniform float uHazeCeiling;\nuniform float uHazeFloor;\nuniform float uSilhouette;\nuniform float uNightGain;\nuniform float uNightHaze;\nuniform float uNightScale;\nuniform float uNightCap;\nuniform float uChroma;"
        )
        .replace(
          "#include <tonemapping_fragment>",
          `if ( uChroma < 1.0 ) {
            // Toward its own luminance, just enough to bring its saturation down to uChroma.
            vec3 own = gl_FragColor.rgb;
            float luma = dot( own, vec3( 0.2126, 0.7152, 0.0722 ) );
            float most = max( own.r, max( own.g, own.b ) );
            float least = min( own.r, min( own.g, own.b ) );
            if ( most > 1e-6 && ( most - least ) > uChroma * most ) {
              float keep = uChroma * luma / max( ( most - least ) - uChroma * ( most - luma ), 1e-6 );
              gl_FragColor.rgb = mix( vec3( luma ), own, clamp( keep, 0.0, 1.0 ) );
            }
          }
          vec3 litHere = gl_FragColor.rgb;
          float hazeHere = 0.0;
          #ifdef USE_FOG
            hazeHere = min( hazeAt( vFogDepth, fogNear, fogFar ), uHazeCap );
            vec3 hazed = mix( gl_FragColor.rgb, uLocalHaze, hazeHere );
            if ( uSilhouette > 0.0 ) {
              // The air's color, 38–60% of its sky's brightness as its own light shades
              // it (a brightly lit face can't climb past that), paling into the sky as the
              // haze thickens.
              float skyLuma = max( dot( uLocalHaze, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-5 );
              float lit = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) / skyLuma;
              float shade = 0.22 * ( 1.0 - exp( - lit / 0.22 ) );
              hazed = mix( hazed, uLocalHaze * mix( 0.38 + shade, 1.0, hazeHere * hazeHere ), uSilhouette );
            }
            gl_FragColor.rgb = hazed;
          #endif
          #if defined( TONE_MAPPING )
            gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
          #endif
          #ifdef USE_FOG
            // The ceiling, in what the eye sees: after tone mapping (whose shoulder
            // squeezed 62% of a bright day's sky up to nearly the sky's own brightness),
            // and as perceived (a ceiling of 0.6 looks 0.6 as bright: linear 0.6^2.2).
            #if defined( TONE_MAPPING )
              vec3 skySeen = toneMapping( uLocalHaze );
            #else
              vec3 skySeen = uLocalHaze;
            #endif
            float skyLumaSeen = dot( skySeen, vec3( 0.2126, 0.7152, 0.0722 ) );
            // Only where a ceiling is set, and never below about 6/255: under a dark deck
            // at sunset the sky behind the stacks tone-maps to exactly 0 (the curve's toe),
            // and even "100 times the sky" multiplied them to black for an hour.
            if ( uHazeCeiling < 50.0 ) {
              float skyBrightness = max( skyLumaSeen * pow( uHazeCeiling, 2.2 ), 0.002 );
              float ownBrightness = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
              if ( ownBrightness > skyBrightness ) gl_FragColor.rgb *= skyBrightness / ownBrightness;
            }
            if ( uHazeFloor > 0.0 ) {
              // The floor: its own color raised (up to 2.5×), then the sky's air for the rest.
              float lowest = skyLumaSeen * pow( uHazeFloor, 2.2 );
              float own = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
              if ( own < lowest ) {
                gl_FragColor.rgb *= min( 2.5, lowest / max( own, 1e-5 ) );
                own = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
                if ( own < lowest ) gl_FragColor.rgb = mix( gl_FragColor.rgb, skySeen, ( lowest - own ) / max( skyLumaSeen - own, 1e-5 ) );
              }
            }
          #endif
          #if defined( TONE_MAPPING )
            if ( uNightGain > 1.0 ) {
              // Night: the land's own color, dark, with its shading (the moon, the sky).
              float nightGain = 1.0 + ( uNightGain - 1.0 ) * uNightScale;
              vec3 nightSeen = toneMapping( mix( litHere * nightGain, uLocalHaze, hazeHere * uNightHaze ) );
              // Always dark (about 30/255 at most): in twilight the light is still strong. A
              // soft knee, not a clamp: a clamp made every lit face the same brightness, and
              // the rock lost its relief. Half its color, as eyes see at night: the twilight's
              // orange turned the stacks a flat, glowing brown.
              float nightLuma = dot( nightSeen, vec3( 0.2126, 0.7152, 0.0722 ) );
              float kneeLuma = uNightCap * ( 1.0 - exp( - nightLuma / uNightCap ) );
              nightSeen *= kneeLuma / max( nightLuma, 1e-6 );
              nightSeen = mix( vec3( kneeLuma ), nightSeen, 0.5 );
              // A silhouette (the volcano) goes grey-blue: its texture's red streaks read as lava.
              nightSeen = mix( nightSeen, vec3( 0.8, 0.88, 1.0 ) * kneeLuma, uSilhouette );
              gl_FragColor.rgb = max( gl_FragColor.rgb, nightSeen );
            }
          #endif`
        );
    });
  });
}

/**
 * A model in its place. `children` render in world space beside it (palms, the
 * plume). `sky`: the sky measured right behind it (watchSkyBehind), for its
 * haze, instead of the haze ring.
 */
export function Landmark({
  placement,
  onModel,
  hazeCap,
  hazeCeiling,
  silhouette,
  nightCap,
  sky,
  fadeIn = false,
  children,
}: {
  placement: Placement;
  onModel?: (model: THREE.Object3D) => void;
  hazeCap?: { value: number };
  hazeCeiling?: { value: number };
  silhouette?: { value: number };
  nightCap?: { value: number };
  sky?: THREE.Color;
  /** It arrives after the first view: fade it in (useFadeIn). */
  fadeIn?: boolean;
  children?: ReactNode;
}) {
  const { model } = useClonedModel(placement.url, placement.tuning);
  useFadeIn([model], fadeIn);
  const position = useMemo(() => placementPosition(placement), [placement]);
  const haze = useMemo(() => ({ value: new THREE.Color() }), []);
  const night = useMemo(() => ({ value: placement.night ?? 1 }), [placement.night]);
  const chroma = useMemo(() => ({ value: placement.chroma ?? 1 }), [placement.chroma]);

  useEffect(() => {
    // The model first (the promontory gains its core), then its haze, on every mesh.
    onModel?.(model);
    addLocalHaze(model, haze, { cap: hazeCap, ceiling: hazeCeiling, silhouette, night, nightCap, chroma });
  }, [model, onModel, haze, hazeCap, hazeCeiling, silhouette, night, nightCap, chroma]);

  useFrame(() => {
    if (sky) haze.value.copy(sky);
    else hazeToward(position.x, position.z, haze.value);
  });

  return (
    <>
      <group position={position}>
        <group scale={placement.scale} rotation={[0, placement.rotationY, 0]}>
          <primitive object={model} />
        </group>
      </group>
      {children}
    </>
  );
}

// ── The beach's shore ───────────────────────────────────────────────────────

/** Where the sea meets the beach, in the model's units above its lowest point (placement y = −this × scale). */
const BEACH_WATERLINE = 0.011;
/** The lowest the sand lies inside: just above the sea (0.3 units at its scale), never level with it. */
const BEACH_FLATS = 0.0012;
/** How far inward from its edge the sand runs down into the sea, and how deep it goes there. */
const BEACH_SHORE = 0.03;
const BEACH_SINK = 0.003;

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/**
 * The beach's sand meets the sea as a shore. The scan is a bare sheet of sand
 * with no sides, its rim as high as its middle: sunk until the rim met the sea,
 * half its surface went under and the sea showed in every hollow; raised, its
 * edge would hang in the air. So, once, on the model's own vertices: hollows
 * below the sea are lifted just above it into flat wet sand (a smooth maximum,
 * no crease), and within BEACH_SHORE of the edge the sand runs down under the
 * sea. Normals are worked out again where the shape changed. The file is
 * untouched; the geometry is shared by every copy, so it's shaped only once.
 */
export function shapeBeach(model: THREE.Object3D) {
  model.updateWorldMatrix(true, true);
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
  model.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || mesh.geometry.userData.shore) return;
    const geometry = mesh.geometry;
    geometry.userData.shore = true;
    const matrix = new THREE.Matrix4().multiplyMatrices(toModel, mesh.matrixWorld);
    const back = matrix.clone().invert();
    const position = geometry.getAttribute("position") as THREE.BufferAttribute;
    const normal = geometry.getAttribute("normal") as THREE.BufferAttribute | undefined;
    const index = geometry.getIndex();
    if (!index) return;
    const count = position.count;

    // Positions in the model's space, and one id per place (texture seams split vertices).
    const points: THREE.Vector3[] = [];
    const ids = new Int32Array(count);
    const byPlace = new Map<string, number>();
    for (let i = 0; i < count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix);
      points.push(p);
      const key = `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)},${Math.round(p.z * 1e5)}`;
      let id = byPlace.get(key);
      if (id === undefined) byPlace.set(key, (id = byPlace.size));
      ids[i] = id;
    }

    // The edge: sides of exactly one triangle, counted between places.
    const sides = new Map<string, number>();
    const side = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
    for (let t = 0; t < index.count; t += 3) {
      const a = ids[index.getX(t)], b = ids[index.getX(t + 1)], c = ids[index.getX(t + 2)];
      for (const key of [side(a, b), side(b, c), side(c, a)]) sides.set(key, (sides.get(key) ?? 0) + 1);
    }
    const onEdge = new Set<number>();
    for (const [key, n] of sides) {
      if (n !== 1) continue;
      const [a, b] = key.split(",").map(Number);
      onEdge.add(a).add(b);
    }
    const edgeAt = new Map<number, THREE.Vector3>();
    for (let i = 0; i < count; i++) if (onEdge.has(ids[i])) edgeAt.set(ids[i], points[i]);
    const edge = [...edgeAt.values()];
    if (edge.length === 0) return;

    // The model's origin is its lowest point (scripts/optimize-models.mjs), as the placement assumes.
    const sea = BEACH_WATERLINE;
    const flats = sea + BEACH_FLATS;
    const k = 0.002; // how gently the hollows round into the flats

    const moved = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const p = points[i];
      let near = Infinity;
      for (const e of edge) near = Math.min(near, (e.x - p.x) ** 2 + (e.z - p.z) ** 2);
      const lifted = (p.y + flats + Math.sqrt((p.y - flats) ** 2 + k * k)) / 2;
      const shore = 1 - smoothstep(0, BEACH_SHORE, Math.sqrt(near));
      const y = lifted + (sea - BEACH_SINK - lifted) * shore;
      moved[i] = Math.abs(y - p.y);
      p.y = y;
    }

    for (let i = 0; i < count; i++) {
      const local = points[i].clone().applyMatrix4(back);
      position.setXYZ(i, local.x, local.y, local.z);
    }
    position.needsUpdate = true;

    // Normals where the sand moved: from the new faces, shared across seams.
    if (normal) {
      const sums = Array.from({ length: byPlace.size }, () => new THREE.Vector3());
      const ab = new THREE.Vector3(), ac = new THREE.Vector3(), face = new THREE.Vector3();
      for (let t = 0; t < index.count; t += 3) {
        const a = index.getX(t), b = index.getX(t + 1), c = index.getX(t + 2);
        ab.subVectors(points[b], points[a]);
        ac.subVectors(points[c], points[a]);
        face.crossVectors(ab, ac);
        sums[ids[a]].add(face);
        sums[ids[b]].add(face);
        sums[ids[c]].add(face);
      }
      const toLocal = new THREE.Matrix3().getNormalMatrix(back);
      const current = new THREE.Vector3();
      for (let i = 0; i < count; i++) {
        const blend = smoothstep(0, 0.0005, moved[i]);
        if (blend === 0) continue;
        const fresh = sums[ids[i]].clone().normalize();
        if (fresh.y < 0) fresh.negate();
        fresh.applyMatrix3(toLocal).normalize();
        current.fromBufferAttribute(normal, i).lerp(fresh, blend).normalize();
        normal.setXYZ(i, current.x, current.y, current.z);
      }
      normal.needsUpdate = true;
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  });
}

// ── The promontory's core ───────────────────────────────────────────────────

/**
 * The promontory's bounds before its base under the sea was cut off from the
 * file (optimize-models.mjs, cutBelow). Its core is laid out on them as before:
 * on the cut model's own, smaller bounds the grid moved, and the core came up
 * behind a gap in the trees as a flat dark patch. On these, every cell that still
 * holds trees gets its old height, and the cells that held only the base drop to
 * the floor, under the sea.
 */
const PROMONTORY_BOUNDS = new THREE.Box3(new THREE.Vector3(-173.83252, -0.52901, -190.10013), new THREE.Vector3(173.83252, 99.78018, 190.10013));

export function addPromontoryCore(model: THREE.Object3D) {
  addSolidCore(model, PROMONTORY_BOUNDS);
}

const CORE_GRID = 64;

/**
 * A solid core under the promontory's canopy. The scan isn't watertight: here
 * and there its patches leave a gap, and the sky showed through the trees. This
 * heightfield sits a little below the canopy everywhere and closes them with the
 * dark of the forest floor. Built once from the model's own vertices: the highest
 * point in each cell of a 64 × 64 grid, the lowest of each cell's neighbours, then
 * lowered a little. About 8K triangles, nothing to download. `bounds`: the box to
 * lay the grid on, instead of the model's own.
 */
export function addSolidCore(model: THREE.Object3D, bounds?: THREE.Box3) {
  if (model.userData.core) return;
  model.userData.core = true;
  model.updateWorldMatrix(true, true);
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const local = new THREE.Matrix4();
  const point = new THREE.Vector3();
  const box = new THREE.Box3();
  const meshes: Array<{ position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute; matrix: THREE.Matrix4 }> = [];
  model.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const matrix = local.multiplyMatrices(toModel, mesh.matrixWorld).clone();
    const position = mesh.geometry.getAttribute("position");
    meshes.push({ position, matrix });
    for (let i = 0; i < position.count; i++) box.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(matrix));
  });
  if (bounds) box.copy(bounds);
  if (box.isEmpty()) return;

  const n = CORE_GRID;
  const sizeX = box.max.x - box.min.x;
  const sizeZ = box.max.z - box.min.z;
  const top = new Float32Array(n * n).fill(-Infinity);
  for (const { position, matrix } of meshes) {
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(matrix);
      const ix = Math.min(n - 1, Math.floor(((point.x - box.min.x) / sizeX) * n));
      const iz = Math.min(n - 1, Math.floor(((point.z - box.min.z) / sizeZ) * n));
      const k = iz * n + ix;
      if (point.y > top[k]) top[k] = point.y;
    }
  }
  const floor = box.min.y - 1;
  const inset = (box.max.y - box.min.y) * 0.03;
  const heights = new Float32Array(n * n);
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      let lowest = Infinity;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = ix + dx;
          const z = iz + dz;
          const value = x < 0 || z < 0 || x >= n || z >= n ? -Infinity : top[z * n + x];
          lowest = Math.min(lowest, value);
        }
      }
      heights[iz * n + ix] = Number.isFinite(lowest) ? lowest - inset : floor;
    }
  }

  const vertices = new Float32Array(n * n * 3);
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const k = iz * n + ix;
      vertices[k * 3] = box.min.x + ((ix + 0.5) / n) * sizeX;
      vertices[k * 3 + 1] = heights[k];
      vertices[k * 3 + 2] = box.min.z + ((iz + 0.5) / n) * sizeZ;
    }
  }
  const indices: number[] = [];
  for (let iz = 0; iz < n - 1; iz++) {
    for (let ix = 0; ix < n - 1; ix++) {
      const a = iz * n + ix;
      indices.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const core = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color: "#24301d", roughness: 1, metalness: 0, envMapIntensity: 0.6, side: THREE.DoubleSide })
  );
  core.name = "solid-core";
  model.add(core);
}

// ── The volcano ─────────────────────────────────────────────────────────────

const CRATER_GLOW = new THREE.Color("#ff7a3a");

/** The most haze the volcano takes: it stays a silhouette, faint above sea fog. */
const VOLCANO_HAZE_CAP = { value: 1 };
/**
 * The brightest the volcano may be, against the sky behind it. A low sun lit
 * its face (at sunrise and sunset, and all day in winter), and against the
 * light the light from the viewer's side did; it read as a bright cone. It
 * stays a darker silhouette than its sky, except in fog, where it fades into it.
 */
const VOLCANO_CEILING = { value: 0.55 };
/**
 * How much the volcano is drawn as a silhouette in its sky's color (addLocalHaze):
 * most of it, so the low sun's light on its flank (from sunrise into the morning,
 * and through the afternoon to sunset) only shades it, never paints it brown or pale.
 */
const VOLCANO_SILHOUETTE = { value: 0.9 };
/**
 * The volcano at night: a silhouette just off black (about 7/255), fainter still
 * in fog, rain, snow and storms. At the other landmarks' cap (about 30/255) it
 * stood out as a flat grey cone against a black sky, in every weather.
 */
const VOLCANO_NIGHT_CAP = { value: 0.0022 };
/** The volcano's cone stands from the horizon to about 1.6° above it: its sky is measured there. */
const VOLCANO_SKY_LOW = 0.5;
const VOLCANO_SKY_HIGH = 1.8;

/**
 * An active volcano far out: a plume by day, and at night a small, dim glow
 * over the crater with a slow flicker, the only fire visible at this distance.
 * The cone itself takes the light like any rock.
 */
export function Volcano() {
  const glow = useRef<THREE.Sprite>(null);
  const texture = useMemo(() => createSoftTexture(), []);

  useEffect(() => () => texture.dispose(), [texture]);

  useFrame((state) => {
    // Always a silhouette, barely there in fog: the cone stands above low sea mist.
    const weather = getWeather();
    const fog = weather.fog;
    VOLCANO_HAZE_CAP.value = 0.74 + 0.23 * fog;
    VOLCANO_NIGHT_CAP.value = 0.0022 * (1 - 0.75 * Math.min(1, fog + 0.6 * weather.rain + 0.6 * weather.snow + 0.4 * weather.storm));
    VOLCANO_CEILING.value = 0.55 + 0.45 * THREE.MathUtils.smoothstep(fog, 0.1, 0.8);
    const sprite = glow.current;
    if (!sprite) return;
    // Only in the dark: from the end of civil twilight (it showed, orange on the
    // summit, for the first two hours after sunrise and the last two before sunset).
    const night = THREE.MathUtils.smoothstep(-getFrameSnapshot().sunElev, 5, 12);
    const t = state.clock.elapsedTime;
    const flicker = 0.85 + 0.1 * Math.sin(t * 1.7) + 0.05 * Math.sin(t * 5.3);
    sprite.visible = night > 0.05;
    sprite.material.opacity = 0.4 * night * night * flicker;
  });

  const base = placementPosition(PLACEMENTS.volcano);
  // The sky right behind the cone, measured (the haze ring blended the sun's
  // glow at sunrise and sunset into it, and the cone glowed orange).
  const sky = useMemo(() => watchSkyBehind(base.x, base.z, VOLCANO_SKY_LOW, VOLCANO_SKY_HIGH), [base.x, base.z]);
  const summit = useMemo(
    () => new THREE.Vector3(base.x, base.y + VOLCANO_SUMMIT * PLACEMENTS.volcano.scale - 20, base.z),
    [base.x, base.y, base.z]
  );

  return (
    <Landmark
      placement={PLACEMENTS.volcano}
      hazeCap={VOLCANO_HAZE_CAP}
      hazeCeiling={VOLCANO_CEILING}
      silhouette={VOLCANO_SILHOUETTE}
      nightCap={VOLCANO_NIGHT_CAP}
      sky={sky}
    >
      {/* Centered on the crater: the cone hides its lower half, so it reads as light over the rim. */}
      <sprite ref={glow} position={summit} scale={[240, 120, 1]} visible={false}>
        <spriteMaterial
          map={texture}
          color={CRATER_GLOW}
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          fog={false}
          toneMapped={false}
        />
      </sprite>
      <Plume origin={summit} sky={sky} />
    </Landmark>
  );
}

const PUFFS = 14;
const PUFF_LIFE = 40; // seconds from the crater to gone
const WIND = new THREE.Vector3(1, 0, 0.35).normalize();

/**
 * The plume: a thin column of puffs that leave the crater, rise and slow, widen
 * a little and lean with the wind, then thin out. Its color is the air around
 * it (the sky measured behind the volcano, in the sky's own range), never
 * brighter than that sky: a faint veil at every hour instead of a white column.
 */
function Plume({ origin, sky }: { origin: THREE.Vector3; sky: THREE.Color }) {
  const texture = useMemo(() => createSoftTexture(true), []);
  const sprites = useRef<Array<THREE.Sprite | null>>([]);
  const smoke = useRef(new THREE.Color());

  useEffect(() => () => texture.dispose(), [texture]);

  useFrame((state) => {
    const snapshot = getFrameSnapshot();
    const daylight = daylightOf(snapshot);
    // Never brighter than the sky behind it: a faint veil, not a white column.
    smoke.current.copy(sky).multiplyScalar(0.94 + 0.06 * daylight);

    const time = state.clock.elapsedTime;
    sprites.current.forEach((sprite, i) => {
      if (!sprite) return;
      const age = (time + (i * PUFF_LIFE) / PUFFS) % PUFF_LIFE;
      const t = age / PUFF_LIFE;
      const rise = 620 * (1 - Math.exp(-age / 14));
      const drift = age * 9 * t;
      sprite.position.set(origin.x + WIND.x * drift, origin.y + rise, origin.z + WIND.z * drift);
      const size = 70 + 260 * Math.sqrt(t);
      sprite.scale.set(size, size * 0.85, 1);
      sprite.material.opacity =
        THREE.MathUtils.smoothstep(t, 0, 0.08) * (1 - THREE.MathUtils.smoothstep(t, 0.45, 1)) * (0.35 + 0.2 * daylight);
      sprite.material.color.copy(smoke.current);
    });
  });

  return (
    <>
      {Array.from({ length: PUFFS }, (_, i) => (
        <sprite
          key={i}
          ref={(sprite) => {
            sprites.current[i] = sprite;
          }}
        >
          <spriteMaterial map={texture} transparent depthWrite={false} fog={false} />
        </sprite>
      ))}
    </>
  );
}


// ── Palms on the beach ──────────────────────────────────────────────────────

const PALM_URL = "/models/palm_trees.glb";
const PALMS = 4;
/** The model is in centimetres, about 24.5 m tall. */
const PALM_SCALE = 0.0105;

const wind = { uTime: { value: 0 }, uStrength: { value: 1 } };

/**
 * The palms' textures are far darker than leaves and bark (their mean albedo is
 * 1–6%, measured over each texture's opaque pixels; foliage is about 10%), so the
 * palms read as black cut-outs even at noon. Each material's color is raised to
 * a common albedo: leaves 10%, bark 11%. Measured linear luminance per texture:
 */
const PALM_ALBEDO: Record<string, { measured: number; target: number }> = {
  M_frond_01_inst: { measured: 0.0371, target: 0.1 },
  M_frond_02_inst_Inst: { measured: 0.0625, target: 0.1 },
  M_frond_03_inst_Inst1: { measured: 0.0124, target: 0.1 },
  M_palm_bark_01: { measured: 0.0382, target: 0.11 },
  M_bark_hair_inst: { measured: 0.0164, target: 0.11 },
  "M_palm_bark_02.1": { measured: 0.0135, target: 0.11 },
};

/**
 * Light through the leaves: a frond between the viewer and the sun glows a
 * little with the sun's color, as thin leaves do (seen against the light, the
 * palms were flat black shapes). The sun is the scene's first directional light.
 */
function addTranslucency(material: THREE.Material) {
  extendShader(material, "translucency", (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        float through = saturate( dot( - geometryViewDir, directionalLights[ 0 ].direction ) );
        reflectedLight.indirectDiffuse += diffuseColor.rgb * directionalLights[ 0 ].color * ( 0.25 * through * through );
      #endif`
    );
  });
}

/** The color lift for a palm material (three may add a suffix to a repeated name). */
function palmLift(name: string) {
  const key = Object.keys(PALM_ALBEDO).find((known) => name === known || name.startsWith(`${known}_`));
  if (!key) return 1;
  const { measured, target } = PALM_ALBEDO[key];
  return target / measured;
}

/**
 * Wind in the palms, in the vertex shader. The model's trees stand along their
 * local z, in centimetres, with the trunk at x = y = 0. The whole tree bends from
 * its base, more toward the top; each frond lifts and falls as one piece, a little
 * out of step with its neighbours (the motion depends on the frond's direction
 * around the crown, never on fine detail, so nothing ripples or folds). Each palm
 * gets its own phase from where it stands.
 */
function addWind(material: THREE.Material) {
  extendShader(material, "wind", (shader) => {
    shader.uniforms.uTime = wind.uTime;
    shader.uniforms.uStrength = wind.uStrength;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uStrength;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float h = clamp(position.z / 2450.0, 0.0, 1.0);
        float phase = modelMatrix[3][0] * 0.031 + modelMatrix[3][2] * 0.017;
        float gust = (0.6 + 0.4 * sin(uTime * 0.31 + phase)) * uStrength;
        float bend = h * h * gust;
        transformed.x += sin(uTime * 0.8 + phase) * 28.0 * bend;
        transformed.y += sin(uTime * 0.63 + phase * 1.7) * 12.0 * bend;
        float reach = clamp(length(position.xy) / 320.0, 0.0, 1.0);
        float around = atan(position.y, position.x);
        transformed.z += sin(uTime * 1.9 + around * 2.0 + phase) * 16.0 * reach * reach * h * gust;`
      );
  });
}

/**
 * A few palms on the beach (ElectroNick's "Palm Trees", CC BY), standing on its
 * real surface (rays cast down onto it) and moving in the wind. They take the
 * beach's own haze (the sky behind it) and darken when wet: with
 * the average haze they stood out as white ghosts in fog and storms.
 */
/**
 * The palms are never brighter than the sky behind them. Their colors are lifted
 * so they don't read as black cut-outs against a bright sky by day; at night that
 * lift kept them green and lit while the snowy land and the sky around them went
 * dark. By day they're darker than their sky anyway, so this only acts at night.
 */
const PALM_CEILING = { value: 1 };
/**
 * And never darker than 45% of it (perceived): seen against the light from the
 * viewer's spot (the beach lies toward the morning and midday sun), the fronds
 * face down into the dark sea and read as black cut-outs.
 */
const PALM_FLOOR = { value: 0.45 };

export function BeachPalms({ beach, fadeIn = false }: { beach: THREE.Object3D | null; fadeIn?: boolean }) {
  const { scene } = useGLTF(PALM_URL, false);
  const group = useRef<THREE.Group>(null);
  const reduceMotion = useReducedMotion();
  const haze = useMemo(() => ({ value: new THREE.Color() }), []);

  // The file holds two trees: use each on its own, centered on its base.
  const trees = useMemo(() => {
    const found = ["Palm_tree_001_v2", "Palm_tree_002_v2"]
      .map((name) => scene.getObjectByName(name))
      .filter((node): node is THREE.Object3D => Boolean(node));
    return found.map((node) => {
      const tree = node.clone(true);
      tree.position.set(0, 0, 0);
      tree.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        // Their own materials: the file's are shared by every clone, and changing
        // them in place compounded on every mount (twice in development, again on
        // every hot reload), until the palms glowed.
        const material = (mesh.material as THREE.MeshStandardMaterial).clone();
        mesh.material = material;
        if (material.map) material.map.colorSpace = THREE.SRGBColorSpace;
        // Once per clone, so it never compounds.
        material.color.multiplyScalar(palmLift(material.name));
        // Far away, the texture's small mip levels average the thin leaflets' alpha
        // below the cutoff and the fronds vanish: keep more of them, edges smoothed.
        if (material.alphaTest > 0) {
          material.alphaTest = 0.15;
          material.alphaToCoverage = true;
          addTranslucency(material);
        }
        addWind(material);
        // Wet in the rain; white where snow settles on the fronds, only while it snows.
        addSnow(material);
      });
      addLocalHaze(tree, haze, { ceiling: PALM_CEILING, floor: PALM_FLOOR });
      return tree;
    });
  }, [scene, haze]);
  // The planted palms share these trees' materials: fading the trees fades them.
  useFadeIn(trees, fadeIn);

  useEffect(() => {
    const holder = group.current;
    if (!beach || !holder || trees.length === 0) return;
    beach.updateWorldMatrix(true, true);
    const center = placementPosition(PLACEMENTS.beach);
    const raycaster = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const random = createSeededRandom(7);
    const spots: THREE.Vector3[] = [];
    for (let attempt = 0; attempt < 500 && spots.length < PALMS; attempt++) {
      const angle = random() * Math.PI * 2;
      const distance = (0.12 + random() * 0.6) * PLACEMENTS.beach.halfExtent * PLACEMENTS.beach.scale;
      raycaster.set(new THREE.Vector3(center.x + Math.cos(angle) * distance, 400, center.z + Math.sin(angle) * distance), down);
      const hit = raycaster.intersectObject(beach, true)[0];
      // On land, above the waterline, and not crowded.
      if (!hit || hit.point.y < 1.2) continue;
      if (spots.some((spot) => spot.distanceTo(hit.point) < 20)) continue;
      spots.push(hit.point.clone());
    }
    const placed = spots.map((spot, i) => {
      // The tree node carries the model's own rotation (its z up); a parent turns it
      // around its trunk and gives it a palm's slight lean.
      const palm = new THREE.Group();
      palm.add(trees[i % trees.length].clone(true));
      palm.position.copy(spot);
      palm.rotation.set((random() - 0.5) * 0.16, random() * Math.PI * 2, (random() - 0.5) * 0.16, "YXZ");
      palm.scale.setScalar(PALM_SCALE * (0.85 + random() * 0.35));
      holder.add(palm);
      return palm;
    });
    return () => {
      placed.forEach((palm) => holder.remove(palm));
    };
  }, [beach, trees]);

  // The palms' own materials go with them.
  useEffect(
    () => () => {
      for (const tree of trees) {
        tree.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.isMesh) (mesh.material as THREE.Material).dispose();
        });
      }
    },
    [trees]
  );

  const beachAt = useMemo(() => placementPosition(PLACEMENTS.beach), []);
  useFrame((state) => {
    wind.uTime.value = state.clock.elapsedTime;
    wind.uStrength.value = reduceMotion ? 0.25 : 1;
    hazeToward(beachAt.x, beachAt.z, haze.value);
  });

  return <group ref={group} />;
}

// The first view's models load with the page; the rest once they're in (loadStage.ts).
preloadModel(PLACEMENTS.promontory.url);
preloadModel(PLACEMENTS.volcano.url);
whenFirstViewReady(() => {
  for (const placement of [PLACEMENTS.beach, PLACEMENTS.cliffRock, PLACEMENTS.seaStacks, PLACEMENTS.seaStacksSmall]) preloadModel(placement.url);
  useGLTF.preload(PALM_URL, false);
});
