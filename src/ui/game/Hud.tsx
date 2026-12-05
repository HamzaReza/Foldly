import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Rect } from '@/render/layout';
import { CoinPill } from '@/ui/CoinPill';
import { RoundButton } from '@/ui/RoundButton';
import { Text } from '@/ui/Text';
import { colors, lip, radii, spacing, zIndex } from '@/ui/tokens';

const PAUSE_SIZE = 44;

interface HudProps {
  rect: Rect;
  level: number;
  hard: boolean;
  coins: number;
  /** Stars the current pace is on track for (shown as the stars pill under the title). */
  stars: number;
  onPause: () => void;
  /** Replaces "Level N" (the Daily shows its own title). */
  title?: string;
}

/**
 * Top bar (spec §12): a round pause button, "Level N" (a trophy on hard levels) over the pill of
 * stars the player is on pace for, and the coin balance.
 */
function HudComponent({ rect, level, hard, coins, stars, onPause, title }: HudProps) {
  const { t } = useTranslation();
  const heading = title ?? t('hud.level', { level });
  return (
    <View
      pointerEvents="box-none"
      style={[styles.bar, { top: rect.y, left: rect.x, width: rect.width, height: rect.height }]}
    >
      {/* Centred on the bar, not between the pause button and the coin pill (whose width changes). */}
      <View pointerEvents="none" style={styles.centre}>
        <View
          style={styles.title}
          accessible
          accessibilityRole="header"
          accessibilityLabel={hard ? `${heading}, ${t('hud.hard')}` : heading}
        >
          {hard ? <Ionicons name="trophy" size={18} color={colors.coin} /> : null}
          <Text variant="title" numberOfLines={1} adjustsFontSizeToFit style={styles.titleText}>
            {heading}
          </Text>
        </View>
        <View
          style={styles.starsPill}
          accessible
          accessibilityLabel={t('minimap.pace', { count: stars })}
        >
          {[1, 2, 3].map((n) => (
            <Ionicons
              key={n}
              name="star"
              size={12}
              color={n <= stars ? colors.star : colors.starEmpty}
            />
          ))}
        </View>
      </View>
      <RoundButton
        icon="pause"
        accessibilityLabel={t('hud.pause')}
        onPress={onPause}
        size={PAUSE_SIZE}
        style={styles.pause}
        testID="pause"
      />
      <CoinPill coins={coins} />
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
  // A fixed height: in the centred row the raised face would otherwise grow to the bar's height.
  pause: { height: PAUSE_SIZE + lip.md },
  centre: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    start: 104,
    end: 104,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  titleText: { fontSize: 24, lineHeight: 28, flexShrink: 1 },
  starsPill: {
    flexDirection: 'row',
    gap: 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomWidth: 2,
  },
});
