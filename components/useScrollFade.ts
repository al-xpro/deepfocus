"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";

const FADE = "28px";

/**
 * Fades a scroller's content at whichever edge still has more to reach, and
 * only there: no shadow, the text itself dissolves. `axis` "x" for a row that
 * scrolls sideways (the fades fall at its left and right). Attach `scrollRef`
 * to the scroller and spread `fadeStyle` on it. `scrollRef` is a callback ref, so a
 * scroller that mounts later (inside a popover or a sheet that opens) is
 * watched from the moment it appears.
 */
export function useScrollFade<T extends HTMLElement = HTMLDivElement>(axis: "y" | "x" = "y") {
  const [el, scrollRef] = useState<T | null>(null);
  const [edges, setEdges] = useState({ up: false, down: false });

  const measure = useCallback(() => {
    if (!el) return;
    const [position, size, extent] =
      axis === "y" ? [el.scrollTop, el.clientHeight, el.scrollHeight] : [el.scrollLeft, el.clientWidth, el.scrollWidth];
    const up = position > 1;
    const down = position + size < extent - 1;
    setEdges((prev) => (prev.up === up && prev.down === down ? prev : { up, down }));
  }, [el, axis]);

  useEffect(() => {
    if (!el) return;
    // A ResizeObserver reports once as soon as it observes: the first measure.
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const child of Array.from(el.children)) observer.observe(child);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [el, measure]);

  const mask = `linear-gradient(to ${axis === "y" ? "bottom" : "right"}, ${edges.up ? "transparent" : "#000"} 0, #000 ${FADE}, #000 calc(100% - ${FADE}), ${
    edges.down ? "transparent" : "#000"
  } 100%)`;
  const fadeStyle: CSSProperties = { maskImage: mask, WebkitMaskImage: mask };

  return { scrollRef, fadeStyle };
}
