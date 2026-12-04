import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { AlbumChapterReward } from '@/game/chapters';
import { SkinSwatch } from '@/ui/levels/SkinSwatch';
import { colors, fontSizes, radii, spacing } from '@/ui/tokens';

/**
 * A completed chapter album on the win overlay (spec §8, DECISIONS 52): the chapter, the coins it
 * paid and, when the chapter skin was not owned yet, the new paper with a preview.
 */
function AlbumRewardNoticeComponent({ reward }: { reward: AlbumChapterReward }) {
  const { t } = useTranslation();
  const title = t('album.rewardTitle', { chapter: reward.chapter });
  const coins = t('album.rewardCoins', { count: reward.coins });
  const skin =
    reward.skin !== null
      ? t('album.rewardSkin', { skin: t(`themes.skins.${reward.skin}`) })
      : null;
  return (
    <View
      style={styles.box}
      accessible
      accessibilityLabel={[title, coins, skin].filter((p) => p !== null).join(', ')}
      testID={`album-reward-${reward.chapter}`}
    >
      <View style={styles.titleRow}>
        <Ionicons name="images" size={18} color={colors.accent} />
        <Text style={styles.title}>{title}</Text>
      </View>
      <Text style={styles.coins}>{coins}</Text>
      {reward.skin !== null && skin !== null ? (
        <View style={styles.skinRow}>
          <SkinSwatch skin={reward.skin} size={28} />
          <Text style={styles.skin}>{skin}</Text>
        </View>
      ) : null}
    </View>
  );
}

export const AlbumRewardNotice = memo(AlbumRewardNoticeComponent);

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { fontSize: fontSizes.body, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  coins: { fontSize: fontSizes.body, fontWeight: '800', color: colors.coin },
  skinRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  skin: { fontSize: fontSizes.small, fontWeight: '700', color: colors.ink },
});
