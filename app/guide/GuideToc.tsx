"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useScrollFade } from "@/components/useScrollFade";

export interface TocChapter {
  id: string;
  title: string;
  entries: Array<{ id: string; name: string }>;
}

// Where the reader is: the last chapter or entry whose top has passed a line a
// third of the way down the window. One listener for both tables of contents.

const listeners = new Set<() => void>();
let ids: string[] = [];
let current = "";
let frame = 0;

function measure() {
  frame = 0;
  const line = window.innerHeight * 0.3;
  let found = ids[0] ?? "";
  for (const id of ids) {
    const element = document.getElementById(id);
    if (element && element.getBoundingClientRect().top <= line) found = id;
  }
  if (found !== current) {
    current = found;
    listeners.forEach((listener) => listener());
  }
}

function schedule() {
  if (!frame) frame = requestAnimationFrame(measure);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    schedule();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    }
  };
}

function useReading(chapters: TocChapter[]) {
  useEffect(() => {
    ids = chapters.flatMap((chapter) => [chapter.id, ...chapter.entries.map((entry) => entry.id)]);
    schedule();
  }, [chapters]);
  const id = useSyncExternalStore(subscribe, () => current, () => "");
  const chapter = chapters.find((item) => item.id === id || item.entries.some((entry) => entry.id === id));
  return { id, chapter: chapter?.id ?? "" };
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Keeps the link being read within its own scroller, without moving the page. */
function useKeepInView(scroller: HTMLElement | null, activeId: string, axis: "x" | "y") {
  useEffect(() => {
    if (!scroller || !activeId) return;
    const link = scroller.querySelector<HTMLElement>(`[data-toc="${activeId}"]`);
    if (!link) return;
    const behavior = reducedMotion() ? "auto" : "smooth";
    if (axis === "x") {
      const left = link.offsetLeft - (scroller.clientWidth - link.offsetWidth) / 2;
      scroller.scrollTo({ left, behavior });
    } else {
      const top = link.offsetTop - scroller.clientHeight / 3;
      scroller.scrollTo({ top, behavior });
    }
  }, [scroller, activeId, axis]);
}

/**
 * Below extra-large screens: the chapters in a bar that stays at the top, centered.
 * Wider than the screen, it scrolls sideways (no scrollbar), fading at the side
 * that has more.
 */
export function TocBar({ chapters }: { chapters: TocChapter[] }) {
  const { chapter } = useReading(chapters);
  const { scrollRef, fadeStyle } = useScrollFade<HTMLDivElement>("x");
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  useKeepInView(scroller, chapter, "x");

  return (
    <nav aria-label="Contents" className="rule-b sticky top-0 z-30 bg-ink/80 backdrop-blur-md xl:hidden">
      <div
        ref={(element) => {
          scrollRef(element);
          setScroller(element);
        }}
        style={fadeStyle}
        className="no-scrollbar overflow-x-auto overscroll-x-contain"
      >
        <ol className="mx-auto flex w-max gap-6 px-5 py-3.5 text-[0.875rem] font-light whitespace-nowrap">
          {chapters.map((item) => {
            const active = item.id === chapter;
            return (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  data-toc={item.id}
                  aria-current={active ? "location" : undefined}
                  className={`flex items-center gap-2 rounded-sm transition-colors duration-(--duration-fast) ${
                    active ? "text-white" : "text-white/60 hover:text-white"
                  }`}
                >
                  <span className={`mark-fill h-1.5 w-1.5 rounded-full bg-accent ${active ? "" : "opacity-0"}`} aria-hidden="true" />
                  {item.title}
                </a>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}

/**
 * Extra-large screens: every chapter and what's in it, in a column that stays beside
 * the text. As tall as the window allows: past that it scrolls (no scrollbar),
 * fading at the top and the bottom where there's more.
 */
export function TocAside({ chapters }: { chapters: TocChapter[] }) {
  const { id, chapter } = useReading(chapters);
  const { scrollRef, fadeStyle } = useScrollFade<HTMLDivElement>("y");
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  useKeepInView(element, id, "y");

  return (
    <nav aria-label="Contents" className="sticky top-8 flex max-h-[calc(100dvh-4rem)] flex-col">
      <div
        ref={(node) => {
          scrollRef(node);
          setElement(node);
        }}
        style={fadeStyle}
        className="no-scrollbar min-h-0 overflow-y-auto overscroll-contain p-1"
      >
        <ol className="flex flex-col gap-6">
          {chapters.map((item) => (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                data-toc={item.id}
                aria-current={item.id === id ? "location" : undefined}
                className={`rounded-sm text-[0.9375rem] font-normal transition-colors duration-(--duration-fast) ${
                  item.id === chapter ? "text-white" : "text-white/60 hover:text-white"
                }`}
              >
                {item.title}
              </a>
              <ol className="mt-2.5 flex flex-col border-l border-white/12">
                {item.entries.map((entry) => {
                  const active = entry.id === id;
                  return (
                    <li key={entry.id} className="relative">
                      {/* The mark of where you are: the accent, on the line. */}
                      <span
                        className={`mark-fill absolute -left-px top-1/2 h-4 w-px -translate-y-1/2 bg-accent ${active ? "" : "opacity-0"}`}
                        aria-hidden="true"
                      />
                      <a
                        href={`#${entry.id}`}
                        data-toc={entry.id}
                        aria-current={active ? "location" : undefined}
                        className={`block rounded-sm py-1 pl-3.5 text-[0.8125rem] font-light transition-colors duration-(--duration-fast) ${
                          active ? "text-white" : "text-white/55 hover:text-white"
                        }`}
                      >
                        {entry.name}
                      </a>
                    </li>
                  );
                })}
              </ol>
            </li>
          ))}
        </ol>
      </div>
    </nav>
  );
}
