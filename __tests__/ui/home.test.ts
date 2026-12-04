import type { GameSnapshot } from '../../src/game/controller';
import { homePlayState, inProgressLevel, rewardLines } from '../../src/ui/home/homeModel';
import { launchedIntoRoute } from '../../src/ui/home/launch';

const snap = (level: number, actions: number): GameSnapshot => ({
  level,
  extraPunches: 0,
  log: Array.from({ length: actions }, () => ['h'] as GameSnapshot['log'][number]),
});

describe('inProgressLevel', () => {
  it('is null without a snapshot or with an empty log', () => {
    expect(inProgressLevel(null, 5)).toBeNull();
    expect(inProgressLevel(snap(5, 0), 5)).toBeNull();
  });

  it('returns an unlocked level with actions', () => {
    expect(inProgressLevel(snap(5, 2), 5)).toBe(5);
    expect(inProgressLevel(snap(3, 1), 5)).toBe(3);
  });

  it('ignores a snapshot of a locked or invalid level', () => {
    expect(inProgressLevel(snap(6, 1), 5)).toBeNull();
    expect(inProgressLevel(snap(0, 1), 5)).toBeNull();
  });
});

describe('homePlayState', () => {
  it('plays the next level when nothing is in progress', () => {
    expect(homePlayState(null, 7)).toEqual({ playResumes: false, bannerLevel: null });
  });

  it('lets Play resume the next level in progress', () => {
    expect(homePlayState(7, 7)).toEqual({ playResumes: true, bannerLevel: null });
  });

  it('shows a banner for an earlier level in progress', () => {
    expect(homePlayState(3, 7)).toEqual({ playResumes: false, bannerLevel: 3 });
  });
});

describe('rewardLines', () => {
  it('lists the non-empty parts, coins first', () => {
    expect(rewardLines({ coins: 150, hints: 3, extraPunches: 3 })).toEqual([
      { key: 'home.rewardCoins', count: 150 },
      { key: 'home.rewardHints', count: 3 },
      { key: 'home.rewardExtraPunches', count: 3 },
    ]);
    expect(rewardLines({ coins: 0, hints: 1, extraPunches: 0 })).toEqual([
      { key: 'home.rewardHints', count: 1 },
    ]);
    expect(rewardLines({ coins: 0, hints: 0, extraPunches: 0 })).toEqual([]);
  });
});

describe('launchedIntoRoute', () => {
  it('is false for a plain launch', () => {
    expect(launchedIntoRoute(null)).toBe(false);
    expect(launchedIntoRoute('')).toBe(false);
    expect(launchedIntoRoute('foldly://')).toBe(false);
    expect(launchedIntoRoute('foldly:///')).toBe(false);
    expect(launchedIntoRoute('http://192.168.1.5:8081')).toBe(false);
    expect(launchedIntoRoute('http://192.168.1.5:8081/--/')).toBe(false);
  });

  it('is true for a link to another screen', () => {
    expect(launchedIntoRoute('foldly://daily')).toBe(true);
    expect(launchedIntoRoute('foldly:///album?x=1')).toBe(true);
    expect(launchedIntoRoute('http://192.168.1.5:8081/--/levels')).toBe(true);
  });

  it('unwraps a dev-client launch URL', () => {
    const wrapped = `foldly://expo-development-client/?url=${encodeURIComponent(
      'http://10.0.0.5:8081/--/themes',
    )}`;
    expect(launchedIntoRoute(wrapped)).toBe(true);
    const plain = `foldly://expo-development-client/?url=${encodeURIComponent('http://10.0.0.5:8081')}`;
    expect(launchedIntoRoute(plain)).toBe(false);
  });
});
