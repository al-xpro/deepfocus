"use client";

import { useEffect, useRef } from "react";
import { createSeededRandom } from "@/components/scene/random";

// At the bottom of the dive, the light life makes: plankton that glows a moment where the
// water is touched, as around the rocks on the ocean's summer nights. Left alone it glints
// now and then. Decoration only.

const random = createSeededRandom(11);
const SPECKS = Array.from({ length: 46 }, () => ({
  x: random() * 100,
  y: 6 + Math.pow(random(), 0.8) * 90,
  size: 2 + random() * 3,
  every: 5 + random() * 8,
  after: -random() * 13,
}));
/** How far a touch stirs the water, CSS pixels. */
const REACH = 130;

export default function Plankton() {
  const water = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = water.current;
    const touched = element?.parentElement;
    if (!element || !touched) return;
    const lit = [...element.children] as HTMLElement[];
    const stir = (event: PointerEvent) => {
      const box = element.getBoundingClientRect();
      lit.forEach((speck, i) => {
        const away = Math.hypot(box.left + (SPECKS[i].x / 100) * box.width - event.clientX, box.top + (SPECKS[i].y / 100) * box.height - event.clientY);
        if (away > REACH) return;
        // At once, then slowly out (the class's transition).
        speck.style.transitionDuration = "80ms";
        speck.style.setProperty("--glow", (1 - away / REACH).toFixed(2));
        setTimeout(() => {
          speck.style.transitionDuration = "";
          speck.style.setProperty("--glow", "0");
        }, 90);
      });
    };
    touched.addEventListener("pointermove", stir);
    touched.addEventListener("pointerdown", stir);
    return () => {
      touched.removeEventListener("pointermove", stir);
      touched.removeEventListener("pointerdown", stir);
    };
  }, []);

  return (
    <div ref={water} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {SPECKS.map(({ x, y, size, every, after }, i) => (
        <span key={i} className="speck" style={{ left: `${x.toFixed(2)}%`, top: `${y.toFixed(2)}%`, width: size.toFixed(1) + "px", height: size.toFixed(1) + "px" }}>
          <span style={{ animationDuration: `${every.toFixed(1)}s`, animationDelay: `${after.toFixed(1)}s` }} />
        </span>
      ))}
    </div>
  );
}
