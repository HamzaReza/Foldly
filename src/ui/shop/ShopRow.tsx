import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { IconName } from '@/ui/IconButton';
import { colors, fontSizes, MIN_TOUCH, radii, spacing } from '@/ui/tokens';

import type { ProductButton } from './shopModel';

interface ShopRowProps {
  icon: IconName;
  iconColor?: string;
  title: string;
  subtitle?: string;
  /** The button state (store products) or a coin price label (bundles, free coins). */
  button: ProductButton | { kind: 'label'; text: string; disabled?: boolean };
  /** This row's purchase or ad is running: spinner, and the button ignores taps. */
  busy: boolean;
  /** Another purchase is running: the button is disabled. */
  locked: boolean;
  /** What a screen reader hears for the button, e.g. "Buy 500 coins for $0.99". */
  buttonA11y: string;
  onPress: () => void;
  testID?: string;
}

/** One Shop item: icon, name, what it gives, and its buy button at the end edge. RTL-safe. */
function ShopRowComponent({
  icon,
  iconColor = colors.accent,
  title,
  subtitle,
  button,
  busy,
  locked,
  buttonA11y,
  onPress,
  testID,
}: ShopRowProps) {
  const { t } = useTranslation();
  const owned = button.kind === 'owned';
  const disabled =
    busy ||
    locked ||
    owned ||
    button.kind === 'loading' ||
    button.kind === 'unavailable' ||
    (button.kind === 'label' && button.disabled === true);

  let label: string;
  switch (button.kind) {
    case 'owned':
      label = t('shop.owned');
      break;
    case 'unavailable':
      label = t('shop.unavailable');
      break;
    case 'loading':
      label = t('shop.loading');
      break;
    case 'price':
      label = button.price;
      break;
    case 'label':
      label = button.text;
      break;
  }
  const spinning = busy || button.kind === 'loading';

  return (
    <View style={styles.row} testID={testID}>
      <View style={styles.icon}>
        <Ionicons name={icon} size={22} color={iconColor} />
      </View>
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        {subtitle !== undefined ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={owned ? `${title}, ${label}` : buttonA11y}
        accessibilityState={{ disabled, busy: spinning }}
        disabled={disabled}
        onPress={onPress}
        testID={testID !== undefined ? `${testID}-buy` : undefined}
        style={({ pressed }) => [
          styles.button,
          owned && styles.ownedButton,
          pressed && styles.pressed,
          disabled && !owned && styles.disabled,
        ]}
      >
        {spinning ? (
          <ActivityIndicator size="small" color={colors.accentInk} />
        ) : (
          <>
            {owned ? <Ionicons name="checkmark" size={16} color={colors.ink} /> : null}
            <Text style={[styles.buttonText, owned && styles.ownedText]} numberOfLines={1}>
              {label}
            </Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

export const ShopRow = memo(ShopRowComponent);

const styles = StyleSheet.create({
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  text: { flex: 1, gap: 2 },
  title: { fontSize: fontSizes.body, fontWeight: '700', color: colors.ink, textAlign: 'start' },
  subtitle: { fontSize: fontSizes.small, color: colors.inkMuted, textAlign: 'start' },
  button: {
    minHeight: MIN_TOUCH,
    minWidth: 92,
    maxWidth: 150,
    flexDirection: 'row',
    gap: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
  },
  ownedButton: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.45 },
  buttonText: { fontSize: fontSizes.small, fontWeight: '800', color: colors.accentInk },
  ownedText: { color: colors.ink },
});
