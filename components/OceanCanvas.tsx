"use client";

import { useEffect, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Preload, useProgress } from "@react-three/drei";
import { useReducedMotion } from "framer-motion";
import * as THREE from "three";
import OceanScene from "./scene/OceanScene";
import { setSceneSeason, setSceneTimeOverride } from "./scene/sceneParams";
import { useSeasonPreference } from "./seasonPreference";
import { motionPrefs } from "./scene/motionPrefs";
import { markFirstViewReady, useFirstViewReady } from "./scene/loadStage";
import { chooseWeather, startSky, useSky } from "./skyStore";
import { conditionAllowed, fallbackCondition, sceneSeasonName } from "./scene/season";
import { CLEAR, conditionOf } from "./scene/weather";

function SceneLoadReporter({
  onProgressChange,
  onReadyChange,
}: {
  onProgressChange?: (progress: number) => void;
  onReadyChange?: (ready: boolean) => void;
}) {
  const { active, progress, loaded, total } = useProgress();
  const [readyLatched, setReadyLatched] = useState(false);

  // If a first-view model never arrives, the rest still loads (the page gives up waiting at 20 s too).
  useEffect(() => {
    const timer = window.setTimeout(markFirstViewReady, 20_000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    onProgressChange?.(progress);
  }, [onProgressChange, progress]);

  useEffect(() => {
    if (readyLatched) return;
    const isReady = total > 0 && loaded >= total && progress >= 99.9 && !active;
    if (!isReady) return;

    const timeout = window.setTimeout(() => {
      setReadyLatched(true);
      onReadyChange?.(true);
      // The first view is in: the rest of the scene may load (loadStage.ts).
      markFirstViewReady();
    }, 650);
    return () => clearTimeout(timeout);
  }, [active, loaded, onReadyChange, progress, readyLatched, total]);

  return null;
}

/** Frame times kept for the resolution check (more than three seconds at 120 fps). */
const FRAME_SAMPLES = new Float32Array(512);

/**
 * The resolution, decided once: a few seconds after the scene appears (once the
 * second loading stage has settled), the median frame time over three seconds;
 * a device that can't hold about 45 frames a second gets 1× the CSS pixels
 * instead of 1.5×, and keeps it. It never changes while the visitor looks
 * around: following the frame rate (drei's PerformanceMonitor) switched the
 * resolution down and up again as frames dipped during a drag, and the whole
 * view changed sharpness as it turned.
 */
function ResolutionCheck({ onSlow }: { onSlow: () => void }) {
  const ready = useFirstViewReady();
  const from = useRef(-1);
  const count = useRef(0);
  const done = useRef(false);

  useFrame((state, delta) => {
    if (done.current || !ready) return;
    const now = state.clock.elapsedTime;
    if (from.current < 0) from.current = now + 4;
    if (now < from.current) return;
    if (count.current < FRAME_SAMPLES.length) FRAME_SAMPLES[count.current++] = delta;
    if (now < from.current + 3) return;
    // Too few frames (the tab was hidden): measure again.
    if (count.current < 60) {
      from.current = now;
      count.current = 0;
      return;
    }
    done.current = true;
    const median = FRAME_SAMPLES.subarray(0, count.current).sort()[Math.floor(count.current / 2)];
    if (median > 1 / 45) onSlow();
  });

  return null;
}

/**
 * The 3D scene, filling the page behind it: at least the viewport, and taller
 * when the page is (a phone held sideways), so the landscape never squashes.
 * `onProgressChange` and `onReadyChange` drive the loading panel.
 */
export default function OceanCanvas({
  timeOverrideHour = null,
  showModels = true,
  onProgressChange,
  onReadyChange,
}: {
  timeOverrideHour?: number | null;
  /** False for a lighter scene: sky, sea and stars, no models (the 404 page). */
  showModels?: boolean;
  onProgressChange?: (progress: number) => void;
  onReadyChange?: (ready: boolean) => void;
}) {
  const reduceMotion = useReducedMotion();
  const season = useSeasonPreference();

  useEffect(() => {
    setSceneTimeOverride(timeOverrideHour);
  }, [timeOverrideHour]);

  useEffect(() => {
    setSceneSeason(season);
  }, [season]);

  // Some previews belong to a season (snow to winter, hail to summer, fog to
  // any but summer): a remembered one out of its season becomes the weather
  // outside (or clear).
  const sky = useSky();
  const latitude = sky.place?.latitude ?? 40;
  const placeSettled = season !== null || sky.status === "ready" || sky.status === "unavailable";
  useEffect(() => {
    // Today's season depends on the hemisphere: wait for the place.
    if (!placeSettled || sky.choice === "live") return;
    const shown = sceneSeasonName(season, latitude, new Date());
    if (!conditionAllowed(sky.choice, shown)) chooseWeather(fallbackCondition(conditionOf(sky.live ?? CLEAR), shown));
  }, [placeSettled, sky.choice, sky.live, season, latitude]);

  useEffect(() => {
    motionPrefs.reduced = Boolean(reduceMotion);
  }, [reduceMotion]);

  // The visitor's real sun, moon and weather (from our own route; no prompt).
  useEffect(() => {
    startSky();
  }, []);

  // The resolution: up to 1.5× the CSS pixels, or 1× on a device that can't keep up
  // (ResolutionCheck, decided once).
  const [maxDpr, setMaxDpr] = useState(1.5);

  return (
    <Canvas
      dpr={[1, maxDpr]}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "auto",
        zIndex: 0,
      }}
      camera={{
        fov: 55,
        near: 1,
        far: 20_000,
        position: [0, 22, 90],
      }}
      onCreated={({ camera }) => camera.lookAt(0, 8, 0)}
      gl={{
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 0.1,
        outputColorSpace: THREE.SRGBColorSpace,
        powerPreference: "high-performance",
        antialias: true,
      }}
    >
      <ResolutionCheck onSlow={() => setMaxDpr(1)} />
      <Preload all />
      <SceneLoadReporter onProgressChange={onProgressChange} onReadyChange={onReadyChange} />
      <OceanScene showModels={showModels} />
    </Canvas>
  );
}
