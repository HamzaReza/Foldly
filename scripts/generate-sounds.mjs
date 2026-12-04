/**
 * Synthesizes Foldly's sound effects (spec §17) as 16-bit PCM mono 44.1 kHz WAV files in
 * `assets/sounds/`. Pure Node: no downloads, no dependencies. Every noise source is a seeded PRNG,
 * so running the script twice produces byte-identical files.
 *
 * Effects are levelled by loudness (RMS over the whole file, padding included), not by peak, with
 * a peak ceiling of 0.9. The targets live in `SOUNDS` below; `__tests__/audio/sounds.test.ts`
 * checks every file against the same table, so change both together.
 *
 * Usage: `yarn gen:sounds` (`SOUNDS_OUT_DIR` redirects the output, used by the determinism test).
 */
import { Buffer } from 'node:buffer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SAMPLE_RATE = 44_100;
const MAX_BYTES = 80 * 1024;
/** react-native-audio-api's decoder rejects very short WAVs (a 30 ms file failed): pad to this. */
const MIN_MS = 60;
/** Highest allowed peak (fraction of full scale) after loudness matching. */
const PEAK_CEILING = 0.9;
/** The script fails if a peak-capped effect lands further than this below its RMS target. */
const MAX_RMS_SHORTFALL_DB = 0.5;
const TAU = Math.PI * 2;

const OUT_DIR =
  process.env.SOUNDS_OUT_DIR ??
  join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sounds');

/** mulberry32: deterministic noise in [-1, 1). */
const createNoise = (seed) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2_147_483_648 - 1;
  };
};

const sampleCount = (ms) => Math.round((SAMPLE_RATE * ms) / 1000);

/** Raised-cosine 0→1 ramp, clamped. */
const smooth = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x)));

/**
 * Attack/release envelope so a voice starts and ends at silence (no clicks); `decayMs` adds an
 * exponential fall (time constant in ms) on top.
 */
const envelope = (index, total, { attackMs = 4, releaseMs = 15, decayMs = 0 } = {}) => {
  const attack = smooth(index / Math.max(1, sampleCount(attackMs)));
  const release = smooth((total - 1 - index) / Math.max(1, sampleCount(releaseMs)));
  const decay = decayMs > 0 ? Math.exp(-((index / SAMPLE_RATE) * 1000) / decayMs) : 1;
  return attack * release * decay;
};

/** Sine oscillator with a per-sample frequency (phase accumulated, so sweeps stay smooth). */
const createOscillator = (startPhase = 0) => {
  let phase = startPhase;
  return (frequency) => {
    phase += (TAU * frequency) / SAMPLE_RATE;
    if (phase > TAU) phase -= TAU;
    return Math.sin(phase);
  };
};

/** Two-pole resonant band-pass (RBJ cookbook, constant 0 dB peak gain), per-sample coefficients. */
const createBandPass = () => {
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  return (input, center, q) => {
    const w0 = (TAU * center) / SAMPLE_RATE;
    const alpha = Math.sin(w0) / (2 * q);
    const a0 = 1 + alpha;
    const output =
      (alpha / a0) * input -
      (alpha / a0) * x2 -
      ((-2 * Math.cos(w0)) / a0) * y1 -
      ((1 - alpha) / a0) * y2;
    x2 = x1;
    x1 = input;
    y2 = y1;
    y1 = output;
    return output;
  };
};

/** One-pole low-pass (cutoff in Hz). */
const createLowPass = () => {
  let y = 0;
  return (input, cutoff) => {
    const a = 1 - Math.exp((-TAU * cutoff) / SAMPLE_RATE);
    y += a * (input - y);
    return y;
  };
};

const render = (ms, voice) => {
  const total = sampleCount(ms);
  const samples = new Float64Array(total);
  for (let i = 0; i < total; i += 1) samples[i] = voice(i, total, i / SAMPLE_RATE);
  return samples;
};

/** crease: a soft paper tick (band-passed noise burst on a short 2.2 kHz body), 70 ms. */
const crease = () => {
  const noise = createNoise(0xc4ea5e);
  const filter = createBandPass();
  const body = createOscillator();
  return render(70, (i, total) => {
    const env = envelope(i, total, { attackMs: 1, releaseMs: 20, decayMs: 14 });
    return env * (0.8 * filter(noise(), 3000, 1.2) + 0.45 * body(2200));
  });
};

/**
 * Paper swish: noise through a band-pass whose centre sweeps up and back down, with a slow
 * attack and a long, gentle fade.
 */
const swish = (ms, seed) => {
  const noise = createNoise(seed);
  const filter = createBandPass();
  const lowPass = createLowPass();
  const flutter = createNoise(seed ^ 0x5a5a);
  let flutterLevel = 0;
  return render(ms, (i, total) => {
    const progress = i / total;
    const center = 900 + 1700 * Math.sin(Math.PI * Math.min(1, progress * 1.25));
    // Slowly varying grain so the swish sounds like paper rather than steady hiss.
    flutterLevel += 0.002 * (flutter() - flutterLevel);
    const grain = 1 + 1.2 * flutterLevel;
    // Gentle saturation trims the rare noise peaks, so the swish reaches its loudness target
    // under the peak ceiling.
    const hiss = Math.tanh(3 * filter(noise(), center, 0.9) * grain) / 3;
    const soft = lowPass(hiss, 5000);
    const attack = smooth(progress / 0.18);
    const fade = (1 - progress) ** 1.1;
    return envelope(i, total, { attackMs: 2, releaseMs: 30 }) * attack * fade * soft;
  });
};

/** fold: filtered-noise paper swish with a gentle fade, 380 ms (FOLD_MS is 420). */
const fold = () => swish(380, 0xf01d);

/** unfold: the paper swish reversed (swells, then ends), 320 ms (UNFOLD_STEP_MS is 360). */
const unfold = () => swish(320, 0x7f01d).reverse();

/** punch: a short click-pop (noise transient + falling 180 Hz thump) with a faint 3.1 kHz ring. */
const punch = () => {
  const noise = createNoise(0x9c4);
  const filter = createBandPass();
  const thump = createOscillator();
  const ring = createOscillator();
  const ringOvertone = createOscillator();
  return render(150, (i, total, t) => {
    const clickEnv = Math.exp((-t * 1000) / 4);
    const click = 0.55 * clickEnv * filter(noise(), 2400, 0.8);
    const popEnv = Math.exp((-t * 1000) / 38);
    const pop = 0.85 * popEnv * thump(180 - 70 * Math.min(1, t / 0.05));
    const ringEnv = Math.exp((-t * 1000) / 45) * smooth(t / 0.004);
    const metal = 0.12 * ringEnv * (ring(3150) + 0.6 * ringOvertone(4730));
    return envelope(i, total, { attackMs: 0.5, releaseMs: 30 }) * (click + pop + metal);
  });
};

/** chips: very quiet patter of 7 paper dots landing, 260 ms (seeded times and pitches). */
const chips = () => {
  const noise = createNoise(0xc41b5);
  const place = createNoise(0xd075);
  const filter = createBandPass();
  const dots = Array.from({ length: 7 }, (_, n) => ({
    start: sampleCount(12 + n * 30 + 10 * place()),
    center: 3600 + 900 * place(),
    level: 0.7 + 0.3 * place(),
  }));
  return render(260, (i, total) => {
    let excite = 0;
    let center = 3600;
    for (const dot of dots) {
      if (i < dot.start) continue;
      const local = (i - dot.start) / SAMPLE_RATE;
      if (local > 0.02) continue;
      excite += dot.level * Math.exp((-local * 1000) / 5);
      center = dot.center;
    }
    return (
      envelope(i, total, { attackMs: 1, releaseMs: 20 }) * filter(noise() * excite, center, 1.4)
    );
  });
};

/** Plays `notes` (Hz) one after another, `stepMs` apart, each ringing with a soft decay. */
const chime = (notes, stepMs, totalMs, { decayMs, partials }) => {
  const voices = notes.map(() => partials.map(() => createOscillator()));
  const step = sampleCount(stepMs);
  return render(totalMs, (i, total) => {
    let value = 0;
    notes.forEach((frequency, n) => {
      const start = n * step;
      if (i < start) return;
      const local = i - start;
      const env = envelope(local, total - start, { attackMs: 5, releaseMs: 40, decayMs });
      partials.forEach(([ratio, level], p) => {
        value += env * level * voices[n][p](frequency * ratio);
      });
    });
    return value * envelope(i, total, { attackMs: 2, releaseMs: 60 });
  });
};

/** win: warm 3-note chime (C5–E5–G5, soft 2nd/3rd partials), 800 ms. */
const win = () =>
  chime([523.25, 659.25, 783.99], 110, 800, {
    decayMs: 260,
    partials: [
      [1, 1],
      [2, 0.28],
      [3, 0.08],
    ],
  });

/**
 * star: a rising ping (sweeps up a fourth in 25 ms, then rings), 280 ms. One file, played at three
 * playback rates for the three stars (`STAR_RATES` in `src/services/audio.ts`).
 */
const star = () => {
  const osc = createOscillator();
  const shimmer = createOscillator();
  return render(280, (i, total, t) => {
    const frequency = 1046.5 * (1 + (4 / 3 - 1) * smooth(t / 0.025));
    const env = envelope(i, total, { attackMs: 3, releaseMs: 40, decayMs: 95 });
    return env * (osc(frequency) + 0.18 * shimmer(frequency * 2.01));
  });
};

/** error: soft low buzz (odd harmonics of 150 Hz, low-passed, slight wobble), 170 ms. */
const error = () => {
  const harmonics = [1, 3, 5, 7].map(() => createOscillator());
  const lowPass = createLowPass();
  return render(170, (i, total, t) => {
    const frequency = 150 * (1 + 0.015 * Math.sin(TAU * 16 * t));
    let value = 0;
    harmonics.forEach((osc, n) => {
      const order = 2 * n + 1;
      value += osc(frequency * order) / order;
    });
    return envelope(i, total, { attackMs: 8, releaseMs: 45 }) * lowPass(value, 1200);
  });
};

/** undo: a soft falling blip (760 → 470 Hz), 140 ms. */
const undo = () => {
  const osc = createOscillator();
  const overtone = createOscillator();
  return render(140, (i, total, t) => {
    const frequency = 760 - 290 * smooth(t / 0.1);
    const env = envelope(i, total, { attackMs: 4, releaseMs: 35, decayMs: 70 });
    return env * (osc(frequency) + 0.2 * overtone(frequency * 2));
  });
};

/** tap: a short UI click (~30 ms of sound; padded with silence to 60 ms). */
const tap = () => {
  const noise = createNoise(0x7a9);
  const filter = createBandPass();
  const osc = createOscillator();
  return render(30, (i, total) => {
    const env = envelope(i, total, { attackMs: 1, releaseMs: 10, decayMs: 8 });
    return env * (0.6 * filter(noise(), 3200, 1.5) + 0.7 * osc(1800));
  });
};

/** coin: bright two-step ping (B5 then E6, phase-continuous), 380 ms. */
const coin = () => {
  const osc = createOscillator();
  const shimmer = createOscillator();
  const switchAt = sampleCount(70);
  return render(380, (i, total) => {
    const env = envelope(i, total, { attackMs: 2, releaseMs: 40, decayMs: 130 });
    const frequency = i < switchAt ? 987.77 : 1318.51;
    return env * (osc(frequency) + 0.2 * shimmer(frequency * 2));
  });
};

/**
 * [name, builder, RMS target in dBFS]. One level (−16) for game effects; the softer UI sounds and
 * the error buzz sit lower, and the chips patter (layered under the punch) is deliberately quiet.
 */
const SOUNDS = [
  ['crease', crease, -18],
  ['fold', fold, -16],
  ['punch', punch, -16],
  ['chips', chips, -26],
  ['unfold', unfold, -16],
  ['win', win, -16],
  ['star', star, -16],
  ['error', error, -19],
  ['undo', undo, -17],
  ['tap', tap, -18],
  ['coin', coin, -16],
];

/** Appends trailing silence up to `MIN_MS`. */
const padToMinimum = (samples) => {
  const total = sampleCount(MIN_MS);
  if (samples.length >= total) return samples;
  const out = new Float64Array(total);
  out.set(samples);
  return out;
};

const measure = (samples) => {
  let peak = 0;
  let sumSquares = 0;
  for (const value of samples) {
    peak = Math.max(peak, Math.abs(value));
    sumSquares += value * value;
  }
  return { peak, rms: Math.sqrt(sumSquares / Math.max(1, samples.length)) };
};

const toDb = (value) => 20 * Math.log10(value);

/**
 * Scales a (padded) sound to an RMS loudness in dBFS, with the gain capped so the peak never
 * exceeds `PEAK_CEILING`. Throws when the cap would leave it audibly short of its target.
 */
const normalize = (name, samples, rmsDb) => {
  const { peak, rms } = measure(samples);
  if (rms === 0 || peak === 0) throw new Error(`${name} is silent`);
  const gain = Math.min(10 ** (rmsDb / 20) / rms, PEAK_CEILING / peak);
  const shortfall = rmsDb - toDb(rms * gain);
  if (shortfall > MAX_RMS_SHORTFALL_DB) {
    throw new Error(`${name}: peak ceiling leaves it ${shortfall.toFixed(2)} dB under target`);
  }
  return samples.map((value) => value * gain);
};

const encodeWav = (samples) => {
  const dataBytes = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataBytes);
  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataBytes, 40);
  samples.forEach((value, index) => {
    const clamped = Math.max(-1, Math.min(1, value));
    buffer.writeInt16LE(Math.round(clamped * 32_767), 44 + index * 2);
  });
  return buffer;
};

mkdirSync(OUT_DIR, { recursive: true });
for (const [name, build, rmsDb] of SOUNDS) {
  const samples = normalize(name, padToMinimum(build()), rmsDb);
  const bytes = encodeWav(samples);
  if (bytes.length >= MAX_BYTES) {
    throw new Error(`${name}.wav is ${bytes.length} bytes (limit ${MAX_BYTES})`);
  }
  writeFileSync(join(OUT_DIR, `${name}.wav`), bytes);
  const { peak, rms } = measure(samples);
  const ms = ((samples.length / SAMPLE_RATE) * 1000).toFixed(0);
  console.log(
    `${`${name}.wav`.padEnd(11)} ${ms.padStart(4)} ms  RMS ${toDb(rms).toFixed(1)} dBFS ` +
      `(target ${rmsDb})  peak ${peak.toFixed(2)}  ${bytes.length} bytes`,
  );
}
