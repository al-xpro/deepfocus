"use client";

import { LOGO_DOT, LOGO_PATH } from "./Logo";

// "Save this sky": the scene's current frame, without the interface, as an
// image at a wallpaper size, with a small DeepFocus mark in a corner. The
// canvas registers how to capture a frame (scene/WallpaperCapture.tsx): it
// renders one frame at the chosen size on demand, so the drawing buffer is
// never kept around for it. Phones get the share sheet (Save Image puts it in
// Photos); elsewhere it downloads.

export interface WallpaperSize {
  id: "screen" | "phone" | "desktop" | "4k";
  label: string;
  width: number;
  height: number;
}

/** Renders one frame at a size and returns a copy of it (null where it can't). */
type Capture = (width: number, height: number) => HTMLCanvasElement | null;

let capture: Capture | null = null;

export function registerWallpaperCapture(fn: Capture | null) {
  capture = fn;
}

/** The sizes offered: this screen, a phone, a desktop and 4K. */
export function wallpaperSizes(): WallpaperSize[] {
  const ratio = typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 3);
  const screenWidth = typeof window === "undefined" ? 1920 : Math.round(window.screen.width * ratio);
  const screenHeight = typeof window === "undefined" ? 1080 : Math.round(window.screen.height * ratio);
  return [
    { id: "screen", label: "This screen", width: screenWidth, height: screenHeight },
    { id: "phone", label: "Phone", width: 1290, height: 2796 },
    { id: "desktop", label: "Desktop", width: 2880, height: 1800 },
    { id: "4k", label: "4K", width: 3840, height: 2160 },
  ];
}

function fileName() {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `deepfocus-sky-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.jpg`;
}

const ACCENT = "#0BC6B4";

/**
 * The mark, small, in the bottom right corner: the accent teal with a soft
 * shadow, so it holds on a bright noon sky and on a dark sea.
 */
function stampLogo(frame: HTMLCanvasElement) {
  const ctx = frame.getContext("2d");
  if (!ctx) return;
  const short = Math.min(frame.width, frame.height);
  const size = Math.round(short * 0.042);
  const margin = Math.round(short * 0.034);
  const scale = size / 32;
  ctx.save();
  ctx.translate(frame.width - margin - size, frame.height - margin - size);
  ctx.scale(scale, scale);
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = size * 0.2;
  ctx.globalAlpha = 0.92;
  ctx.strokeStyle = ACCENT;
  ctx.fillStyle = ACCENT;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(new Path2D(LOGO_PATH));
  ctx.beginPath();
  ctx.arc(LOGO_DOT.cx, LOGO_DOT.cy, LOGO_DOT.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Captures the sky at a size and hands it to the visitor. */
export async function saveWallpaper(size: WallpaperSize): Promise<"saved" | "shared" | "cancelled" | "failed"> {
  if (!capture) return "failed";
  const frame = capture(size.width, size.height);
  if (!frame) return "failed";
  stampLogo(frame);
  const blob = await new Promise<Blob | null>((resolve) => frame.toBlob(resolve, "image/jpeg", 0.94));
  if (!blob) return "failed";
  const file = new File([blob], fileName(), { type: "image/jpeg" });
  const touch = window.matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (error) {
      if ((error as Error).name === "AbortError") return "cancelled";
      // Sharing refused: fall back to a download.
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "saved";
}
