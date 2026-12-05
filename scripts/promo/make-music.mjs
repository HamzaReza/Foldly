/**
 * Synthesises an original, royalty-free, light and bouncy music bed for the Foldly promo as a
 * 48 kHz stereo 16-bit WAV: soft pad, FM "paper bell" melody with an echo, off-beat chord plinks,
 * a round bass, kick, finger snaps and a ticking hat, with a paper-swish riser into the groove and
 * a rolled D major chord ringing out at the end. No samples, no downloads; the noise is seeded, so
 * every run writes the same file.
 *
 * Usage: node make-music.mjs <out.wav> <durationSeconds>
 */
import { Buffer } from 'node:buffer';
import { writeFileSync } from 'node:fs';

const [, , OUT = 'music.wav', DUR_ARG = '32'] = process.argv;
const SR = 48000;
const DUR = Number(DUR_ARG);
const N = Math.ceil(SR * DUR);
const L = new Float32Array(N);
const R = new Float32Array(N);
const TAU = Math.PI * 2;

const BPM = 120;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
const STEP = BEAT / 2;

const midi = (m) => 440 * 2 ** ((m - 69) / 12);

/** D major, I – V – vi – IV: D, A, Bm, G (bass root, chord tones). */
const CHORDS = [
  { root: 50, tones: [62, 66, 69, 74] },
  { root: 45, tones: [61, 64, 69, 73] },
  { root: 47, tones: [62, 66, 71, 74] },
  { root: 43, tones: [62, 67, 71, 74] },
];
/** Two four-bar phrases of eighth notes (null = rest); the second answers the first. */
const PHRASES = [
  [
    [74, null, 78, 81, null, 78, 76, 74],
    [76, null, 73, 76, null, 81, null, 76],
    [78, null, 74, 78, null, 83, 81, 78],
    [79, null, 78, 76, null, 74, 76, null],
  ],
  [
    [81, null, 78, 74, null, 78, 81, 83],
    [85, null, 81, 76, null, 73, 76, null],
    [83, null, 78, 74, null, 78, 83, 86],
    [83, 81, 79, 78, null, 76, null, null],
  ],
];

let seed = 0xf01d1e;
const noise = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2_147_483_648 - 1;
};

/** Mixes `fn(t)` into the bed from `start` for `len` seconds, equal-power panned. */
const add = (start, len, fn, pan = 0, gain = 1) => {
  const s0 = Math.max(0, Math.floor(start * SR));
  const s1 = Math.min(N, Math.floor((start + len) * SR));
  const gl = gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const gr = gain * Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = s0; i < s1; i += 1) {
    const v = fn((i - s0) / SR);
    L[i] += v * gl;
    R[i] += v * gr;
  }
};

/** FM bell: a sine carrier with a 3.5× modulator whose index decays fast, a clear glassy ping. */
const bell =
  (f, decay = 4) =>
  (t) =>
    Math.min(1, t / 0.004) *
    Math.exp(-t * decay) *
    Math.sin(TAU * f * t + 2.2 * Math.exp(-t * 14) * Math.sin(TAU * f * 3.5 * t));

/** A short, soft "plink" for the off-beat chords: a few odd harmonics, quickly damped. */
const plink = (f) => (t) =>
  Math.min(1, t / 0.003) *
  Math.exp(-t * 16) *
  (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * f * 3 * t) + 0.12 * Math.sin(TAU * f * 5 * t));

const kick = (t) => Math.exp(-t * 12) * Math.sin(TAU * (48 + 90 * Math.exp(-t * 40)) * t);

/** Finger snap: two-pole band-passed noise around 2.4 kHz with a sharp click. */
const snap = () => {
  let y1 = 0;
  let y2 = 0;
  const w = (TAU * 2400) / SR;
  const r = 0.93;
  return (t) => {
    const y = noise() + 2 * r * Math.cos(w) * y1 - r * r * y2;
    y2 = y1;
    y1 = y;
    return (Math.exp(-t * 38) + 0.8 * Math.exp(-Math.abs(t - 0.008) * 400)) * y * 0.12;
  };
};

/** Ticking hat: high-passed noise, very short. */
const hat = (decay) => {
  let lp = 0;
  return (t) => {
    const n = noise();
    lp = lp * 0.5 + n * 0.5;
    return Math.exp(-t * decay) * (n - lp);
  };
};

/** Paper swish riser: noise through a band-pass that sweeps up over `len` seconds. */
const swish = (len) => {
  let y1 = 0;
  let y2 = 0;
  return (t) => {
    const p = t / len;
    const w = (TAU * (600 + 3400 * p * p)) / SR;
    const r = 0.96;
    const y = noise() + 2 * r * Math.cos(w) * y1 - r * r * y2;
    y2 = y1;
    y1 = y;
    return y * 0.04 * p * p * Math.min(1, (len - t) / 0.05);
  };
};

const bars = Math.ceil(DUR / BAR) + 1;
/** The last ~3.6 s: drums stop and a rolled tonic chord rings out. */
const endStart = DUR - 3.6;

// Riser into bar 1, where the groove starts.
add(BAR - 1.2, 1.2, swish(1.2), 0, 1);

for (let b = 0; b < bars; b += 1) {
  const t0 = b * BAR;
  if (t0 > DUR) break;
  const isEnd = t0 >= endStart - 0.01;
  const chord = isEnd ? CHORDS[0] : CHORDS[b % CHORDS.length];
  const padLen = isEnd ? DUR - t0 + 0.1 : BAR + 0.8;

  // Soft pad: two slightly detuned sines per tone, slow swell.
  for (const [k, note] of chord.tones.entries()) {
    const f = midi(note - 12);
    add(
      t0,
      padLen,
      (t) => {
        const env = Math.min(1, t / 0.5) * Math.min(1, Math.max(0, (padLen - t) / 0.8));
        return env * (0.5 * Math.sin(TAU * f * t) + 0.4 * Math.sin(TAU * f * 1.004 * t + 1));
      },
      (k - 1.5) * 0.45,
      0.035,
    );
  }

  if (isEnd) {
    // Rolled D major, bright and slow to decay, over a low D.
    for (const [k, note] of [62, 66, 69, 74, 78, 81].entries()) {
      add(t0 + k * 0.07, DUR - t0, bell(midi(note + 12), 1.1), (k - 2.5) * 0.25, 0.05);
    }
    add(t0, DUR - t0, (t) => Math.exp(-t * 1.2) * Math.sin(TAU * midi(38) * t), 0, 0.16);
    continue;
  }

  if (b === 0) {
    // Intro bar: a rising bell arpeggio over the pad.
    for (let s = 0; s < 8; s += 1) {
      const note = chord.tones[s % 4] + (s >= 4 ? 12 : 0);
      add(t0 + s * STEP, 1.2, bell(midi(note + 12), 5), s % 2 ? 0.35 : -0.35, 0.04);
    }
    continue;
  }

  // Bass: root on 1, root on the "and" of 2, fifth on 3, octave on the "and" of 4.
  const root = midi(chord.root - 12);
  for (const [beat, f, len] of [
    [0, root, BEAT * 1.2],
    [1.5, root, BEAT * 0.5],
    [2, root * 1.5, BEAT],
    [3.5, root * 2, BEAT * 0.5],
  ]) {
    add(
      t0 + beat * BEAT,
      len,
      (t) =>
        Math.min(1, t / 0.006) *
        Math.exp(-t * 2.6) *
        Math.min(1, (len - t) / 0.03) *
        (Math.sin(TAU * f * t) +
          0.25 * Math.sin(TAU * f * 2 * t) +
          0.08 * Math.sin(TAU * f * 3 * t)),
      0,
      0.17,
    );
  }

  // Off-beat chord plinks, spread across the stereo field.
  for (let s = 1; s < 8; s += 2) {
    for (const [k, note] of chord.tones.slice(1).entries()) {
      add(t0 + s * STEP, 0.3, plink(midi(note)), (k - 1) * 0.5, 0.022);
    }
  }

  // Melody from bar 2, with a quieter echo a dotted eighth later on the other side.
  if (b >= 2) {
    const phrase = PHRASES[Math.floor((b - 2) / 4) % PHRASES.length];
    for (const [s, note] of phrase[(b - 2) % 4].entries()) {
      if (note === null) continue;
      const st = t0 + s * STEP;
      add(st, 1.0, bell(midi(note), 4.5), -0.12, 0.07);
      add(st + STEP * 1.5, 1.0, bell(midi(note), 5), 0.4, 0.022);
    }
  }

  // Drums: kick on 1 and 3 (plus a pickup on the "and" of 4 every other bar), snaps on 2 and 4,
  // hat on every eighth with the off-beats accented.
  for (const beat of b % 2 ? [0, 2, 3.5] : [0, 2]) {
    add(t0 + beat * BEAT, 0.35, kick, 0, beat === 3.5 ? 0.16 : 0.26);
  }
  for (const beat of [1, 3]) add(t0 + beat * BEAT, 0.18, snap(), 0.1, 0.5);
  for (let s = 0; s < 8; s += 1)
    add(t0 + s * STEP, 0.06, hat(s % 2 ? 55 : 80), 0.3, s % 2 ? 0.03 : 0.016);
}

// Gentle soft clip, then normalise to a fixed peak (the final level is set in build-promo.sh).
let peak = 0;
for (let i = 0; i < N; i += 1) {
  L[i] = Math.tanh(L[i] * 1.2);
  R[i] = Math.tanh(R[i] * 1.2);
  peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
}
const g = 0.7 / (peak || 1);
const buf = Buffer.alloc(44 + N * 4);
buf.write('RIFF', 0);
buf.writeUInt32LE(36 + N * 4, 4);
buf.write('WAVE', 8);
buf.write('fmt ', 12);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20);
buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24);
buf.writeUInt32LE(SR * 4, 28);
buf.writeUInt16LE(4, 32);
buf.writeUInt16LE(16, 34);
buf.write('data', 36);
buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i += 1) {
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * g)) * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * g)) * 32767), 46 + i * 4);
}
writeFileSync(OUT, buf);
console.log(`wrote ${OUT} (${DUR}s)`);
