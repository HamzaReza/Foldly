/**
 * Persisted-store migrations (spec §19), pure and tested. Every store is versioned; whatever was
 * stored (an older version, a partial object, corrupt values) comes back as a complete, valid
 * state: each field is checked and falls back to its default.
 *
 * Version history
 * - progress v1, settings v1, game v1: first release (Phase 1). Version 0 means "written before
 *   versioning", which is read field by field like any other input.
 */
import { MAX_GRID } from '@shared/fold';
import type { ReplayAction, Stars } from '@shared/fold';

import type { GameSnapshot } from '@/game/controller';
import { isHoleShapeId } from '@/render/holeShapes';
import { isSkinId } from '@/render/skins';

import { createDefaultProgress, PROGRESS_VERSION, type ProgressState } from './progressModel';
import { DEFAULT_SETTINGS, type SettingsState } from './settingsModel';

type UnknownRecord = Record<string, unknown>;

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
/** A level log longer than this is not a real game (the counter would be absurd). */
export const MAX_LOGGED_ACTIONS = 2000;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const asRecord = (value: unknown): UnknownRecord => (isRecord(value) ? value : {});

const bool = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

/** Non-negative integer (floored), otherwise the fallback. */
const count = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;

/** Finite timestamp, otherwise the fallback. */
const time = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;

const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  typeof value === 'string' && (options as readonly string[]).includes(value)
    ? (value as T)
    : fallback;

const levelKeys = (record: UnknownRecord): number[] =>
  Object.keys(record)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1);

const starsRecord = (value: unknown): Record<number, Stars> => {
  const input = asRecord(value);
  const out: Record<number, Stars> = {};
  for (const level of levelKeys(input)) {
    const stars = input[level];
    if (stars === 1 || stars === 2 || stars === 3) out[level] = stars;
  }
  return out;
};

const albumRecord = (value: unknown): Record<number, true> => {
  const input = asRecord(value);
  const out: Record<number, true> = {};
  for (const level of levelKeys(input)) if (input[level] === true) out[level] = true;
  return out;
};

const idList = (value: unknown, isKnown: (id: unknown) => boolean, required: string): string[] => {
  const out: string[] = [required];
  if (Array.isArray(value)) {
    for (const id of value) if (isKnown(id) && !out.includes(id as string)) out.push(id as string);
  }
  return out;
};

export function migrateProgress(persisted: unknown, _version: number, now: number): ProgressState {
  const input = asRecord(persisted);
  const defaults = createDefaultProgress(now);
  const ownedSkins = idList(input.ownedSkins, isSkinId, defaults.activeSkin);
  const ownedShapes = idList(input.ownedShapes, isHoleShapeId, defaults.activeShape);
  const activeSkin =
    typeof input.activeSkin === 'string' &&
    ownedSkins.includes(input.activeSkin) &&
    isSkinId(input.activeSkin)
      ? input.activeSkin
      : defaults.activeSkin;
  const activeShape =
    typeof input.activeShape === 'string' &&
    ownedShapes.includes(input.activeShape) &&
    isHoleShapeId(input.activeShape)
      ? input.activeShape
      : defaults.activeShape;
  return {
    schemaVersion: PROGRESS_VERSION,
    installDate:
      typeof input.installDate === 'string' && DATE_KEY.test(input.installDate)
        ? input.installDate
        : defaults.installDate,
    lastOpenAt: time(input.lastOpenAt, defaults.lastOpenAt),
    lastSeenAt: time(input.lastSeenAt, defaults.lastSeenAt),
    sessionCount: count(input.sessionCount, defaults.sessionCount),
    level: Math.max(1, count(input.level, defaults.level)),
    stars: starsRecord(input.stars),
    album: albumRecord(input.album),
    coins: count(input.coins, defaults.coins),
    hints: count(input.hints, defaults.hints),
    extraPunches: count(input.extraPunches, defaults.extraPunches),
    ownedSkins,
    activeSkin,
    ownedShapes,
    activeShape,
    tutorialDone: bool(input.tutorialDone, defaults.tutorialDone),
  };
}

export function migrateSettings(persisted: unknown, _version: number): SettingsState {
  const input = asRecord(persisted);
  return {
    sound: bool(input.sound, DEFAULT_SETTINGS.sound),
    vibration: bool(input.vibration, DEFAULT_SETTINGS.vibration),
    reducedMotion: oneOf(
      input.reducedMotion,
      ['system', 'on', 'off'],
      DEFAULT_SETTINGS.reducedMotion,
    ),
    quality: oneOf(input.quality, ['auto', 'high', 'low'], DEFAULT_SETTINGS.quality),
    autoQualityDowngraded: bool(
      input.autoQualityDowngraded,
      DEFAULT_SETTINGS.autoQualityDowngraded,
    ),
    language:
      typeof input.language === 'string' && input.language.length > 0
        ? input.language
        : DEFAULT_SETTINGS.language,
  };
}

const isSmallInt = (v: unknown, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;

const isBit = (v: unknown): v is 0 | 1 => v === 0 || v === 1;

/** One well-formed replay entry, or null. Legality is checked when the game is rebuilt. */
function replayEntry(value: unknown): ReplayAction | null {
  if (!Array.isArray(value)) return null;
  switch (value[0]) {
    case 'f':
      return value.length === 4 &&
        isBit(value[1]) &&
        isSmallInt(value[2], MAX_GRID) &&
        isBit(value[3])
        ? ['f', value[1], value[2], value[3]]
        : null;
    case 'p':
      return value.length === 3 && isSmallInt(value[1], MAX_GRID) && isSmallInt(value[2], MAX_GRID)
        ? ['p', value[1], value[2]]
        : null;
    case 'u':
      return value.length === 1 ? ['u'] : null;
    case 'h':
      return value.length === 1 ? ['h'] : null;
    default:
      return null;
  }
}

export function sanitizeSnapshot(value: unknown): GameSnapshot | null {
  if (!isRecord(value)) return null;
  const level = count(value.level, 0);
  if (level < 1 || !Array.isArray(value.log) || value.log.length > MAX_LOGGED_ACTIONS) return null;
  const log: ReplayAction[] = [];
  for (const raw of value.log) {
    const entry = replayEntry(raw);
    if (entry === null) return null;
    log.push(entry);
  }
  const extraPunches = count(value.extraPunches, 0);
  const attemptExtraPunches = Math.min(count(value.attemptExtraPunches, 0), extraPunches);
  return { level, extraPunches, attemptExtraPunches, log };
}

export interface GamePersisted {
  snapshot: GameSnapshot | null;
}

export function migrateGame(persisted: unknown, _version: number): GamePersisted {
  return { snapshot: sanitizeSnapshot(asRecord(persisted).snapshot) };
}
