"use client";

import { useEffect, useRef } from "react";
import { beginLoad, loadNow, loadSeen, markLoad, onLoadMark } from "./loadMarks";
import { Bar } from "./loadPlan";

/**
 * The loading panel: until every model has arrived, so the scene is only ever
 * seen whole. A soft gradient in the colors of the visitor's time (set before
 * the first paint by app/loaderTone.ts), "Loading the ocean", and a thin line
 * that fills at an even pace, to be full as the ocean opens (loadPlan.ts). It
 * fades away when the scene is ready, and is then hidden for good (`invisible`,
 * once the fade is over), not only see-through.
 */
export default function SceneLoader({ visible }: { visible: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const bar = useRef<Bar | null>(null);

  useEffect(() => {
    const line = fill.current;
    const said = track.current;
    if (!line || !said) return;

    // The browser moves the line by itself between two estimates, so it glides on while the page is busy.
    let moving: Animation | null = null;
    const move = (from: number, to: number, takes: number) => {
      const next = line.animate([{ transform: `scaleX(${from})` }, { transform: `scaleX(${to})` }], { duration: takes, fill: "forwards" });
      moving?.cancel();
      moving = next;
    };

    if (!visible) {
      move(bar.current?.at(loadNow()) ?? 0, 1, 250);
      said.setAttribute("aria-valuenow", "100");
      return;
    }
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const aim = () => {
      const { from, to, takes } = bar.current!.aim(loadNow(), loadSeen(), touch);
      move(from, to, takes);
      said.setAttribute("aria-valuenow", String(Math.round(from * 100)));
    };
    beginLoad();
    let timer = 0;
    let stop = () => {};
    // Once the whole page has started: the scene asks the browser what it can draw with, which may take a second.
    const first = window.setTimeout(() => {
      markLoad("page");
      // Where the line got to on its own, before the page could run (globals.css, loader-start).
      const { transform } = getComputedStyle(line);
      bar.current = new Bar(loadNow(), transform === "none" ? 0 : new DOMMatrix(transform).a);
      aim();
      timer = window.setInterval(aim, 200);
      stop = onLoadMark(aim);
    }, 0);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      stop();
    };
  }, [visible]);

  return (
    <section
      aria-labelledby="loader-label"
      aria-hidden={!visible}
      data-scene-loader=""
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center gap-5 transition-[opacity,visibility] duration-700 ease-(--ease-glass) ${
        visible ? "opacity-100" : "pointer-events-none invisible opacity-0"
      }`}
      style={{
        color: "var(--loader-text, #ffffff)",
        background:
          "radial-gradient(ellipse 80% 45% at 50% 55%, rgb(255 255 255 / 0.12), transparent 70%), linear-gradient(180deg, var(--loader-top, #101a36), var(--loader-bottom, #060b18))",
      }}
    >
      <p id="loader-label" className="select-none text-sm font-light tracking-[0.04em]">
        Loading the ocean
      </p>
      <div
        ref={track}
        role="progressbar"
        aria-labelledby="loader-label"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        className="h-px w-40 overflow-hidden rounded-full bg-current/15"
      >
        <div ref={fill} className="loader-line mark-fill h-full origin-left bg-current/70" />
      </div>
    </section>
  );
}
