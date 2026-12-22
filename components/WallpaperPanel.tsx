"use client";

import { useState } from "react";
import GlassPanel from "./GlassPanel";
import { saveWallpaper, wallpaperSizes, type WallpaperSize } from "./wallpaper";

function FrameIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="4" width="15" height="12" rx="2.5" />
      <path d="M2.8 12.6c2.4-1.3 4.6-1.3 7.2 0s4.8 1.3 7.2 0" />
      <circle cx="13" cy="8" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}

const STATUS = {
  idle: "The sky as it is now, with a small DeepFocus mark.",
  saving: "Saving…",
  saved: "Saved.",
  shared: "Saved.",
  cancelled: "The sky as it is now, with a small DeepFocus mark.",
  failed: "The image couldn't be made here.",
} as const;

/** "Save this sky" in the dock: the scene's current frame as a wallpaper, at a size to pick. */
export default function WallpaperPanel() {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<WallpaperSize["id"]>("screen");
  const [status, setStatus] = useState<keyof typeof STATUS>("idle");
  // Read only once the panel is open: the screen's size is known in the browser alone.
  const sizes = open ? wallpaperSizes() : [];
  const selected = sizes.find((size) => size.id === choice) ?? sizes[0];

  const save = async () => {
    if (!selected || status === "saving") return;
    setStatus("saving");
    // Let the label paint before the frame is rendered.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    setStatus(await saveWallpaper(selected));
  };

  return (
    <GlassPanel
      title="Save this sky"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setStatus("idle");
      }}
      trigger={
        <button type="button" className="glass-control flex h-10 w-10 cursor-pointer items-center justify-center">
          <FrameIcon />
          <span className="sr-only">Save this sky as an image</span>
        </button>
      }
    >
      <div className="flex flex-col gap-4 mt-1">
        <div role="group" aria-label="Image size" className="grid grid-cols-2 gap-1.5">
          {sizes.map((size) => {
            const active = size.id === selected?.id;
            return (
              <button
                key={size.id}
                type="button"
                aria-pressed={active}
                onClick={() => setChoice(size.id)}
                className={`flex h-14 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-control transition-colors duration-(--duration-fast) ${
                  active ? "glass-selected" : "glass-control bg-(--glass-well)"
                }`}
              >
                <span className="text-[0.8125rem] font-normal">{size.label}</span>
                <span className={`text-[0.6875rem] font-light tabular-nums ${active ? "" : "text-on-glass-muted"}`}>
                  {size.width} × {size.height}
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={save}
          disabled={status === "saving"}
          className="glass-selected h-10 cursor-pointer rounded-full text-sm font-normal disabled:cursor-default disabled:opacity-70"
        >
          {status === "saving" ? "Saving…" : "Save image"}
        </button>
        <p className="select-none text-center text-[0.75rem] font-light text-on-glass-muted" aria-live="polite">
          {STATUS[status]}
        </p>
      </div>
    </GlassPanel>
  );
}
