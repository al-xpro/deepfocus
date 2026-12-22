"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useProgress } from "@react-three/drei";
import { useReducedMotion } from "framer-motion";
import * as THREE from "three";
import OceanScene from "./scene/OceanScene";
import { setSceneSeason, setSceneTimeOverride } from "./scene/sceneParams";
import { useSeasonPreference } from "./seasonPreference";
import { motionPrefs } from "./scene/motionPrefs";
import { markFirstViewReady, useFirstViewReady } from "./scene/loadStage";
import { precompile } from "./scene/precompile";
import { hazeMeasure } from "./scene/atmosphere";
import { chooseWeather, startSky, useSky } from "./skyStore";
import { conditionAllowed, fallbackCondition, sceneSeasonName } from "./scene/season";
import { CLEAR, conditionOf } from "./scene/weather";
import { FramePacer, isSoftwareRenderer } from "./scene/softwareGpu";

/** If a first-view model never arrives, the scene opens without it after this long. */
const GIVE_UP_AFTER = 20_000;

/**
 * The scene's start. Until the first view's models are in, nothing is drawn
 * (the loading panel covers the canvas). Then every shader the scene may draw
 * is compiled at once, side by side and off the page's thread (precompile.ts):
 * the sky, the sea, the first view's models, and everything that shows later
 * on its own (rain, snow, hail and lightning, each season's drift, the
 * rainbow, the aurora). Only once they're all ready is the first frame drawn;
 * two frames later the scene is ready, and the second loading stage starts
 * (loadStage.ts). Drawing first and compiling each shader on its first use
 * froze the page for seconds on a slow device, and again at the first drag,
 * the first winter and the first rain.
 */
function SceneStart({
  onProgressChange,
  onReadyChange,
  pacerRef,
}: {
  onProgressChange?: (progress: number) => void;
  onReadyChange?: (ready: boolean) => void;
  /** Set on a software renderer: the frame's end is marked for it (SoftwarePacing). */
  pacerRef: RefObject<FramePacer | null>;
}) {
  const { active, progress, loaded, total } = useProgress();
  const [gaveUp, setGaveUp] = useState(false);
  const phase = useRef<"loading" | "compiling" | "drawing">("loading");
  const settled = useRef(0);
  const drawn = useRef(0);
  const assetsIn = gaveUp || (total > 0 && loaded >= total && progress >= 99.9 && !active);
  const assetsInRef = useRef(false);
  useEffect(() => {
    assetsInRef.current = assetsIn;
  }, [assetsIn]);

  useEffect(() => {
    const timer = window.setTimeout(() => setGaveUp(true), GIVE_UP_AFTER);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    onProgressChange?.(progress);
  }, [onProgressChange, progress]);

  const frame = ({ gl, scene, camera }: { gl: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera }) => {
    if (phase.current === "drawing") {
      gl.render(scene, camera);
      if (++drawn.current === 2) {
        onReadyChange?.(true);
        // The first view is in: the rest of the scene may load (loadStage.ts).
        markFirstViewReady();
      }
      return;
    }
    if (phase.current !== "loading") return;
    // The models are in and mounted, with their own changes to their shaders made
    // (a few frames on); the sky has made the environment map the models' shaders
    // are compiled with, and measured the haze.
    settled.current = assetsInRef.current && scene.environment !== null && hazeMeasure.settled ? settled.current + 1 : 0;
    if (settled.current < 3) return;
    phase.current = "compiling";
    void precompile(gl, scene, camera, [scene])
      // Again, for anything that mounted meanwhile (the rest is compiled already).
      .then(() => precompile(gl, scene, camera, [scene]))
      .then(() => {
        phase.current = "drawing";
      });
  };

  // Priority 1: this callback draws the frame (React Three Fiber stops drawing on its own).
  useFrame((state) => {
    frame(state);
    pacerRef.current?.drawn();
  }, 1);

  return null;
}

/**
 * On a software renderer only (softwareGpu.ts): the next frame is asked for
 * once the GPU has finished the last one, instead of at every display refresh.
 */
function SoftwarePacing({ pacerRef }: { pacerRef: RefObject<FramePacer | null> }) {
  const gl = useThree((three) => three.gl);
  const invalidate = useThree((three) => three.invalidate);

  useEffect(() => {
    const context = gl.getContext();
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
  }, [gl, invalidate, pacerRef]);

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
export interface OceanCanvasProps {
  timeOverrideHour?: number | null;
  /** False for a lighter scene: sky, sea and stars, no models (the 404 page). */
  showModels?: boolean;
  onProgressChange?: (progress: number) => void;
  onReadyChange?: (ready: boolean) => void;
}

export default function OceanCanvas({ timeOverrideHour = null, showModels = true, onProgressChange, onReadyChange }: OceanCanvasProps) {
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
  // (ResolutionCheck, decided once), and from the start on a software renderer.
  const [maxDpr, setMaxDpr] = useState(1.5);
  // No GPU (softwareGpu.ts): frames paced to the renderer, 1× from the start.
  const [software, setSoftware] = useState(false);
  const pacer = useRef<FramePacer | null>(null);

  return (
    <Canvas
      // Read in the canvas's place by a screen reader.
      fallback={
        <span>
          A real-time 3D ocean: open water under a sky that follows your clock, place and weather. Drag, or press the arrow keys, to
          look around.
        </span>
      }
      dpr={[1, software ? 1 : maxDpr]}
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
        // Checking each shader for errors makes the page wait for the compiler
        // the first time it's drawn: in development only.
        gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
        if (isSoftwareRenderer(gl.getContext())) setSoftware(true);
      }}
      gl={{
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 0.1,
        outputColorSpace: THREE.SRGBColorSpace,
        powerPreference: "high-performance",
        antialias: true,
      }}
    >
      {software ? <SoftwarePacing pacerRef={pacer} /> : <ResolutionCheck onSlow={() => setMaxDpr(1)} />}
      <SceneStart onProgressChange={onProgressChange} onReadyChange={onReadyChange} pacerRef={pacer} />
      <OceanScene showModels={showModels} />
    </Canvas>
  );
}
