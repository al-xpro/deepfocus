"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useScrollFade } from "@/components/useScrollFade";

/**
 * A wide drawing. Below medium screens, narrower than it reads, it keeps its
 * size and pans sideways instead (no scrollbar, fading at the side that has
 * more), opening on its middle.
 *
 * Only while it pans is it a stop for the keyboard (the arrow keys scroll it);
 * at full width it's a picture, and Tab passes it by. The fade's mask clips
 * anything drawn outside the scroller, the focus outline included, so the
 * outline is drawn by the wrapper around it.
 */
export default function Panorama({ label, minWidth = "min-w-[42rem]", children }: { label: string; minWidth?: string; children: ReactNode }) {
  const { scrollRef, fadeStyle } = useScrollFade<HTMLDivElement>("x");
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [pans, setPans] = useState(false);

  useEffect(() => {
    if (!element) return;
    element.scrollTo({ left: (element.scrollWidth - element.clientWidth) / 2 });
    const observer = new ResizeObserver(() => setPans(element.scrollWidth > element.clientWidth + 1));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  return (
    <div className="has-[:focus-visible]:outline-solid">
      <div
        ref={(node) => {
          scrollRef(node);
          setElement(node);
        }}
        style={fadeStyle}
        tabIndex={pans ? 0 : undefined}
        role={pans ? "group" : undefined}
        aria-label={pans ? label : undefined}
        className="no-scrollbar overflow-x-auto overscroll-x-contain focus-visible:outline-none"
      >
        <div className={`${minWidth} md:min-w-0`}>{children}</div>
      </div>
    </div>
  );
}
