// Cartoon sounds, all synthesized: tiptoe plinks, boings, slide whistles, a sad trombone, a grumpy cat.
// Plus a sneaky pizzicato tune that speeds up when a cat gets close.
// Nothing plays before the first tap; muting sticks; a hidden tab is silent.
import { save, store } from './api';

let ac: AudioContext | null = null;
let out: AudioNode | null = null;
let muted = store<boolean>('muted', false);

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  save('muted', m);
  if (m) music.stop();
}

function ctx(): AudioContext | null {
  if (muted) return null;
  if (!ac) {
    try {
      ac = new AudioContext();
      // one gentle limiter so stacked sounds never clip
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      const g = ac.createGain();
      g.gain.value = 0.9;
      comp.connect(g).connect(ac.destination);
      out = comp;
    } catch {
      return null;
    }
  }
  if (ac.state === 'suspended') void ac.resume();
  return ac;
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) void ac?.suspend();
  else if (!muted) void ac?.resume();
});

const env = (a: AudioContext, g: GainNode, t: number, vol: number, attack: number, dur: number) => {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  void a;
};

/** A plain tone with an optional pitch glide. */
function tone(freq: number, dur: number, type: OscillatorType, vol: number, slide = 0, delay = 0) {
  const a = ctx();
  if (!a || !out) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  env(a, g, t, vol, 0.008, dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.03);
}

/** Wooden mallet: a sine with a quiet bright overtone that dies first (marimba / xylophone). */
function mallet(freq: number, vol: number, delay = 0, dur = 0.35) {
  const a = ctx();
  if (!a || !out) return;
  const t = a.currentTime + delay;
  for (const [mul, v, d] of [
    [1, vol, dur],
    [4, vol * 0.35, dur * 0.3],
    [10, vol * 0.08, dur * 0.12],
  ] as const) {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.value = freq * mul;
    env(a, g, t, v, 0.003, d);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + d + 0.02);
  }
}

/** Plucked string (pizzicato): a filtered triangle that snaps shut. */
function pluck(freq: number, vol: number, delay = 0, dur = 0.22, at?: number) {
  const a = ctx();
  if (!a || !out) return;
  const t = at ?? a.currentTime + delay;
  const o = a.createOscillator();
  const f = a.createBiquadFilter();
  const g = a.createGain();
  o.type = 'sawtooth';
  o.frequency.value = freq;
  f.type = 'lowpass';
  f.frequency.setValueAtTime(freq * 8, t);
  f.frequency.exponentialRampToValueAtTime(freq * 1.2, t + dur);
  f.Q.value = 2;
  env(a, g, t, vol, 0.004, dur);
  o.connect(f).connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.03);
}

/** Boing: a spring wobbling its pitch as it settles. */
function boing(freq: number, vol: number, dur = 0.5, delay = 0) {
  const a = ctx();
  if (!a || !out) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const lfo = a.createOscillator();
  const depth = a.createGain();
  const g = a.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq * 0.6, t);
  o.frequency.exponentialRampToValueAtTime(freq, t + 0.05);
  lfo.frequency.setValueAtTime(22, t);
  lfo.frequency.linearRampToValueAtTime(9, t + dur);
  depth.gain.setValueAtTime(freq * 0.35, t);
  depth.gain.exponentialRampToValueAtTime(1, t + dur);
  lfo.connect(depth).connect(o.frequency);
  env(a, g, t, vol, 0.01, dur);
  o.connect(g).connect(out);
  o.start(t);
  lfo.start(t);
  o.stop(t + dur + 0.03);
  lfo.stop(t + dur + 0.03);
}

/** Slide whistle: a breathy sine gliding with a little vibrato. */
function whistle(from: number, to: number, dur: number, vol: number, delay = 0) {
  const a = ctx();
  if (!a || !out) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const lfo = a.createOscillator();
  const depth = a.createGain();
  const g = a.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  lfo.frequency.value = 7;
  depth.gain.value = from * 0.025;
  lfo.connect(depth).connect(o.frequency);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.04);
  g.gain.setValueAtTime(vol, t + dur * 0.8);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  lfo.start(t);
  o.stop(t + dur + 0.03);
  lfo.stop(t + dur + 0.03);
}

/** A buzzy brass note through a mouth-like filter that opens and closes ("wah"). */
function brass(freq: number, dur: number, vol: number, delay = 0, bend = 0) {
  const a = ctx();
  if (!a || !out) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const f = a.createBiquadFilter();
  const g = a.createGain();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(freq, t);
  if (bend) o.frequency.linearRampToValueAtTime(freq + bend, t + dur);
  f.type = 'lowpass';
  f.Q.value = 6;
  f.frequency.setValueAtTime(300, t);
  f.frequency.exponentialRampToValueAtTime(1400, t + dur * 0.35);
  f.frequency.exponentialRampToValueAtTime(350, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.04);
  g.gain.setValueAtTime(vol, t + dur * 0.75);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f).connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.03);
}

/** Cat voice: a sawtooth through two vowel formants sliding "mee-OW" (or a growl). */
function meow(base: number, dur: number, vol: number, angry = false, delay = 0) {
  const a = ctx();
  if (!a || !out) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(base * 0.8, t);
  o.frequency.exponentialRampToValueAtTime(base * (angry ? 1.5 : 1.35), t + dur * 0.35);
  o.frequency.exponentialRampToValueAtTime(base * (angry ? 0.6 : 0.75), t + dur);
  const g = a.createGain();
  env(a, g, t, vol, 0.03, dur);
  for (const [f0, f1, q] of [
    [700, 1100, 8],
    [1600, 2400, 10],
  ] as const) {
    const bp = a.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = q;
    bp.frequency.setValueAtTime(f0 * 0.7, t);
    bp.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.4);
    bp.frequency.exponentialRampToValueAtTime(f0, t + dur);
    o.connect(bp).connect(g);
  }
  if (angry) {
    // throaty rattle
    const lfo = a.createOscillator();
    const d = a.createGain();
    lfo.frequency.value = 38;
    d.gain.value = base * 0.12;
    lfo.connect(d).connect(o.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.03);
  }
  g.connect(out);
  o.start(t);
  o.stop(t + dur + 0.03);
}

function noise(dur: number, vol: number, hp: number, delay = 0, lp = 0) {
  const a = ctx();
  if (!a || !out) return;
  const t = a.currentTime + delay;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
  const s = a.createBufferSource();
  s.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = hp;
  const g = a.createGain();
  g.gain.value = vol;
  let node: AudioNode = s.connect(f);
  if (lp) {
    const l = a.createBiquadFilter();
    l.type = 'lowpass';
    l.frequency.value = lp;
    node = node.connect(l);
  }
  node.connect(g).connect(out);
  s.start(t);
}

let tip = 0;
const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export const sfx = {
  /** tiptoe: two alternating soft plinks */
  step: () => {
    tip ^= 1;
    mallet(tip ? 1568 : 1319, 0.05, 0, 0.12);
  },
  /** waddling with cheese: a low wooden bonk */
  heavy: () => {
    mallet(196, 0.14, 0, 0.25);
    tone(130, 0.12, 'sine', 0.08, -40);
  },
  /** grab: bloop up + sparkle */
  pick: () => {
    tone(330, 0.12, 'sine', 0.12, 500);
    mallet(1760, 0.06, 0.07);
    mallet(2349, 0.05, 0.12);
  },
  /** banked: a happy xylophone run */
  deliver: () => [72, 76, 79, 84].forEach((n, i) => mallet(NOTE(n), 0.12, i * 0.07)),
  /** caught: angry MRROW, then the sad trombone */
  caught: () => {
    meow(420, 0.45, 0.22, true);
    noise(0.18, 0.18, 2500);
    [62, 61, 60].forEach((n, i) => brass(NOTE(n - 12), 0.32, 0.13, 0.5 + i * 0.34));
    brass(NOTE(47), 0.9, 0.13, 1.52, -6);
  },
  /** knocked something: crash + clang + bouncing bits */
  crash: () => {
    noise(0.45, 0.35, 1800);
    mallet(880, 0.08, 0.02, 0.5);
    mallet(1175, 0.06, 0.05, 0.4);
    [0.15, 0.27, 0.36, 0.42].forEach((d, i) => mallet(2000 - i * 180, 0.05 - i * 0.008, d, 0.08));
  },
  /** launched / pebble: boing */
  pop: () => boing(330, 0.16, 0.45),
  /** rewind zip */
  undo: () => {
    whistle(1400, 500, 0.16, 0.06);
  },
  /** clean sweep fanfare */
  win: () => {
    [67, 72, 76].forEach((n, i) => brass(NOTE(n), 0.16, 0.1, i * 0.13));
    brass(NOTE(79), 0.6, 0.12, 0.4);
    [84, 88, 91, 96].forEach((n, i) => mallet(NOTE(n), 0.07, 0.45 + i * 0.06));
  },
  /** mousetrap: SNAP + boing */
  snap: () => {
    noise(0.08, 0.6, 3000);
    tone(1800, 0.05, 'square', 0.07, -1200);
    boing(160, 0.14, 0.5, 0.05);
  },
  /** wheee: slide whistle up then down */
  slide: () => {
    whistle(500, 1500, 0.28, 0.1);
    whistle(1500, 700, 0.22, 0.08, 0.28);
  },
  /** golden cheese: harp glissando + chime */
  golden: () => {
    [72, 76, 79, 83, 84, 88, 91, 95, 96].forEach((n, i) => pluck(NOTE(n), 0.06, i * 0.035, 0.5));
    mallet(NOTE(108), 0.07, 0.36, 0.9);
  },
  /** a sleeping cat wakes: startled yowl + hiss */
  hiss: () => {
    meow(560, 0.38, 0.18, true);
    noise(0.55, 0.2, 3500, 0.3);
  },
  thump: () => tone(70, 0.12, 'sine', 0.12, -20),
  /** sleepy cat snore puff, for the brief */
  snore: () => {
    noise(0.6, 0.08, 200, 0, 900);
    tone(90, 0.6, 'sawtooth', 0.02, -20);
  },
};

// ---- sneaky music: a tiptoeing pizzicato bass, a plinky tune on top, faster with danger
const BASS = [38, -1, 45, -1, 38, -1, 41, 40, 38, -1, 45, -1, 43, 41, 40, -1]; // D minor, sneaky
const BASS2 = [34, -1, 41, -1, 34, -1, 38, 37, 33, -1, 40, -1, 45, 43, 41, -1];
const TUNE = [74, -1, -1, 77, -1, 76, -1, -1, 74, -1, 72, -1, 73, -1, -1, -1];
let timer = 0;
let step = 0;
let nextAt = 0;
let tension = 0;
let bar = 0;

function schedule() {
  const a = ctx();
  if (!a) return;
  const bpm = 100 + tension * 46;
  const dt = 60 / bpm / 2; // eighth notes
  while (nextAt < a.currentTime + 0.2) {
    const i = step % 16;
    const bass = (bar % 4 === 3 ? BASS2 : BASS)[i]!;
    if (bass > 0) pluck(NOTE(bass), 0.11, 0, 0.2, nextAt);
    // the tune comes in every other bar, more often when it's tense
    const tune = TUNE[i]!;
    if (tune > 0 && (bar % 2 === 1 || tension > 0.45)) pluck(NOTE(tune + (tension > 0.7 ? 1 : 0)), 0.045, 0, 0.14, nextAt);
    // tension: a ticking hi plink on every eighth
    if (tension > 0.3 && i % 2 === 1) pluck(NOTE(98), 0.02 + tension * 0.02, 0, 0.05, nextAt);
    nextAt += dt;
    step++;
    if (step % 16 === 0) bar++;
  }
}

export const music = {
  start() {
    const a = ctx();
    if (!a || timer) return;
    nextAt = a.currentTime + 0.1;
    step = 0;
    bar = 0;
    timer = window.setInterval(schedule, 60);
  },
  stop() {
    if (timer) clearInterval(timer);
    timer = 0;
  },
  setTension(v: number) {
    tension = Math.max(0, Math.min(1, v));
  },
};
