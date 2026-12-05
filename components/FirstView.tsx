"use client";

import { useEffect } from "react";

/**
 * The opening view as a picture, while the 3D scene starts: the picture of the
 * closest sky (chosen before the first paint by app/firstView.ts), over the
 * soft gradient of the visitor's hour (app/loaderTone.ts) until it arrives.
 * It sits under the interface, as the scene does, and crossfades into the
 * scene once it has drawn its first frames (`visible` turns false). A thin
 * line at the top fills with the download.
 */
export default function FirstView({ visible, progress }: { visible: boolean; progress: number }) {
  // For the page's own checks (and anyone curious): the scene is live.
  useEffect(() => {
    if (!visible) document.documentElement.dataset.scene = "live";
  }, [visible]);

  return (
    <div
      aria-hidden="true"
      data-first-view-layer=""
      className={`pointer-events-none absolute inset-0 z-[1] transition-opacity duration-[1400ms] ease-(--ease-glass) ${
        visible ? "opacity-100" : "opacity-0"
      }`}
      style={{ background: "linear-gradient(180deg, var(--loader-top, #101a36), var(--loader-bottom, #060b18))" }}
    >
      <div className="first-view-picture absolute inset-0 bg-cover bg-center" />
      <div className="absolute inset-x-0 top-0 h-px overflow-hidden">
        <div
          className="h-full origin-left bg-white/40 transition-transform duration-500 ease-(--ease-glass)"
          style={{ transform: `scaleX(${progress / 100})` }}
        />
      </div>
    </div>
  );
}
