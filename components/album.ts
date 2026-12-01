"use client";

import { useSyncExternalStore } from "react";

// "Oceanic Stillness", the DeepFocus album: thirteen pieces made with Eleven
// Music (see CREDITS.md), each extended to about ten minutes by looping its
// refrains (cut and crossfaded in DaVinci Resolve). The files live in Vercel
// Blob as AAC (about 130 kbps, 9–10 MB a track, the index at the front so they
// start at once) and stream through one audio element. There's no download
// button on purpose: the music's terms don't allow offering it for reuse.
//
// Each track is downloaded once per visitor: a service worker (public/sw.js)
// keeps it after its first play and answers every later request from it, on
// this visit and the next. It's registered when the album panel opens, so it's
// in place before a track is picked.
//
// Nothing is requested until the visitor opens the album (preload "none").

export interface AlbumTrack {
  title: string;
  /** Seconds. */
  duration: number;
  src: string;
}

export const ALBUM_TITLE = "Oceanic Stillness";

// The deepfocus-blob store (public). Files: oceanic-stillness/01-glass-sea.m4a and so on.
const BASE = "https://uenlwfg6hnx1nqe1.public.blob.vercel-storage.com/oceanic-stillness";

const track = (n: number, title: string, duration: number): AlbumTrack => ({
  title,
  duration,
  src: `${BASE}/${String(n).padStart(2, "0")}-${title.toLowerCase().replace(/ /g, "-")}.m4a`,
});

export const ALBUM: AlbumTrack[] = [
  track(1, "Glass Sea", 572),
  track(2, "Shoreline", 585),
  track(3, "Seaboard", 598),
  track(4, "Ocean Breath", 586),
  track(5, "Slack Tide", 585),
  track(6, "Tidebound Calm", 559),
  track(7, "Tidebound Calm II", 592),
  track(8, "Ocean of Calm", 588),
  track(9, "Echoing Tides of Calm", 580),
  track(10, "A Minor Tide", 550),
  track(11, "Ocean Sleep Drift", 583),
  track(12, "Tide Sleep", 556),
  track(13, "Tidebound Sleep", 583),
];

export type AlbumStatus = "idle" | "loading" | "playing" | "paused";

export interface AlbumState {
  status: AlbumStatus;
  /** The track playing or paused; null before the first pick. */
  index: number | null;
  /** Seconds into the track. */
  position: number;
}

const VOLUME = 0.9;
const FADE_IN = 1.5;
const FADE_OUT = 0.8;

let state: AlbumState = { status: "idle", index: null, position: 0 };
let audio: HTMLAudioElement | null = null;
let fadeTimer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function setState(next: Partial<AlbumState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

/**
 * Ramps the element's volume. iOS ignores `volume` (it's always 1 there), so
 * on an iPhone the music simply starts and stops: harmless.
 */
function fadeTo(target: number, seconds: number, then?: () => void) {
  if (!audio) return;
  if (fadeTimer) clearInterval(fadeTimer);
  const el = audio;
  const from = el.volume;
  const start = performance.now();
  fadeTimer = setInterval(() => {
    const t = Math.min(1, (performance.now() - start) / (seconds * 1000));
    el.volume = from + (target - from) * t;
    if (t >= 1) {
      if (fadeTimer) clearInterval(fadeTimer);
      fadeTimer = null;
      then?.();
    }
  }, 40);
}

function getAudio() {
  if (audio) return audio;
  const el = new Audio();
  el.preload = "none";
  el.addEventListener("playing", () => setState({ status: "playing" }));
  el.addEventListener("waiting", () => {
    if (state.status === "playing") setState({ status: "loading" });
  });
  el.addEventListener("timeupdate", () => {
    // About four times a second: cheap enough for the progress line.
    setState({ position: el.currentTime });
  });
  el.addEventListener("ended", () => {
    // On to the next piece, back to the first after the last.
    const next = ((state.index ?? -1) + 1) % ALBUM.length;
    void playTrack(next);
  });
  el.addEventListener("error", () => setState({ status: "idle" }));
  audio = el;
  setupMediaSession();
  return el;
}

let cacheReady: Promise<void> | null = null;

/**
 * Registers the worker that keeps each track after its one download, and waits
 * (briefly) until it controls the page. Without one, the tracks stream as before.
 */
export function prepareAlbumCache() {
  if (cacheReady) return cacheReady;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return (cacheReady = Promise.resolve());
  const workers = navigator.serviceWorker;
  cacheReady = (async () => {
    try {
      await workers.register("/sw.js", { scope: "/" });
      if (workers.controller) return;
      await Promise.race([
        new Promise<void>((resolve) => workers.addEventListener("controllerchange", () => resolve(), { once: true })),
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ]);
    } catch {
      // No worker (a private window, an old browser): the tracks stream as before.
    }
  })();
  return cacheReady;
}

function setupMediaSession() {
  if (!("mediaSession" in navigator)) return;
  const session = navigator.mediaSession;
  session.setActionHandler("play", () => void resumeAlbum());
  session.setActionHandler("pause", () => pauseAlbum());
  session.setActionHandler("nexttrack", () => void skip(1));
  session.setActionHandler("previoustrack", () => void skip(-1));
}

function announce(index: number) {
  if (!("mediaSession" in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: ALBUM[index].title,
    artist: "DeepFocus",
    album: ALBUM_TITLE,
  });
}

/** Plays a track from its start. Call it from a click: browsers only allow sound after a gesture. */
export async function playTrack(index: number) {
  // Play through the iPhone's silent switch, like a media app (Safari 16.4+).
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = "playback";

  // In place already if the panel was opened; never waited for here, so play()
  // still runs within the click (Safari allows sound only then).
  void prepareAlbumCache();
  const el = getAudio();
  if (fadeTimer) clearInterval(fadeTimer);
  el.pause();
  el.src = ALBUM[index].src;
  el.volume = 0;
  setState({ status: "loading", index, position: 0 });
  announce(index);
  try {
    await el.play();
    fadeTo(VOLUME, FADE_IN);
  } catch {
    // Blocked or failed to load: back to the start, the visitor can try again.
    if (state.index === index) setState({ status: "idle" });
  }
}

export async function resumeAlbum() {
  if (state.index === null) return playTrack(0);
  if (!audio || state.status === "playing") return;
  setState({ status: "loading" });
  try {
    await audio.play();
    fadeTo(VOLUME, FADE_IN);
  } catch {
    setState({ status: "paused" });
  }
}

export function pauseAlbum() {
  if (!audio || state.status === "idle" || state.status === "paused") return;
  const el = audio;
  setState({ status: "paused" });
  fadeTo(0, FADE_OUT, () => el.pause());
}

/** The play button: pauses what plays, or plays (the first track if nothing was picked). */
export function toggleAlbum() {
  if (state.status === "playing" || state.status === "loading") pauseAlbum();
  else void resumeAlbum();
}

export function skip(step: 1 | -1) {
  const current = state.index ?? 0;
  return playTrack((current + step + ALBUM.length) % ALBUM.length);
}

/** Jumps to `seconds` in the current track. */
export function seekAlbum(seconds: number) {
  if (!audio || state.index === null) return;
  audio.currentTime = Math.max(0, Math.min(seconds, ALBUM[state.index].duration));
  setState({ position: audio.currentTime });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const idle: AlbumState = { status: "idle", index: null, position: 0 };

export function useAlbum(): AlbumState {
  return useSyncExternalStore(subscribe, () => state, () => idle);
}

export function formatDuration(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
