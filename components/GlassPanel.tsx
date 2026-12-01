"use client";

import { cloneElement, useEffect, useRef, useState, useSyncExternalStore, type ReactElement, type ReactNode } from "react";
import { Popover } from "radix-ui";
import Drawer from "./Drawer";
import { useScrollFade } from "./useScrollFade";

const PHONE_QUERY = "(max-width: 639px)";

/** The caret's width (its glass and its two edges are drawn in CSS: `.panel-caret`). */
const CARET_WIDTH = 20;
/** The caret keeps off the panel's rounded corners (1.75rem) by this much at least. */
const CARET_PADDING = 32;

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

interface GlassPanelProps {
  /** The button that opens the panel. */
  trigger: ReactElement<Record<string, unknown>>;
  title: string;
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
 * A glass panel: a popover anchored to its trigger on desktop (Radix: dialog
 * semantics, Escape, focus in and back to the trigger, `aria-expanded`), a
 * bottom sheet on phones (Drawer). Only one of the two is ever in the DOM.
 * Either way it's never taller than the room it has, measured against the
 * dynamic viewport too (on a phone in landscape the browser's bars take part of
 * the layout viewport): past that, its content scrolls inside, fading at the
 * edge that has more, its scrollbar thin and within the glass.
 *
 * On desktop a caret points from the panel to its trigger, as in alxpro's
 * navigation. Inside a `data-panel-edge` container (the dock) the panel lines
 * up with the container's edge instead of the trigger's, so every panel of the
 * dock hangs from the same place and only the caret moves. The caret is glass
 * too: it and the panel's surface are siblings, each blurring the scene (a
 * glass nested in glass only blurs the glass), and the surface's rim opens
 * where the caret joins it, so the two read as one piece.
 */
export default function GlassPanel({
  trigger,
  title,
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
  const surfaceRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<HTMLSpanElement>(null);
  const [alignOffset, setAlignOffset] = useState(0);

  // Opening inside the dock: line up with its edge (a negative offset reaches past the trigger).
  const handleOpenChange = (next: boolean) => {
    const edge = triggerRef.current?.closest("[data-panel-edge]");
    if (next && edge && triggerRef.current && align !== "center") {
      const box = edge.getBoundingClientRect();
      const own = triggerRef.current.getBoundingClientRect();
      setAlignOffset(align === "end" ? own.right - box.right : box.left - own.left);
    }
    onOpenChange(next);
  };

  // Where the caret sits (Radix places it, on its wrapper), for the gap in the surface's rim.
  useEffect(() => {
    const wrapper = caretRef.current?.parentElement;
    const surface = surfaceRef.current;
    if (!open || !wrapper || !surface) return;
    const sync = () => {
      const shown = wrapper.style.left !== "" && wrapper.style.visibility !== "hidden";
      surface.style.setProperty("--caret-x", shown ? wrapper.style.left : `-${CARET_WIDTH * 2}px`);
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(wrapper, { attributes: true, attributeFilter: ["style"] });
    return () => observer.disconnect();
  }, [open, isPhone]);

  const heading = (
    <h2 className="mb-5 shrink-0 text-[0.6875rem] font-normal uppercase tracking-[0.22em] text-on-glass-muted">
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
        <Drawer open={open} onOpenChange={onOpenChange} title={title} tone={tone}>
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
          sideOffset={6}
          arrowPadding={CARET_PADDING}
          collisionPadding={16}
          aria-label={title}
          data-glass={tone}
          className="popover relative isolate z-50 flex max-h-[min(var(--radix-popover-content-available-height),calc(100dvh-6.5rem))] w-[21rem] flex-col rounded-panel p-5 text-(--glass-fg) outline-none"
        >
          <div ref={surfaceRef} aria-hidden="true" className="panel-surface pop-fade glass glass-panel absolute! inset-0 -z-10 rounded-[inherit]" />
          <Popover.Arrow asChild>
            <span ref={caretRef} aria-hidden="true" className="panel-caret" style={{ width: CARET_WIDTH }}>
              <span className="pop-fade" />
              <svg viewBox="0 0 20 12" preserveAspectRatio="none" className="pop-fade">
                <path d="M0 2 L10 11.6 L20 2" />
              </svg>
            </span>
          </Popover.Arrow>
          <div className="pop-fade flex min-h-0 flex-col">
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
