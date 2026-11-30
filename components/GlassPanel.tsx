"use client";

import { cloneElement, useSyncExternalStore, type ReactElement, type ReactNode } from "react";
import { Popover } from "radix-ui";
import Drawer from "./Drawer";
import { useScrollFade } from "./useScrollFade";

const PHONE_QUERY = "(max-width: 639px)";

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
 */
export default function GlassPanel({
  trigger,
  title,
  open,
  onOpenChange,
  side = "bottom",
  align = "end",
  children,
}: GlassPanelProps) {
  const isPhone = useIsPhone();
  const { scrollRef, fadeStyle } = useScrollFade();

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
        <Drawer open={open} onOpenChange={onOpenChange} title={title}>
          {children}
        </Drawer>
      </>
    );
  }

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side={side}
          align={align}
          sideOffset={12}
          collisionPadding={16}
          aria-label={title}
          className="popover glass glass-panel z-50 flex max-h-[min(var(--radix-popover-content-available-height),calc(100dvh-6.5rem))] w-[21rem] flex-col overflow-hidden rounded-panel p-5 outline-none"
        >
          {heading}
          {/* Nearly edge to edge, so focus rings and the fades aren't cut by the panel's
              padding, but short of the rounded corners: the scrollbar stays inside the glass. */}
          <div ref={scrollRef} style={fadeStyle} className="panel-scroll -mb-2.5 -ml-5 -mr-3.5 min-h-0 overflow-y-auto overscroll-contain pb-2.5 pl-5 pr-3.5">
            {children}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
