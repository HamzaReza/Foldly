import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { DogEar } from '@/ui/Card';
import type { IconName } from '@/ui/IconButton';
import { IconTile } from '@/ui/IconTile';
import { Raised } from '@/ui/Raised';
import { formatCountdown } from '@/ui/shop/shopModel';
import { useNow } from '@/ui/shop/useNow';
import { Text } from '@/ui/Text';
import { colors, lip, radii, spacing, tones, type ToneName } from '@/ui/tokens';

interface HomeMenuProps {
  /** When the Starter Pack offer ends (ms), or null when none runs. */
  offerEndsAt: number | null;
  /** Smaller icons for short screens. */
  compact: boolean;
  onLevels: () => void;
  onAlbum: () => void;
  onThemes: () => void;
  onShop: () => void;
}

interface TileProps {
  icon: IconName;
  tone: ToneName;
  label: string;
  onPress: () => void;
  testID: string;
  compact: boolean;
  accessibilityLabel?: string;
  /** Drawn over the tile's top edge (the Starter Pack countdown). */
  ribbon?: ReactNode;
}

function MenuTile({
  icon,
  tone,
  label,
  onPress,
  testID,
  compact,
  accessibilityLabel,
  ribbon,
}: TileProps) {
  return (
    <Raised
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      testID={testID}
      face={colors.surface}
      lip={colors.secondaryLip}
      borderColor={colors.secondaryLip}
      radius={radii.lg}
      depth={lip.md}
      style={styles.tile}
      faceStyle={[styles.face, compact && styles.faceCompact]}
    >
      <IconTile icon={icon} tone={tone} size={compact ? 38 : 46} />
      <Text
        variant="label"
        align="center"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        style={styles.label}
      >
        {label}
      </Text>
      <DogEar color={tones[tone].color} />
      {ribbon}
    </Raised>
  );
}

/**
 * The Shop tile. While the Starter Pack offer runs it wears a countdown ribbon and says so to a
 * screen reader; only this tile re-renders every second, and the ribbon goes at the end.
 */
function ShopTile({
  endsAt,
  compact,
  onPress,
}: {
  endsAt: number | null;
  compact: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const now = useNow(1000, endsAt !== null);
  const left = endsAt !== null ? endsAt - now : 0;
  const timeLeft = left > 0 ? formatCountdown(left) : null;
  const label = t('home.shop');
  return (
    <MenuTile
      icon="cart"
      tone="coral"
      label={label}
      onPress={onPress}
      testID="home-shop"
      compact={compact}
      accessibilityLabel={
        timeLeft !== null
          ? `${label}. ${t('home.starterBannerA11y', { time: timeLeft })}`
          : undefined
      }
      ribbon={
        timeLeft !== null ? (
          <View style={styles.ribbon} pointerEvents="none" testID="starter-pack-offer">
            <View style={styles.ribbonPill}>
              <Text variant="caption" color={colors.accentInk} style={styles.ribbonText}>
                {timeLeft}
              </Text>
            </View>
          </View>
        ) : undefined
      }
    />
  );
}

/** Home's secondary destinations as one row of paper tiles: Levels, Album, Themes, Shop. */
function HomeMenuComponent({
  offerEndsAt,
  compact,
  onLevels,
  onAlbum,
  onThemes,
  onShop,
}: HomeMenuProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <MenuTile
        icon="grid"
        tone="violet"
        label={t('home.levels')}
        onPress={onLevels}
        testID="home-levels"
        compact={compact}
      />
      <MenuTile
        icon="images"
        tone="mint"
        label={t('home.album')}
        onPress={onAlbum}
        testID="home-album"
        compact={compact}
      />
      <MenuTile
        icon="color-palette"
        tone="sky"
        label={t('home.themes')}
        onPress={onThemes}
        testID="home-themes"
        compact={compact}
      />
      <ShopTile endsAt={offerEndsAt} compact={compact} onPress={onShop} />
    </View>
  );
}

export const HomeMenu = memo(HomeMenuComponent);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  tile: { flex: 1 },
  face: {
    alignItems: 'center',
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    paddingHorizontal: spacing.xs,
    gap: spacing.xs,
    borderTopEndRadius: 0,
  },
  faceCompact: { paddingTop: spacing.sm, paddingBottom: spacing.xs },
  label: { alignSelf: 'stretch' },
  ribbon: {
    position: 'absolute',
    top: -9,
    start: 0,
    end: 0,
    alignItems: 'center',
  },
  ribbonPill: {
    paddingHorizontal: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.accentLip,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  ribbonText: { fontSize: 11, lineHeight: 15, fontVariant: ['tabular-nums'] },
});
