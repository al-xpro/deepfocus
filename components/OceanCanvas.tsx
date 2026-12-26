"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Canvas, useFrame, useThree, type GLProps } from "@react-three/fiber";
import { useProgress } from "@react-three/drei";
import { useReducedMotion } from "framer-motion";
import * as THREE from "three/webgpu";
import OceanScene from "./scene/OceanScene";
import { setSceneSeason, setSceneTimeOverride } from "./scene/sceneParams";
import { markCode, markLoad } from "./loadMarks";
import { useSeasonPreference } from "./seasonPreference";
import { motionPrefs } from "./scene/motionPrefs";
import { markFirstViewReady, useFirstViewReady } from "./scene/loadStage";
import { useRenderer } from "./scene/precompile";
import { hazeMeasure } from "./scene/atmosphere";
import { chooseWeather, startSky, useSky } from "./skyStore";
import { conditionAllowed, fallbackCondition, sceneSeasonName } from "./scene/season";
import { CLEAR, conditionOf } from "./scene/weather";
import { CANVAS_SETTLES, FramePacer, isSoftwareRenderer, SOFTWARE_DPR } from "./scene/softwareGpu";
import { useWorld, World, WorldContext } from "./scene/world";
import { LONGEST_TRIAL, Pace, STEPS } from "./scene/quality";

/** Seconds the rest of the scene takes to join, more or less: not the frame rate it will have. */
const REST_JOINS = 2.5;
/** If a first-view model never arrives, the scene opens without it after this long. */
const GIVE_UP_AFTER = 20_000;

/**
 * The scene's start. Until the first view's models are in, nothing is drawn
 * (the loading panel covers the canvas). Then every shader the scene may draw
 * is compiled at once, side by side and off the page's thread (precompile.ts):
 * the sky, the sea, the first view's models, and everything that shows later
 * on its own (rain, snow, hail and lightning, each season's drift, the
 * rainbow, the aurora). Only once they're all ready is the first frame drawn.
 * Still behind the panel, a short trial finds the picture this device keeps up
 * with (quality.ts, Pace); then the scene is ready, and the second loading stage
 * starts (loadStage.ts). Drawing first and compiling each shader on its first use
 * froze the page for seconds on a slow device, and again at the first drag,
 * the first winter and the first rain.
 */
function SceneStart({
  onReadyChange,
  pacerRef,
  pace,
  onStep,
}: {
  onReadyChange?: (ready: boolean) => void;
  /** Set on a software renderer: the frame's end is marked for it (SoftwarePacing). */
  pacerRef: RefObject<FramePacer | null>;
  /** The trial (none on a software renderer), and what to do with its steps. */
  pace: Pace | null;
  onStep: (step: number) => void;
}) {
  const { active, progress, loaded, total } = useProgress();
  const world = useWorld();
  const renderer = useRenderer();
  const [gaveUp, setGaveUp] = useState(false);
  const phase = useRef<"loading" | "compiling" | "drawing">("loading");
  const settled = useRef(0);
  const drawn = useRef(0);
  const triedFrom = useRef(0);
  const shown = useRef(false);
  const assetsIn = gaveUp || (total > 0 && loaded >= total && progress >= 99.9 && !active);
  const assetsInRef = useRef(false);
  useEffect(() => {
    assetsInRef.current = assetsIn;
    if (assetsIn && !shown.current) markLoad("models");
  }, [assetsIn]);

  useEffect(() => {
    const timer = window.setTimeout(() => setGaveUp(true), GIVE_UP_AFTER);
    return () => window.clearTimeout(timer);
  }, []);

  /** True while the trial goes on. */
  const trying = (delta: number) => {
    const now = performance.now();
    triedFrom.current ||= now;
    if (!pace || pace.done || now - triedFrom.current > LONGEST_TRIAL) return false;
    const step = pace.frame(delta * 1000, true);
    if (step !== null) onStep(step);
    return !pace.done;
  };

  const frame = (scene: THREE.Scene, camera: THREE.PerspectiveCamera, { width, height }: HTMLCanvasElement, delta: number) => {
    if (phase.current === "drawing") {
      world.render(renderer, scene, camera, width, height, !pacerRef.current);
      if (shown.current || ++drawn.current <= 2 || trying(delta)) return;
      shown.current = true;
      pace?.shown();
      onReadyChange?.(true);
      // The first view is in: the rest of the scene may load (loadStage.ts).
      markFirstViewReady();
      return;
    }
    if (phase.current !== "loading") return;
    // The models are in and mounted, and the sky has been measured, for the haze.
    settled.current = assetsInRef.current && hazeMeasure.settled ? settled.current + 1 : 0;
    if (settled.current < 3) return;
    phase.current = "compiling";
    markLoad("shaders");
    void world
      .compile(renderer, scene, camera, [scene], (share) => markLoad("shadersDone", share))
      .catch((error) => console.warn("The scene's shaders couldn't be compiled ahead", error))
      .then(() => {
        phase.current = "drawing";
        markLoad("compiled");
      });
  };

  // Priority 1: this callback draws the frame (React Three Fiber stops drawing on its own).
  useFrame((state, delta) => {
    frame(state.scene as unknown as THREE.Scene, state.camera as THREE.PerspectiveCamera, renderer.domElement, delta);
    pacerRef.current?.drawn(phase.current === "drawing" ? () => world.present(renderer) : null);
  }, 1);

  return null;
}

/**
 * On a software renderer only (softwareGpu.ts): the next frame is asked for
 * once the GPU has finished the last one and the page has had a rest, instead of
 * at every display refresh.
 */
function SoftwarePacing({ pacerRef }: { pacerRef: RefObject<FramePacer | null> }) {
  const renderer = useRenderer();
  const invalidate = useThree((three) => three.invalidate);

  useEffect(() => {
    const context = contextOf(renderer);
    if (!(typeof WebGL2RenderingContext !== "undefined" && context instanceof WebGL2RenderingContext)) return;
    const paced = new FramePacer(context);
    pacerRef.current = paced;
    let request = 0;
    const tick = () => {
      if (paced.next()) invalidate();
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(request);
      pacerRef.current = null;
      paced.dispose();
    };
  }, [renderer, invalidate, pacerRef]);

  return null;
}

/**
 * Holds the frame rate: once the rest of the scene has joined, and from then on, a device that
 * can't show about 60 frames a second gets a softer picture, then calmer work (quality.ts,
 * Pace). One way, and never while the visitor turns the view.
 */
function KeepPace({ pace, onStep }: { pace: Pace; onStep: (step: number) => void }) {
  const ready = useFirstViewReady();
  const from = useRef(-1);
  const turning = useRef(false);

  useEffect(() => {
    const down = () => (turning.current = true);
    const up = () => (turning.current = false);
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, []);

  useFrame((state, delta) => {
    if (!ready) return;
    if (from.current < 0) from.current = state.clock.elapsedTime + REST_JOINS;
    if (state.clock.elapsedTime < from.current) return;
    const step = pace.frame(delta * 1000, !turning.current);
    if (step !== null) onStep(step);
  });

  return null;
}

/** The WebGL 2 context the renderer fell back to, if it did. */
function contextOf(renderer: THREE.WebGPURenderer) {
  return (renderer.backend as unknown as { gl?: WebGL2RenderingContext }).gl ?? null;
}

/** `?webgl` in the address: the renderer's fallback, for browsers without WebGPU, to check it. */
const forceWebGL = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("webgl");
/** `?gpu` in development: the renderer times its passes on the GPU (renderer.info.render.timestamp), to see what costs. */
const timed = process.env.NODE_ENV !== "production" && typeof window !== "undefined" && new URLSearchParams(window.location.search).has("gpu");

/** WebGPU, or by itself WebGL 2 where the browser has none. */
async function createRenderer({ canvas }: { canvas: HTMLCanvasElement }) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: "high-performance", forceWebGL, trackTimestamp: timed });
  await renderer.init();
  document.documentElement.dataset.renderer = contextOf(renderer) ? "webgl2" : "webgpu";
  return renderer;
}

/**
 * The 3D scene, filling the page behind it: at least the viewport, and taller
 * when the page is (a phone held sideways), so the landscape never squashes.
 * `onReadyChange` lifts the loading panel; loadMarks.ts tells it how far the start is.
 */
export interface OceanCanvasProps {
  timeOverrideHour?: number | null;
  /** False for the open sea: the sky, the water and the weather, with no land and no life (the 404 page). */
  showModels?: boolean;
  onReadyChange?: (ready: boolean) => void;
}

export default function OceanCanvas({ timeOverrideHour = null, showModels = true, onReadyChange }: OceanCanvasProps) {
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
    markCode();
  }, []);

  // The resolution: up to 1.5× the CSS pixels, less on a device that can't keep up
  // (KeepPace), and half from the start on a software renderer.
  const [maxDpr, setMaxDpr] = useState(STEPS[0].dpr);
  // No GPU (softwareGpu.ts): frames paced to the renderer, and less in each.
  const [software, setSoftware] = useState(false);
  const pacer = useRef<FramePacer | null>(null);
  const world = useMemo(() => new World(showModels), [showModels]);
  const pace = useMemo(() => new Pace(), []);
  const onStep = (step: number) => {
    world.moveWaves(STEPS[step].halfWaves);
    setMaxDpr(STEPS[step].dpr);
  };

  return (
    <Canvas
      // Read in the canvas's place by a screen reader.
      fallback={
        <span>
          A real-time 3D ocean: open water under a sky that follows your clock, place and weather. Drag, or press the arrow keys, to
          look around.
        </span>
      }
      dpr={software ? SOFTWARE_DPR : [Math.min(1, maxDpr), maxDpr]}
      // The land's shadows are its own (scene/landShadows.ts); the renderer only has to allow them.
      shadows="percentage"
      frameloop={software ? "demand" : "always"}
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
      onCreated={({ gl, camera }) => {
        camera.lookAt(0, 8, 0);
        const context = contextOf(gl as unknown as THREE.WebGPURenderer);
        if (context && isSoftwareRenderer(context)) {
          world.sea.coarser();
          world.wait(CANVAS_SETTLES);
          markLoad("noGpu");
          setSoftware(true);
        }
      }}
      gl={createRenderer as unknown as GLProps}
    >
      <WorldContext value={world}>
        {software ? <SoftwarePacing pacerRef={pacer} /> : <KeepPace pace={pace} onStep={onStep} />}
        <SceneStart onReadyChange={onReadyChange} pacerRef={pacer} pace={software ? null : pace} onStep={onStep} />
        <OceanScene showModels={showModels} />
      </WorldContext>
    </Canvas>
  );
}
