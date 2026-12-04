import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import {
  actionCount,
  currentStars,
  punchCap,
  punchesUsed,
  starLimit,
  type Game,
} from '@/game/controller';
import { describePattern } from '@/game/a11y';
import { MINIMAP_LABEL_HEIGHT, type PlayLayout } from '@/render/layout';
import { colors, fontSizes, spacing, zIndex } from '@/ui/tokens';

interface MinimapHudProps {
  layout: PlayLayout;
  game: Game;
}

/**
 * The minimap's React Native parts (spec §9): the Target / Now labels, screen-reader descriptions
 * over the two sheets (drawn in the canvas), and the counters: punches used/cap, actions against
 * the current star threshold, and three star pips for the pace.
 */
function MinimapHudComponent({ layout, game }: MinimapHudProps) {
  const { t } = useTranslation();
  const { minimapTarget, minimapNow, counters } = layout;
  const { w, h, target } = game.level;
  const used = punchesUsed(game);
  const cap = punchCap(game);
  const actions = actionCount(game);
  const limit = starLimit(game);
  const stars = currentStars(game);
  const targetText = useMemo(() => describePattern(t, target, w, h), [t, target, w, h]);
  const nowText = useMemo(
    () => describePattern(t, game.state.holed, w, h),
    [t, game.state.holed, w, h],
  );
  const labelTop = minimapTarget.y - MINIMAP_LABEL_HEIGHT;

  return (
    <>
      <Text
        style={[
          styles.label,
          { top: labelTop, left: minimapTarget.x, width: minimapTarget.width + 8 },
        ]}
      >
        {t('minimap.target')}
      </Text>
      <Text
        style={[styles.label, { top: labelTop, left: minimapNow.x, width: minimapNow.width + 8 }]}
      >
        {t('minimap.now')}
      </Text>
      <View
        accessible
        accessibilityLabel={`${t('a11y.targetTitle')}. ${targetText}`}
        style={[
          styles.sheet,
          {
            top: minimapTarget.y,
            left: minimapTarget.x,
            width: minimapTarget.width,
            height: minimapTarget.height,
          },
        ]}
      />
      <View
        accessible
        accessibilityLabel={`${t('a11y.nowTitle')}. ${nowText}`}
        style={[
          styles.sheet,
          {
            top: minimapNow.y,
            left: minimapNow.x,
            width: minimapNow.width,
            height: minimapNow.height,
          },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.counters,
          { top: counters.y, left: counters.x, width: counters.width, minHeight: counters.height },
        ]}
      >
        <Text style={styles.counter} accessibilityLabel={t('minimap.punchesA11y', { used, cap })}>
          {t('minimap.punches', { used, cap })}
        </Text>
        <Text
          style={styles.counter}
          accessibilityLabel={t('minimap.actionsA11y', { count: actions })}
        >
          {limit === null
            ? t('minimap.actions', { count: actions })
            : t('minimap.actionsLimit', { count: actions, limit })}
        </Text>
        <View
          style={styles.pips}
          accessible
          accessibilityLabel={t('minimap.pace', { count: stars })}
        >
          {[1, 2, 3].map((n) => (
            <Ionicons
              key={n}
              name={n <= stars ? 'star' : 'star-outline'}
              size={16}
              color={n <= stars ? colors.star : colors.starEmpty}
            />
          ))}
        </View>
      </View>
    </>
  );
}

export const MinimapHud = memo(MinimapHudComponent);

const styles = StyleSheet.create({
  label: {
    position: 'absolute',
    fontSize: fontSizes.caption,
    fontWeight: '700',
    color: colors.inkMuted,
    zIndex: zIndex.hud,
  },
  sheet: { position: 'absolute', zIndex: zIndex.hud },
  counters: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'flex-end',
    gap: spacing.xs,
    zIndex: zIndex.hud,
  },
  counter: { fontSize: fontSizes.small, fontWeight: '700', color: colors.ink },
  pips: { flexDirection: 'row', gap: 2 },
});
