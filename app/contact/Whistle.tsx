"use client";

import { useEffect, useRef, useState } from "react";

// A dolphin's signature whistle, drawn as its sound is studied: pitch up, time across. A
// press plays the same line, synthesized (no file), three octaves lower than a dolphin's
// 5 to 17 kHz so it's soft to hear, while a point runs along it. Sound only when asked.

/** The whistle: [seconds, kilohertz]. */
const LINE: Array<[number, number]> = [[0, 7], [0.1, 9.5], [0.22, 14.6], [0.33, 16.4], [0.44, 13.6], [0.54, 9.4], [0.63, 8.6], [0.73, 11.8], [0.84, 15.2], [0.94, 14.2], [1.05, 9.6], [1.16, 7.4]];
const LASTS = LINE[LINE.length - 1][0];
const OCTAVES_DOWN = 8;
const W = 600;
const H = 200;
const LEFT = 26;
const RIGHT = 26;

/** The pitch at a time, along a smooth curve through the points (Catmull-Rom). */
function pitchAt(t: number) {
  let i = 0;
  while (i < LINE.length - 2 && LINE[i + 1][0] < t) i++;
  const [a, b, c, d] = [LINE[Math.max(0, i - 1)], LINE[i], LINE[i + 1], LINE[Math.min(LINE.length - 1, i + 2)]];
  const u = Math.min(1, Math.max(0, (t - b[0]) / (c[0] - b[0])));
  return 0.5 * (2 * b[1] + (c[1] - a[1]) * u + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * u * u + (3 * b[1] - a[1] - 3 * c[1] + d[1]) * u * u * u);
}
const STEPS = 120;
const at = (t: number) => ({ x: LEFT + (t / LASTS) * (W - LEFT - RIGHT), y: H - 18 - ((pitchAt(t) - 4) / 14) * (H - 36) });
const PATH = Array.from({ length: STEPS + 1 }, (_, i) => {
  const { x, y } = at((i / STEPS) * LASTS);
  return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
}).join("");

export default function Whistle({ titleId, caption }: { titleId: string; caption: string }) {
  const point = useRef<SVGCircleElement>(null);
  const context = useRef<AudioContext | null>(null);
  const frame = useRef(0);
  const [playing, setPlaying] = useState(false);

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      void context.current?.close();
    },
    []
  );

  const play = () => {
    if (playing) return;
    const ctx = (context.current ??= new AudioContext());
    void ctx.resume();
    const from = ctx.currentTime + 0.05;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, from);
    out.gain.linearRampToValueAtTime(0.07, from + 0.06);
    out.gain.setValueAtTime(0.07, from + LASTS - 0.16);
    out.gain.linearRampToValueAtTime(0, from + LASTS);
    out.connect(ctx.destination);
    // The whistle, and a breath of its octave.
    const curve = Float32Array.from({ length: STEPS + 1 }, (_, i) => (pitchAt((i / STEPS) * LASTS) * 1000) / OCTAVES_DOWN);
    for (const [times, loud] of [[1, 1], [2, 0.12]]) {
      const voice = ctx.createOscillator();
      const level = ctx.createGain();
      level.gain.value = loud;
      voice.frequency.setValueCurveAtTime(curve.map((f) => f * times), from, LASTS);
      voice.connect(level).connect(out);
      voice.start(from);
      voice.stop(from + LASTS + 0.05);
    }
    setPlaying(true);
    const run = () => {
      const t = ctx.currentTime - from;
      if (t >= LASTS) {
        setPlaying(false);
        return;
      }
      const { x, y } = at(Math.max(0, t));
      point.current?.setAttribute("cx", x.toFixed(1));
      point.current?.setAttribute("cy", y.toFixed(1));
      frame.current = requestAnimationFrame(run);
    };
    frame.current = requestAnimationFrame(run);
  };

  return (
    <figure>
      <button type="button" onClick={play} aria-label="Play the whistle" className="group relative block w-full cursor-pointer rounded-2xl text-white">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} className="block h-auto w-full">
          <title id={titleId}>A whistle as a line that rises, falls, rises again and fades.</title>
          {[0.25, 0.5, 0.75].map((y) => (
            <line key={y} x1={LEFT} x2={W - RIGHT} y1={H * y} y2={H * y} stroke="currentColor" strokeOpacity={0.09} strokeDasharray="2 6" vectorEffect="non-scaling-stroke" />
          ))}
          {/* Soft around, clear within: as a voice looks on a spectrogram. */}
          <path d={PATH} fill="none" stroke="var(--color-accent)" strokeOpacity={0.16} strokeWidth={13} strokeLinecap="round" strokeLinejoin="round" />
          <path
            d={PATH}
            pathLength={1}
            fill="none"
            stroke="var(--color-accent-text)"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="whistle-line transition-[stroke] group-hover:stroke-white"
          />
          <circle ref={point} r={6} fill="#fff" className={`transition-opacity duration-300 ${playing ? "opacity-100" : "opacity-0"}`} />
        </svg>
        <span className="absolute bottom-1 right-1 text-[0.8125rem] font-light text-white/70 group-hover:text-white" aria-hidden="true">
          {playing ? "Playing" : "Play"}
        </span>
      </button>
      <figcaption className="mt-4 max-w-[60ch] text-[0.8125rem] font-light leading-relaxed text-white/60">{caption}</figcaption>
    </figure>
  );
}
