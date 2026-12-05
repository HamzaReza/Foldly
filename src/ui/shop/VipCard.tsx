import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { ECONOMY } from '@/config/economy';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { IconTile } from '@/ui/IconTile';
import { Text } from '@/ui/Text';
import { colors, MIN_TOUCH, spacing } from '@/ui/tokens';
import type { ProductId } from '@shared/products';

import { PriceButton } from './PriceButton';
import { periodKey, type ProductButton } from './shopModel';

/** The VIP card's lip, under the deep indigo face. */
const VIP_EDGE = '#1C1960';
/** Secondary text on deep indigo (white at 80 %, still AA). */
const SOFT_INK = 'rgba(255, 255, 255, 0.8)';

export interface VipPlan {
  id: ProductId;
  button: ProductButton;
}

interface VipCardProps {
  plans: readonly VipPlan[];
  /** The player has VIP (from customer info). */
  active: boolean;
  busyId: string | null;
  locked: boolean;
  onSubscribe: (id: ProductId) => void;
  onManage: () => void;
  onTerms: () => void;
  onPrivacy: () => void;
}

const PLAN_NAME_KEY: Partial<Record<ProductId, string>> = {
  vip_weekly: 'shop.vipWeekly',
  vip_monthly: 'shop.vipMonthly',
};

/**
 * VIP (spec §12.6, §14): the benefits, a button per plan with its price and period, the
 * auto-renewal note and the Terms / Privacy links. A VIP sees "You're a VIP" and Manage
 * subscription instead of the plans.
 */
function VipCardComponent({
  plans,
  active,
  busyId,
  locked,
  onSubscribe,
  onManage,
  onTerms,
  onPrivacy,
}: VipCardProps) {
  const { t } = useTranslation();
  const benefits = [
    t('shop.vipBenefitCoins', { count: ECONOMY.vipDailyCoins }),
    t('shop.vipBenefitHints', { count: ECONOMY.vipDailyHints }),
    t('shop.vipBenefitPunch'),
    t('shop.vipBenefitGold'),
    t('shop.vipBenefitNoAds'),
    t('shop.vipBenefitBadge'),
  ];

  return (
    <Card
      face={colors.brandDeep}
      edge={VIP_EDGE}
      dogEar={colors.sunshine}
      style={styles.card}
      testID="vip-card"
    >
      <View style={styles.header}>
        <IconTile icon="diamond" tone="sunshine" size={52} solid />
        <Text
          variant="title"
          color={colors.surface}
          accessibilityRole="header"
          style={styles.title}
        >
          {t('shop.vipTitle')}
        </Text>
      </View>
      <View style={styles.benefits}>
        {benefits.map((text) => (
          <View key={text} style={styles.benefit}>
            <Ionicons name="checkmark-circle" size={20} color={colors.sunshine} />
            <Text variant="label" color={colors.surface} style={styles.benefitText}>
              {text}
            </Text>
          </View>
        ))}
      </View>

      {active ? (
        <>
          <View style={styles.activeRow}>
            <Ionicons name="star" size={20} color={colors.sunshine} />
            <Text variant="heading" color={colors.sunshine} testID="vip-active">
              {t('shop.vipActive')}
            </Text>
          </View>
          <Button
            label={t('shop.manage')}
            variant="secondary"
            onPress={onManage}
            testID="vip-manage"
          />
        </>
      ) : (
        <View style={styles.plans}>
          {plans.map(({ id, button }) => {
            const name = t(PLAN_NAME_KEY[id] ?? 'shop.vipTitle');
            const busy = busyId === id;
            const disabled = busy || locked || button.kind !== 'price';
            let priceText: string;
            if (button.kind === 'price') {
              const key = periodKey(button.period);
              priceText = key !== null ? t(key, { price: button.price }) : button.price;
            } else if (button.kind === 'owned') {
              priceText = t('shop.owned');
            } else if (button.kind === 'unavailable') {
              priceText = t('shop.unavailable');
            } else {
              priceText = t('shop.loading');
            }
            return (
              <PriceButton
                key={id}
                look="primary"
                label={name}
                detail={priceText}
                busy={busy || button.kind === 'loading'}
                disabled={disabled}
                onPress={() => onSubscribe(id)}
                accessibilityLabel={t('shop.vipSubscribeA11y', { plan: name, price: priceText })}
                testID={`vip-${id}`}
                style={styles.plan}
                tall
              />
            );
          })}
        </View>
      )}

      <Text variant="caption" color={SOFT_INK}>
        {t('shop.vipRenewal')}
      </Text>
      <View style={styles.links}>
        <Pressable
          accessibilityRole="link"
          onPress={onTerms}
          style={styles.link}
          testID="vip-terms"
        >
          <Text variant="label" color={colors.sunshine} style={styles.linkText}>
            {t('shop.terms')}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="link"
          onPress={onPrivacy}
          style={styles.link}
          testID="vip-privacy"
        >
          <Text variant="label" color={colors.sunshine} style={styles.linkText}>
            {t('shop.privacy')}
          </Text>
        </Pressable>
      </View>
    </Card>
  );
}

export const VipCard = memo(VipCardComponent);

const styles = StyleSheet.create({
  card: { gap: spacing.md, padding: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingEnd: spacing.md },
  title: { flex: 1 },
  benefits: { gap: spacing.sm },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  benefitText: { flex: 1 },
  activeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  plans: { flexDirection: 'row', gap: spacing.sm },
  plan: { flex: 1 },
  links: { flexDirection: 'row', gap: spacing.lg },
  // Each link gets a definite half of the row, so a long name wraps instead of being clipped.
  link: { flex: 1, minHeight: MIN_TOUCH, justifyContent: 'center' },
  linkText: { textDecorationLine: 'underline' },
});
