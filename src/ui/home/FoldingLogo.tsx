import { memo, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import type { PaperSkin } from '@/render/skins';
import { colors, fontSizes, spacing } from '@/ui/tokens';

/** Half-sheet size in dp (the sheet is two halves side by side). */
const HALF_W = 54;
const SHEET_H = 96;
const FOLD_MS = 650;
const HOLD_MS = 550;
const REST_MS = 1100;

interface FoldingLogoProps {
  skin: PaperSkin;
  reducedMotion: boolean;
}

/**
 * Home logo (spec §12.1): a small sheet whose right half folds over onto the left and opens again,
 * showing the mirrored holes a single punch makes. In reduced motion the sheet stays open.
 */
function FoldingLogoComponent({ skin, reducedMotion }: FoldingLogoProps) {
  const { t } = useTranslation();
  /** 0 = open, 1 = folded flat onto the left half. */
  const fold = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(fold);
      fold.set(0);
      return;
    }
    const ease = Easing.inOut(Easing.sin);
    fold.set(
      withRepeat(
        withSequence(
          withDelay(REST_MS, withTiming(1, { duration: FOLD_MS, easing: ease })),
          withDelay(HOLD_MS, withTiming(0, { duration: FOLD_MS, easing: ease })),
        ),
        -1,
      ),
    );
    return () => cancelAnimation(fold);
  }, [fold, reducedMotion]);

  const flapStyle = useAnimatedStyle(() => {
    const p = fold.get();
    return {
      transform: [{ perspective: 300 }, { rotateY: `${-180 * p}deg` }],
      // Past edge-on the flap shows its back side.
      backgroundColor: p < 0.5 ? skin.front : skin.back,
    };
  });
  const shadeStyle = useAnimatedStyle(() => {
    const p = fold.get();
    return { opacity: interpolate(p, [0, 0.5, 1], [0, 0.35, 0]) };
  });

  return (
    <View style={styles.root} accessible accessibilityRole="image" accessibilityLabel={t('home.logoLabel')}>
      <View style={styles.sheet}>
        <View style={[styles.half, { backgroundColor: skin.front, borderColor: skin.edge }]}>
          <View style={[styles.hole, styles.holeLeft, { borderColor: skin.edge }]} />
        </View>
        <Animated.View
          style={[
            styles.half,
            styles.flap,
            { borderColor: skin.edge },
            flapStyle,
          ]}
        >
          {/* Folded, this hole lands exactly on the left one: one punch, two holes. */}
          <View style={[styles.hole, styles.holeRight, { borderColor: skin.edge }]} />
          <Animated.View style={[StyleSheet.absoluteFill, styles.shade, shadeStyle]} />
        </Animated.View>
        <View style={[styles.crease, { backgroundColor: skin.crease }]} />
      </View>
      <Text style={styles.title}>{t('home.title')}</Text>
      <Text style={styles.tagline}>{t('home.tagline')}</Text>
    </View>
  );
}

export const FoldingLogo = memo(FoldingLogoComponent);

const HOLE = 18;
/** Distance of each hole from the crease. */
const HOLE_GAP = 12;
const BORDER = 1.5;

const styles = StyleSheet.create({
  root: { alignItems: 'center', gap: spacing.xs },
  // The board is always drawn left-to-right, and so is the logo sheet.
  sheet: { flexDirection: 'row', direction: 'ltr', marginBottom: spacing.sm },
  half: {
    width: HALF_W,
    height: SHEET_H,
    borderWidth: BORDER,
    overflow: 'hidden',
  },
  flap: {
    borderLeftWidth: 0,
    transformOrigin: 'left center',
    backfaceVisibility: 'visible',
  },
  shade: { backgroundColor: '#2B2418' },
  hole: {
    position: 'absolute',
    top: SHEET_H / 2 - HOLE / 2 - 12,
    width: HOLE,
    height: HOLE,
    borderRadius: HOLE / 2,
    borderWidth: 1,
    backgroundColor: colors.background,
  },
  // Mirror images across the crease, HOLE_GAP from it on each side.
  holeLeft: { right: HOLE_GAP - BORDER },
  holeRight: { left: HOLE_GAP },
  crease: { position: 'absolute', left: HALF_W - 0.5, top: 0, width: 1, height: SHEET_H },
  title: { fontSize: fontSizes.display, fontWeight: '900', color: colors.ink, letterSpacing: 1 },
  tagline: { fontSize: fontSizes.body, color: colors.inkMuted },
});
