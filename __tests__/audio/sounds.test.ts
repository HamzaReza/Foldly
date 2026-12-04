import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const SOUNDS_DIR = join(ROOT, 'assets', 'sounds');
const SAMPLE_RATE = 44_100;

/** RMS targets in dBFS: must match `SOUNDS` in scripts/generate-sounds.mjs. */
const TARGETS_DB: Record<string, number> = {
  crease: -18,
  fold: -16,
  punch: -16,
  chips: -26,
  unfold: -16,
  win: -16,
  star: -16,
  error: -19,
  undo: -17,
  tap: -18,
  coin: -16,
};
const NAMES = Object.keys(TARGETS_DB);

const readSamples = (bytes: Buffer): Float64Array => {
  const count = bytes.readUInt32LE(40) / 2;
  const samples = new Float64Array(count);
  for (let i = 0; i < count; i += 1) samples[i] = bytes.readInt16LE(44 + i * 2) / 32_767;
  return samples;
};

describe('sound effects', () => {
  it('ships exactly the effects the audio service loads', () => {
    expect(readdirSync(SOUNDS_DIR).sort()).toEqual(NAMES.map((name) => `${name}.wav`).sort());
  });

  it.each(NAMES)('%s.wav is a valid 16-bit PCM mono 44.1 kHz WAV', (name) => {
    const bytes = readFileSync(join(SOUNDS_DIR, `${name}.wav`));
    expect(bytes.toString('ascii', 0, 4)).toBe('RIFF');
    expect(bytes.toString('ascii', 8, 12)).toBe('WAVE');
    expect(bytes.toString('ascii', 12, 16)).toBe('fmt ');
    expect(bytes.readUInt32LE(16)).toBe(16);
    expect(bytes.readUInt16LE(20)).toBe(1); // PCM
    expect(bytes.readUInt16LE(22)).toBe(1); // mono
    expect(bytes.readUInt32LE(24)).toBe(SAMPLE_RATE);
    expect(bytes.readUInt32LE(28)).toBe(SAMPLE_RATE * 2);
    expect(bytes.readUInt16LE(32)).toBe(2);
    expect(bytes.readUInt16LE(34)).toBe(16);
    expect(bytes.toString('ascii', 36, 40)).toBe('data');
    const dataBytes = bytes.readUInt32LE(40);
    expect(bytes.readUInt32LE(4)).toBe(36 + dataBytes);
    expect(bytes.length).toBe(44 + dataBytes);
  });

  it.each(NAMES)('%s.wav is at least 60 ms, under 80 KB and silent at both ends', (name) => {
    const bytes = readFileSync(join(SOUNDS_DIR, `${name}.wav`));
    const samples = readSamples(bytes);
    expect((samples.length / SAMPLE_RATE) * 1000).toBeGreaterThanOrEqual(60);
    expect(bytes.length).toBeLessThan(80 * 1024);
    expect(samples[0]).toBe(0);
    expect(samples[samples.length - 1]).toBe(0);
  });

  it.each(NAMES)('%s.wav is levelled by RMS (±1.5 dB) with a peak of at most 0.9', (name) => {
    const samples = readSamples(readFileSync(join(SOUNDS_DIR, `${name}.wav`)));
    let peak = 0;
    let sumSquares = 0;
    for (const value of samples) {
      peak = Math.max(peak, Math.abs(value));
      sumSquares += value * value;
    }
    const rmsDb = 20 * Math.log10(Math.sqrt(sumSquares / samples.length));
    expect(Math.abs(rmsDb - (TARGETS_DB[name] ?? 0))).toBeLessThanOrEqual(1.5);
    expect(peak).toBeLessThanOrEqual(0.9);
  });

  it('regenerates byte-identical files', () => {
    const out = mkdtempSync(join(tmpdir(), 'foldly-sounds-'));
    try {
      const run = spawnSync(process.execPath, [join(ROOT, 'scripts', 'generate-sounds.mjs')], {
        env: { ...process.env, SOUNDS_OUT_DIR: out },
        encoding: 'utf8',
      });
      expect(run.stderr).toBe('');
      expect(run.status).toBe(0);
      for (const name of NAMES) {
        const fresh = readFileSync(join(out, `${name}.wav`));
        expect(fresh.equals(readFileSync(join(SOUNDS_DIR, `${name}.wav`)))).toBe(true);
      }
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});
