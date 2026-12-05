import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSizes, MIN_TOUCH, radii, spacing } from '@/ui/tokens';
import { PRODUCTS } from '@shared/products';

import type { ProductButton } from './shopModel';

interface StarterPackCardProps {
  button: ProductButton;
  /** "Ends in 71:59:59" while the Home offer runs, else null. */
  countdown: string | null;
  busy: boolean;
  locked: boolean;
  onBuy: () => void;
}

const PACK = PRODUCTS.starter_pack;

/** The one-time Starter Pack (spec §14): its contents, the offer countdown and the price. */
function StarterPackCardComponent({
  button,
  countdown,
  busy,
  locked,
  onBuy,
}: StarterPackCardProps) {
  const { t } = useTranslation();
  const contents = [
    t('home.rewardCoins', { count: PACK.grant.coins }),
    t('home.rewardHints', { count: PACK.grant.hints }),
    t('home.rewardExtraPunches', { count: PACK.grant.extraPunches }),
    t('shop.starterSkin', { name: t('themes.skins.aurora') }),
  ];
  const disabled = busy || locked || button.kind !== 'price';
  const priceText =
    button.kind === 'price'
      ? button.price
      : button.kind === 'unavailable'
        ? t('shop.unavailable')
        : t('shop.loading');

  return (
    <View style={styles.card} testID="starter-pack-card">
      <View style={styles.header}>
        <Ionicons name="gift" size={22} color={colors.accent} />
        <Text style={styles.title} accessibilityRole="header">
          {t('shop.starterTitle')}
        </Text>
        <Text style={styles.tag}>{countdown ?? t('shop.starterOneTime')}</Text>
      </View>
      <Text style={styles.contents}>{contents.join(' · ')}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('shop.buyA11y', { name: t('shop.starterTitle'), price: priceText })}
        accessibilityState={{ disabled, busy }}
        disabled={disabled}
        onPress={onBuy}
        style={({ pressed }) => [
          styles.button,
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}
        testID="starter-pack-buy"
      >
        {busy || button.kind === 'loading' ? (
          <ActivityIndicator color={colors.accentInk} />
        ) : (
          <Text style={styles.buttonText}>{priceText}</Text>
        )}
      </Pressable>
    </View>
  );
}

export const StarterPackCard = memo(StarterPackCardComponent);

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.accent,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: {
    flex: 1,
    fontSize: fontSizes.title,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'start',
  },
  tag: {
    fontSize: fontSizes.caption,
    fontWeight: '700',
    color: colors.accent,
    fontVariant: ['tabular-nums'],
  },
  contents: { fontSize: fontSizes.small, color: colors.ink, lineHeight: 20, textAlign: 'start' },
  button: {
    minHeight: MIN_TOUCH + 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.accent,
  },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.45 },
  buttonText: { fontSize: fontSizes.body, fontWeight: '800', color: colors.accentInk },
});
