import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Reward } from '@/config/economy';
import type { IconName } from '@/ui/IconButton';
import { colors, fontSizes, spacing } from '@/ui/tokens';

import { rewardLines, type RewardLineKey } from './homeModel';

const ICONS: Record<RewardLineKey, IconName> = {
  'home.rewardCoins': 'ellipse',
  'home.rewardHints': 'bulb',
  'home.rewardExtraPunches': 'add-circle',
};

const ICON_COLORS: Record<RewardLineKey, string> = {
  'home.rewardCoins': colors.coin,
  'home.rewardHints': colors.accent,
  'home.rewardExtraPunches': colors.ink,
};

/** The parts of a reward, one line each with its icon (coins, hints, Extra Punches). */
function RewardListComponent({ reward }: { reward: Reward }) {
  const { t } = useTranslation();
  return (
    <View style={styles.list}>
      {rewardLines(reward).map((line) => (
        <View key={line.key} style={styles.row} accessible>
          <Ionicons name={ICONS[line.key]} size={20} color={ICON_COLORS[line.key]} />
          <Text style={styles.text}>{t(line.key, { count: line.count })}</Text>
        </View>
      ))}
    </View>
  );
}

export const RewardList = memo(RewardListComponent);

const styles = StyleSheet.create({
  list: { alignItems: 'center', gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 28 },
  text: { fontSize: fontSizes.title, fontWeight: '800', color: colors.ink },
});
