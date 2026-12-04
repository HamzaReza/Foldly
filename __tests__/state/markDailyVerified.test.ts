import { createDefaultProgress, markDailyVerified } from '../../src/state/progressModel';
import { useProgressStore } from '../../src/state/progressStore';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const NOW = Date.UTC(2026, 11, 5, 12);

describe('markDailyVerified', () => {
  const state = {
    ...createDefaultProgress(NOW),
    dailyHistory: {
      '2026-12-04': { actions: 6, stars: 3 as const, verified: false },
      '2026-12-05': { actions: 4, stars: 3 as const, verified: true },
    },
  };

  test('verifies an unverified record and keeps everything else', () => {
    const next = markDailyVerified(state, '2026-12-04');
    expect(next.dailyHistory['2026-12-04']).toEqual({ actions: 6, stars: 3, verified: true });
    expect(next.dailyHistory['2026-12-05']).toBe(state.dailyHistory['2026-12-05']);
  });

  test('no record or already verified: the same state', () => {
    expect(markDailyVerified(state, '2026-12-01')).toBe(state);
    expect(markDailyVerified(state, '2026-12-05')).toBe(state);
  });

  test('the store action', () => {
    useProgressStore.setState(state);
    useProgressStore.getState().markDailyVerified('2026-12-04');
    expect(useProgressStore.getState().dailyHistory['2026-12-04']?.verified).toBe(true);
  });
});
