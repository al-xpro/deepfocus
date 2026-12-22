"use client";

import { useState } from "react";
import GlassPanel from "./GlassPanel";
import {
  ALBUM,
  ALBUM_TITLE,
  formatDuration,
  playTrack,
  prepareAlbumCache,
  seekAlbum,
  skip,
  toggleAlbum,
  useAlbum,
} from "./album";

function NoteIcon({ playing }: { playing: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={`h-[18px] w-[18px] transition-opacity duration-(--duration-fast) ${playing ? "" : "opacity-90"}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7.5 14.5V4.8l8-1.8v9.7" />
      <ellipse cx="5.6" cy="14.6" rx="2.1" ry="1.7" fill={playing ? "currentColor" : "none"} />
      <ellipse cx="13.6" cy="12.8" rx="2.1" ry="1.7" fill={playing ? "currentColor" : "none"} />
    </svg>
  );
}

function PlayPauseIcon({ playing }: { playing: boolean }) {
  return playing ? (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden="true">
      <rect x="5" y="4" width="3.4" height="12" rx="1" />
      <rect x="11.6" y="4" width="3.4" height="12" rx="1" />
    </svg>
  ) : (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden="true">
      <path d="M6.5 4.3v11.4a.8.8 0 0 0 1.2.7l9-5.7a.8.8 0 0 0 0-1.4l-9-5.7a.8.8 0 0 0-1.2.7Z" />
    </svg>
  );
}

function SkipIcon({ back }: { back?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className={`h-3.5 w-3.5 ${back ? "-scale-x-100" : ""}`} fill="currentColor" aria-hidden="true">
      <path d="M4 4.6v10.8a.7.7 0 0 0 1.1.6l7.6-5.4a.7.7 0 0 0 0-1.2L5.1 4a.7.7 0 0 0-1.1.6Z" />
      <rect x="13.6" y="4" width="2.4" height="12" rx="0.8" />
    </svg>
  );
}

/**
 * The album in the dock: "Oceanic Stillness", thirteen pieces of about ten
 * minutes each, to pick from and listen to while the ocean plays.
 */
export default function AlbumPanel() {
  const [open, setOpen] = useState(false);
  const { status, index, position } = useAlbum();
  const playing = status === "playing" || status === "loading";
  const current = index === null ? null : ALBUM[index];

  return (
    <GlassPanel
      title={`Album · ${ALBUM_TITLE}`}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // The worker that keeps each track after one download, before a track is picked.
        if (next) void prepareAlbumCache();
      }}
      trigger={
        <button
          type="button"
          className="glass-control flex h-10 w-10 cursor-pointer items-center justify-center"
        >
          <NoteIcon playing={status === "playing"} />
          <span className="sr-only">{current && playing ? `Music, playing ${current.title}. Open the album` : "Music. Open the album"}</span>
        </button>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Now playing: the controls and the progress through the piece. */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 mt-1">
            <button
              type="button"
              onClick={() => void skip(-1)}
              className="glass-control flex h-9 w-9 cursor-pointer items-center justify-center rounded-full"
            >
              <SkipIcon back />
              <span className="sr-only">Previous track</span>
            </button>
            <button
              type="button"
              onClick={toggleAlbum}
              className="glass-selected flex h-11 w-11 cursor-pointer items-center justify-center rounded-full"
            >
              <PlayPauseIcon playing={playing} />
              <span className="sr-only">{playing ? "Pause" : "Play"}</span>
            </button>
            <button
              type="button"
              onClick={() => void skip(1)}
              className="glass-control flex h-9 w-9 cursor-pointer items-center justify-center rounded-full"
            >
              <SkipIcon />
              <span className="sr-only">Next track</span>
            </button>
            <div className="ml-2 min-w-0 flex-1" aria-live="polite">
              <p className="truncate text-[0.875rem] font-normal">{current ? current.title : "Thirteen pieces"}</p>
              <p className="text-[0.75rem] font-light text-on-glass-muted">
                {status === "loading" ? "Loading…" : current ? "DeepFocus" : "About 10 minutes each"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-[0.6875rem] font-light tabular-nums text-on-glass-muted">
            <span className="w-10">{formatDuration(position)}</span>
            <input
              type="range"
              min={0}
              max={current?.duration ?? 1}
              step={1}
              value={current ? Math.min(position, current.duration) : 0}
              disabled={!current}
              onChange={(event) => seekAlbum(Number(event.target.value))}
              aria-label="Position in the track"
              aria-valuetext={current ? `${formatDuration(position)} of ${formatDuration(current.duration)}` : undefined}
              style={{ "--progress": `${current ? (Math.min(position, current.duration) / current.duration) * 100 : 0}%` } as React.CSSProperties}
              className="album-progress min-w-0 flex-1 cursor-pointer text-on-glass disabled:cursor-default"
            />
            <span className="w-10 text-right">{formatDuration(current?.duration ?? 0)}</span>
          </div>
        </div>

        <ol className="-mx-2 gap-0.5 flex flex-col" aria-label={`${ALBUM_TITLE}, tracks`}>
          {ALBUM.map((track, i) => {
            const active = i === index;
            return (
              <li key={track.src}>
                <button
                  type="button"
                  onClick={() => (active ? toggleAlbum() : void playTrack(i))}
                  aria-current={active ? "true" : undefined}
                  className={`flex w-full cursor-pointer items-center gap-3 rounded-control px-2 py-2 text-left transition-colors duration-(--duration-fast) ${
                    active ? "bg-(--glass-well)" : "hover:bg-(--glass-well)"
                  }`}
                >
                  <span aria-hidden="true" className="w-5 shrink-0 text-right text-[0.6875rem] font-light tabular-nums text-on-glass-muted">
                    {active && status === "playing" ? (
                      <span className="inline-flex h-3 items-end gap-[2px]">
                        {[0, 1, 2].map((bar) => (
                          <span
                            key={bar}
                            className="mark-fill block h-3 w-[1.5px] origin-bottom rounded-full bg-current"
                            style={{ animation: `waveform ${0.9 + bar * 0.15}s ease-in-out ${bar * 0.12}s infinite` }}
                          />
                        ))}
                      </span>
                    ) : (
                      i + 1
                    )}
                  </span>
                  <span className={`min-w-0 flex-1 truncate text-[0.8125rem] ${active ? "font-normal" : "font-light"}`}>
                    {track.title}
                    <span className="sr-only">{`, ${Math.round(track.duration / 60)} minutes${active && playing ? ", playing" : ""}`}</span>
                  </span>
                  <span aria-hidden="true" className="shrink-0 text-[0.6875rem] font-light tabular-nums text-on-glass-muted">
                    {formatDuration(track.duration)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </GlassPanel>
  );
}
