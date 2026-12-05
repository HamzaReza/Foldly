import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ECONOMY } from '@/config/economy';
import { colors, fontSizes, MIN_TOUCH, radii, spacing } from '@/ui/tokens';
import type { ProductId } from '@shared/products';

import { periodKey, type ProductButton } from './shopModel';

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
    <View style={styles.card} testID="vip-card">
      <View style={styles.header}>
        <Ionicons name="diamond" size={22} color={colors.coin} />
        <Text style={styles.title} accessibilityRole="header">
          {t('shop.vipTitle')}
        </Text>
      </View>
      <View style={styles.benefits}>
        {benefits.map((text) => (
          <View key={text} style={styles.benefit}>
            <Ionicons name="checkmark-circle" size={18} color={colors.accent} />
            <Text style={styles.benefitText}>{text}</Text>
          </View>
        ))}
      </View>

      {active ? (
        <>
          <Text style={styles.active} testID="vip-active">
            {t('shop.vipActive')}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('shop.manage')}
            onPress={onManage}
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
            testID="vip-manage"
          >
            <Text style={styles.secondaryText}>{t('shop.manage')}</Text>
          </Pressable>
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
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={t('shop.vipSubscribeA11y', { plan: name, price: priceText })}
                accessibilityState={{ disabled, busy }}
                disabled={disabled}
                onPress={() => onSubscribe(id)}
                style={({ pressed }) => [
                  styles.plan,
                  pressed && styles.pressed,
                  disabled && styles.disabled,
                ]}
                testID={`vip-${id}`}
              >
                {busy || button.kind === 'loading' ? (
                  <ActivityIndicator color={colors.accentInk} />
                ) : (
                  <>
                    <Text style={styles.planName}>{name}</Text>
                    <Text style={styles.planPrice}>{priceText}</Text>
                  </>
                )}
              </Pressable>
            );
          })}
        </View>
      )}

      <Text style={styles.note}>{t('shop.vipRenewal')}</Text>
      <View style={styles.links}>
        <Pressable
          accessibilityRole="link"
          onPress={onTerms}
          style={styles.link}
          testID="vip-terms"
        >
          <Text style={styles.linkText}>{t('shop.terms')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="link"
          onPress={onPrivacy}
          style={styles.link}
          testID="vip-privacy"
        >
          <Text style={styles.linkText}>{t('shop.privacy')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export const VipCard = memo(VipCardComponent);

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.coin,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: {
    flex: 1,
    fontSize: fontSizes.title,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'start',
  },
  benefits: { gap: spacing.xs },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  benefitText: { flex: 1, fontSize: fontSizes.small, color: colors.ink, textAlign: 'start' },
  active: { fontSize: fontSizes.body, fontWeight: '700', color: colors.ink, textAlign: 'start' },
  plans: { flexDirection: 'row', gap: spacing.sm },
  plan: {
    flex: 1,
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.accent,
  },
  planName: { fontSize: fontSizes.small, fontWeight: '700', color: colors.accentInk },
  planPrice: {
    fontSize: fontSizes.body,
    fontWeight: '800',
    color: colors.accentInk,
    textAlign: 'center',
  },
  secondary: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  secondaryText: { fontSize: fontSizes.body, fontWeight: '700', color: colors.ink },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.45 },
  note: { fontSize: fontSizes.caption, color: colors.inkMuted, lineHeight: 17, textAlign: 'start' },
  links: { flexDirection: 'row', gap: spacing.lg },
  link: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  linkText: {
    fontSize: fontSizes.small,
    fontWeight: '700',
    color: colors.accent,
    textDecorationLine: 'underline',
  },
});
