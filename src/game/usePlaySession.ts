/**
 * One level of play (spec §11): owns the pure controller game, the input gate (queue length 1
 * while an animation runs), the hint and stuck searches, and the win flow. Every committed action
 * updates React state once, persists the debounced snapshot and starts one UI-thread animation;
 * sounds start at the matching animation moment and haptics stay on the tap (spec §17).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { ECONOMY, type Reward } from '@/config/economy';
import { makeConfetti, MAX_CONFETTI } from '@/render/Confetti';
import {
  BOARD_MODE_FOLD,
  BOARD_MODE_PUNCH,
  useBoardAnimator,
  type GuideMark,
} from '@/render/boardValues';
import {
  cellHit,
  computePlayLayout,
  creaseHit,
  decodeCrease,
  encodeCrease,
  NO_CREASE,
  type Insets,
  type PlayLayout,
} from '@/render/layout';
import { buildFoldStep, buildGeometry, type Particle } from '@/render/scene';
import {
  FOLD_MS,
  FOLD_SOUND_START_MS,
  PARTICLE_MS,
  punchTimeline,
  scaled,
  UNFOLD_STEP_MS,
  WIN_HOLD_MS,
} from '@/render/timings';
import { noteLevelWonForAds } from '@/services/ads';
import { track } from '@/services/analytics';
import { playSound } from '@/services/audio';
import { hapticCrease, hapticError, hapticFold, hapticPunch, hapticWin } from '@/services/haptics';
import { reviewAfterWin } from '@/services/review';
import { selectDailySnapshotFor, useGameStore } from '@/state/gameStore';
import { useProgressStore } from '@/state/progressStore';
import {
  createState,
  foldState,
  MAX_REPLAY_ACTIONS,
  type FoldAction,
  type GameAction,
  type Level,
  type Side,
  type Stars,
} from '@shared/fold';

import {
  addExtraPunch,
  canAddExtraPunch,
  createGame,
  currentStars,
  foldsOnBoard,
  fold,
  InputGate,
  punch,
  punchRefusal,
  quickStuckReason,
  recordHint,
  restart,
  restoreGame,
  snapshotOf,
  undo,
  usedPowerUp,
  actionCount,
  type Game,
  type GameInput,
  type StuckReason,
} from './controller';
import { SKIP_AFTER_MS, SKIP_AFTER_RESTARTS } from './adScheduler';
import type { AlbumChapterReward } from './chapters';
import {
  hintFromResult,
  repeatHint,
  startSlicedSearch,
  type ShownHint,
  type SlicedSearch,
} from './hints';
import { getDailyLevel, isDailyScorable } from './dailySeed';
import { getLevel, prefetchLevel } from './levels';
import {
  modeFor,
  preselectedCrease,
  tutorialView,
  type PlayMode,
  type TutorialView,
} from './playView';
import { isTutorialLevel, type TutorialCaption } from './tutorial';

export type { PlayMode } from './playView';

export type { StuckReason } from './controller';

export interface StuckState {
  kind: 'stuck';
  reason: StuckReason;
}

export type PlayOverlay =
  | { kind: 'none' }
  | { kind: 'pause' }
  | StuckState
  | {
      kind: 'coins';
      item: 'hint' | 'extraPunch';
      price: number;
      /** The stuck overlay it was opened from; closing the coins dialog returns to it. */
      back: StuckState | null;
    }
  | {
      kind: 'win';
      stars: Stars;
      coins: number;
      actions: number;
      /** Chapter albums this win completed (from `recordWin`), shown on the win overlay. */
      albumRewards: AlbumChapterReward[];
    }
  /** The daily puzzle was solved: scored (coins, streak, chest) or unscored practice. */
  | {
      kind: 'dailyWin';
      stars: Stars;
      actions: number;
      scored: boolean;
      /** Practice because the attempt ran past the leaderboard's replay limit. */
      overLimit: boolean;
      coins: number;
      /** The streak after this win (unchanged for practice). */
      streak: number;
      chest: Reward | null;
    }
  /** Restart after a hint or Extra Punch in this attempt; Cancel returns to `back`. */
  | { kind: 'confirmRestart'; back: PlayOverlay }
  /** "Skip this level?" with its rewarded ad (spec §11). */
  | { kind: 'skipLevel' };

export type ToastKey =
  | 'hint.searching'
  | 'hint.exhausted'
  | 'hint.capped'
  | 'actions.extraPunchLimit'
  | 'actions.extraPunchAdded'
  | 'daily.overLimit'
  | 'ads.notReady';

export interface Toast {
  id: number;
  key: ToastKey;
  params?: Record<string, number>;
}

export interface PlaySessionOptions {
  width: number;
  height: number;
  insets: Insets;
  reducedMotion: boolean;
  high: boolean;
  /** The level to open (resumes its snapshot when one matches). */
  initialLevel: number;
  /**
   * Plays the daily puzzle of this date instead of `initialLevel` (resumes today's daily in
   * progress). Fixed for the session: a daily stays a daily (practice after it was scored).
   */
  daily?: string | null;
}

/** The daily puzzle's `Game.levelNumber`: outside 1–5, so it never shows the guided steps. */
export const DAILY_LEVEL_NUMBER = 0;

const PARTICLES_HIGH = 8;
const PARTICLES_LOW = 5;

const holesOf = (g: Game): number[] => Array.from(g.state.holed);

function particlesFor(count: number, cell: number, seed: number): Particle[] {
  const out: Particle[] = [];
  let s = seed >>> 0;
  const rand = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * (i + rand() * 0.6)) / count;
    const speed = cell * (0.35 + 0.35 * rand());
    out.push({
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed * 0.6,
      radius: Math.max(1.5, cell * (0.06 + 0.03 * rand())),
    });
  }
  return out;
}

interface OpeningState {
  game: Game;
  view: TutorialView;
  mode: PlayMode;
  /** Level 1 pre-selects the correct crease (spec §11). */
  selected: number;
}

/** A fresh or resumed daily: no Extra Punches in the Daily, so its snapshot is only the log. */
function openingDaily(dateKey: string, resume: boolean): Game {
  const level = getDailyLevel(dateKey);
  const saved = resume ? selectDailySnapshotFor(dateKey)(useGameStore.getState()) : null;
  const restored =
    saved !== null
      ? restoreGame(DAILY_LEVEL_NUMBER, level, {
          level: DAILY_LEVEL_NUMBER,
          extraPunches: 0,
          log: saved.log,
        })
      : null;
  return restored ?? createGame(DAILY_LEVEL_NUMBER, level);
}

function openingState(levelNumber: number, resume: boolean, daily: string | null): OpeningState {
  let game: Game;
  if (daily !== null) {
    game = openingDaily(daily, resume);
  } else {
    const level = getLevel(levelNumber);
    const snapshot = useGameStore.getState().snapshot;
    const restored = resume && snapshot !== null ? restoreGame(levelNumber, level, snapshot) : null;
    game = restored ?? createGame(levelNumber, level);
  }
  const view = tutorialView(game);
  return {
    game,
    view,
    mode: modeFor(game, view) ?? 'fold',
    selected: preselectedCrease(game, view),
  };
}

export function usePlaySession(options: PlaySessionOptions) {
  const { width, height, insets, reducedMotion, high, initialLevel } = options;
  const [dailyKey] = useState<string | null>(options.daily ?? null);
  const animator = useBoardAnimator();
  const [gate] = useState(() => new InputGate());
  const [opening] = useState(() => openingState(initialLevel, true, dailyKey));
  const epoch = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const searches = useRef<SlicedSearch[]>([]);
  /** The last paid hint and the board it was for (states are immutable, so identity is exact). */
  const lastHint = useRef<ShownHint | null>(null);

  const [game, setGame] = useState<Game>(opening.game);
  const gameRef = useRef(game);
  const [mode, setModeState] = useState<PlayMode>(opening.mode);
  const [selected, setSelectedState] = useState(opening.selected);
  const [guide, setGuideState] = useState<GuideMark | null>(opening.view.guide);
  const [caption, setCaption] = useState<TutorialCaption | null>(opening.view.caption);
  const [overlay, setOverlay] = useState<PlayOverlay>({ kind: 'none' });
  const [toast, setToast] = useState<Toast | null>(null);
  const [hintBusy, setHintBusy] = useState(false);
  /** Restarts of the level on the board, and whether the player has looked stuck long enough. */
  const restarts = useRef(0);
  const [stuckLong, setStuckLong] = useState(false);

  const optionsRef = useRef({ width, height, insets, reducedMotion, high });
  useEffect(() => {
    optionsRef.current = { width, height, insets, reducedMotion, high };
  }, [width, height, insets, reducedMotion, high]);

  const layoutFor = useCallback(
    (level: Level): PlayLayout =>
      computePlayLayout(
        optionsRef.current.width,
        optionsRef.current.height,
        optionsRef.current.insets,
        level.w,
        level.h,
      ),
    [],
  );
  const layout = useMemo(
    () => computePlayLayout(width, height, insets, game.level.w, game.level.h),
    [width, height, insets, game.level.w, game.level.h],
  );
  const layoutRef = useRef(layout);
  useEffect(() => {
    layoutRef.current = layout;
  }, [layout]);

  const later = useCallback((ms: number, run: () => void) => {
    timers.current.push(setTimeout(run, ms));
  }, []);

  /** Stops timers, searches and animations of the previous action or level. */
  const cancelPending = useCallback(() => {
    epoch.current += 1;
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
    for (const s of searches.current) s.cancel();
    searches.current = [];
    setHintBusy(false);
  }, []);

  const showToast = useCallback((key: ToastKey, params?: Record<string, number>) => {
    setToast((prev) => ({ id: (prev?.id ?? 0) + 1, key, params }));
  }, []);

  const setSelected = useCallback(
    (code: number) => {
      setSelectedState(code);
      animator.setSelected(code);
    },
    [animator],
  );

  const setGuide = useCallback(
    (mark: GuideMark | null) => {
      setGuideState(mark);
      animator.setGuide(mark);
    },
    [animator],
  );

  const setMode = useCallback(
    (next: PlayMode) => {
      setModeState(next);
      animator.setMode(next === 'fold' ? BOARD_MODE_FOLD : BOARD_MODE_PUNCH);
    },
    [animator],
  );

  /** Guided levels always show the guide for the next solver action; others clear it. */
  const applyView = useCallback(
    (view: TutorialView) => {
      setCaption(view.caption);
      setGuide(view.guide);
    },
    [setGuide],
  );

  /** Persists the game in progress (the daily into its own slot), or drops it once won. */
  const persist = useCallback(
    (next: Game) => {
      const store = useGameStore.getState();
      if (dailyKey !== null) {
        // An untouched daily (just opened, or restarted) is not a game to resume: a cold start
        // or the Daily screen's Resume would otherwise reopen an empty practice board.
        if (next.won || next.log.length === 0) store.clearDailySnapshot();
        else store.saveDailySnapshot({ dateKey: dailyKey, log: [...next.log] });
      } else if (next.won) store.clearSnapshot();
      else store.saveSnapshot(snapshotOf(next));
    },
    [dailyKey],
  );

  const commit = useCallback(
    (next: Game) => {
      const before = gameRef.current.log.length;
      gameRef.current = next;
      setGame(next);
      persist(next);
      // A scorable daily that just ran past the leaderboard's replay limit turns into practice:
      // say so once, at the crossing (spec §20: the server rejects longer replays).
      if (
        dailyKey !== null &&
        before <= MAX_REPLAY_ACTIONS &&
        next.log.length > MAX_REPLAY_ACTIONS &&
        isDailyScorable(useProgressStore.getState(), dailyKey)
      ) {
        showToast('daily.overLimit', { max: MAX_REPLAY_ACTIONS });
      }
    },
    [dailyKey, persist, showToast],
  );

  /** Refreshes the guide and caption, and moves the toolbar to the mode the next step needs. */
  const afterAction = useCallback(
    (g: Game) => {
      const view = tutorialView(g);
      applyView(view);
      const next = modeFor(g, view);
      if (next !== null) setMode(next);
    },
    [applyView, setMode],
  );

  /** Shows a game on the board: the resting stack plus the guide and selection. */
  const presentGame = useCallback(
    (g: Game, nextLayout: PlayLayout) => {
      layoutRef.current = nextLayout;
      animator.showStatic(buildGeometry(g.state, nextLayout), holesOf(g));
    },
    [animator],
  );

  const openLevel = useCallback(
    (levelNumber: number, resume: boolean) => {
      cancelPending();
      gate.reset();
      animator.cancelAll();
      animator.setBusy(false);
      if (levelNumber !== gameRef.current.levelNumber) {
        restarts.current = 0;
        setStuckLong(false);
      }
      const next = openingState(levelNumber, resume, dailyKey);
      commit(next.game);
      presentGame(next.game, layoutFor(next.game.level));
      setOverlay({ kind: 'none' });
      setMode(next.mode);
      applyView(next.view);
      setSelected(next.selected);
    },
    [
      animator,
      applyView,
      cancelPending,
      commit,
      dailyKey,
      gate,
      layoutFor,
      presentGame,
      setMode,
      setSelected,
    ],
  );

  // Mount: the opening state is already in React state; mirror it onto the board's shared values.
  useEffect(() => {
    presentGame(opening.game, layoutFor(opening.game.level));
    animator.setGuide(opening.view.guide);
    animator.setSelected(opening.selected);
    animator.setMode(opening.mode === 'fold' ? BOARD_MODE_FOLD : BOARD_MODE_PUNCH);
    if (!opening.game.won) persist(opening.game);
    return cancelPending;
  }, [animator, cancelPending, layoutFor, opening, persist, presentGame]);

  // Two minutes on one level (restarts included) also offers Skip level (spec §11).
  const levelNumber = game.levelNumber;
  useEffect(() => {
    if (dailyKey !== null) return;
    const timer = setTimeout(() => setStuckLong(true), SKIP_AFTER_MS);
    return () => clearTimeout(timer);
  }, [dailyKey, levelNumber]);

  useEffect(() => {
    if (dailyKey === null) track('level_start', { level: levelNumber });
    else track('daily_started', { date: dailyKey });
  }, [dailyKey, levelNumber]);

  useEffect(() => {
    if (caption !== null) track('tutorial_step', { level: levelNumber, step: caption });
  }, [caption, levelNumber]);

  // The window or insets changed (portrait-locked, so rarely): redraw the resting stack.
  useEffect(() => {
    if (gate.isBusy) return;
    const g = gameRef.current;
    animator.showStatic(buildGeometry(g.state, layout), holesOf(g));
  }, [layout, animator, gate]);

  const processRef = useRef<(input: GameInput) => void>(() => undefined);

  const submit = useCallback(
    (input: GameInput) => {
      const now = gate.submit(input);
      if (now !== null) processRef.current(now);
    },
    [gate],
  );

  const endAnimation = useCallback(() => {
    animator.setBusy(false);
    const next = gate.finish();
    if (next !== null) processRef.current(next);
  }, [animator, gate]);

  const beginAnimation = useCallback(() => {
    gate.start();
    animator.setBusy(true);
  }, [animator, gate]);

  /** Background proof after a punch: shows the stuck overlay only when exhausted (never guesses). */
  const checkStuck = useCallback((g: Game) => {
    if (g.won) return;
    const quick = quickStuckReason(g);
    if (quick !== null) {
      track('level_stuck', { level: g.levelNumber, reason: quick });
      setOverlay({ kind: 'stuck', reason: quick });
      return;
    }
    const token = epoch.current;
    const search = startSlicedSearch(g);
    searches.current.push(search);
    search.promise.then((result) => {
      if (result === null || token !== epoch.current) return;
      if (result.status !== 'exhausted') return;
      track('level_stuck', { level: g.levelNumber, reason: 'unsolvable' });
      setOverlay({ kind: 'stuck', reason: 'unsolvable' });
    });
  }, []);

  const doFold = useCallback(
    (action: FoldAction) => {
      const g = gameRef.current;
      const next = fold(g, action);
      if (next === null) {
        hapticError();
        playSound('error');
        return;
      }
      cancelPending();
      const token = epoch.current;
      const { reducedMotion: reduced } = optionsRef.current;
      const currentLayout = layoutRef.current;
      hapticFold();
      later(scaled(FOLD_SOUND_START_MS, reduced), () => playSound('fold'));
      setSelected(NO_CREASE);
      commit(next);
      track('fold', { level: next.levelNumber });
      afterAction(next);
      beginAnimation();
      const step = buildFoldStep(g.state, action, next.state, currentLayout);
      animator
        .playFolds([step], holesOf(next), {
          fade: reduced,
          reverse: false,
          stepMs: scaled(FOLD_MS, reduced),
        })
        .then(() => {
          if (token !== epoch.current) return;
          animator.showStatic(step.to, holesOf(next));
          endAnimation();
        });
    },
    [
      afterAction,
      animator,
      beginAnimation,
      cancelPending,
      commit,
      endAnimation,
      later,
      setSelected,
    ],
  );

  const startWin = useCallback(
    (g: Game) => {
      const token = epoch.current;
      const { reducedMotion: reduced } = optionsRef.current;
      const currentLayout = layoutRef.current;
      const stars = currentStars(g);
      const actions = actionCount(g);
      const overLimit = g.log.length > MAX_REPLAY_ACTIONS;
      // Only an attempt that would otherwise have scored says it lost its score to the limit.
      const lostToLimit =
        dailyKey !== null && overLimit && isDailyScorable(useProgressStore.getState(), dailyKey);
      // The daily records its own win (scored once per date, else practice) and keeps the scored
      // attempt's replay for the leaderboard (Phase 3) and the share text.
      const streakBefore = useProgressStore.getState().streak;
      const dailyOutcome =
        dailyKey === null
          ? null
          : useProgressStore
              .getState()
              .recordDailyWin({ dateKey: dailyKey, actions, stars, overLimit });
      if (dailyKey !== null && dailyOutcome?.scored === true) {
        useGameStore.getState().recordDailyReplay(dailyKey, g.log);
      }
      const outcome =
        dailyKey === null
          ? useProgressStore
              .getState()
              .recordWin({ level: g.levelNumber, stars, hard: g.level.hard })
          : null;
      if (dailyKey === null) {
        noteLevelWonForAds();
        track('level_complete', { level: g.levelNumber, stars, actions });
      } else if (dailyOutcome !== null) {
        const { scored, streak } = dailyOutcome;
        track('daily_completed', { date: dailyKey, stars, actions, scored });
        if (streak > streakBefore) track('streak_extended', { streak });
      }
      for (const reward of outcome?.albumRewards ?? []) {
        if (reward.skin !== null) {
          track('skin_unlocked', { id: reward.skin, kind: 'skin', source: 'album' });
        }
      }
      hapticWin();
      setGuide(null);
      setCaption(null);
      if (dailyKey === null) prefetchLevel(g.levelNumber + 1);
      const holes = holesOf(g);
      const steps = foldsOnBoard(g).map((f) =>
        buildFoldStep(f.before, f.action, foldState(f.before, f.action), currentLayout),
      );
      const stepMs = scaled(UNFOLD_STEP_MS, reduced);
      steps.forEach((_, i) => later(i * stepMs, () => playSound('unfold')));
      const reveal =
        steps.length > 0
          ? animator.playFolds(steps, holes, { fade: reduced, reverse: true, stepMs })
          : Promise.resolve(true);
      reveal
        .then(() => {
          if (token !== epoch.current) return false;
          const flat = buildGeometry(createState(g.level.w, g.level.h), currentLayout);
          animator.showStatic(flat, holes);
          playSound('win');
          // The revealed pattern stays up for WIN_HOLD_MS before the overlay covers it, with
          // confetti popping from behind the sheet (none in reduced motion: a plain hold).
          if (reduced) {
            return new Promise<boolean>((resolve) => later(WIN_HOLD_MS, () => resolve(true)));
          }
          const count = optionsRef.current.high ? MAX_CONFETTI : MAX_CONFETTI / 2;
          const sheet = {
            x: flat.ox,
            y: flat.oy,
            width: flat.w * flat.c,
            height: flat.h * flat.c,
          };
          return animator.playConfetti(
            makeConfetti(count, sheet, WIN_HOLD_MS, g.levelNumber),
            WIN_HOLD_MS,
          );
        })
        .then(() => {
          if (token !== epoch.current) return;
          if (dailyOutcome !== null) {
            setOverlay({
              kind: 'dailyWin',
              stars,
              actions,
              scored: dailyOutcome.scored,
              overLimit: lostToLimit,
              coins: dailyOutcome.coins,
              streak: dailyOutcome.streak,
              chest: dailyOutcome.chest,
            });
            return;
          }
          if (outcome === null) return;
          void reviewAfterWin(g.levelNumber, stars);
          setOverlay({
            kind: 'win',
            stars,
            coins: outcome.coins,
            actions,
            albumRewards: outcome.albumRewards,
          });
        });
    },
    [animator, dailyKey, later, setGuide],
  );

  const doPunch = useCallback(
    (x: number, y: number) => {
      const g = gameRef.current;
      const refusal = punchRefusal(g, x, y);
      if (refusal === 'won') return;
      if (refusal !== null) {
        animator.shakeCell(x, y);
        hapticError();
        playSound('error');
        if (refusal === 'cap') {
          const reason = quickStuckReason(g) ?? 'noPunches';
          track('level_stuck', { level: g.levelNumber, reason });
          setOverlay({ kind: 'stuck', reason });
        }
        return;
      }
      const outcome = punch(g, x, y);
      if (outcome === null) return;
      cancelPending();
      const token = epoch.current;
      const { reducedMotion: reduced, high: hi } = optionsRef.current;
      const currentLayout = layoutRef.current;
      const timeline = punchTimeline(reduced);
      const geo = buildGeometry(g.state, currentLayout);
      const c = currentLayout.cell;
      const particles = reduced
        ? []
        : particlesFor(
            hi ? PARTICLES_HIGH : PARTICLES_LOW,
            c,
            outcome.game.punches * 97 + x * 13 + y,
          );
      commit(outcome.game);
      track('punch', { level: g.levelNumber });
      afterAction(outcome.game);
      beginAnimation();
      later(timeline.contact, () => {
        hapticPunch();
        playSound('punch');
        if (particles.length > 0) playSound('chips');
      });
      animator
        .playPunch({
          kind: 'punch',
          geo,
          before: holesOf(g),
          after: holesOf(outcome.game),
          cx: geo.ox + (x + 0.5) * c,
          cy: geo.oy + (y + 0.5) * c,
          contact: timeline.contact,
          lift: timeline.lift,
          end: timeline.end,
          particleMs: scaled(PARTICLE_MS, reduced),
          particles,
        })
        .then((finished) => {
          if (token !== epoch.current || !finished) return;
          if (outcome.game.won) {
            startWin(outcome.game);
            return;
          }
          endAnimation();
          checkStuck(outcome.game);
        });
    },
    [
      afterAction,
      animator,
      beginAnimation,
      cancelPending,
      checkStuck,
      commit,
      endAnimation,
      later,
      startWin,
    ],
  );

  const doUndo = useCallback(() => {
    const g = gameRef.current;
    const result = undo(g);
    if (result === null) {
      hapticError();
      playSound('error');
      return;
    }
    cancelPending();
    const token = epoch.current;
    const { reducedMotion: reduced } = optionsRef.current;
    const currentLayout = layoutRef.current;
    playSound('undo');
    setSelected(NO_CREASE);
    setOverlay((o) => (o.kind === 'stuck' ? { kind: 'none' } : o));
    commit(result.game);
    track('undo', { level: g.levelNumber });
    afterAction(result.game);
    const { undone } = result;
    if (undone.action.t !== 'fold') {
      animator.showStatic(buildGeometry(result.game.state, currentLayout), holesOf(result.game));
      return;
    }
    beginAnimation();
    const step = buildFoldStep(undone.before, undone.action, g.state, currentLayout);
    animator
      .playFolds([step], holesOf(result.game), {
        fade: reduced,
        reverse: true,
        stepMs: scaled(FOLD_MS, reduced),
      })
      .then(() => {
        if (token !== epoch.current) return;
        animator.showStatic(step.from, holesOf(result.game));
        endAnimation();
      });
  }, [afterAction, animator, beginAnimation, cancelPending, commit, endAnimation, setSelected]);

  /** Shows a hinted action: the toolbar mode, the crease selection and the guide. */
  const showHint = useCallback(
    (action: GameAction) => {
      playSound('tap');
      if (action.t === 'fold') {
        const code = encodeCrease({ axis: action.axis, k: action.k });
        setMode('fold');
        setSelected(code);
        setGuide({ kind: 'fold', crease: code, side: action.side });
      } else {
        setMode('punch');
        setGuide({ kind: 'punch', x: action.x, y: action.y });
      }
    },
    [setGuide, setMode, setSelected],
  );

  const doHint = useCallback(() => {
    const g = gameRef.current;
    if (g.won) return;
    // Same board as the last paid hint (nothing changed, or Undo came back to it): show that
    // hint again for free instead of charging twice for the same answer.
    const repeat = repeatHint(lastHint.current, g);
    if (repeat !== null) {
      showHint(repeat);
      return;
    }
    const progress = useProgressStore.getState();
    if (progress.hints === 0 && progress.coins < ECONOMY.hintCost) {
      setOverlay({ kind: 'coins', item: 'hint', price: ECONOMY.hintCost, back: null });
      return;
    }
    const token = epoch.current;
    setHintBusy(true);
    showToast('hint.searching');
    const search = startSlicedSearch(g);
    searches.current.push(search);
    search.promise.then((result) => {
      if (result === null || token !== epoch.current) return;
      setHintBusy(false);
      const hint = hintFromResult(result);
      if (hint.kind !== 'action') {
        showToast(hint.kind === 'exhausted' ? 'hint.exhausted' : 'hint.capped');
        return;
      }
      // Charged only now that a hint was found.
      if (useProgressStore.getState().payHint() === null) {
        setOverlay({ kind: 'coins', item: 'hint', price: ECONOMY.hintCost, back: null });
        return;
      }
      setToast(null);
      const next = recordHint(gameRef.current);
      commit(next);
      track('hint_used', { level: next.levelNumber });
      lastHint.current = { state: next.state, action: hint.action };
      showHint(hint.action);
    });
  }, [commit, showHint, showToast]);

  const selectCrease = useCallback(
    (code: number) => {
      setSelected(code);
      hapticCrease();
      playSound('crease');
    },
    [setSelected],
  );

  const handleTap = useCallback(
    (x: number, y: number) => {
      const g = gameRef.current;
      const currentLayout = layoutRef.current;
      if (g.won) return;
      if (mode === 'fold') {
        const crease = creaseHit(currentLayout, g.state.w, g.state.h, x, y);
        if (crease !== null) selectCrease(encodeCrease(crease));
        return;
      }
      const cell = cellHit(currentLayout, g.state.w, g.state.h, x, y);
      if (cell !== null) doPunch(cell.x, cell.y);
    },
    [doPunch, mode, selectCrease],
  );

  useEffect(() => {
    processRef.current = (input: GameInput) => {
      switch (input.kind) {
        case 'fold':
          doFold(input.action);
          break;
        case 'punch':
          doPunch(input.x, input.y);
          break;
        case 'tap':
          handleTap(input.x, input.y);
          break;
        case 'undo':
          doUndo();
          break;
        case 'hint':
          doHint();
          break;
      }
    };
  }, [doFold, doPunch, doUndo, doHint, handleTap]);

  const foldSide = useCallback(
    (side: Side) => {
      const crease = decodeCrease(selected);
      if (crease === null) return;
      submit({ kind: 'fold', action: { t: 'fold', axis: crease.axis, k: crease.k, side } });
    },
    [selected, submit],
  );

  const onBoardTap = useCallback((x: number, y: number) => submit({ kind: 'tap', x, y }), [submit]);

  const requestUndo = useCallback(() => submit({ kind: 'undo' }), [submit]);
  const requestPunch = useCallback(
    (x: number, y: number) => submit({ kind: 'punch', x, y }),
    [submit],
  );
  const requestHint = useCallback(() => {
    if (hintBusy) return;
    submit({ kind: 'hint' });
  }, [hintBusy, submit]);

  const extraPunch = useCallback(() => {
    const g = gameRef.current;
    // No Extra Punch in the Daily: the leaderboard replay is checked against the level's own cap.
    if (dailyKey !== null) return;
    if (!canAddExtraPunch(g)) {
      showToast('actions.extraPunchLimit', { count: ECONOMY.extraPunchesPerLevelMax });
      return;
    }
    const paid = useProgressStore.getState().payExtraPunch(g.extraPunches);
    if (paid === 'limit') {
      showToast('actions.extraPunchLimit', { count: ECONOMY.extraPunchesPerLevelMax });
      return;
    }
    if (paid === 'insufficient') {
      setOverlay((o) => ({
        kind: 'coins',
        item: 'extraPunch',
        price: ECONOMY.extraPunchCost,
        back: o.kind === 'stuck' ? o : null,
      }));
      return;
    }
    const next = addExtraPunch(g);
    if (next === null) return;
    commit(next);
    track('extra_punch_used', { level: next.levelNumber });
    playSound('coin');
    setOverlay((o) => (o.kind === 'stuck' ? { kind: 'none' } : o));
    showToast('actions.extraPunchAdded', { cap: next.level.punchCap + next.extraPunches });
  }, [commit, dailyKey, showToast]);

  const restartLevel = useCallback(() => {
    cancelPending();
    gate.reset();
    animator.cancelAll();
    animator.setBusy(false);
    const next = restart(gameRef.current);
    track('level_restart', { level: next.levelNumber });
    restarts.current += 1;
    if (restarts.current >= SKIP_AFTER_RESTARTS) setStuckLong(true);
    commit(next);
    animator.showStatic(buildGeometry(next.state, layoutRef.current), holesOf(next));
    setOverlay({ kind: 'none' });
    setMode('fold');
    playSound('undo');
    const view = tutorialView(next);
    applyView(view);
    setSelected(preselectedCrease(next, view));
  }, [animator, applyView, cancelPending, commit, gate, setMode, setSelected]);

  /** Restart, asking first when a hint or an Extra Punch was used in this attempt. */
  const requestRestart = useCallback(() => {
    if (!usedPowerUp(gameRef.current) || gameRef.current.won) {
      restartLevel();
      return;
    }
    playSound('tap');
    setOverlay((o) => ({ kind: 'confirmRestart', back: o }));
  }, [restartLevel]);

  /** The skip ad was watched to its reward: the level is passed without stars, coins or card. */
  const skipLevel = useCallback(() => {
    const g = gameRef.current;
    if (dailyKey !== null || g.won) return;
    useProgressStore.getState().skipLevel(g.levelNumber);
    track('level_skipped', { level: g.levelNumber });
    useGameStore.getState().clearSnapshot();
    openLevel(g.levelNumber + 1, false);
  }, [dailyKey, openLevel]);

  const changeMode = useCallback(
    (next: PlayMode) => {
      if (next === mode) return;
      playSound('tap');
      setMode(next);
    },
    [mode, setMode],
  );

  return {
    game,
    layout,
    values: animator.values,
    mode,
    selected,
    guide,
    caption,
    overlay,
    toast,
    hintBusy,
    /** The player restarted 3 times or spent 2 minutes here: Skip level may be offered. */
    stuckLong,
    tutorial: isTutorialLevel(game.levelNumber),
    /** The daily's date key, or null in a numbered level. */
    daily: dailyKey,
    setOverlay,
    clearToast: () => setToast(null),
    showToast,
    skipLevel,
    changeMode,
    selectCrease,
    onBoardTap,
    foldSide,
    requestUndo,
    requestPunch,
    requestHint,
    extraPunch,
    restartLevel,
    requestRestart,
    openLevel,
  };
}

export type PlaySession = ReturnType<typeof usePlaySession>;
