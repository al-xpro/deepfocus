"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three/webgpu";
import { vecFromSpherical } from "./timeUtils";
import { frozen, getFrameSnapshot, getWeather, lightning, view } from "./sceneFrame";
import { shapeBeach } from "./beachShape";
import { addPromontoryCore, BeachPalms, Landmark, PLACEMENTS, Volcano } from "./landscape";
import { landNight } from "./landMaterial";
import { landShade } from "./landShadows";
import { useFirstViewReady } from "./loadStage";
import { landSnow, landWet } from "./models";
import Dolphins from "./dolphins/Dolphins";
import WaterFx from "./fx/WaterFx";
import Precipitation from "./fx/Precipitation";
import SeasonDrift from "./fx/SeasonDrift";
import Gulls from "./life/Gulls";
import type { RockName } from "./life/rockMap";

// Everything that lives in the scene besides the sky and the sea: the light,
// the landscape, and the life. Each model loads on its own boundary; the
// loading panel covers the wait.

/** The viewer-side light's color in twilight, mixed into the sunset's (allocated once). */
const FILL_NEUTRAL = new THREE.Color(0xdde4f0);

/** How much the land's own lit color is raised at night, as the eye adapts. */
const NIGHT_GAIN = 7;

function EncounterLightRig() {
  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const glareLightRef = useRef<THREE.DirectionalLight>(null);
  const fillLightRef = useRef<THREE.PointLight>(null);
  const moonLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const _ambient = useRef(new THREE.Color());
  const targetRef = useRef<THREE.Object3D>(null);
  const _sunVector = useRef(new THREE.Vector3());
  const _moonVector = useRef(new THREE.Vector3());
  const _glareOffset = useRef(new THREE.Vector3());
  const _sunFlat = useRef(new THREE.Vector3());

  useFrame(() => {
    if (
      !sunLightRef.current ||
      !glareLightRef.current ||
      !fillLightRef.current ||
      !moonLightRef.current ||
      !hemiLightRef.current ||
      !targetRef.current
    )
      return;

    const scene = getFrameSnapshot();
    landSnow.value = frozen.snowCover;
    const weather = getWeather();
    // The land at night: its own color, dark (landscape.tsx), from the end of civil
    // twilight. Under a dark sky (a deck, rain, storms, hail, fog, snow) the light
    // fails sooner: the night look starts while the sun is still up, by 8° (the wet
    // stacks went black for the hour around sunset).
    const gloom = Math.min(
      1,
      Math.max(
        THREE.MathUtils.smoothstep(weather.cloud, 0.5, 1),
        2 * weather.rain,
        weather.storm,
        1.5 * weather.fog,
        2 * weather.hail,
        1.5 * weather.snow
      )
    );
    const night = Math.max(
      THREE.MathUtils.smoothstep(-scene.sunElev, 1, 9),
      gloom * THREE.MathUtils.smoothstep(-scene.sunElev, -8, 1)
    );
    landNight.gain.value = 1 + (NIGHT_GAIN - 1) * night;
    // Direct sunlight fades as the sun reaches the horizon: in twilight the
    // models are lit by the sky, not by a sun that has already set.
    // Clouds take the sun's direct light and spread it into the sky's.
    // Bad weather: wet rock, and a darker sky behind the viewer.
    const wet = Math.min(1, Math.max(THREE.MathUtils.smoothstep(weather.rain + weather.hail, 0, 0.45), 0.6 * weather.fog, 0.6 * weather.snow));
    landWet.value = wet;
    const sunUp = THREE.MathUtils.smoothstep(scene.sunElev, -3, 6) * (1 - 0.82 * weather.cloud);

    vecFromSpherical(Math.max(scene.sunElev, 4), scene.sunAz, _sunVector.current);
    sunLightRef.current.position.copy(_sunVector.current).multiplyScalar(360);
    sunLightRef.current.target = targetRef.current;
    sunLightRef.current.color.setHex(scene.lightColorHex);
    sunLightRef.current.intensity = THREE.MathUtils.lerp(0.26, 1.95 * (0.2 + 0.8 * sunUp), 1 - scene.nightFactor);

    _glareOffset.current.set(120, 58, 190);
    glareLightRef.current.position
      .copy(_sunVector.current)
      .multiplyScalar(280)
      .add(_glareOffset.current);
    glareLightRef.current.target = targetRef.current;
    glareLightRef.current.color.setHex(scene.sunColorHex);
    glareLightRef.current.intensity = THREE.MathUtils.lerp(0.05, 0.94 * sunUp, 1 - scene.nightFactor);

    // The sky behind the viewer: a soft light from where the viewer stands, so
    // whatever the view turns to (the stacks and the beach behind the starting
    // view too) has its visible side lit by the open sky, not only its far side.
    // Stronger when the view faces the sun and everything ahead is backlit, as
    // the eye (or a camera) opens up for a scene against the light.
    vecFromSpherical(0, scene.sunAz, _sunFlat.current);
    const towardSun = Math.sin(view.bearing) * _sunFlat.current.x - Math.cos(view.bearing) * _sunFlat.current.z;
    const backlit = THREE.MathUtils.smoothstep(towardSun, -0.3, 0.9) * sunUp;
    // In twilight it's weaker and closer to white: lit head-on in the sunset's orange,
    // the stacks glowed a flat orange with no relief; the low sun's grazing light,
    // not this one, gives them their shape then.
    fillLightRef.current.color.setHex(scene.lightColorHex).lerp(FILL_NEUTRAL, 0.6 * scene.twilightFactor);
    fillLightRef.current.intensity =
      THREE.MathUtils.lerp(0.16, 1.05 * (0.4 + 0.6 * sunUp) * (0.85 + 0.85 * backlit), 1 - scene.nightFactor) *
      (1 + 0.15 * weather.cloud) *
      (1 - 0.45 * wet) *
      (1 - 0.4 * scene.twilightFactor);

    // Moonlight, while the moon is up: brighter near full, hidden by clouds.
    const moonUp = THREE.MathUtils.smoothstep(scene.moonElev, -1, 5) * (0.35 + 0.65 * scene.moonFraction) * (1 - 0.8 * weather.cloud);
    vecFromSpherical(Math.max(scene.moonElev, 6), scene.moonAz, _moonVector.current);
    moonLightRef.current.position.copy(_moonVector.current).multiplyScalar(340);
    moonLightRef.current.target = targetRef.current;
    moonLightRef.current.color.setHex(0xbfd6ff);
    moonLightRef.current.intensity = THREE.MathUtils.lerp(0.06, 0.08 + 0.4 * moonUp, scene.nightFactor);

    // The sky's light from above and the sea's from below, with an even light in the
    // scene's color added to both: the ambient light and the hemisphere light add up
    // the same way in three, so they're one light here (one fewer for every pixel).
    const hemi = THREE.MathUtils.lerp(0.24, 0.54, 1 - scene.nightFactor * 0.5) * (1 + 0.35 * weather.cloud * (1 - wet)) + lightning.flash * 2.5;
    const ambient = THREE.MathUtils.lerp(0.12, 0.34, 1 - scene.nightFactor * 0.4) + lightning.flash * 1.2;
    _ambient.current.setHex(scene.lightColorHex).multiplyScalar(ambient);
    hemiLightRef.current.intensity = 1;
    hemiLightRef.current.color.setHex(0xe1ecff).multiplyScalar(hemi).add(_ambient.current);
    hemiLightRef.current.groundColor.setHex(0x092236).multiplyScalar(hemi).add(_ambient.current);
  });

  return (
    <>
      <object3D ref={targetRef} position={[0, 8, -110]} />
      <directionalLight ref={sunLightRef} intensity={1} color="#f7fbff" castShadow shadow-shadowNode={landShade} />
      <directionalLight ref={glareLightRef} intensity={0.7} color="#ffd0a4" castShadow shadow-shadowNode={landShade} />
      <pointLight ref={fillLightRef} position={[0, 70, 0]} decay={0} intensity={0.4} color="#e6efff" />
      <directionalLight ref={moonLightRef} intensity={0.4} color="#bfd6ff" />
      <hemisphereLight ref={hemiLightRef} intensity={0.45} color="#e1ecff" groundColor="#092236" />
    </>
  );
}

function Arrival({ children }: { children: ReactNode }) {
  return <Suspense fallback={null}>{children}</Suspense>;
}

/** After the loading panel has faded, and then between one later model and the next, milliseconds. */
const PANEL_FADES = 750;
const NEXT_JOINS = 150;

/**
 * How many of the later models may be set up. One at a time: their downloads start together,
 * but all of them set up in one frame froze the scene just as it appeared.
 */
function useInTurn(count: number) {
  const ready = useFirstViewReady();
  const [joined, setJoined] = useState(0);
  useEffect(() => {
    if (!ready || joined >= count) return;
    const timer = window.setTimeout(() => setJoined(joined + 1), joined === 0 ? PANEL_FADES : NEXT_JOINS);
    return () => window.clearTimeout(timer);
  }, [ready, joined, count]);
  return joined;
}

export default function SceneEncounters() {
  const [beach, setBeach] = useState<THREE.Object3D | null>(null);
  // Its sand shaped into a shore first: the palms stand on the shaped sand.
  const onBeach = useCallback((model: THREE.Object3D) => {
    shapeBeach(model);
    setBeach(model);
  }, []);
  // The rocks gulls fly around and perch on, as they arrive (their map: life/rockMap.ts).
  const [rocks, setRocks] = useState<RockName[]>([]);
  const rockArrived = useMemo(() => {
    const arrived = (name: RockName) => () => setRocks((current) => (current.includes(name) ? current : [...current, name]));
    return { cliffRock: arrived("cliffRock"), seaStacks: arrived("seaStacks"), seaStacksSmall: arrived("seaStacksSmall") };
  }, []);

  // The first view's models load with the page; the rest only once they're in (loadStage.ts).
  const joined = useInTurn(6);

  return (
    <>
      <EncounterLightRig />

      <Arrival>
        <Landmark placement={PLACEMENTS.promontory} region="promontory" onModel={addPromontoryCore} />
      </Arrival>
      <Arrival>
        <Volcano />
      </Arrival>

      {joined > 0 ? (
        <Arrival>
          <Landmark placement={PLACEMENTS.beach} region="beach" onModel={onBeach} fadeIn>
            <BeachPalms beach={beach} fadeIn />
          </Landmark>
        </Arrival>
      ) : null}
      {joined > 1 ? (
        <Arrival>
          <Landmark placement={PLACEMENTS.cliffRock} region="stacks" onModel={rockArrived.cliffRock} fadeIn />
        </Arrival>
      ) : null}
      {joined > 2 ? (
        <Arrival>
          <Landmark placement={PLACEMENTS.seaStacks} region="stacks" onModel={rockArrived.seaStacks} fadeIn />
        </Arrival>
      ) : null}
      {joined > 3 ? (
        <Arrival>
          <Landmark placement={PLACEMENTS.seaStacksSmall} region="stacks" onModel={rockArrived.seaStacksSmall} fadeIn />
        </Arrival>
      ) : null}
      {joined > 4 ? (
        <Arrival>
          <Dolphins />
        </Arrival>
      ) : null}
      {joined > 5 ? (
        <Arrival>
          <Gulls rocks={rocks} />
        </Arrival>
      ) : null}
      <WaterFx />
      <SeasonDrift />
      <Precipitation />
    </>
  );
}
