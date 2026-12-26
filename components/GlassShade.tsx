"use client";

import { useCallback } from "react";

/** Where an element stands once its panel is at rest: a sheet still sliding up counts as arrived. */
function restingPlace(element: HTMLElement) {
  let [x, y] = [0, 0];
  let node = element;
  while (node.offsetParent instanceof HTMLElement) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent;
  }
  const home = node.getBoundingClientRect();
  return { x: x + home.left, y: y + home.top };
}

/**
 * Dark glass over the white Join button (`data-bright`): the button keeps its color, and
 * the glass is a little darker just there, or white words over it fall to 3.4:1. Light
 * glass, with its ink text, needs none (`--glass-shade`). Drawn inside the glass, cut to it.
 */
export default function GlassShade() {
  const shadeRef = useCallback((shade: HTMLSpanElement | null) => {
    const frame = shade?.parentElement;
    const bright = document.querySelector("[data-bright]");
    if (!shade || !frame || !bright) return;

    const place = () => {
      const { x, y } = restingPlace(frame);
      const box = bright.getBoundingClientRect();
      Object.assign(shade.style, {
        left: `${box.left - x}px`,
        top: `${box.top - y}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      });
    };
    place();
    // Radix places a popover through its wrapper's style; the page moves with the window.
    const moved = new MutationObserver(place);
    const wrapper = frame.closest("[data-radix-popper-content-wrapper]");
    if (wrapper) moved.observe(wrapper, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", place);
    return () => {
      moved.disconnect();
      window.removeEventListener("resize", place);
    };
  }, []);

  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]">
      <span ref={shadeRef} className="glass-shade" />
    </span>
  );
}
