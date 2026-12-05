import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { AlbumChapterReward } from '@/game/chapters';
import { CoinIcon } from '@/ui/CoinPill';
import { SkinSwatch } from '@/ui/levels/SkinSwatch';
import { Text } from '@/ui/Text';
import { colors, lip, radii, spacing } from '@/ui/tokens';

/**
 * A completed chapter album on the win overlay (spec §8, DECISIONS 52): the chapter, the coins it
 * paid and, when the chapter skin was not owned yet, the new paper with a preview.
 */
function AlbumRewardNoticeComponent({ reward }: { reward: AlbumChapterReward }) {
  const { t } = useTranslation();
  const title = t('album.rewardTitle', { chapter: reward.chapter });
  const coins = t('album.rewardCoins', { count: reward.coins });
  const skin =
    reward.skin !== null ? t('album.rewardSkin', { skin: t(`themes.skins.${reward.skin}`) }) : null;
  return (
    <View
      style={styles.box}
      accessible
      accessibilityLabel={[title, coins, skin].filter((p) => p !== null).join(', ')}
      testID={`album-reward-${reward.chapter}`}
    >
      <View style={styles.titleRow}>
        <Ionicons name="images" size={18} color={colors.coin} />
        <Text variant="label" align="center" style={styles.title}>
          {title}
        </Text>
      </View>
      <View style={styles.coinRow}>
        <CoinIcon size={22} />
        <Text variant="number" color={colors.coin}>
          {coins}
        </Text>
      </View>
      {reward.skin !== null && skin !== null ? (
        <View style={styles.skinRow}>
          <SkinSwatch skin={reward.skin} size={28} />
          <Text variant="caption">{skin}</Text>
        </View>
      ) : null}
    </View>
  );
}

export const AlbumRewardNotice = memo(AlbumRewardNoticeComponent);

const styles = StyleSheet.create({
  // A gold paper slip.
  box: {
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.sunshineTint,
    borderWidth: 1,
    borderColor: colors.sunshine,
    borderBottomWidth: 1 + lip.sm,
    borderBottomColor: colors.sunshineLip,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flexShrink: 1 },
  coinRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  skinRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
