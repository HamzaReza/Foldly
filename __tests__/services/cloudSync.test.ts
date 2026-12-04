import AsyncStorage from '@react-native-async-storage/async-storage';

import { CLOUD_PUSH_INTERVAL_MS, STORAGE_KEYS } from '../../src/config/constants';
import { toCloudSave, type CloudSaveDoc } from '../../src/services/cloudSave';
import {
  forgetBaseline,
  parseBaselines,
  resetCloudSyncForTests,
  startCloudSync,
  suspendCloudSync,
  resumeCloudSync,
  syncNow,
  syncedChanged,
} from '../../src/services/cloudSync';
import { useAccountStore } from '../../src/state/accountStore';
import { createDefaultProgress, type ProgressState } from '../../src/state/progressModel';
import { pickProgress, useProgressStore } from '../../src/state/progressStore';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

interface FakeDb {
  docs: Map<string, Record<string, unknown>>;
  /** Runs inside the transaction, after the read (simulates play during the write). */
  duringWrite: (() => void) | null;
  fail: Error | null;
}

const mockDb: FakeDb = { docs: new Map(), duringWrite: null, fail: null };
const mockAuth: { currentUser: { uid: string; email: string; emailVerified: boolean } | null } = {
  currentUser: null,
};

jest.mock('../../src/services/firebase', () => ({
  getFirebase: () => ({ db: mockDb, auth: mockAuth }),
}));

jest.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  serverTimestamp: () => 'SERVER_TIME',
  runTransaction: async (
    fake: FakeDb,
    fn: (tx: {
      get: (path: string) => Promise<{ exists: () => boolean; data: () => unknown }>;
      set: (path: string, data: Record<string, unknown>) => void;
    }) => Promise<unknown>,
  ) => {
    if (fake.fail !== null) throw fake.fail;
    const writes: [string, Record<string, unknown>][] = [];
    const result = await fn({
      get: async (path) => {
        const data = fake.docs.get(path);
        return { exists: () => data !== undefined, data: () => data };
      },
      set: (path, data) => {
        writes.push([path, data]);
      },
    });
    fake.duringWrite?.();
    for (const [path, data] of writes) fake.docs.set(path, data);
    return result;
  },
}));

const UID = 'u1';
const NOW = Date.UTC(2026, 11, 5, 12);

const local = (over: Partial<ProgressState> = {}): ProgressState => ({
  ...createDefaultProgress(NOW),
  installDate: '2026-11-01',
  ...over,
});

const saveDoc = (over: Partial<ProgressState>): Record<string, unknown> => ({
  ...toCloudSave(local(over), null),
  updatedAt: 'earlier',
});

const stored = (): CloudSaveDoc => mockDb.docs.get(`users/${UID}`) as unknown as CloudSaveDoc;

function signIn(): void {
  mockAuth.currentUser = { uid: UID, email: 'ada@example.com', emailVerified: true };
}

beforeEach(async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  resetCloudSyncForTests();
  mockDb.docs.clear();
  mockDb.duringWrite = null;
  mockDb.fail = null;
  mockAuth.currentUser = null;
  await AsyncStorage.clear();
  useProgressStore.setState(local());
  useAccountStore.setState({ status: 'guest', user: null, syncState: 'idle', lastSyncAt: null });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('syncNow', () => {
  test('does nothing for a guest', async () => {
    await expect(syncNow()).resolves.toBe(false);
    expect(mockDb.docs.size).toBe(0);
  });

  test('first sync with no cloud save writes this phone’s progress', async () => {
    signIn();
    useProgressStore.setState({ level: 9, coins: 240 });
    await expect(syncNow()).resolves.toBe(true);
    const doc = stored();
    expect(doc.progress.level).toBe(9);
    expect(doc.progress.coins).toBe(240);
    expect(doc.email).toBe('ada@example.com');
    expect((doc as unknown as { updatedAt: string }).updatedAt).toBe('SERVER_TIME');
    expect(useAccountStore.getState().syncState).toBe('idle');
    expect(useAccountStore.getState().lastSyncAt).not.toBeNull();
    expect(parseBaselines(await AsyncStorage.getItem(STORAGE_KEYS.syncBaselines))[UID]?.coins).toBe(
      240,
    );
  });

  test('pulls and merges an existing save, then uses the baseline next time', async () => {
    signIn();
    mockDb.docs.set(`users/${UID}`, saveDoc({ level: 30, coins: 900, stars: { 29: 3 } }));
    useProgressStore.setState({ level: 4, coins: 150 });
    await syncNow();
    let s = useProgressStore.getState();
    // No baseline yet: the higher balance, never the sum.
    expect([s.level, s.coins, s.stars[29]]).toEqual([30, 900, 3]);
    expect(stored().progress.coins).toBe(900);

    // Spend 100 here while another device adds 50 to the cloud save.
    useProgressStore.setState({ coins: 800 });
    mockDb.docs.set(`users/${UID}`, saveDoc({ level: 30, coins: 950, stars: { 29: 3 } }));
    await syncNow();
    s = useProgressStore.getState();
    expect(s.coins).toBe(850);
    expect(stored().progress.coins).toBe(850);
  });

  test('play during the write is kept and marked for the next push', async () => {
    jest.useFakeTimers();
    try {
      signIn();
      mockDb.docs.set(`users/${UID}`, saveDoc({ coins: 500, level: 20 }));
      useProgressStore.setState({ coins: 100 });
      mockDb.duringWrite = () => {
        useProgressStore.setState({ coins: 130, level: 21 });
      };
      await syncNow();
      const s = useProgressStore.getState();
      // 500 from the save + 30 earned while the write was in flight.
      expect([s.coins, s.level]).toEqual([530, 21]);
      expect(stored().progress.coins).toBe(500);
    } finally {
      jest.useRealTimers();
    }
  });

  test('a save from a newer client is never merged or overwritten', async () => {
    signIn();
    const newer = { saveVersion: 99, progressVersion: 9, progress: { level: 1 } };
    mockDb.docs.set(`users/${UID}`, newer);
    useProgressStore.setState({ level: 12 });
    await expect(syncNow()).resolves.toBe(false);
    expect(mockDb.docs.get(`users/${UID}`)).toBe(newer);
    expect(useProgressStore.getState().level).toBe(12);
    expect(useAccountStore.getState().syncState).toBe('error');
    // Blocked for this account from now on.
    await expect(syncNow()).resolves.toBe(false);
  });

  test('a failure reports error and leaves progress alone', async () => {
    signIn();
    mockDb.fail = new Error('offline');
    useProgressStore.setState({ coins: 333 });
    await expect(syncNow()).resolves.toBe(false);
    expect(useAccountStore.getState().syncState).toBe('error');
    expect(useProgressStore.getState().coins).toBe(333);
  });

  test('suspended (account deletion) means no write', async () => {
    signIn();
    await suspendCloudSync();
    await expect(syncNow()).resolves.toBe(false);
    expect(mockDb.docs.size).toBe(0);
    resumeCloudSync();
    await expect(syncNow()).resolves.toBe(true);
  });

  test('forgetBaseline drops one account', async () => {
    signIn();
    await syncNow();
    await forgetBaseline(UID);
    expect(parseBaselines(await AsyncStorage.getItem(STORAGE_KEYS.syncBaselines))).toEqual({});
  });
});

describe('scheduling', () => {
  let stop: () => void;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
    stop = startCloudSync();
  });

  afterEach(() => {
    stop();
    jest.useRealTimers();
  });

  test('sign-in pulls at once; later changes push at most once per interval', async () => {
    signIn();
    useAccountStore.setState({
      status: 'signedIn',
      user: { uid: UID, displayName: 'Ada', email: null, photoURL: null },
    });
    await jest.advanceTimersByTimeAsync(0);
    expect(stored().progress.coins).toBe(useProgressStore.getState().coins);

    useProgressStore.setState({ coins: 1 });
    useProgressStore.setState({ coins: 2 });
    await jest.advanceTimersByTimeAsync(CLOUD_PUSH_INTERVAL_MS - 1000);
    expect(stored().progress.coins).not.toBe(2);
    await jest.advanceTimersByTimeAsync(1000);
    expect(stored().progress.coins).toBe(2);
  });

  test('device-only changes do not push', () => {
    const before = pickProgress(useProgressStore.getState());
    expect(syncedChanged({ ...before, coins: before.coins + 1 }, before)).toBe(true);
    useProgressStore.getState().markSeen(NOW + 5);
    expect(syncedChanged(pickProgress(useProgressStore.getState()), before)).toBe(false);
  });
});

describe('parseBaselines', () => {
  test('keeps well-formed entries only', () => {
    expect(
      parseBaselines(
        JSON.stringify({
          a: { coins: 1, hints: 2, extraPunches: 3 },
          b: { coins: -1, hints: 2, extraPunches: 3 },
          c: 'x',
        }),
      ),
    ).toEqual({ a: { coins: 1, hints: 2, extraPunches: 3 } });
    expect(parseBaselines('{')).toEqual({});
    expect(parseBaselines(null)).toEqual({});
  });
});
