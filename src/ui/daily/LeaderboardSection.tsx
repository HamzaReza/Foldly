import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { USE_SERVER_FUNCTIONS } from '@/config/constants';
import { formatNumber } from '@/i18n/numbers';
import type { BoardState } from '@/services/leaderboard';
import type { AccountStatus } from '@/state/accountStore';
import {
  flagEmoji,
  formatMoment,
  leaderboardContent,
  leaderboardRows,
  ownBoardNote,
  regionName,
  type LeaderboardRow,
} from '@/ui/account/accountView';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';
import { colors, fontSizes, MIN_TOUCH, radii, spacing } from '@/ui/tokens';

import { DailySection } from './DailySection';

interface LeaderboardSectionProps {
  board: BoardState;
  accountStatus: AccountStatus;
  /** The signed-in player's uid, to highlight their row. */
  myUid: string | null;
  /** Today's daily has a scored result on this phone. */
  scoredToday: boolean;
  today: string;
  onSignIn: () => void;
}

/**
 * Today's verified leaderboard on the Daily screen (spec §12.4, §20.5): the top 50 by fewest
 * actions (rank, region flag, first name + last initial, actions, stars) with the player's row
 * highlighted, their own rank below the list when they are outside it, and a sign-in prompt for
 * guests (who can still read the board). Offline it shows the last board with when it was loaded.
 */
function LeaderboardSectionComponent({
  board,
  accountStatus,
  myUid,
  scoredToday,
  today,
  onSignIn,
}: LeaderboardSectionProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const content = useMemo(
    () => leaderboardContent({ status: board.status, board: board.board }),
    [board.status, board.board],
  );
  const rows = useMemo(
    () => (content.kind === 'board' ? leaderboardRows(content.board, myUid) : null),
    [content, myUid],
  );

  if (content.kind === 'hidden') return null;

  const guest = accountStatus === 'guest' || accountStatus === 'signingIn';
  const signingIn = accountStatus === 'signingIn';
  const onBoard = rows !== null && (rows.own !== null || rows.top.some((row) => row.isMe));
  const note = ownBoardNote({
    status: accountStatus,
    onBoard,
    scoredToday,
    submissions: USE_SERVER_FUNCTIONS,
  });

  return (
    <DailySection
      title={t('daily.leaderboardTitle')}
      icon="podium"
      tone="violet"
      testID="daily-leaderboard"
    >
      {guest ? (
        <View style={styles.prompt} testID="leaderboard-sign-in">
          <Text>{t('daily.boardSignIn')}</Text>
          <Button
            label={signingIn ? t('account.signingIn') : t('account.signInGoogle')}
            onPress={onSignIn}
            disabled={signingIn}
            testID="leaderboard-sign-in-button"
          />
        </View>
      ) : null}

      {content.kind === 'loading' ? (
        <View style={styles.status} accessible accessibilityLabel={t('daily.boardLoading')}>
          <ActivityIndicator color={colors.brand} />
          <Text variant="caption" color={colors.inkMuted} style={styles.muted}>
            {t('daily.boardLoading')}
          </Text>
        </View>
      ) : null}

      {content.kind === 'error' ? (
        <View style={styles.errorBox} testID="leaderboard-error">
          <View style={styles.status}>
            <Ionicons name="cloud-offline-outline" size={22} color={colors.inkMuted} />
            <Text variant="caption" color={colors.inkMuted} style={styles.muted}>
              {t('daily.boardError')}
            </Text>
          </View>
          <Button
            label={t('daily.boardRetry')}
            variant="secondary"
            onPress={board.refresh}
            testID="leaderboard-retry"
          />
        </View>
      ) : null}

      {content.kind === 'board' && rows !== null ? (
        <>
          {content.empty ? (
            <View style={styles.status}>
              <Ionicons name="podium-outline" size={22} color={colors.inkMuted} />
              <Text variant="caption" color={colors.inkMuted} style={styles.muted}>
                {t('daily.boardEmpty')}
              </Text>
            </View>
          ) : (
            <View testID="leaderboard-list">
              {rows.top.map((row) => (
                <BoardRow key={row.entry.uid} row={row} language={language} />
              ))}
            </View>
          )}
          {rows.own !== null ? (
            <>
              <Text
                color={colors.inkMuted}
                align="center"
                importantForAccessibility="no"
                accessible={false}
              >
                ⋯
              </Text>
              <BoardRow row={rows.own} language={language} testID="leaderboard-own" />
            </>
          ) : null}
          {note !== null ? (
            <Text variant="caption" color={colors.inkMuted} testID="leaderboard-own-missing">
              {t(note)}
            </Text>
          ) : null}
          <Text variant="caption" color={colors.inkMuted} testID="leaderboard-updated">
            {t(content.stale ? 'daily.boardOffline' : 'daily.boardUpdated', {
              time: formatMoment(content.board.fetchedAt, today, language),
            })}
          </Text>
        </>
      ) : null}
    </DailySection>
  );
}

export const LeaderboardSection = memo(LeaderboardSectionComponent);

interface BoardRowProps {
  row: LeaderboardRow;
  language: string;
  testID?: string;
}

function BoardRow({ row, language, testID }: BoardRowProps) {
  const { t } = useTranslation();
  const { rank, entry, isMe } = row;
  const flag = flagEmoji(entry.region);
  const label = [
    t('daily.boardRank', { rank }),
    entry.displayName,
    entry.region !== null && flag !== null ? regionName(entry.region, language) : null,
    t('daily.boardActions', { count: entry.actions }),
    t('win.stars', { count: entry.stars }),
    isMe ? t('daily.boardYou') : null,
  ]
    .filter((part): part is string => part !== null)
    .join(', ');
  return (
    <View
      // One focusable item per row for screen readers.
      accessible
      accessibilityLabel={label}
      style={[styles.row, isMe && styles.rowMe]}
      testID={testID ?? (isMe ? 'leaderboard-me' : undefined)}
    >
      <View style={[styles.rankBox, rank <= 3 && styles.podium]}>
        <Text variant="number" color={rank <= 3 ? colors.ink : colors.inkMuted} style={styles.rank}>
          {formatNumber(rank, language)}
        </Text>
      </View>
      <Text style={styles.flag}>{flag ?? ''}</Text>
      <View style={styles.nameBox}>
        <Text variant={isMe ? 'label' : 'body'} numberOfLines={1} style={styles.name}>
          {entry.displayName}
        </Text>
        {isMe ? (
          <Text variant="caption" color={colors.accentText}>
            {t('daily.boardYou')}
          </Text>
        ) : null}
      </View>
      <View style={styles.stars}>
        {[1, 2, 3].map((n) => (
          <Ionicons
            key={n}
            name={n <= entry.stars ? 'star' : 'star-outline'}
            size={14}
            color={n <= entry.stars ? colors.star : colors.starEmpty}
          />
        ))}
      </View>
      <Text
        variant={isMe ? 'label' : 'caption'}
        color={isMe ? colors.ink : colors.inkMuted}
        style={styles.actions}
      >
        {t('daily.boardActions', { count: entry.actions })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  prompt: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
  },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: MIN_TOUCH },
  errorBox: { gap: spacing.sm },
  muted: { flex: 1 },
  row: {
    minHeight: MIN_TOUCH + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
  },
  rowMe: {
    backgroundColor: colors.accentTint,
    borderWidth: 1,
    borderColor: colors.accent,
    borderBottomWidth: 3,
    borderBottomColor: colors.accentLip,
  },
  rankBox: {
    minWidth: 32,
    height: 32,
    paddingHorizontal: 4,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  podium: { backgroundColor: colors.sunshine },
  rank: { fontSize: 15, lineHeight: 20, textAlign: 'center', fontVariant: ['tabular-nums'] },
  flag: { width: 24, fontSize: fontSizes.body, textAlign: 'center' },
  nameBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  name: { flexShrink: 1 },
  stars: { flexDirection: 'row', gap: 1 },
  actions: { minWidth: 72, textAlign: 'end', fontVariant: ['tabular-nums'] },
});
