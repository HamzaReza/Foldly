/**
 * Paper skins (spec §8). Each skin defines the front and back colour of the paper (the back also
 * gets a diagonal hatch, so the side is never told by colour alone), the crease and edge colours,
 * the background gradient and an optional procedural noise texture (dropped in low quality).
 *
 * Every background stays light, so the HUD's dark text keeps WCAG AA contrast on any skin, and
 * holes (which show the background) stay visible against the paper because every hole is outlined
 * with the edge colour.
 */
import { ECONOMY } from '@/config/economy';

export type SkinId =
  'notebook' | 'kraft' | 'washi' | 'blueprint' | 'pastel' | 'sunset' | 'aurora' | 'gold';

/**
 * How a skin is obtained: free; bought with coins; only from the Starter Pack purchase; usable
 * while the VIP subscription is active. Chapter skins can also come from a completed album
 * (see `src/game/chapters.ts`).
 */
export type SkinUnlock =
  { kind: 'free' } | { kind: 'coins'; price: number } | { kind: 'starterPack' } | { kind: 'vip' };

interface SkinColours {
  front: string;
  back: string;
  /** Diagonal hatch lines on the back side. */
  backHatch: string;
  /** Paper edges, hole outlines and the per-layer thickness lines. */
  edge: string;
  crease: string;
}

export interface PaperSkin extends SkinColours {
  id: SkinId;
  unlock: SkinUnlock;
  /** Highlight of the selected crease and of hints. */
  accent: string;
  /** Background gradient, top to bottom. */
  background: readonly [string, string];
  /** Fractal-noise texture opacity on the paper (0 = no texture; always off in low quality). */
  noise: number;
  /** Shading of the flap while it is edge-on during a fold. */
  foldShade: string;
  /** Stronger edge, crease and hatch colours used by the high-contrast setting. */
  highContrast: SkinColours;
}

const coins = (price: number): SkinUnlock => ({ kind: 'coins', price });

export const SKINS: Readonly<Record<SkinId, PaperSkin>> = {
  notebook: {
    id: 'notebook',
    unlock: { kind: 'free' },
    front: '#FBF8F1',
    back: '#DCE6F2',
    backHatch: 'rgba(70, 104, 150, 0.32)',
    edge: '#B9AE98',
    crease: 'rgba(96, 84, 64, 0.28)',
    accent: '#E0663D',
    background: ['#EFE7D8', '#DCCFB8'],
    noise: 0.05,
    foldShade: '#2B2418',
    highContrast: {
      front: '#FFFFFF',
      back: '#C9D8EC',
      backHatch: 'rgba(30, 60, 110, 0.75)',
      edge: '#4A4033',
      crease: 'rgba(40, 32, 20, 0.75)',
    },
  },
  kraft: {
    id: 'kraft',
    unlock: coins(ECONOMY.skinPrices.kraft),
    front: '#DDBF92',
    back: '#C49C68',
    backHatch: 'rgba(92, 60, 24, 0.36)',
    edge: '#9A784C',
    crease: 'rgba(84, 54, 22, 0.34)',
    accent: '#2F6F8F',
    background: ['#EEE5D6', '#D9C8AB'],
    noise: 0.09,
    foldShade: '#2A1C0C',
    highContrast: {
      front: '#E6CBA2',
      back: '#B88C55',
      backHatch: 'rgba(60, 36, 10, 0.8)',
      edge: '#4A3418',
      crease: 'rgba(48, 28, 8, 0.8)',
    },
  },
  washi: {
    id: 'washi',
    unlock: coins(ECONOMY.skinPrices.washi),
    front: '#F7F2E8',
    back: '#EBCBC6',
    backHatch: 'rgba(150, 70, 70, 0.30)',
    edge: '#C2B29A',
    crease: 'rgba(110, 80, 60, 0.26)',
    accent: '#C0392B',
    background: ['#E9EEE5', '#CCD7C5'],
    noise: 0.08,
    foldShade: '#2A2418',
    highContrast: {
      front: '#FFFDF8',
      back: '#E2B3AC',
      backHatch: 'rgba(110, 30, 30, 0.75)',
      edge: '#4E4232',
      crease: 'rgba(60, 40, 24, 0.75)',
    },
  },
  blueprint: {
    id: 'blueprint',
    unlock: coins(ECONOMY.skinPrices.blueprint),
    front: '#2F5E9C',
    back: '#DDE7F3',
    backHatch: 'rgba(30, 70, 130, 0.40)',
    edge: '#1D3E6C',
    crease: 'rgba(255, 255, 255, 0.45)',
    accent: '#F2B134',
    background: ['#E5EBF3', '#C8D4E4'],
    noise: 0.04,
    foldShade: '#081426',
    highContrast: {
      front: '#234C85',
      back: '#E8EFF8',
      backHatch: 'rgba(10, 40, 90, 0.8)',
      edge: '#0B1F3D',
      crease: 'rgba(255, 255, 255, 0.85)',
    },
  },
  pastel: {
    id: 'pastel',
    unlock: coins(ECONOMY.skinPrices.pastel),
    front: '#FDE9F0',
    back: '#DCF1E9',
    backHatch: 'rgba(60, 130, 110, 0.34)',
    edge: '#D3ADBC',
    crease: 'rgba(140, 90, 110, 0.28)',
    accent: '#7A5CC7',
    background: ['#F2EDF7', '#DDD4ED'],
    noise: 0,
    foldShade: '#2D2233',
    highContrast: {
      front: '#FFF3F7',
      back: '#C4E8DA',
      backHatch: 'rgba(20, 90, 70, 0.8)',
      edge: '#5E3A4A',
      crease: 'rgba(80, 40, 60, 0.75)',
    },
  },
  sunset: {
    id: 'sunset',
    unlock: coins(ECONOMY.skinPrices.sunset),
    front: '#FFDAAA',
    back: '#F3A48E',
    backHatch: 'rgba(140, 50, 40, 0.34)',
    edge: '#D28A5E',
    crease: 'rgba(130, 60, 30, 0.30)',
    accent: '#7B3FA0',
    background: ['#FBE4D0', '#F0BCA8'],
    noise: 0.03,
    foldShade: '#2E1410',
    highContrast: {
      front: '#FFE4C0',
      back: '#EE8E74',
      backHatch: 'rgba(100, 20, 10, 0.8)',
      edge: '#5C2A12',
      crease: 'rgba(80, 30, 10, 0.8)',
    },
  },
  aurora: {
    id: 'aurora',
    unlock: { kind: 'starterPack' },
    front: '#E6F6F1',
    back: '#CAD7F5',
    backHatch: 'rgba(70, 80, 170, 0.34)',
    edge: '#9CB6C6',
    crease: 'rgba(50, 90, 110, 0.28)',
    accent: '#14A38B',
    background: ['#E2F1F3', '#CED8F0'],
    noise: 0.04,
    foldShade: '#0E1A26',
    highContrast: {
      front: '#F2FBF8',
      back: '#B3C5F0',
      backHatch: 'rgba(30, 40, 130, 0.78)',
      edge: '#2C4656',
      crease: 'rgba(20, 50, 70, 0.78)',
    },
  },
  gold: {
    id: 'gold',
    unlock: { kind: 'vip' },
    front: '#F4E3B4',
    back: '#DAB55B',
    backHatch: 'rgba(110, 75, 10, 0.38)',
    edge: '#AE882C',
    crease: 'rgba(110, 80, 20, 0.34)',
    accent: '#8C2F39',
    background: ['#F3ECDE', '#DDCEB0'],
    noise: 0.06,
    foldShade: '#2A1E05',
    highContrast: {
      front: '#FAEDC8',
      back: '#CDA440',
      backHatch: 'rgba(70, 45, 0, 0.8)',
      edge: '#4E3A08',
      crease: 'rgba(60, 40, 0, 0.8)',
    },
  },
};

/** Display order for the Themes screen. */
export const SKIN_IDS: readonly SkinId[] = [
  'notebook',
  'kraft',
  'washi',
  'blueprint',
  'pastel',
  'sunset',
  'aurora',
  'gold',
];

export const DEFAULT_SKIN_ID: SkinId = 'notebook';

export const isSkinId = (value: unknown): value is SkinId =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(SKINS, value);

export const skinById = (id: string): PaperSkin => (isSkinId(id) ? SKINS[id] : SKINS.notebook);

/** Coin price of a skin, or null when it cannot be bought with coins. */
export const skinCoinPrice = (id: SkinId): number | null => {
  const unlock = SKINS[id].unlock;
  return unlock.kind === 'coins' ? unlock.price : null;
};

/**
 * Whether the player may use a skin now: free skins always, VIP skins while VIP is active, every
 * other skin once owned.
 */
export function isSkinUsable(id: SkinId, ownedSkins: readonly string[], vip: boolean): boolean {
  const kind = SKINS[id].unlock.kind;
  if (kind === 'free') return true;
  if (kind === 'vip') return vip;
  return ownedSkins.includes(id);
}

/** The skin the board draws: the active one when usable (else Notebook), in high contrast if on. */
export function resolveBoardSkin(
  activeSkin: string,
  ownedSkins: readonly string[],
  vip: boolean,
  highContrast: boolean,
): PaperSkin {
  const id: SkinId =
    isSkinId(activeSkin) && isSkinUsable(activeSkin, ownedSkins, vip)
      ? activeSkin
      : DEFAULT_SKIN_ID;
  const skin = SKINS[id];
  if (!highContrast) return skin;
  return { ...skin, ...skin.highContrast, noise: 0 };
}
