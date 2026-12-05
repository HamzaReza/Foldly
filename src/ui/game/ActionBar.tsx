import { memo } from 'react';
import { I18nManager, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ECONOMY } from '@/config/economy';
import { formatNumber } from '@/i18n/numbers';
import type { Rect } from '@/render/layout';
import { CoinIcon } from '@/ui/CoinPill';
import type { IconName } from '@/ui/IconButton';
import { IconTile } from '@/ui/IconTile';
import { Raised } from '@/ui/Raised';
import { Text } from '@/ui/Text';
import { colors, lip, radii, spacing, zIndex, type ToneName } from '@/ui/tokens';

interface ActionBarProps {
  rect: Rect;
  hints: number;
  extraPunches: number;
  canUndo: boolean;
  canExtraPunch: boolean;
  hintBusy: boolean;
  onUndo: () => void;
  onHint: () => void;
  onRestart: () => void;
  onExtraPunch: () => void;
  /** False hides Extra Punch (not available in the Daily). */
  showExtraPunch?: boolean;
}

interface ActionTileProps {
  icon: IconName;
  tone: ToneName;
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  /** Owned count (coral badge). */
  count?: string;
  /** Coin price (light badge with a coin), shown when none are owned. */
  price?: string;
  disabled?: boolean;
  /** The icon points along the reading direction (undo), so it mirrors in RTL. */
  mirrorInRTL?: boolean;
  testID: string;
}

/** One action: a raised paper tile with a tinted icon tile, a label and a count or price badge. */
function ActionTile({
  icon,
  tone,
  label,
  accessibilityLabel,
  onPress,
  count,
  price,
  disabled = false,
  mirrorInRTL = false,
  testID,
}: ActionTileProps) {
  return (
    <Raised
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      testID={testID}
      face={colors.surface}
      lip={colors.secondaryLip}
      borderColor={colors.secondaryLip}
      radius={radii.md}
      depth={lip.sm}
      style={styles.tile}
      faceStyle={styles.face}
    >
      <View>
        <View style={mirrorInRTL && I18nManager.isRTL ? styles.mirrored : undefined}>
          <IconTile icon={icon} tone={tone} size={32} count={count} />
        </View>
        {price !== undefined ? (
          <View style={styles.price}>
            <CoinIcon size={12} />
            <Text variant="caption" style={styles.priceText}>
              {price}
            </Text>
          </View>
        ) : null}
      </View>
      <Text
        variant="caption"
        align="center"
        numberOfLines={1}
        adjustsFontSizeToFit
        style={styles.label}
      >
        {label}
      </Text>
    </Raised>
  );
}

/** Undo, Hint (count or price), Restart, Extra Punch (count or price) (spec §12). */
function ActionBarComponent({
  rect,
  hints,
  extraPunches,
  canUndo,
  canExtraPunch,
  hintBusy,
  onUndo,
  onHint,
  onRestart,
  onExtraPunch,
  showExtraPunch = true,
}: ActionBarProps) {
  const { t, i18n } = useTranslation();
  const count = (n: number): string => formatNumber(n, i18n.language);
  return (
    <View
      style={[styles.bar, { top: rect.y, left: rect.x, width: rect.width, height: rect.height }]}
    >
      <ActionTile
        icon="arrow-undo"
        tone="violet"
        mirrorInRTL
        label={t('actions.undo')}
        accessibilityLabel={t('actions.undoA11y')}
        onPress={onUndo}
        disabled={!canUndo}
        testID="undo"
      />
      <ActionTile
        icon="bulb"
        tone="sunshine"
        label={t('actions.hint')}
        count={hints > 0 ? count(hints) : undefined}
        price={hints === 0 ? count(ECONOMY.hintCost) : undefined}
        accessibilityLabel={
          hints > 0
            ? t('actions.hintA11y', { count: hints })
            : t('actions.hintPriceA11y', { price: ECONOMY.hintCost })
        }
        onPress={onHint}
        disabled={hintBusy}
        testID="hint"
      />
      <ActionTile
        icon="refresh"
        tone="sky"
        label={t('actions.restart')}
        accessibilityLabel={t('actions.restartA11y')}
        onPress={onRestart}
        testID="restart"
      />
      {showExtraPunch ? (
        <ActionTile
          icon="add-circle"
          tone="coral"
          label={t('actions.extraPunch')}
          count={extraPunches > 0 ? count(extraPunches) : undefined}
          price={extraPunches === 0 ? count(ECONOMY.extraPunchCost) : undefined}
          accessibilityLabel={
            extraPunches > 0
              ? t('actions.extraPunchA11y', { count: extraPunches })
              : t('actions.extraPunchPriceA11y', { price: ECONOMY.extraPunchCost })
          }
          onPress={onExtraPunch}
          disabled={!canExtraPunch}
          testID="extra-punch"
        />
      ) : null}
    </View>
  );
}

export const ActionBar = memo(ActionBarComponent);

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: 2,
    zIndex: zIndex.hud,
  },
  tile: { flex: 1, maxWidth: 96 },
  face: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingTop: 6,
    paddingBottom: 4,
    paddingHorizontal: spacing.xs,
  },
  mirrored: { transform: [{ scaleX: -1 }] },
  label: { fontSize: 12, lineHeight: 15, alignSelf: 'stretch' },
  price: {
    position: 'absolute',
    top: -6,
    end: -22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 18,
    paddingStart: 2,
    paddingEnd: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  priceText: { fontSize: 11, lineHeight: 14 },
});
