import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { IconButton } from '@/ui/IconButton';
import { colors, radii, spacing } from '@/ui/tokens';

interface HomeMenuProps {
  onLevels: () => void;
  onAlbum: () => void;
  onThemes: () => void;
  onShop: () => void;
  onSettings: () => void;
}

/** Home's secondary destinations: Levels, Album, Themes, Shop and Settings. */
function HomeMenuComponent({ onLevels, onAlbum, onThemes, onShop, onSettings }: HomeMenuProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <IconButton
        icon="grid"
        label={t('home.levels')}
        accessibilityLabel={t('home.levels')}
        onPress={onLevels}
        style={styles.item}
        testID="home-levels"
      />
      <IconButton
        icon="images"
        label={t('home.album')}
        accessibilityLabel={t('home.album')}
        onPress={onAlbum}
        style={styles.item}
        testID="home-album"
      />
      <IconButton
        icon="color-palette"
        label={t('home.themes')}
        accessibilityLabel={t('home.themes')}
        onPress={onThemes}
        style={styles.item}
        testID="home-themes"
      />
      <IconButton
        icon="cart"
        label={t('home.shop')}
        accessibilityLabel={t('home.shop')}
        onPress={onShop}
        style={styles.item}
        testID="home-shop"
      />
      <IconButton
        icon="settings"
        label={t('home.settings')}
        accessibilityLabel={t('home.settings')}
        onPress={onSettings}
        style={styles.item}
        testID="home-settings"
      />
    </View>
  );
}

export const HomeMenu = memo(HomeMenuComponent);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  item: { flex: 1, minHeight: 60 },
});
