import type { Stars } from './stars';
import type { ReplayAction } from './replay';

const ACTION_EMOJI = { f: '🟦', p: '🟥', u: '↩️' } as const;

export interface ShareInput {
  dateKey: string;
  stars: Stars;
  /** Already-localized count text, e.g. "6 actions". */
  actionsText: string;
  actions: readonly ReplayAction[];
}

/** Shareable daily result. Shows the action sequence as emoji without revealing the folds. Hints are not shown. */
export function buildShareText({ dateKey, stars, actionsText, actions }: ShareInput): string {
  const seq = actions.map((a) => (a[0] === 'h' ? '' : ACTION_EMOJI[a[0]])).join('');
  return `Foldly Daily ${dateKey} ${'⭐'.repeat(stars)} ${actionsText}\n${seq}`;
}
