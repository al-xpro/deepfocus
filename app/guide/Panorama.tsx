"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useScrollFade } from "@/components/useScrollFade";

/**
 * A wide drawing. Below medium screens, narrower than it reads, it keeps its
 * size and pans sideways instead (no scrollbar, fading at the side that has
 * more), opening on its middle.
 */
export default function Panorama({ label, minWidth = "min-w-[42rem]", children }: { label: string; minWidth?: string; children: ReactNode }) {
  const { scrollRef, fadeStyle } = useScrollFade<HTMLDivElement>("x");
  const [element, setElement] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!element) return;
    element.scrollTo({ left: (element.scrollWidth - element.clientWidth) / 2 });
  }, [element]);

  return (
    <div
      ref={(node) => {
        scrollRef(node);
        setElement(node);
      }}
      style={fadeStyle}
      tabIndex={0}
      role="group"
      aria-label={label}
      className="no-scrollbar overflow-x-auto overscroll-x-contain"
    >
      <div className={`${minWidth} md:min-w-0`}>{children}</div>
    </div>
  );
}
