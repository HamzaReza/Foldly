import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { actionCount, punchCap, punchesUsed, starLimit, type Game } from '@/game/controller';
import { describePattern } from '@/game/a11y';
import { MINIMAP_LABEL_HEIGHT, type PlayLayout } from '@/render/layout';
import { Text } from '@/ui/Text';
import { colors, radii, spacing, zIndex } from '@/ui/tokens';

interface MinimapHudProps {
  layout: PlayLayout;
  game: Game;
}

/**
 * The minimap's React Native parts (spec §9): the Target / Now labels, screen-reader descriptions
 * over the two sheets (drawn in the canvas), and the counters as paper chips: punches used/cap and
 * actions against the current star threshold. The pace stars sit in the HUD's stars pill.
 */
function MinimapHudComponent({ layout, game }: MinimapHudProps) {
  const { t } = useTranslation();
  const { minimapTarget, minimapNow, counters } = layout;
  const { w, h, target } = game.level;
  const used = punchesUsed(game);
  const cap = punchCap(game);
  const actions = actionCount(game);
  const limit = starLimit(game);
  const targetText = useMemo(() => describePattern(t, target, w, h), [t, target, w, h]);
  const nowText = useMemo(
    () => describePattern(t, game.state.holed, w, h),
    [t, game.state.holed, w, h],
  );
  const labelTop = minimapTarget.y - MINIMAP_LABEL_HEIGHT;

  return (
    <>
      <Text
        variant="caption"
        color={colors.inkMuted}
        numberOfLines={1}
        style={[
          styles.label,
          { top: labelTop, left: minimapTarget.x, width: minimapTarget.width + 8 },
        ]}
      >
        {t('minimap.target')}
      </Text>
      <Text
        variant="caption"
        color={colors.inkMuted}
        numberOfLines={1}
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
        <View style={styles.chip}>
          <Ionicons name="radio-button-on" size={14} color={colors.accentText} />
          <Text
            variant="label"
            style={styles.counter}
            accessibilityLabel={t('minimap.punchesA11y', { used, cap })}
          >
            {t('minimap.punches', { used, cap })}
          </Text>
        </View>
        <View style={styles.chip}>
          <Ionicons name="footsteps" size={14} color={colors.brand} />
          <Text
            variant="label"
            style={styles.counter}
            accessibilityLabel={t('minimap.actionsA11y', { count: actions })}
          >
            {limit === null
              ? t('minimap.actions', { count: actions })
              : t('minimap.actionsLimit', { count: actions, limit })}
          </Text>
        </View>
      </View>
    </>
  );
}

export const MinimapHud = memo(MinimapHudComponent);

const styles = StyleSheet.create({
  label: { position: 'absolute', zIndex: zIndex.hud },
  sheet: { position: 'absolute', zIndex: zIndex.hud },
  counters: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'flex-end',
    gap: 6,
    zIndex: zIndex.hud,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 26,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomWidth: 3,
  },
  counter: { fontSize: 13, lineHeight: 18 },
});
