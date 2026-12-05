import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { formatNumber } from '@/i18n/numbers';

import { Text } from './Text';
import { colors, lip, radii, spacing } from './tokens';

interface CoinPillProps {
  coins: number;
  /** Shows a "+" that opens the Shop. */
  onAdd?: () => void;
  /** Accessibility label of the "+". */
  addLabel?: string;
}

/** A sunshine coin with a star. */
export function CoinIcon({ size = 24 }: { size?: number }) {
  return (
    <View
      style={[styles.coin, { width: size, height: size, borderRadius: size / 2 }]}
      importantForAccessibility="no-hide-descendants"
    >
      <Ionicons name="star" size={Math.round(size * 0.5)} color={colors.sunshineLip} />
    </View>
  );
}

/** The coin balance: a paper pill with a coin, the number in the display face, and an optional "+". */
function CoinPillComponent({ coins, onAdd, addLabel }: CoinPillProps) {
  const { t, i18n } = useTranslation();
  return (
    <View style={[styles.pill, onAdd !== undefined && styles.withAdd]}>
      <View
        style={styles.balance}
        accessible
        accessibilityLabel={t('hud.coinBalance', { count: coins })}
      >
        <CoinIcon />
        <Text variant="number" style={styles.number}>
          {formatNumber(coins, i18n.language)}
        </Text>
      </View>
      {onAdd !== undefined ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={addLabel}
          onPress={onAdd}
          hitSlop={8}
          testID="coin-add"
          style={({ pressed }) => [styles.add, pressed && styles.addPressed]}
        >
          <Ionicons name="add" size={20} color={colors.accentInk} />
        </Pressable>
      ) : null}
    </View>
  );
}

export const CoinPill = memo(CoinPillComponent);

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 40,
    paddingStart: 5,
    paddingEnd: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomWidth: 1 + lip.sm,
  },
  withAdd: { paddingEnd: 5 },
  balance: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  coin: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.sunshine,
    borderWidth: 2,
    borderColor: colors.sunshineLip,
  },
  number: { minWidth: 18 },
  add: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
    borderBottomWidth: 3,
    borderBottomColor: colors.accentLip,
  },
  addPressed: { borderBottomWidth: 0, marginTop: 3 },
});
