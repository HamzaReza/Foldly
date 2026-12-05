import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { coinUnlockCheck } from '@/config/economy';
import { HOLE_SHAPE_IDS, holeShapeCoinPrice } from '@/render/holeShapes';
import { resolveBoardSkin, SKIN_IDS, skinCoinPrice, type PaperSkin } from '@/render/skins';
import { useBoardTheme } from '@/render/useBoardTheme';
import {
  selectCoins,
  selectIsVip,
  selectOwnedShapes,
  selectOwnedSkins,
  useProgressStore,
} from '@/state/progressStore';
import { track } from '@/services/analytics';
import { selectHighContrast, useSettingsStore } from '@/state/settingsStore';
import { CoinBadge } from '@/ui/CoinBadge';
import { IconTile } from '@/ui/IconTile';
import { ScreenBackground } from '@/ui/ScreenBackground';
import { ScreenHeader } from '@/ui/settings/ScreenHeader';
import { useEffectiveReducedMotion } from '@/ui/settings/useEffectiveReducedMotion';
import { ThemeCard, type ThemeItemStatus } from '@/ui/themes/ThemeCard';
import { NotEnoughCoinsDialog, NotForSaleDialog, UnlockDialog } from '@/ui/themes/ThemeDialogs';
import { shapeStatus, skinStatus, themeGridColumns, type ThemeItem } from '@/ui/themes/themeItems';
import { Text } from '@/ui/Text';
import { Toast } from '@/ui/Toast';
import { colors, spacing } from '@/ui/tokens';

type ThemesDialog =
  | { kind: 'none' }
  | { kind: 'unlock'; item: ThemeItem; price: number }
  | { kind: 'coins'; item: ThemeItem; price: number }
  | { kind: 'notForSale'; item: ThemeItem; source: 'starterPack' | 'vip' };

const NONE: ThemesDialog = { kind: 'none' };
const H_PADDING = spacing.lg;
const GAP = spacing.md;

const itemPrice = (item: ThemeItem): number | null =>
  item.kind === 'skin' ? skinCoinPrice(item.id) : holeShapeCoinPrice(item.id);

/**
 * Themes (spec §12.7): paper skins and hole shapes with live previews. Owned items are selected
 * with a tap; coin items unlock after a confirmation (the store's unlock action re-checks
 * everything); Aurora comes with the Starter Pack and Gold with VIP.
 */
export default function ThemesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reducedMotion = useEffectiveReducedMotion();
  const coins = useProgressStore(selectCoins);
  const ownedSkins = useProgressStore(selectOwnedSkins);
  const ownedShapes = useProgressStore(selectOwnedShapes);
  const vip = useProgressStore(selectIsVip);
  const highContrast = useSettingsStore(selectHighContrast);
  const board = useBoardTheme();

  const [dialog, setDialog] = useState<ThemesDialog>(NONE);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const closeDialog = useCallback(() => setDialog(NONE), []);
  const hideToast = useCallback(() => setToast(null), []);

  const columns = themeGridColumns(width);
  const cardWidth = Math.floor((width - H_PADDING * 2 - GAP * (columns - 1)) / columns);

  // Previews show each skin as the board would (high contrast included), with every skin usable.
  const skinPreviews = useMemo(
    () => SKIN_IDS.map((id) => resolveBoardSkin(id, SKIN_IDS, true, highContrast)),
    [highContrast],
  );

  const nameOf = useCallback(
    (item: ThemeItem): string =>
      item.kind === 'skin' ? t(`themes.skins.${item.id}`) : t(`themes.shapes.${item.id}`),
    [t],
  );

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  const activate = useCallback((item: ThemeItem): boolean => {
    const store = useProgressStore.getState();
    return item.kind === 'skin' ? store.setActiveSkin(item.id) : store.setActiveShape(item.id);
  }, []);

  const press = useCallback(
    (item: ThemeItem, status: ThemeItemStatus) => {
      switch (status.kind) {
        case 'inUse':
          return;
        case 'owned':
          activate(item);
          return;
        case 'starterPack':
        case 'vip':
          setDialog({ kind: 'notForSale', item, source: status.kind });
          return;
        case 'coins': {
          const check = coinUnlockCheck({ price: status.price, owned: false, coins });
          setDialog(
            check.ok
              ? { kind: 'unlock', item, price: status.price }
              : { kind: 'coins', item, price: status.price },
          );
          return;
        }
      }
    },
    [activate, coins],
  );

  const confirmUnlock = useCallback(
    (item: ThemeItem) => {
      const store = useProgressStore.getState();
      const outcome = item.kind === 'skin' ? store.unlockSkin(item.id) : store.unlockShape(item.id);
      if (outcome.ok) {
        track('skin_unlocked', { id: item.id, kind: item.kind, source: 'coins' });
        // Buying keeps the active choice in the store (DECISIONS 56); the screen then uses it.
        activate(item);
        setDialog(NONE);
        setToast((prev) => ({
          id: (prev?.id ?? 0) + 1,
          text: t('themes.unlocked', { name: nameOf(item) }),
        }));
        return;
      }
      switch (outcome.reason) {
        case 'owned':
          activate(item);
          setDialog(NONE);
          return;
        case 'insufficient':
          setDialog({ kind: 'coins', item, price: itemPrice(item) ?? 0 });
          return;
        case 'notForSale':
          setDialog({
            kind: 'notForSale',
            item,
            source: item.kind === 'skin' && item.id === 'gold' ? 'vip' : 'starterPack',
          });
          return;
      }
    },
    [activate, nameOf, t],
  );

  const statusText = (status: ThemeItemStatus): string => {
    switch (status.kind) {
      case 'inUse':
        return t('themes.inUse');
      case 'owned':
        return t('themes.owned');
      case 'coins':
        return t('themes.price', { price: status.price });
      case 'starterPack':
        return t('themes.starterPack');
      case 'vip':
        return t('themes.vip');
    }
  };

  const statusA11y = (status: ThemeItemStatus): string => {
    switch (status.kind) {
      case 'inUse':
        return t('themes.inUseA11y');
      case 'owned':
        return t('themes.ownedA11y');
      case 'coins':
        return t('themes.lockedA11y', { count: status.price });
      case 'starterPack':
        return t('themes.starterPackA11y');
      case 'vip':
        return t('themes.vipA11y');
    }
  };

  const renderCard = (item: ThemeItem, status: ThemeItemStatus, previewSkin: PaperSkin) => {
    const name = nameOf(item);
    const kindLabel = t(item.kind === 'skin' ? 'themes.skinA11y' : 'themes.shapeA11y', { name });
    return (
      <ThemeCard
        key={`${item.kind}-${item.id}`}
        name={name}
        statusText={statusText(status)}
        accessibilityLabel={`${kindLabel}, ${statusA11y(status)}`}
        status={status}
        skin={previewSkin}
        shape={item.kind === 'shape' ? item.id : board.shape}
        width={cardWidth}
        onPress={() => press(item, status)}
        testID={`theme-${item.kind}-${item.id}`}
      />
    );
  };

  return (
    <ScreenBackground style={{ paddingTop: insets.top }}>
      <ScreenHeader
        title={t('themes.title')}
        backLabel={t('themes.back')}
        onBack={goBack}
        end={<CoinBadge coins={coins} />}
      />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
      >
        <View style={styles.sectionRow}>
          <IconTile icon="layers" tone="sky" size={36} />
          <Text variant="heading" accessibilityRole="header" style={styles.section}>
            {t('themes.paperSection')}
          </Text>
        </View>
        <View style={styles.grid}>
          {SKIN_IDS.map((id, index) =>
            renderCard(
              { kind: 'skin', id },
              skinStatus(id, ownedSkins, vip, board.skin.id),
              skinPreviews[index]!,
            ),
          )}
        </View>
        <View style={[styles.sectionRow, styles.laterSection]}>
          <IconTile icon="shapes" tone="pink" size={36} />
          <Text variant="heading" accessibilityRole="header" style={styles.section}>
            {t('themes.shapesSection')}
          </Text>
        </View>
        <Text variant="caption" color={colors.inkMuted} style={styles.note}>
          {t('themes.shapesNote')}
        </Text>
        <View style={styles.grid}>
          {HOLE_SHAPE_IDS.map((id) =>
            renderCard(
              { kind: 'shape', id },
              shapeStatus(id, ownedShapes, board.shape),
              board.skin,
            ),
          )}
        </View>
      </ScrollView>

      {dialog.kind === 'unlock' ? (
        <UnlockDialog
          name={nameOf(dialog.item)}
          price={dialog.price}
          coins={coins}
          reducedMotion={reducedMotion}
          onConfirm={() => confirmUnlock(dialog.item)}
          onCancel={closeDialog}
        />
      ) : null}
      {dialog.kind === 'coins' ? (
        <NotEnoughCoinsDialog
          name={nameOf(dialog.item)}
          price={dialog.price}
          coins={coins}
          reducedMotion={reducedMotion}
          onClose={closeDialog}
        />
      ) : null}
      {dialog.kind === 'notForSale' ? (
        <NotForSaleDialog
          name={nameOf(dialog.item)}
          source={dialog.source}
          reducedMotion={reducedMotion}
          onClose={closeDialog}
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
  content: { paddingHorizontal: H_PADDING, paddingTop: spacing.sm, gap: spacing.md },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  laterSection: { marginTop: spacing.md },
  section: { flex: 1 },
  note: { marginTop: -spacing.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
});
