"use client";

import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from "react";
import { Popover } from "radix-ui";
import Drawer from "./Drawer";
import GlassShade from "./GlassShade";
import { ARROW, panelPath } from "./panelShape";
import { useScrollFade } from "./useScrollFade";

const PHONE_QUERY = "(max-width: 639px)";

/** The arrow keeps off the panel's rounded corners (1.75rem) by this much at least. */
const ARROW_PADDING = 32;

function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function useIsPhone() {
  return useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false
  );
}

/** What opens another panel of the dock. */
const DOCK_TRIGGER = '[data-panel-edge] [aria-haspopup="dialog"]';

/** Closes the dock's open panel to make room for another (desktop). */
let giveWay: (() => void) | null = null;

interface GlassPanelProps {
  /** The button that opens the panel. */
  trigger: ReactElement<Record<string, unknown>>;
  title: string;
  /** The heading's id, for a control in the panel that it names. */
  titleId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Desktop only: which side of the trigger the popover opens on. */
  side?: "top" | "bottom";
  align?: "start" | "center" | "end";
  /**
   * "dark": dark glass with white text whatever the hour. The glass follows the sky
   * (light by day), which suits the dock over the bright sky; a panel opened from the
   * footer lies over the dark sea, where ink text on clear glass was unreadable.
   */
  tone?: "dark";
  children: ReactNode;
}

/**
 * The popover's glass: the panel and its arrow cut from one piece, to one
 * outline (panelShape.ts), and the light on its rim drawn along that same line.
 * They were two layers, the arrow laid over a gap in the panel's edge: two
 * slightly different glasses, edges that didn't meet, and in Safari no gap at
 * all, so the panel's edge crossed the arrow's foot. The outline follows the
 * panel's size and the place Radix gives the arrow (`arrow`, on its wrapper).
 *
 * The rim is a line of its own over the glass, 1px wide, just inside the outline. It was
 * a 2px line inside the glass, whose cut hid its outer half: whenever the browser laid
 * the cut a pixel off, one edge showed twice as thick and the opposite one not at all.
 */
function PanelSurface({ arrow }: { arrow: HTMLSpanElement | null }) {
  const id = useId();
  const lineRef = useRef<SVGSVGElement>(null);
  const rimRef = useRef<SVGLinearGradientElement>(null);
  const edgeRef = useRef<SVGLinearGradientElement>(null);

  const surfaceRef = useCallback(
    (surface: HTMLDivElement | null) => {
      const wrapper = arrow?.parentElement;
      const content = surface?.parentElement;
      if (!surface || !content) return;

      const draw = () => {
        const width = content.offsetWidth;
        const height = content.offsetHeight;
        const radius = parseFloat(getComputedStyle(content).borderTopLeftRadius) || 0;
        const placed = wrapper && wrapper.style.left !== "" && wrapper.style.visibility !== "hidden";
        const arrowX = placed ? parseFloat(wrapper.style.left) + ARROW.width / 2 : null;
        // A panel above its trigger points down at it.
        const edge = content.dataset.side === "top" ? "bottom" : "top";
        surface.style.clipPath = `path("${panelPath({ width, height, radius, arrowX, edge })}")`;
        // Half a pixel in on every side (the svg is moved by as much, in the CSS): the line's middle.
        const line = panelPath({
          width: width - 1,
          height: height - 1,
          radius: radius - 0.5,
          arrowX: arrowX === null ? null : arrowX - 0.5,
          edge,
        });
        lineRef.current?.querySelectorAll("path").forEach((path) => path.setAttribute("d", line));

        // The rim catches the light at the top left: a 135° gradient, as on the other glass (`glass::before`).
        const reach = (width + height) / 4;
        const [x, y] = [width / 2, ARROW.height + height / 2];
        const set = (gradient: SVGLinearGradientElement | null, x1: number, y1: number, x2: number, y2: number) =>
          Object.entries({ x1, y1, x2, y2 }).forEach(([name, value]) => gradient?.setAttribute(name, String(value)));
        set(rimRef.current, x - reach, y - reach, x + reach, y + reach);
        // The edges' own light is gone where the corners end.
        const tall = height + 2 * ARROW.height;
        const corner = (ARROW.height + radius) / tall;
        set(edgeRef.current, 0, 0, 0, tall);
        edgeRef.current?.querySelectorAll("stop").forEach((stop, i) => stop.setAttribute("offset", String([0, corner, 1 - corner, 1][i])));
      };

      draw();
      const resized = new ResizeObserver(draw);
      resized.observe(content);
      const moved = new MutationObserver(draw);
      if (wrapper) moved.observe(wrapper, { attributes: true, attributeFilter: ["style"] });
      return () => {
        resized.disconnect();
        moved.disconnect();
      };
    },
    [arrow]
  );

  return (
    <>
      <div ref={surfaceRef} aria-hidden="true" className="panel-surface pop-fade">
        <GlassShade />
      </div>
      <svg ref={lineRef} aria-hidden="true" className="panel-rim pop-fade">
        <defs>
          <linearGradient ref={rimRef} id={`${id}rim`} gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="var(--glass-rim)" />
            <stop offset="0.4" stopColor="var(--glass-rim-low)" />
            <stop offset="0.6" stopColor="var(--glass-rim-low)" />
            <stop offset="1" stopColor="color-mix(in oklab, var(--glass-rim), transparent 40%)" />
          </linearGradient>
          {/* The brighter light along the top edge (and an arrow on it), the fainter one along the bottom. */}
          <linearGradient ref={edgeRef} id={`${id}edge`} gradientUnits="userSpaceOnUse">
            <stop stopColor="var(--glass-rim)" />
            <stop stopColor="var(--glass-rim)" stopOpacity="0" />
            <stop stopColor="var(--glass-rim-low)" stopOpacity="0" />
            <stop stopColor="var(--glass-rim-low)" />
          </linearGradient>
        </defs>
        <path stroke={`url(#${id}rim)`} />
        <path stroke={`url(#${id}edge)`} />
      </svg>
    </>
  );
}

/**
 * A glass panel: a popover anchored to its trigger on desktop (Radix: dialog
 * semantics, Escape, focus in and back to the trigger, `aria-expanded`), a
 * bottom sheet on phones (Drawer). Only one of the two is ever in the DOM.
 * Either way it's never taller than the room it has, measured against the
 * dynamic viewport too (on a phone in landscape the browser's bars take part of
 * the layout viewport): past that, its content scrolls inside, fading at the
 * edge that has more, its scrollbar thin and within the glass.
 *
 * On desktop an arrow points from the panel to its trigger, as in alxpro's
 * navigation. Inside a `data-panel-edge` container (the dock) the panel lines
 * up with the container's edge instead of the trigger's, so every panel of the
 * dock hangs from the same place and only the arrow moves. The panel and its
 * arrow are one piece of glass, cut to one outline (PanelSurface). Going from one
 * panel of the dock to another swaps them in one step (`data-swap`): the glass
 * stays, and what's in it fades in. Fading one out under the other showed both edges.
 */
export default function GlassPanel({
  trigger,
  title,
  titleId,
  open,
  onOpenChange,
  side = "bottom",
  align = "end",
  tone,
  children,
}: GlassPanelProps) {
  const isPhone = useIsPhone();
  const { scrollRef, fadeStyle } = useScrollFade();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [arrow, setArrow] = useState<HTMLSpanElement | null>(null);
  const [alignOffset, setAlignOffset] = useState(0);

  /** This panel takes another's place in the dock, or gives its own to one. */
  const [swap, setSwap] = useState(false);
  const pressedAnother = useRef(false);
  const ownGiveWay = useRef<(() => void) | null>(null);

  // Closed, by whatever way: nothing is left to make room.
  useEffect(() => {
    if (!open) return;
    return () => {
      if (giveWay === ownGiveWay.current) giveWay = null;
    };
  }, [open]);

  // Opening inside the dock: line up with its edge (a negative offset reaches past the trigger).
  const handleOpenChange = (next: boolean) => {
    const edge = triggerRef.current?.closest("[data-panel-edge]");
    if (edge) {
      const other = giveWay === ownGiveWay.current ? null : giveWay;
      setSwap(next && other !== null);
      if (next) {
        other?.();
        pressedAnother.current = false;
        giveWay = ownGiveWay.current = () => {
          setSwap(true);
          onOpenChange(false);
        };
      }
    }
    if (next && edge && triggerRef.current && align !== "center") {
      const box = edge.getBoundingClientRect();
      const own = triggerRef.current.getBoundingClientRect();
      setAlignOffset(align === "end" ? own.right - box.right : box.left - own.left);
    }
    onOpenChange(next);
  };

  const heading = (
    <h2 id={titleId} className="mb-5 shrink-0 text-[0.6875rem] font-normal uppercase tracking-[0.22em] text-on-glass-muted">
      {title}
    </h2>
  );

  if (isPhone) {
    return (
      <>
        {cloneElement(trigger, {
          onClick: () => onOpenChange(!open),
          "aria-expanded": open,
          "aria-haspopup": "dialog",
        })}
        <Drawer open={open} onOpenChange={onOpenChange} title={title} titleId={titleId} tone={tone}>
          {children}
        </Drawer>
      </>
    );
  }

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger asChild ref={triggerRef}>
        {trigger}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side={side}
          align={align}
          alignOffset={alignOffset}
          sideOffset={8}
          arrowPadding={ARROW_PADDING}
          collisionPadding={16}
          aria-label={title}
          data-glass={tone}
          data-swap={swap || undefined}
          // Another panel's button is pressed: this one waits for it to open, and goes in the same step.
          onPointerDownOutside={(event) => {
            pressedAnother.current = (event.target as Element).closest(DOCK_TRIGGER) !== null;
            if (pressedAnother.current && triggerRef.current?.closest("[data-panel-edge]")) event.preventDefault();
          }}
          onFocusOutside={(event) => {
            if (pressedAnother.current) event.preventDefault();
          }}
          // The focus belongs to the panel that took this one's place.
          onCloseAutoFocus={(event) => {
            if (swap) event.preventDefault();
          }}
          className="popover relative isolate z-50 flex max-h-[min(var(--radix-popover-content-available-height),calc(100dvh-6.5rem))] w-[21rem] flex-col rounded-panel p-5 text-(--glass-fg) outline-none"
        >
          <PanelSurface arrow={arrow} />
          {/* Only the arrow's place, for Radix to point at the trigger: the surface draws it. */}
          <Popover.Arrow asChild>
            <span ref={setArrow} aria-hidden="true" className="block" style={ARROW} />
          </Popover.Arrow>
          <div className="pop-fade pop-words flex min-h-0 flex-col">
            {heading}
            {/* Nearly edge to edge, so focus rings and the fades aren't cut by the panel's
                padding, but short of the rounded corners: the scrollbar stays inside the glass. */}
            <div ref={scrollRef} style={fadeStyle} className="panel-scroll -mb-2.5 -ml-5 -mr-3.5 min-h-0 overflow-y-auto overscroll-contain pb-2.5 pl-5 pr-3.5">
              {children}
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
