/**
 * Player progress (spec §19), pure. Phase 1 keeps the fields the playable core needs; the store
 * version and `migrations.ts` add the rest of §19 as later phases use them.
 */
import {
  ECONOMY,
  extraPunchSource,
  hintSource,
  winReward,
  type PowerUpSource,
} from '@/config/economy';
import { DEFAULT_HOLE_SHAPE_ID } from '@/render/holeShapes';
import { DEFAULT_SKIN_ID } from '@/render/skins';
import type { Stars } from '@shared/fold';

export const PROGRESS_VERSION = 1;

export interface ProgressState {
  schemaVersion: number;
  /** Local date of the first launch, YYYY-MM-DD. */
  installDate: string;
  lastOpenAt: number;
  lastSeenAt: number;
  sessionCount: number;
  /** Next level to play. */
  level: number;
  stars: Record<number, Stars>;
  /** Solved levels with an album card. */
  album: Record<number, true>;
  coins: number;
  hints: number;
  extraPunches: number;
  ownedSkins: string[];
  activeSkin: string;
  ownedShapes: string[];
  activeShape: string;
  /** Guided levels 1–5 completed. */
  tutorialDone: boolean;
}

export const localDateKey = (now: number): string => {
  const d = new Date(now);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

export function createDefaultProgress(now: number): ProgressState {
  return {
    schemaVersion: PROGRESS_VERSION,
    installDate: localDateKey(now),
    lastOpenAt: now,
    lastSeenAt: now,
    sessionCount: 0,
    level: 1,
    stars: {},
    album: {},
    coins: ECONOMY.startCoins,
    hints: ECONOMY.startHints,
    extraPunches: ECONOMY.startExtraPunches,
    ownedSkins: [DEFAULT_SKIN_ID],
    activeSkin: DEFAULT_SKIN_ID,
    ownedShapes: [DEFAULT_HOLE_SHAPE_ID],
    activeShape: DEFAULT_HOLE_SHAPE_ID,
    tutorialDone: false,
  };
}

export const touchOpen = (state: ProgressState, now: number): ProgressState => ({
  ...state,
  sessionCount: state.sessionCount + 1,
  lastOpenAt: now,
  lastSeenAt: now,
});

export interface WinInput {
  level: number;
  stars: Stars;
  hard: boolean;
}

export interface WinOutcome {
  state: ProgressState;
  coins: number;
  /** Best stars before this win (undefined on the first win). */
  previousStars: Stars | undefined;
}

/** Stars (best kept), album card, coins and the next level, in one update (spec §11). */
export function applyWin(state: ProgressState, win: WinInput): WinOutcome {
  const previousStars = state.stars[win.level];
  const coins = winReward(previousStars, win.stars, win.hard);
  const best = (
    previousStars === undefined ? win.stars : Math.max(previousStars, win.stars)
  ) as Stars;
  return {
    previousStars,
    coins,
    state: {
      ...state,
      stars: { ...state.stars, [win.level]: best },
      album: { ...state.album, [win.level]: true },
      coins: state.coins + coins,
      level: Math.max(state.level, win.level + 1),
      tutorialDone: state.tutorialDone || win.level >= 5,
    },
  };
}

export interface SpendOutcome {
  state: ProgressState;
  source: Exclude<PowerUpSource, 'insufficient'>;
}

/** Takes one hint from stock, otherwise its coin price; null when neither is available. */
export function spendHint(state: ProgressState): SpendOutcome | null {
  const source = hintSource({ coins: state.coins, stock: state.hints });
  if (source === 'stock') return { source, state: { ...state, hints: state.hints - 1 } };
  if (source === 'coins')
    return { source, state: { ...state, coins: state.coins - ECONOMY.hintCost } };
  return null;
}

export type ExtraPunchSpend = SpendOutcome | 'limit' | 'insufficient';

/** Extra Punch: the per-level limit, then stock, then coins (spec §6). */
export function spendExtraPunch(state: ProgressState, usedThisLevel: number): ExtraPunchSpend {
  const source = extraPunchSource({ coins: state.coins, stock: state.extraPunches }, usedThisLevel);
  if (source === 'limit' || source === 'insufficient') return source;
  if (source === 'stock')
    return { source, state: { ...state, extraPunches: state.extraPunches - 1 } };
  return { source, state: { ...state, coins: state.coins - ECONOMY.extraPunchCost } };
}
