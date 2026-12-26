"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { markLoad } from "./loadMarks";
import type { OceanCanvasProps } from "./OceanCanvas";
import { isSoftwareRenderer } from "./scene/softwareGpu";

const OceanCanvas = dynamic(() => import("./OceanCanvas"), {
  ssr: false,
  loading: () => null,
});

// The 3D scene draws with WebGPU, or with WebGL 2 where there's none. Without
// either (both turned off, a privacy mode, a GPU the browser won't use and no
// software fallback), creating the renderer failed, and the whole page gave way
// to the browser's "This page couldn't load". The page opens over a still
// night-blue backdrop instead.

let drawable: boolean | null = null;
const listeners = new Set<() => void>();

function settle(value: boolean) {
  drawable = value;
  for (const listener of listeners) listener();
}

function hasWebGL2() {
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    // Told to the loading panel now: the scene itself finds out much later.
    if (context && isSoftwareRenderer(context)) markLoad("noGpu");
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

let asked = false;
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!asked) {
    asked = true;
    const gpu = (navigator as { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    if (hasWebGL2()) settle(true);
    else if (gpu) gpu.requestAdapter().then((adapter) => settle(Boolean(adapter)), () => settle(false));
    else settle(false);
  }
  return () => listeners.delete(listener);
}

/** Whether the browser can draw the scene: null until it's known. */
function useDrawable() {
  return useSyncExternalStore(subscribe, () => drawable, () => null);
}

/** Where the scene would be, without it. */
function Backdrop({ onShow }: { onShow?: () => void }) {
  useEffect(() => {
    document.documentElement.dataset.scene = "none";
    onShow?.();
  }, [onShow]);
  return <div aria-hidden="true" className="absolute inset-0 z-0" style={{ background: "linear-gradient(180deg, #101a36, #060b18)" }} />;
}

/** A scene that fails as it starts (its renderer can't be created) gives way to the backdrop. */
class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** The 3D scene behind the page, or a still backdrop where the browser can't draw it (`onUnavailable`). */
export default function Scene({ onUnavailable, ...props }: OceanCanvasProps & { onUnavailable?: () => void }) {
  const available = useDrawable();
  if (available === null) return null;
  const backdrop = <Backdrop onShow={onUnavailable} />;
  if (!available) return backdrop;
  return (
    <SceneBoundary fallback={backdrop}>
      <OceanCanvas {...props} />
    </SceneBoundary>
  );
}
