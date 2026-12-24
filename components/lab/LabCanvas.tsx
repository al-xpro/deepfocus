"use client";

import { useEffect, useRef, useState } from "react";
import { Canvas, useFrame, type GLProps } from "@react-three/fiber";
import { useProgress } from "@react-three/drei";
import { useReducedMotion } from "framer-motion";
import * as THREE from "three/webgpu";
import type { OceanCanvasProps } from "../OceanCanvas";
import { useSeasonPreference } from "../seasonPreference";
import { startSky } from "../skyStore";
import { hazeMeasure } from "../scene/atmosphere";
import { markFirstViewReady } from "../scene/loadStage";
import { motionPrefs } from "../scene/motionPrefs";
import { setSceneSeason, setSceneTimeOverride } from "../scene/sceneParams";
import LabWorld from "./LabWorld";

/** `?webgl` in the address: the renderer's fallback, for browsers without WebGPU. */
const forceWebGL = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("webgl");

/** Shows the page once the models are in, the sky is measured and a few frames are drawn. */
function Start({ onProgressChange, onReadyChange }: Pick<OceanCanvasProps, "onProgressChange" | "onReadyChange">) {
  const { active, progress, loaded, total } = useProgress();
  const drawn = useRef(0);
  const done = useRef(false);
  // The second stage loads with the first here.
  useEffect(() => markFirstViewReady(), []);
  useEffect(() => onProgressChange?.(progress), [onProgressChange, progress]);
  useFrame(() => {
    if (done.current || active || total === 0 || loaded < total || !hazeMeasure.settled) return;
    if (++drawn.current < 12) return;
    done.current = true;
    onReadyChange?.(true);
  });
  return null;
}

async function createRenderer(props: { canvas: HTMLCanvasElement | OffscreenCanvas }) {
  const renderer = new THREE.WebGPURenderer({ canvas: props.canvas as HTMLCanvasElement, antialias: true, powerPreference: "high-performance", forceWebGL });
  await renderer.init();
  const { isWebGPUBackend } = renderer.backend as unknown as { isWebGPUBackend?: boolean };
  document.documentElement.dataset.renderer = isWebGPUBackend ? "webgpu" : "webgl2";
  return renderer;
}

export default function LabCanvas({ timeOverrideHour = null, onProgressChange, onReadyChange }: OceanCanvasProps) {
  const reduceMotion = useReducedMotion();
  const season = useSeasonPreference();
  const [maxDpr] = useState(1.5);
  useEffect(() => setSceneTimeOverride(timeOverrideHour), [timeOverrideHour]);
  useEffect(() => setSceneSeason(season), [season]);
  useEffect(() => {
    motionPrefs.reduced = Boolean(reduceMotion);
  }, [reduceMotion]);
  useEffect(() => startSky(), []);

  return (
    <Canvas
      dpr={[1, maxDpr]}
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "auto", zIndex: 0 }}
      camera={{ fov: 55, near: 1, far: 20_000, position: [0, 22, 90] }}
      onCreated={({ camera }) => camera.lookAt(0, 8, 0)}
      gl={createRenderer as unknown as GLProps}
    >
      <Start onProgressChange={onProgressChange} onReadyChange={onReadyChange} />
      <LabWorld />
    </Canvas>
  );
}
