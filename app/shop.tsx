import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ensureAdsStarted, showRewarded, useRewardedReady } from '@/services/ads';
import { track } from '@/services/analytics';
import {
  manageSubscriptionsUrl,
  purchase,
  restorePurchases,
  useIapStatus,
  useProducts,
} from '@/services/iap';
import { useAccountStore } from '@/state/accountStore';
import {
  freeCoinsAvailability,
  starterPackExpiresAt,
  starterPackOfferVisible,
} from '@/state/progressModel';
import {
  selectCoins,
  selectEntitlements,
  selectFreeCoins,
  selectLevel,
  selectSignInNudge,
  selectStarterPackOffer,
  selectStarterPackPurchased,
  useProgressStore,
} from '@/state/progressStore';
import { useAccountActions } from '@/ui/account/useAccountActions';
import { CoinBadge } from '@/ui/CoinBadge';
import { ScreenBackground } from '@/ui/ScreenBackground';
import { ScreenHeader } from '@/ui/settings/ScreenHeader';
import { NavRow, SettingsNote, SettingsSection } from '@/ui/settings/SettingsSection';
import { SETTINGS_LINKS } from '@/ui/settings/links';
import { useEffectiveReducedMotion } from '@/ui/settings/useEffectiveReducedMotion';
import {
  BundleConfirmDialog,
  ShopNotEnoughCoinsDialog,
  SignInPromptDialog,
} from '@/ui/shop/ShopDialogs';
import { ShopRow } from '@/ui/shop/ShopRow';
import {
  adMessageKey,
  BUNDLE_SIZE,
  bundlePrice,
  BUNDLES,
  COIN_PACKS,
  findStoreProduct,
  formatCountdown,
  freeCoinsView,
  productButton,
  purchaseMessageKey,
  restoreMessageKey,
  showSignInPrompt,
  VIP_PLANS,
  type BundleId,
  type ProductButton,
} from '@/ui/shop/shopModel';
import { StarterPackCard } from '@/ui/shop/StarterPackCard';
import { useNow } from '@/ui/shop/useNow';
import { VipCard } from '@/ui/shop/VipCard';
import { Text } from '@/ui/Text';
import { Toast } from '@/ui/Toast';
import { colors, lip, radii, spacing, type ToneName } from '@/ui/tokens';
import { ECONOMY } from '@/config/economy';
import { logger } from '@/utils/logger';
import { PRODUCTS, type ProductId } from '@shared/products';

type ShopDialog =
  { kind: 'none' } | { kind: 'bundle'; bundle: BundleId } | { kind: 'notEnough'; bundle: BundleId };

type Busy = ProductId | 'restore' | 'freeCoins' | null;

const NONE: ShopDialog = { kind: 'none' };
const COIN_PACK_ICONS = ['ellipse', 'layers', 'cube'] as const;
const COIN_PACK_TONES: readonly ToneName[] = ['sunshine', 'tangerine', 'coral'];

/**
 * The Shop (spec §12.6, §14): Starter Pack, coin packs, Free coins ▶ (rewarded ad), power-up
 * bundles for coins, VIP, Remove Ads, Restore purchases and Manage subscription. Prices are the
 * store's priceString; one purchase runs at a time and every result ends in a toast. In mock
 * mode a "TEST PURCHASE" badge says nothing is charged.
 */
export default function ShopScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reducedMotion = useEffectiveReducedMotion();

  const iapStatus = useIapStatus();
  const { status: productsStatus, products } = useProducts();
  const rewardedReady = useRewardedReady();

  const coins = useProgressStore(selectCoins);
  const level = useProgressStore(selectLevel);
  const entitlements = useProgressStore(selectEntitlements);
  const starterPackOffer = useProgressStore(selectStarterPackOffer);
  const starterPackPurchased = useProgressStore(selectStarterPackPurchased);
  const freeCoins = useProgressStore(selectFreeCoins);
  const signInNudge = useProgressStore(selectSignInNudge);
  const accountStatus = useAccountStore((s) => s.status);

  const now = useNow(1000);
  const [busy, setBusy] = useState<Busy>(null);
  const running = useRef(false);
  const [dialog, setDialog] = useState<ShopDialog>(NONE);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const closeDialog = useCallback(() => setDialog(NONE), []);
  const hideToast = useCallback(() => setToast(null), []);
  const showToast = useCallback(
    (text: string) => setToast((prev) => ({ id: (prev?.id ?? 0) + 1, text })),
    [],
  );
  const account = useAccountActions(showToast);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  const open = useCallback(
    (url: string) => {
      Linking.openURL(url).catch((error: unknown) => {
        logger.warn('Could not open link', error);
        showToast(t('shop.linkFailed'));
      });
    },
    [showToast, t],
  );

  /** Runs one store or ad action at a time; a second tap while one runs is ignored. */
  const runExclusive = useCallback(async (id: Exclude<Busy, null>, task: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(id);
    try {
      await task();
    } finally {
      running.current = false;
      setBusy(null);
    }
  }, []);

  const buy = useCallback(
    (id: ProductId) =>
      void runExclusive(id, async () => {
        const result = await purchase(id);
        showToast(t(purchaseMessageKey(result)));
      }),
    [runExclusive, showToast, t],
  );

  const restore = useCallback(
    () =>
      void runExclusive('restore', async () => {
        const result = await restorePurchases();
        showToast(t(restoreMessageKey(result)));
      }),
    [runExclusive, showToast, t],
  );

  const watchForCoins = useCallback(
    () =>
      void runExclusive('freeCoins', async () => {
        const result = await showRewarded('FREE_COINS');
        const failure = adMessageKey(result);
        if (failure !== null) {
          showToast(t(failure));
          return;
        }
        const reward = useProgressStore.getState().claimFreeCoinsAd(Date.now());
        showToast(
          reward !== null
            ? t('shop.freeCoinsGot', { count: reward.coins })
            : t('shop.freeCoinsLimit'),
        );
      }),
    [runExclusive, showToast, t],
  );

  const bundleName = useCallback(
    (bundle: BundleId): string =>
      t(bundle === 'hints3' ? 'shop.bundleHints' : 'shop.bundleExtraPunches', {
        count: BUNDLE_SIZE,
      }),
    [t],
  );

  const pressBundle = useCallback(
    (bundle: BundleId) =>
      setDialog(
        coins >= bundlePrice(bundle) ? { kind: 'bundle', bundle } : { kind: 'notEnough', bundle },
      ),
    [coins],
  );

  const confirmBundle = useCallback(
    (bundle: BundleId) => {
      // The store re-checks the balance and spends and grants in one update.
      const outcome = useProgressStore.getState().buyBundle(bundle);
      if (outcome === null) {
        setDialog({ kind: 'notEnough', bundle });
        return;
      }
      setDialog(NONE);
      showToast(t('shop.bundleBought', { item: bundleName(bundle) }));
    },
    [bundleName, showToast, t],
  );

  // Consent and the ads SDK start from level 5 on; the Free coins ad needs them here too.
  useEffect(() => {
    ensureAdsStarted(level);
  }, [level]);

  useEffect(() => track('shop_opened'), []);

  // A guest who signs in some other way no longer needs the prompt.
  useEffect(() => {
    if (signInNudge && accountStatus === 'signedIn') {
      useProgressStore.getState().clearSignInNudge();
    }
  }, [accountStatus, signInNudge]);

  const signInFromPrompt = useCallback(async () => {
    await account.signIn();
    useProgressStore.getState().clearSignInNudge();
  }, [account]);

  const buttonFor = useCallback(
    (id: ProductId, owned: boolean): ProductButton =>
      productButton({
        iapStatus,
        productsStatus,
        product: findStoreProduct(products, id),
        owned,
      }),
    [iapStatus, products, productsStatus],
  );

  const offerState = useMemo(
    () => ({ level, starterPackOffer, starterPackPurchased }),
    [level, starterPackOffer, starterPackPurchased],
  );
  const offerVisible = starterPackOfferVisible(offerState, now);
  const offerEndsAt = offerVisible ? starterPackExpiresAt(offerState) : null;
  const starterCountdown =
    offerEndsAt !== null
      ? t('shop.starterEndsIn', { time: formatCountdown(offerEndsAt - now) })
      : null;

  const freeCoinsState = freeCoinsView(
    freeCoinsAvailability({ freeCoins }, now),
    rewardedReady,
    busy === 'freeCoins',
    now,
  );
  let freeCoinsSubtitle: string;
  let freeCoinsLabel: string;
  switch (freeCoinsState.kind) {
    case 'ready':
      freeCoinsSubtitle = t('shop.freeCoinsLeft', { count: freeCoinsState.leftToday });
      freeCoinsLabel = t('shop.watch');
      break;
    case 'adLoading':
      freeCoinsSubtitle = t('shop.freeCoinsLeft', { count: freeCoinsState.leftToday });
      freeCoinsLabel = t('shop.adLoading');
      break;
    case 'cooldown':
      freeCoinsSubtitle = t('shop.freeCoinsLeft', { count: freeCoinsState.leftToday });
      freeCoinsLabel = formatCountdown(freeCoinsState.remainingMs);
      break;
    case 'limit':
      freeCoinsSubtitle = t('shop.freeCoinsTomorrow');
      freeCoinsLabel = t('shop.watch');
      break;
    case 'busy':
      freeCoinsSubtitle = '';
      freeCoinsLabel = t('shop.watch');
      break;
  }
  const freeCoinsA11y =
    freeCoinsState.kind === 'cooldown'
      ? t('shop.freeCoinsWaitA11y', { time: formatCountdown(freeCoinsState.remainingMs) })
      : t('shop.freeCoinsA11y', { count: ECONOMY.freeCoinsAdReward });

  const locked = busy !== null;
  const priceA11y = (name: string, button: ProductButton): string =>
    t('shop.buyA11y', {
      name,
      price:
        button.kind === 'price'
          ? button.price
          : t(button.kind === 'loading' ? 'shop.loading' : 'shop.unavailable'),
    });

  const removeAdsButton = buttonFor('remove_ads', entitlements.noAds);
  const signInPrompt = showSignInPrompt(signInNudge, accountStatus);

  return (
    <ScreenBackground style={{ paddingTop: insets.top }}>
      <ScreenHeader
        title={t('shop.title')}
        backLabel={t('shop.back')}
        onBack={goBack}
        end={<CoinBadge coins={coins} />}
      />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
        testID="shop-scroll"
      >
        {iapStatus === 'mock' ? (
          <View style={styles.testBanner} testID="shop-test-purchase">
            <View style={styles.testBadge}>
              <Text variant="caption" color={colors.accentInk}>
                {t('shop.testPurchase')}
              </Text>
            </View>
            <Text variant="caption" style={styles.testNote}>
              {t('shop.testPurchaseNote')}
            </Text>
          </View>
        ) : null}
        {iapStatus === 'disabled' ? (
          <Text variant="caption" style={styles.notice} testID="shop-disabled">
            {t('shop.disabledNote')}
          </Text>
        ) : productsStatus === 'error' ? (
          <Text variant="caption" style={styles.notice} testID="shop-load-error">
            {t('shop.loadError')}
          </Text>
        ) : null}

        {!starterPackPurchased ? (
          <StarterPackCard
            button={buttonFor('starter_pack', false)}
            countdown={starterCountdown}
            busy={busy === 'starter_pack'}
            locked={locked}
            onBuy={() => buy('starter_pack')}
          />
        ) : null}

        <SettingsSection title={t('shop.sectionCoins')}>
          <ShopRow
            icon="play-circle"
            tone="mint"
            labelLook="mint"
            title={t('shop.freeCoins')}
            subtitle={
              freeCoinsSubtitle.length > 0
                ? `${t('shop.freeCoinsReward', { count: ECONOMY.freeCoinsAdReward })} · ${freeCoinsSubtitle}`
                : t('shop.freeCoinsReward', { count: ECONOMY.freeCoinsAdReward })
            }
            button={{
              kind: 'label',
              text: freeCoinsLabel,
              disabled: freeCoinsState.kind !== 'ready',
            }}
            busy={busy === 'freeCoins'}
            locked={locked}
            buttonA11y={freeCoinsA11y}
            onPress={watchForCoins}
            testID="free-coins"
          />
          {COIN_PACKS.map((id, index) => {
            const name = t('common.coins', { count: PRODUCTS[id].grant.coins });
            const button = buttonFor(id, false);
            return (
              <ShopRow
                key={id}
                icon={COIN_PACK_ICONS[index] ?? 'ellipse'}
                tone={COIN_PACK_TONES[index] ?? 'sunshine'}
                title={name}
                button={button}
                busy={busy === id}
                locked={locked}
                buttonA11y={priceA11y(name, button)}
                onPress={() => buy(id)}
                testID={`pack-${id}`}
              />
            );
          })}
        </SettingsSection>

        <SettingsSection title={t('shop.sectionPowerUps')}>
          {BUNDLES.map((bundle) => {
            const name = bundleName(bundle);
            const price = bundlePrice(bundle);
            return (
              <ShopRow
                key={bundle}
                icon={bundle === 'hints3' ? 'bulb' : 'radio-button-on'}
                tone={bundle === 'hints3' ? 'sunshine' : 'violet'}
                title={name}
                subtitle={t('shop.bundleCoinsOnly')}
                button={{ kind: 'label', text: t('common.coins', { count: price }) }}
                busy={false}
                locked={locked}
                buttonA11y={t('shop.bundleA11y', { item: name, count: price })}
                onPress={() => pressBundle(bundle)}
                testID={`bundle-${bundle}`}
              />
            );
          })}
        </SettingsSection>

        <VipCard
          plans={VIP_PLANS.map((id) => ({ id, button: buttonFor(id, false) }))}
          active={entitlements.vip}
          busyId={busy}
          locked={locked}
          onSubscribe={buy}
          onManage={() => open(manageSubscriptionsUrl())}
          onTerms={() => open(SETTINGS_LINKS.termsUrl)}
          onPrivacy={() => open(SETTINGS_LINKS.privacyUrl)}
        />

        <SettingsSection title={t('shop.sectionNoAds')}>
          <ShopRow
            icon="ban"
            tone="pink"
            title={t('shop.removeAdsTitle')}
            subtitle={t('shop.removeAdsBody')}
            button={removeAdsButton}
            busy={busy === 'remove_ads'}
            locked={locked}
            buttonA11y={priceA11y(t('shop.removeAdsTitle'), removeAdsButton)}
            onPress={() => buy('remove_ads')}
            testID="remove-ads"
          />
        </SettingsSection>

        <SettingsSection title={t('shop.sectionPurchases')}>
          <NavRow
            icon="refresh"
            tone="mint"
            label={busy === 'restore' ? t('shop.restoring') : t('shop.restore')}
            onPress={restore}
            disabled={locked || iapStatus === 'disabled'}
            testID="shop-restore"
          />
          <SettingsNote>{t('shop.restoreNote')}</SettingsNote>
          <NavRow
            icon="card"
            tone="sky"
            label={t('shop.manage')}
            external
            onPress={() => open(manageSubscriptionsUrl())}
            testID="shop-manage"
          />
        </SettingsSection>
      </ScrollView>

      {dialog.kind === 'bundle' ? (
        <BundleConfirmDialog
          item={bundleName(dialog.bundle)}
          price={bundlePrice(dialog.bundle)}
          coins={coins}
          reducedMotion={reducedMotion}
          onConfirm={() => confirmBundle(dialog.bundle)}
          onCancel={closeDialog}
        />
      ) : null}
      {dialog.kind === 'notEnough' ? (
        <ShopNotEnoughCoinsDialog
          item={bundleName(dialog.bundle)}
          price={bundlePrice(dialog.bundle)}
          coins={coins}
          reducedMotion={reducedMotion}
          onClose={closeDialog}
        />
      ) : null}
      {signInPrompt && dialog.kind === 'none' ? (
        <SignInPromptDialog
          busy={accountStatus === 'signingIn'}
          reducedMotion={reducedMotion}
          onSignIn={() => void signInFromPrompt()}
          onLater={() => useProgressStore.getState().clearSignInNudge()}
        />
      ) : null}
      {toast !== null ? (
        <Toast
          id={toast.id}
          text={toast.text}
          bottom={insets.bottom + spacing.xl}
          onDone={hideToast}
        />
      ) : null}
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.xl },
  testBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.danger,
    backgroundColor: colors.surface,
  },
  testBadge: {
    backgroundColor: colors.dangerLip,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  testNote: { flex: 1 },
  notice: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomWidth: 1 + lip.sm,
    padding: spacing.md,
  },
});
