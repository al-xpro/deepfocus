"use client";

import { useEffect, useRef, type ReactNode } from "react";

// The way down: a small gauge that says how deep the page has got, and which colors of
// daylight still reach there. The sea takes them one by one, red first and blue last. The
// numbers are the depths written beside each section; between two, the gauge goes from one
// to the other. Decoration: the depths themselves are in the text.

/** Each color, and the share of it clear sea water takes per meter (roughly). */
const COLORS = [
  { name: "red", color: "#ff5a4d", takes: 0.33 },
  { name: "orange", color: "#ff9d45", takes: 0.17 },
  { name: "yellow", color: "#ffe066", takes: 0.075 },
  { name: "green", color: "#4fe08a", takes: 0.045 },
  { name: "violet", color: "#8f7bff", takes: 0.03 },
  { name: "blue", color: "#3aa8ff", takes: 0.014 },
];

export default function Dive({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const reading = useRef<HTMLSpanElement>(null);
  const bars = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    const sea = root.current;
    if (!sea) return;
    let asked = 0;
    const measure = () => {
      asked = 0;
      const marks = [...sea.querySelectorAll<HTMLElement>("[data-depth]")].map((mark) => ({ depth: Number(mark.dataset.depth), top: mark.getBoundingClientRect().top }));
      // At the page's end the last depth is reached, even where it can't scroll up to the middle.
      const left = document.documentElement.scrollHeight - innerHeight - scrollY;
      const eye = innerHeight * (0.45 + 0.55 * Math.max(0, 1 - left / (innerHeight * 0.5)));
      let depth = 0;
      let from = { depth: 0, top: sea.getBoundingClientRect().top };
      for (const mark of marks) {
        if (mark.top <= eye) {
          depth = mark.depth;
          from = mark;
          continue;
        }
        const t = Math.max(0, (eye - from.top) / Math.max(1, mark.top - from.top));
        depth = (from.depth + 2) * Math.pow((mark.depth + 2) / (from.depth + 2), t) - 2;
        break;
      }
      if (reading.current) reading.current.textContent = `${Math.round(depth).toLocaleString("en")} m`;
      COLORS.forEach(({ takes }, i) => {
        const bar = bars.current[i];
        if (bar) bar.style.transform = `scaleX(${Math.exp(-takes * Math.max(0, depth)).toFixed(3)})`;
      });
    };
    const ask = () => {
      asked ||= requestAnimationFrame(measure);
    };
    measure();
    addEventListener("scroll", ask, { passive: true });
    addEventListener("resize", ask);
    return () => {
      cancelAnimationFrame(asked);
      removeEventListener("scroll", ask);
      removeEventListener("resize", ask);
    };
  }, []);

  return (
    <div ref={root} className="dive">
      {/* In a small glass at the top; from large screens, bare, in the text's right margin. */}
      <div
        aria-hidden="true"
        className="dive-gauge pointer-events-none fixed right-5 top-4 z-10 flex select-none items-center gap-3 rounded-full bg-ink/45 px-3.5 py-2 backdrop-blur-md sm:right-10 sm:top-7 xl:left-[calc(50%+26.5rem)] xl:right-auto xl:top-1/2 xl:-translate-y-1/2 xl:flex-col xl:items-start xl:gap-2.5 xl:rounded-none xl:bg-transparent xl:p-0 xl:backdrop-blur-none"
      >
        <span ref={reading} className="text-[0.8125rem] font-light tabular-nums text-white/80">
          0 m
        </span>
        <span className="flex w-8 flex-col gap-[2px] xl:w-14 xl:gap-1">
          {COLORS.map(({ name, color }, i) => (
            <span
              key={name}
              ref={(bar) => {
                bars.current[i] = bar;
              }}
              className="h-[1.5px] origin-left rounded-full xl:h-[2px]"
              style={{ background: color }}
            />
          ))}
        </span>
      </div>
      {children}
    </div>
  );
}
