"use client";

import { useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor, Preload, useProgress } from "@react-three/drei";
import { useReducedMotion } from "framer-motion";
import * as THREE from "three";
import OceanScene from "./scene/OceanScene";
import { setSceneSeason, setSceneTimeOverride } from "./scene/sceneParams";
import { useSeasonPreference } from "./seasonPreference";
import { motionPrefs } from "./scene/motionPrefs";
import { markFirstViewReady } from "./scene/loadStage";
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

  // The resolution: up to 1.5× the CSS pixels, down to 1× only while frames drop
  // (a slow phone, a busy laptop), and back when they recover; after three swings
  // it stays at 1×. On a device that keeps up, nothing changes.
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
      <PerformanceMonitor onDecline={() => setMaxDpr(1)} onIncline={() => setMaxDpr(1.5)} flipflops={3} onFallback={() => setMaxDpr(1)} />
      <Preload all />
      <SceneLoadReporter onProgressChange={onProgressChange} onReadyChange={onReadyChange} />
      <OceanScene showModels={showModels} />
    </Canvas>
  );
}
