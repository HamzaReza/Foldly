import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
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
  type SharedValue,
} from 'react-native-reanimated';

import type { PaperSkin } from '@/render/skins';
import type { IconName } from '@/ui/IconButton';
import { Text } from '@/ui/Text';
import { colors, spacing } from '@/ui/tokens';

/** Half-sheet size in dp (the sheet is two halves side by side). */
const HALF_W = 76;
const SHEET_H = 122;
const FOLD_MS = 700;
const HOLD_MS = 600;
const REST_MS = 1200;
/** One drift cycle of the confetti. */
const DRIFT_MS = 3600;
const SCENE_H = 186;
/** Wide enough for the confetti around the sheet; Home scales the whole logo to its space. */
const SCENE_W = 340;

/** Sheet colours: a bright paper whose back shows when the flap turns over. */
const SHEET_FRONT = colors.sky;
const SHEET_EDGE = '#2F86D1';
const SHEET_BACK = colors.pink;

interface Hole {
  icon: IconName;
  size: number;
  /** Distance of the hole's near edge from the crease. */
  gap: number;
  top: number;
}

/** The punched shapes on the left half; the flap carries their mirror images. */
const HOLES: readonly Hole[] = [
  { icon: 'star', size: 30, gap: 10, top: 14 },
  { icon: 'heart', size: 26, gap: 30, top: 50 },
  { icon: 'ellipse', size: 20, gap: 12, top: 88 },
];

interface Confetto {
  color: string;
  size: number;
  /** Position relative to the scene centre. */
  x: number;
  y: number;
  turn: number;
  phase: number;
}

const CONFETTI: readonly Confetto[] = [
  { color: colors.sunshine, size: 16, x: -128, y: -58, turn: 18, phase: 0 },
  { color: colors.mint, size: 12, x: -146, y: 30, turn: -24, phase: 0.3 },
  { color: colors.accent, size: 10, x: -104, y: 70, turn: 40, phase: 0.6 },
  { color: colors.violet, size: 14, x: 122, y: -66, turn: -12, phase: 0.15 },
  { color: colors.tangerine, size: 12, x: 146, y: 8, turn: 30, phase: 0.45 },
  { color: colors.mint, size: 9, x: 110, y: 64, turn: -36, phase: 0.75 },
  { color: colors.pink, size: 8, x: -60, y: -84, turn: 20, phase: 0.9 },
  { color: colors.sunshine, size: 10, x: 156, y: -30, turn: -18, phase: 0.55 },
  { color: colors.sky, size: 9, x: -160, y: -12, turn: 12, phase: 0.35 },
];

interface FoldingLogoProps {
  skin: PaperSkin;
  reducedMotion: boolean;
  /** The tagline under the wordmark (Home drops it when space is short). */
  showTagline?: boolean;
}

function HoleShape({ hole, side, skin }: { hole: Hole; side: 'left' | 'right'; skin: PaperSkin }) {
  const pos = side === 'left' ? { right: hole.gap } : { left: hole.gap };
  return (
    <View style={[styles.hole, pos, { top: hole.top }]}>
      {/* The punched edge's shadow, then the paper of the current skin seen through the hole. */}
      <Ionicons
        name={hole.icon}
        size={hole.size}
        color="rgba(26, 22, 60, 0.22)"
        style={styles.holeShadow}
      />
      <Ionicons name={hole.icon} size={hole.size} color={skin.front} />
    </View>
  );
}

function ConfettoView({ c, drift }: { c: Confetto; drift: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const a = (drift.get() + c.phase) * Math.PI * 2;
    return {
      transform: [{ translateY: Math.sin(a) * 6 }, { rotate: `${c.turn + Math.sin(a) * 14}deg` }],
    };
  });
  return (
    <Animated.View
      style={[
        styles.confetto,
        {
          width: c.size,
          height: c.size,
          backgroundColor: c.color,
          left: c.x - c.size / 2,
          top: c.y - c.size / 2,
        },
        style,
      ]}
    />
  );
}

/**
 * Home hero (spec §12.1): a bright sheet whose right half folds over onto the left and opens
 * again, showing the mirrored star, heart and circle a single punch makes, with paper confetti
 * drifting around it, then the wordmark. It keeps its natural size; Home scales it to the space
 * it has. In reduced motion everything stays still and open.
 */
function FoldingLogoComponent({ skin, reducedMotion, showTagline = true }: FoldingLogoProps) {
  const { t } = useTranslation();
  /** 0 = open, 1 = folded flat onto the left half. */
  const fold = useSharedValue(0);
  const drift = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(fold);
      cancelAnimation(drift);
      fold.set(0);
      drift.set(0);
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
    drift.set(withRepeat(withTiming(1, { duration: DRIFT_MS, easing: Easing.linear }), -1));
    return () => {
      cancelAnimation(fold);
      cancelAnimation(drift);
    };
  }, [drift, fold, reducedMotion]);

  const flapStyle = useAnimatedStyle(() => {
    const p = fold.get();
    return {
      transform: [{ perspective: 400 }, { rotateY: `${-180 * p}deg` }],
      // Past edge-on the flap shows its back side.
      backgroundColor: p < 0.5 ? SHEET_FRONT : SHEET_BACK,
    };
  });
  const shadeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(fold.get(), [0, 0.5, 1], [0, 0.3, 0]),
  }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(fold.get(), [0, 0.5, 1], [0, -6, 0]) }],
  }));

  return (
    <View
      style={styles.root}
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('home.logoLabel')}
    >
      <View style={styles.scene}>
        <View style={styles.sun} />
        <View style={styles.confettiLayer}>
          {/* A 0×0 point at the scene centre: the confetti are placed around it. */}
          <View style={styles.origin}>
            <View style={styles.sunSmall} />
            {CONFETTI.map((c, i) => (
              <ConfettoView key={i} c={c} drift={drift} />
            ))}
          </View>
        </View>
        <View style={styles.shadow} />
        <Animated.View style={[styles.sheet, sheetStyle]}>
          <View style={[styles.half, styles.leftHalf]}>
            {HOLES.map((h) => (
              <HoleShape key={h.icon} hole={h} side="left" skin={skin} />
            ))}
          </View>
          <Animated.View style={[styles.half, styles.flap, flapStyle]}>
            {/* Folded, each shape lands exactly on its twin: one punch, two holes. */}
            {HOLES.map((h) => (
              <HoleShape key={h.icon} hole={h} side="right" skin={skin} />
            ))}
            <Animated.View style={[StyleSheet.absoluteFill, styles.shade, shadeStyle]} />
          </Animated.View>
          <View style={styles.crease} />
        </Animated.View>
      </View>
      <View style={styles.wordmark}>
        <Text
          variant="display"
          color={colors.accentLip}
          align="center"
          style={[styles.word, styles.wordLip]}
        >
          {t('home.title')}
        </Text>
        <Text variant="display" color={colors.accent} align="center" style={styles.word}>
          {t('home.title')}
        </Text>
      </View>
      {showTagline ? (
        <Text variant="label" color={colors.inkMuted} align="center" style={styles.tagline}>
          {t('home.tagline')}
        </Text>
      ) : null}
    </View>
  );
}

export const FoldingLogo = memo(FoldingLogoComponent);

const SUN = 190;

const styles = StyleSheet.create({
  root: { alignItems: 'center' },
  // The board is always drawn left-to-right, and so is the logo scene.
  scene: {
    width: SCENE_W,
    height: SCENE_H,
    alignItems: 'center',
    justifyContent: 'center',
    direction: 'ltr',
  },
  sun: {
    position: 'absolute',
    width: SUN,
    height: SUN,
    borderRadius: SUN / 2,
    backgroundColor: colors.surface,
    opacity: 0.85,
  },
  sunSmall: {
    position: 'absolute',
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: colors.sunshineTint,
    top: -92,
    left: 46,
  },
  confettiLayer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  origin: { width: 0, height: 0 },
  confetto: { position: 'absolute', borderRadius: 3 },
  shadow: {
    position: 'absolute',
    bottom: 18,
    width: HALF_W * 2 - 24,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(31, 42, 74, 0.08)',
  },
  sheet: { flexDirection: 'row', marginBottom: 8 },
  half: {
    width: HALF_W,
    height: SHEET_H,
    overflow: 'hidden',
    borderColor: SHEET_EDGE,
    borderWidth: 2,
    borderBottomWidth: 5,
  },
  leftHalf: {
    backgroundColor: SHEET_FRONT,
    borderTopLeftRadius: 8,
    borderBottomLeftRadius: 8,
    borderRightWidth: 0,
  },
  flap: {
    borderLeftWidth: 0,
    borderTopRightRadius: 8,
    borderBottomRightRadius: 8,
    transformOrigin: 'left center',
    backfaceVisibility: 'visible',
  },
  shade: { backgroundColor: colors.brandDeep },
  hole: { position: 'absolute' },
  holeShadow: { position: 'absolute', top: 2 },
  crease: {
    position: 'absolute',
    left: HALF_W - 0.75,
    top: 0,
    width: 1.5,
    height: SHEET_H - 3,
    backgroundColor: 'rgba(26, 22, 60, 0.18)',
  },
  wordmark: { marginTop: -spacing.xs },
  word: { fontSize: 62, lineHeight: 74, letterSpacing: 0.5 },
  wordLip: { position: 'absolute', top: 4, start: 0, end: 0 },
  tagline: { marginTop: -spacing.xs, fontSize: 16 },
});
