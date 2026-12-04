import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Rect } from '@/render/layout';
import { CoinBadge } from '@/ui/CoinBadge';
import { IconButton } from '@/ui/IconButton';
import { colors, fontSizes, spacing, zIndex } from '@/ui/tokens';

interface HudProps {
  rect: Rect;
  level: number;
  hard: boolean;
  coins: number;
  onPause: () => void;
  /** Replaces "Level N" (the Daily shows its own title). */
  title?: string;
}

/** Top bar (spec §12): pause, "Level N" with a crown on hard levels, coin balance. */
function HudComponent({ rect, level, hard, coins, onPause, title }: HudProps) {
  const { t } = useTranslation();
  const heading = title ?? t('hud.level', { level });
  return (
    <View
      pointerEvents="box-none"
      style={[styles.bar, { top: rect.y, left: rect.x, width: rect.width, height: rect.height }]}
    >
      <IconButton
        icon="pause"
        accessibilityLabel={t('hud.pause')}
        onPress={onPause}
        testID="pause"
      />
      <View
        pointerEvents="none"
        style={styles.title}
        accessible
        accessibilityRole="header"
        accessibilityLabel={hard ? `${heading}, ${t('hud.hard')}` : heading}
      >
        {hard ? <Ionicons name="trophy" size={16} color={colors.coin} /> : null}
        <Text style={styles.titleText}>{heading}</Text>
      </View>
      <CoinBadge coins={coins} />
    </View>
  );
}

export const Hud = memo(HudComponent);

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    zIndex: zIndex.hud,
  },
  // Centred on the bar, not between the pause button and the coin badge (whose width changes).
  title: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  titleText: { fontSize: fontSizes.title, fontWeight: '800', color: colors.ink },
});
