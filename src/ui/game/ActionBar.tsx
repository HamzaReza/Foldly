import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ECONOMY } from '@/config/economy';
import type { Rect } from '@/render/layout';
import { IconButton } from '@/ui/IconButton';
import { spacing, zIndex } from '@/ui/tokens';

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
}: ActionBarProps) {
  const { t } = useTranslation();
  return (
    <View
      style={[styles.bar, { top: rect.y, left: rect.x, width: rect.width, height: rect.height }]}
    >
      <IconButton
        icon="arrow-undo"
        label={t('actions.undo')}
        accessibilityLabel={t('actions.undoA11y')}
        onPress={onUndo}
        disabled={!canUndo}
        style={styles.button}
        testID="undo"
      />
      <IconButton
        icon="bulb-outline"
        label={t('actions.hint')}
        badge={hints > 0 ? String(hints) : String(ECONOMY.hintCost)}
        badgeIsPrice={hints === 0}
        accessibilityLabel={
          hints > 0
            ? t('actions.hintA11y', { count: hints })
            : t('actions.hintPriceA11y', { price: ECONOMY.hintCost })
        }
        onPress={onHint}
        disabled={hintBusy}
        style={styles.button}
        testID="hint"
      />
      <IconButton
        icon="refresh"
        label={t('actions.restart')}
        accessibilityLabel={t('actions.restartA11y')}
        onPress={onRestart}
        style={styles.button}
        testID="restart"
      />
      <IconButton
        icon="add-circle-outline"
        label={t('actions.extraPunch')}
        badge={extraPunches > 0 ? String(extraPunches) : String(ECONOMY.extraPunchCost)}
        badgeIsPrice={extraPunches === 0}
        accessibilityLabel={
          extraPunches > 0
            ? t('actions.extraPunchA11y', { count: extraPunches })
            : t('actions.extraPunchPriceA11y', { price: ECONOMY.extraPunchCost })
        }
        onPress={onExtraPunch}
        disabled={!canExtraPunch}
        style={styles.button}
        testID="extra-punch"
      />
    </View>
  );
}

export const ActionBar = memo(ActionBarComponent);

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: spacing.sm,
    zIndex: zIndex.hud,
  },
  button: { minWidth: 72, minHeight: 56 },
});
