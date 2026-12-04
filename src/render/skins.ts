/**
 * Paper skins (spec §8). Each skin defines the front and back colour of the paper (the back also
 * gets a diagonal hatch, so the side is never told by colour alone), the crease and edge colours,
 * the background gradient and an optional procedural noise texture (dropped in low quality).
 * Phase 1 ships the free Notebook skin; the rest of the catalogue joins it in Phase 2.
 */
export type SkinId = 'notebook';

export type SkinUnlock = { kind: 'free' } | { kind: 'coins'; price: number } | { kind: 'vip' };

export interface PaperSkin {
  id: SkinId;
  unlock: SkinUnlock;
  front: string;
  back: string;
  /** Diagonal hatch lines on the back side. */
  backHatch: string;
  /** Paper edges and the per-layer thickness lines. */
  edge: string;
  crease: string;
  /** Highlight of the selected crease and of hints. */
  accent: string;
  /** Background gradient, top to bottom. */
  background: readonly [string, string];
  /** Fractal-noise texture opacity on the paper (0 = none). */
  noise: number;
  /** Shading of the flap while it is edge-on during a fold. */
  foldShade: string;
}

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
  },
};

export const DEFAULT_SKIN_ID: SkinId = 'notebook';

export const isSkinId = (value: unknown): value is SkinId =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(SKINS, value);

export const skinById = (id: string): PaperSkin => (isSkinId(id) ? SKINS[id] : SKINS.notebook);
