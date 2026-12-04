/**
 * Sound effects (spec §17) through `react-native-audio-api` (a Web Audio API on Oboe). One
 * `AudioContext` is created by `initAudio` and kept for the whole session; every effect is decoded
 * once into an `AudioBuffer`, and `playSound` starts a fresh buffer source on the shared output, so
 * effects overlap freely and nothing is pooled.
 *
 * Not `expo-audio`/`expo-av` (spec §17, Pourly baseline §6): on a Xiaomi (Android 15) phone their
 * per-effect players played the first sound silently, lagged ~200 ms, leaked AudioTracks and went
 * silent after 2–3 ads.
 *
 * Lifecycle: the output is suspended (never closed) while the app is in the background, while a
 * full-screen ad is up (`suspendAudio`/`resumeAudio`) and while the Sound toggle is off. An ad is
 * its own Activity, so React Native reports `background`/`active` around it too: an `active` during
 * an ad does not resume, only `resumeAudio` does. Only `shutdownAudio` closes the context.
 *
 * The context uses the media output profile and never requests audio focus (no
 * `observeAudioInterruptions`), so effects mix with other apps, follow media volume and ignore
 * the ring/silent switch: only the in-game Sound toggle (`setSoundEnabled`) mutes them.
 *
 * Nothing here throws: if the context cannot be created or a file cannot be decoded, it logs and
 * the affected sounds become no-ops.
 */
import { AppState, type NativeEventSubscription } from 'react-native';
import { AudioContext, type AudioBuffer } from 'react-native-audio-api';

import { logger } from '@/utils/logger';

export type SoundName =
  | 'crease'
  | 'fold'
  | 'punch'
  | 'chips'
  | 'unfold'
  | 'win'
  | 'star'
  | 'error'
  | 'undo'
  | 'tap'
  | 'coin';

export const SOUND_NAMES: readonly SoundName[] = [
  'crease',
  'fold',
  'punch',
  'chips',
  'unfold',
  'win',
  'star',
  'error',
  'undo',
  'tap',
  'coin',
];

/**
 * Playback rates for the three win stars: one rising-ping file played a major triad apart (root,
 * major third, fifth). Rate shifts pitch because buffer sources default to no pitch correction.
 */
export const STAR_RATES: readonly [number, number, number] = [1, 2 ** (4 / 12), 2 ** (7 / 12)];

const SOURCES: Readonly<Record<SoundName, number>> = {
  crease: require('../../assets/sounds/crease.wav'),
  fold: require('../../assets/sounds/fold.wav'),
  punch: require('../../assets/sounds/punch.wav'),
  chips: require('../../assets/sounds/chips.wav'),
  unfold: require('../../assets/sounds/unfold.wav'),
  win: require('../../assets/sounds/win.wav'),
  star: require('../../assets/sounds/star.wav'),
  error: require('../../assets/sounds/error.wav'),
  undo: require('../../assets/sounds/undo.wav'),
  tap: require('../../assets/sounds/tap.wav'),
  coin: require('../../assets/sounds/coin.wav'),
};

/** Playback rates outside this range are clamped (they would be inaudible or aliased). */
const MIN_RATE = 0.25;
const MAX_RATE = 4;

let context: AudioContext | null = null;
let buffers: Partial<Record<SoundName, AudioBuffer>> = {};
let initPromise: Promise<void> | null = null;
let appStateSubscription: NativeEventSubscription | null = null;
/** The in-game Sound toggle. */
let enabled = true;
/** Set by `suspendAudio` (a full-screen ad is up) until `resumeAudio`. */
let suspendedByCaller = false;
/** The app is in the background (or an ad Activity covers it). */
let inBackground = false;

/** Transitions run one at a time, so a quick suspend + resume cannot land out of order. */
let transitions: Promise<void> = Promise.resolve();

const shouldRun = (): boolean => enabled && !suspendedByCaller && !inBackground;

/**
 * Brings the output to the wanted state (running only while sound is on, the game is in front and
 * no ad is up). Resolves when that transition has finished; never rejects.
 */
const syncOutput = (): Promise<void> => {
  const ctx = context;
  if (ctx === null) return transitions;
  transitions = transitions.then(async () => {
    // Read the wanted state when the transition runs: earlier queued calls may be stale.
    if (context !== ctx || ctx.state === 'closed') return;
    const wanted = shouldRun() ? 'running' : 'suspended';
    // Not skipped when it looks like a no-op: repeating a transition is harmless.
    try {
      await (wanted === 'running' ? ctx.resume() : ctx.suspend());
    } catch (error: unknown) {
      logger.warn(`Audio ${wanted} transition failed`, error);
    }
  });
  return transitions;
};

const decodeAll = async (ctx: AudioContext): Promise<void> => {
  const results = await Promise.allSettled(
    SOUND_NAMES.map(async (name) => {
      // A `require`d asset: decoded from the Metro URL in dev and from the APK's raw resource in
      // release builds.
      const buffer = await ctx.decodeAudioData(SOURCES[name]);
      if (context === ctx) buffers[name] = buffer;
    }),
  );
  results.forEach((result, i) => {
    if (result.status === 'rejected') {
      logger.warn(`Sound ${SOUND_NAMES[i]} could not be decoded`, result.reason);
    }
  });
};

const onAppStateChange = (state: string): void => {
  if (state === 'background') inBackground = true;
  else if (state === 'active') inBackground = false;
  else return;
  void syncOutput();
};

/**
 * Creates the audio context, follows the app state and decodes every effect once. Safe to call
 * more than once (later calls return the first call's promise). Never rejects.
 */
export const initAudio = (): Promise<void> => {
  if (initPromise !== null) return initPromise;
  inBackground = AppState.currentState === 'background';
  appStateSubscription = AppState.addEventListener('change', onAppStateChange);
  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioContext({ androidOutputProfile: 'media' });
  } catch (error: unknown) {
    logger.warn('Audio context could not be created; sound is off for this session', error);
  }
  context = ctx;
  if (ctx === null) {
    initPromise = Promise.resolve();
    return initPromise;
  }
  // Start (or hold) the output now, so the first effect is not delayed by opening the stream.
  void syncOutput();
  initPromise = decodeAll(ctx).catch((error: unknown) => {
    logger.warn('Audio decoding failed', error);
  });
  return initPromise;
};

/**
 * Plays an effect on a new buffer source. `rate` changes speed and pitch (the win stars play one
 * ping at `STAR_RATES`). No-op when sound is off, audio is suspended or in the background, or the
 * effect is not decoded (yet). Never throws.
 */
export const playSound = (name: SoundName, opts?: { rate?: number }): void => {
  const ctx = context;
  if (ctx === null || !shouldRun()) return;
  const buffer = buffers[name];
  if (buffer === undefined) return;
  const rate = opts?.rate ?? 1;
  try {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    if (rate !== 1 && Number.isFinite(rate)) {
      source.playbackRate.value = Math.min(MAX_RATE, Math.max(MIN_RATE, rate));
    }
    source.connect(ctx.destination);
    source.start();
  } catch (error: unknown) {
    logger.warn(`Sound ${name} failed`, error);
  }
};

/** Follows the in-game Sound toggle: off mutes every effect and suspends the output. */
export const setSoundEnabled = (on: boolean): void => {
  if (enabled === on) return;
  enabled = on;
  void syncOutput();
};

/** Suspends the output and mutes `playSound` until `resumeAudio` (used around full-screen ads). */
export const suspendAudio = (): Promise<void> => {
  suspendedByCaller = true;
  return syncOutput();
};

/**
 * Undoes `suspendAudio`. The context and buffers were kept, so the next effect sounds at once
 * (effects cut by the ad are not replayed). The ad's Activity has closed, so the app is in front
 * again even if no `active` event has arrived yet.
 */
export const resumeAudio = (): Promise<void> => {
  suspendedByCaller = false;
  if (AppState.currentState !== 'background') inBackground = false;
  return syncOutput();
};

/** Stops following the app state, drops the buffers and closes the context. Never rejects. */
export const shutdownAudio = async (): Promise<void> => {
  appStateSubscription?.remove();
  appStateSubscription = null;
  initPromise = null;
  buffers = {};
  suspendedByCaller = false;
  const ctx = context;
  context = null;
  // Let a queued transition finish first, so it does not run against a closing context.
  await transitions;
  if (ctx === null || ctx.state === 'closed') return;
  try {
    await ctx.close();
  } catch (error: unknown) {
    logger.warn('Audio context close failed', error);
  }
};
