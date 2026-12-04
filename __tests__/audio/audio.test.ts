import { AppState } from 'react-native';

interface FakeSource {
  buffer: unknown;
  playbackRate: { value: number };
  connect: jest.Mock;
  start: jest.Mock;
}

interface FakeContext {
  state: string;
  options: unknown;
  destination: object;
  sources: FakeSource[];
  decodeAudioData: jest.Mock;
  createBufferSource: jest.Mock;
  resume: jest.Mock;
  suspend: jest.Mock;
  close: jest.Mock;
}

const mockContexts: FakeContext[] = [];
let mockFailConstruction = false;
/** The next context's first decode rejects. */
let mockFailDecodeOnce = false;

jest.mock('react-native-audio-api', () => ({
  AudioContext: jest.fn((options: unknown) => {
    if (mockFailConstruction) throw new Error('no output device');
    const ctx: FakeContext = {
      state: 'suspended',
      options,
      destination: {},
      sources: [],
      decodeAudioData: jest.fn((asset: unknown) => {
        if (mockFailDecodeOnce) {
          mockFailDecodeOnce = false;
          return Promise.reject(new Error('unsupported or invalid audio format'));
        }
        return Promise.resolve({ asset });
      }),
      createBufferSource: jest.fn(() => {
        const source: FakeSource = {
          buffer: null,
          playbackRate: { value: 1 },
          connect: jest.fn(),
          start: jest.fn(),
        };
        ctx.sources.push(source);
        return source;
      }),
      resume: jest.fn(() => {
        ctx.state = 'running';
        return Promise.resolve();
      }),
      suspend: jest.fn(() => {
        ctx.state = 'suspended';
        return Promise.resolve();
      }),
      close: jest.fn(() => {
        ctx.state = 'closed';
        return Promise.resolve();
      }),
    };
    mockContexts.push(ctx);
    return ctx;
  }),
}));

// eslint-disable-next-line import/first
import {
  initAudio,
  playSound,
  resumeAudio,
  setSoundEnabled,
  shutdownAudio,
  SOUND_NAMES,
  STAR_RATES,
  suspendAudio,
} from '@/services/audio';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const current = (): FakeContext => mockContexts[mockContexts.length - 1]!;
const emitAppState = (state: string): void => {
  const calls = (AppState.addEventListener as jest.Mock).mock.calls;
  (calls[calls.length - 1]?.[1] as (s: string) => void)(state);
};

beforeEach(async () => {
  await shutdownAudio();
  mockContexts.length = 0;
  mockFailConstruction = false;
  jest.spyOn(AppState, 'addEventListener');
  (AppState as { currentState: string }).currentState = 'active';
  setSoundEnabled(true);
  await initAudio();
  await flush();
});

afterAll(() => shutdownAudio());

describe('audio service', () => {
  it('creates one media-profile context, decodes all 11 effects once and starts the output', async () => {
    expect(mockContexts).toHaveLength(1);
    const ctx = current();
    expect(ctx.options).toEqual({ androidOutputProfile: 'media' });
    expect(SOUND_NAMES).toHaveLength(11);
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(11);
    expect(ctx.state).toBe('running');
    await initAudio();
    expect(mockContexts).toHaveLength(1);
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(11);
  });

  it('plays each effect on a new buffer source connected to the destination', () => {
    const ctx = current();
    playSound('fold');
    playSound('fold');
    expect(ctx.sources).toHaveLength(2);
    for (const source of ctx.sources) {
      expect(source.buffer).toBeTruthy();
      expect(source.connect).toHaveBeenCalledWith(ctx.destination);
      expect(source.start).toHaveBeenCalledTimes(1);
    }
    expect(ctx.sources[0]!.buffer).toBe(ctx.sources[1]!.buffer);
  });

  it('applies the playback rate for the three stars and clamps bad rates', () => {
    const ctx = current();
    STAR_RATES.forEach((rate) => playSound('star', { rate }));
    playSound('star', { rate: 100 });
    playSound('star', { rate: Number.NaN });
    expect(ctx.sources.map((s) => s.playbackRate.value)).toEqual([...STAR_RATES, 4, 1]);
    expect(STAR_RATES[0]).toBeLessThan(STAR_RATES[1]);
    expect(STAR_RATES[1]).toBeLessThan(STAR_RATES[2]);
  });

  it('is silent and suspended while the Sound toggle is off', async () => {
    const ctx = current();
    setSoundEnabled(false);
    await flush();
    playSound('tap');
    expect(ctx.sources).toHaveLength(0);
    expect(ctx.state).toBe('suspended');
    setSoundEnabled(true);
    await flush();
    playSound('tap');
    expect(ctx.sources).toHaveLength(1);
    expect(ctx.state).toBe('running');
  });

  it('suspends in the background and resumes when active', async () => {
    const ctx = current();
    emitAppState('background');
    await flush();
    expect(ctx.state).toBe('suspended');
    playSound('tap');
    expect(ctx.sources).toHaveLength(0);
    emitAppState('active');
    await flush();
    expect(ctx.state).toBe('running');
    playSound('tap');
    expect(ctx.sources).toHaveLength(1);
  });

  it('stays suspended through an ad until resumeAudio, keeping the same context', async () => {
    const ctx = current();
    await suspendAudio();
    expect(ctx.state).toBe('suspended');
    emitAppState('background');
    emitAppState('active');
    await flush();
    expect(ctx.state).toBe('suspended');
    playSound('win');
    expect(ctx.sources).toHaveLength(0);
    await resumeAudio();
    expect(ctx.state).toBe('running');
    playSound('win');
    expect(ctx.sources).toHaveLength(1);
    expect(mockContexts).toHaveLength(1);
    expect(ctx.close).not.toHaveBeenCalled();
  });

  it('closes the context only on shutdown, after which playSound is a no-op', async () => {
    const ctx = current();
    await shutdownAudio();
    expect(ctx.close).toHaveBeenCalledTimes(1);
    playSound('coin');
    expect(ctx.sources).toHaveLength(0);
  });

  it('never throws when the context cannot be created or a play fails', async () => {
    await shutdownAudio();
    mockFailConstruction = true;
    await expect(initAudio()).resolves.toBeUndefined();
    expect(() => playSound('punch')).not.toThrow();
    await expect(suspendAudio()).resolves.toBeUndefined();
    await expect(resumeAudio()).resolves.toBeUndefined();

    await shutdownAudio();
    mockFailConstruction = false;
    await initAudio();
    await flush();
    current().createBufferSource.mockImplementation(() => {
      throw new Error('native failure');
    });
    expect(() => playSound('punch')).not.toThrow();
  });

  it('skips an effect that fails to decode and plays the rest', async () => {
    await shutdownAudio();
    mockFailDecodeOnce = true;
    await expect(initAudio()).resolves.toBeUndefined();
    await flush();
    const ctx = current();
    SOUND_NAMES.forEach((name) => playSound(name));
    expect(ctx.sources).toHaveLength(SOUND_NAMES.length - 1);
  });
});
