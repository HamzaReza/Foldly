import { Share } from 'react-native';
import type { TFunction } from 'i18next';

import type { DailyRecord } from '@/game/dailySeed';
import { track } from '@/services/analytics';
import { logger } from '@/utils/logger';
import type { ReplayAction } from '@shared/fold';

import { dailyShareText } from './dailyView';

/**
 * Opens the system share sheet with a scored daily's result (spec §7.8): the date, stars,
 * localized "N actions" and the emoji action sequence. A dismissed sheet or a failure is ignored.
 */
export async function shareDaily(
  t: TFunction,
  dateKey: string,
  record: DailyRecord,
  replay: readonly ReplayAction[] | undefined,
): Promise<void> {
  const message = dailyShareText({
    dateKey,
    stars: record.stars,
    actionsText: t('daily.shareActions', { count: record.actions }),
    replay,
  });
  track('share_tapped', { content: 'daily' });
  try {
    await Share.share({ message });
  } catch (error: unknown) {
    logger.warn('Share failed', error);
  }
}
