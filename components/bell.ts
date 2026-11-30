"use client";

// A zen bell for the start and the end of a focus session, synthesized (no
// file to download): a soft strike, then a singing bowl's inharmonic partials,
// each a close pair that beats slowly, with long decays. It rings through the
// iPhone's silent switch, like a media app, whether the album plays or not. The
// end bell is scheduled on the audio clock when the session starts, so it rings
// on time even in a background tab, where timers are throttled.

let context: AudioContext | null = null;

function getContext() {
  context ??= new AudioContext();
  return context;
}

const BELL_ROOT = 262;
/** Partials of a singing bowl: frequency ratio, loudness, seconds to fade. */
const BELL_PARTIALS: Array<[ratio: number, amplitude: number, decay: number]> = [
  [1, 1, 9],
  [2.71, 0.5, 6],
  [5.15, 0.26, 3.6],
  [8.43, 0.1, 1.9],
];
const BELL_VOLUME = 0.2;

interface Bell {
  at: number;
  nodes: AudioScheduledSourceNode[];
  out: GainNode;
}

let pendingBell: Bell | null = null;

function strikeBell(ctx: AudioContext, at: number): Bell {
  const out = ctx.createGain();
  out.gain.value = BELL_VOLUME;
  out.connect(ctx.destination);
  const nodes: AudioScheduledSourceNode[] = [];
  for (const [ratio, amplitude, decay] of BELL_PARTIALS) {
    // Two close tones per partial: the slow beat of a real bowl.
    for (const detune of [-0.6, 0.6]) {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.frequency.value = BELL_ROOT * ratio + detune * ratio;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(amplitude * 0.5, at + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
      oscillator.connect(gain).connect(out);
      oscillator.start(at);
      oscillator.stop(at + decay + 0.1);
      nodes.push(oscillator);
    }
  }
  // The strike: a short, bright knock of filtered noise.
  const length = Math.floor(ctx.sampleRate * 0.05);
  const noise = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  const knock = ctx.createBufferSource();
  knock.buffer = noise;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 2600;
  band.Q.value = 1.2;
  const knockGain = ctx.createGain();
  knockGain.gain.value = 0.35;
  knock.connect(band).connect(knockGain).connect(out);
  knock.start(at);
  nodes.push(knock);
  return { at, nodes, out };
}

function bellContext() {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = "playback";
  const ctx = getContext();
  void ctx.resume();
  return ctx;
}

/** Rings the bell now. The first time, call it from a click: browsers allow sound only after a gesture. */
export function ringBell() {
  const ctx = bellContext();
  strikeBell(ctx, ctx.currentTime + 0.05);
}

/** Rings the bell `seconds` from now, on the audio clock; replaces any bell already set. */
export function scheduleBell(seconds: number) {
  cancelBell();
  const ctx = bellContext();
  pendingBell = strikeBell(ctx, ctx.currentTime + Math.max(0.05, seconds));
}

/** Calls off a bell that hasn't rung yet (a session stopped early). */
export function cancelBell() {
  const bell = pendingBell;
  pendingBell = null;
  if (!bell || !context || context.currentTime >= bell.at) return;
  for (const node of bell.nodes) {
    try {
      node.stop();
    } catch {
      // Already stopped.
    }
  }
  bell.out.disconnect();
}

/**
 * The session is over: the scheduled bell has rung (or is ringing). If the
 * audio clock fell behind (a suspended page) or none was set (the page was
 * reloaded mid-session), ring it now.
 */
export function finishBell() {
  const bell = pendingBell;
  if (bell && context && context.currentTime >= bell.at - 0.25) {
    pendingBell = null;
    return;
  }
  cancelBell();
  ringBell();
}
