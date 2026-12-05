import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Badge } from '@/ui/Badge';
import { Card } from '@/ui/Card';
import { IconTile } from '@/ui/IconTile';
import { Text } from '@/ui/Text';
import { colors, spacing } from '@/ui/tokens';
import { PRODUCTS } from '@shared/products';

import { PriceButton } from './PriceButton';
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
    <Card dogEar={colors.accent} style={styles.card} testID="starter-pack-card">
      <View style={styles.header}>
        <IconTile icon="gift" tone="coral" size={52} solid />
        <View style={styles.headerText}>
          <Text variant="title" accessibilityRole="header">
            {t('shop.starterTitle')}
          </Text>
          <Badge
            label={countdown ?? t('shop.starterOneTime')}
            tone="coral"
            icon={countdown !== null ? 'time' : 'star'}
            style={styles.tag}
          />
        </View>
      </View>
      <View style={styles.contents}>
        {contents.map((line) => (
          <View key={line} style={styles.item}>
            <Ionicons name="checkmark-circle" size={18} color={colors.mintText} />
            <Text variant="label" style={styles.itemText}>
              {line}
            </Text>
          </View>
        ))}
      </View>
      <PriceButton
        look="primary"
        label={priceText}
        busy={busy || button.kind === 'loading'}
        disabled={disabled}
        onPress={onBuy}
        accessibilityLabel={t('shop.buyA11y', { name: t('shop.starterTitle'), price: priceText })}
        testID="starter-pack-buy"
      />
    </Card>
  );
}

export const StarterPackCard = memo(StarterPackCardComponent);

const styles = StyleSheet.create({
  card: { padding: spacing.lg, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingEnd: spacing.md },
  headerText: { flex: 1, alignItems: 'flex-start', gap: spacing.xs },
  tag: { alignSelf: 'flex-start' },
  contents: { gap: spacing.xs },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  itemText: { flex: 1 },
});
