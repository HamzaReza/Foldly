import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text as RNText, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';

import { useBackHandler } from '@/utils/backStack';

import type { IconName } from './IconButton';
import { IconTile } from './IconTile';
import { Text } from './Text';
import { colors, lip, radii, spacing, tones, zIndex, type ToneName } from './tokens';

interface DialogProps {
  title: string;
  message?: string;
  children?: ReactNode;
  /** Back and backdrop taps call this; without it the dialog only closes through its buttons. */
  onClose?: () => void;
  /** Back without closing on a backdrop tap (Win overlay). */
  onBack?: () => void;
  reducedMotion: boolean;
  /** An icon tile on top of the card. */
  icon?: IconName;
  /** Colour of the icon tile and the header band (coral by default). */
  tone?: ToneName;
  /** Draws the title on a ribbon banner across the top of the card (win screens). */
  ribbon?: boolean;
  testID?: string;
}

const ENTER_MS = 180;
const EXIT_MS = 140;

/**
 * A modal card inside the current screen (spec §12 overlays). It registers its own Android Back
 * handler while mounted, so Back closes only the top-most popup (spec §10).
 */
export function Dialog({
  title,
  message,
  children,
  onClose,
  onBack,
  reducedMotion,
  icon,
  tone = 'coral',
  ribbon = false,
  testID,
}: DialogProps) {
  const titleRef = useRef<ComponentRef<typeof RNText>>(null);
  useEffect(() => {
    const node = titleRef.current;
    if (node !== null) AccessibilityInfo.sendAccessibilityEvent(node, 'focus');
  }, []);
  const back = onBack ?? onClose;
  useBackHandler(true, () => back?.());

  return (
    <Animated.View
      entering={FadeIn.duration(ENTER_MS)}
      exiting={FadeOut.duration(EXIT_MS)}
      style={styles.root}
      accessibilityViewIsModal
      testID={testID}
    >
      <Pressable
        style={[StyleSheet.absoluteFill, styles.backdrop]}
        onPress={onClose}
        disabled={onClose === undefined}
        accessible={false}
        importantForAccessibility="no"
      />
      <Animated.View
        entering={reducedMotion ? FadeIn.duration(ENTER_MS) : ZoomIn.duration(ENTER_MS)}
        style={styles.card}
      >
        {ribbon ? null : <View style={[styles.band, { backgroundColor: tones[tone].color }]} />}
        {icon !== undefined ? (
          <IconTile icon={icon} tone={tone} size={60} solid style={styles.icon} />
        ) : null}
        {ribbon ? (
          <Ribbon tone={tone}>
            <Text
              ref={titleRef}
              variant="title"
              align="center"
              color={colors.accentInk}
              accessibilityRole="header"
              numberOfLines={2}
              style={styles.ribbonText}
            >
              {title}
            </Text>
          </Ribbon>
        ) : (
          <Text ref={titleRef} variant="title" align="center" accessibilityRole="header">
            {title}
          </Text>
        )}
        {message !== undefined ? (
          <Text color={colors.inkMuted} align="center">
            {message}
          </Text>
        ) : null}
        <View style={styles.body}>{children}</View>
      </Animated.View>
    </Animated.View>
  );
}

const TAIL = 26;

/** A paper ribbon: a raised band with two notched tails tucked behind it. */
function Ribbon({ tone, children }: { tone: ToneName; children: ReactNode }) {
  const t = tones[tone];
  return (
    <View style={styles.ribbon}>
      <View style={[styles.tail, styles.tailStart, { backgroundColor: t.lip }]}>
        <View style={[styles.notch, styles.notchStart]} />
      </View>
      <View style={[styles.tail, styles.tailEnd, { backgroundColor: t.lip }]}>
        <View style={[styles.notch, styles.notchEnd]} />
      </View>
      <View style={[styles.ribbonFace, { backgroundColor: t.color, borderBottomColor: t.lip }]}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: zIndex.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  backdrop: { backgroundColor: colors.backdrop },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: radii.dialog,
    borderBottomWidth: lip.lg,
    borderBottomColor: colors.secondaryLip,
    padding: spacing.xl,
    paddingTop: spacing.xl + spacing.sm,
    gap: spacing.sm,
    overflow: 'hidden',
  },
  band: { position: 'absolute', top: 0, start: 0, end: 0, height: 10 },
  icon: { alignSelf: 'center', marginBottom: spacing.xs },
  body: { gap: spacing.sm, marginTop: spacing.md },
  ribbon: { alignSelf: 'stretch', marginHorizontal: -spacing.sm, paddingHorizontal: TAIL - 6 },
  ribbonFace: {
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radii.sm,
    borderBottomWidth: lip.md,
  },
  ribbonText: { fontSize: 28, lineHeight: 34 },
  tail: { position: 'absolute', top: 12, bottom: -8, width: TAIL },
  tailStart: { start: 0 },
  tailEnd: { end: 0 },
  // The V cut in the outer end of a tail, in the card's colour.
  notch: {
    position: 'absolute',
    top: 8,
    width: 0,
    height: 0,
    borderTopWidth: 18,
    borderBottomWidth: 18,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  notchStart: { start: 0, borderStartWidth: 10, borderStartColor: colors.surface },
  notchEnd: { end: 0, borderEndWidth: 10, borderEndColor: colors.surface },
});
