import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import type { IconName } from '@/ui/IconButton';
import { IconTile } from '@/ui/IconTile';
import { Text } from '@/ui/Text';
import { colors, spacing, type ToneName } from '@/ui/tokens';

import { PriceButton, type PriceLook } from './PriceButton';
import type { ProductButton } from './shopModel';

interface ShopRowProps {
  icon: IconName;
  /** Colour of the icon tile. */
  tone?: ToneName;
  title: string;
  subtitle?: string;
  /** The button state (store products) or a coin price label (bundles, free coins). */
  button: ProductButton | { kind: 'label'; text: string; disabled?: boolean };
  /** Look of a label button: gold for a coin price (default), mint for a free reward. */
  labelLook?: Extract<PriceLook, 'gold' | 'mint'>;
  /** This row's purchase or ad is running: spinner, and the button ignores taps. */
  busy: boolean;
  /** Another purchase is running: the button is disabled. */
  locked: boolean;
  /** What a screen reader hears for the button, e.g. "Buy 500 coins for $0.99". */
  buttonA11y: string;
  onPress: () => void;
  testID?: string;
}

/** One Shop item: icon tile, name, what it gives, and its raised buy button at the end edge. */
function ShopRowComponent({
  icon,
  tone = 'coral',
  title,
  subtitle,
  button,
  labelLook = 'gold',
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
  let look: PriceLook = 'primary';
  if (owned) look = 'owned';
  else if (button.kind === 'label') look = labelLook;

  return (
    <View style={styles.row} testID={testID}>
      <IconTile icon={icon} tone={tone} size={44} />
      <View style={styles.text}>
        <Text variant="label">{title}</Text>
        {subtitle !== undefined ? (
          <Text variant="caption" color={colors.inkMuted}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <PriceButton
        look={look}
        label={label}
        busy={busy || button.kind === 'loading'}
        disabled={disabled}
        onPress={onPress}
        accessibilityLabel={owned ? `${title}, ${label}` : buttonA11y}
        testID={testID !== undefined ? `${testID}-buy` : undefined}
        style={styles.button}
      />
    </View>
  );
}

export const ShopRow = memo(ShopRowComponent);

const styles = StyleSheet.create({
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, gap: 2 },
  button: { maxWidth: 150 },
});
