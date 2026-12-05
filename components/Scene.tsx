"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useSyncExternalStore, type ReactNode } from "react";
import type { OceanCanvasProps } from "./OceanCanvas";

const OceanCanvas = dynamic(() => import("./OceanCanvas"), {
  ssr: false,
  loading: () => null,
});

// The 3D scene needs WebGL 2. Without it (WebGL turned off, a privacy mode, a
// GPU the browser won't use and no software fallback), creating the renderer
// threw, and the whole page gave way to the browser's "This page couldn't
// load". The page now opens over a still night-blue backdrop instead.

let webgl: boolean | null = null;

function hasWebGL2() {
  if (webgl === null) {
    try {
      const context = document.createElement("canvas").getContext("webgl2");
      webgl = context !== null;
      context?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webgl = false;
    }
  }
  return webgl;
}

const subscribe = () => () => {};

/** Whether the browser can draw the scene: null while rendering on the server and hydrating. */
function useWebGL2() {
  return useSyncExternalStore(subscribe, hasWebGL2, () => null);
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
  const available = useWebGL2();
  if (available === null) return null;
  const backdrop = <Backdrop onShow={onUnavailable} />;
  if (!available) return backdrop;
  return (
    <SceneBoundary fallback={backdrop}>
      <OceanCanvas {...props} />
    </SceneBoundary>
  );
}
