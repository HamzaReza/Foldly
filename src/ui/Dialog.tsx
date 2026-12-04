import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';

import { useBackHandler } from '@/utils/backStack';

import { colors, fontSizes, radii, spacing, zIndex } from './tokens';

interface DialogProps {
  title: string;
  message?: string;
  children?: ReactNode;
  /** Back and backdrop taps call this; without it the dialog only closes through its buttons. */
  onClose?: () => void;
  /** Back without closing on a backdrop tap (Win overlay). */
  onBack?: () => void;
  reducedMotion: boolean;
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
  testID,
}: DialogProps) {
  const titleRef = useRef<ComponentRef<typeof Text>>(null);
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
        <Text ref={titleRef} accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {message !== undefined ? <Text style={styles.message}>{message}</Text> : null}
        <View style={styles.body}>{children}</View>
      </Animated.View>
    </Animated.View>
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
    padding: spacing.xl,
    gap: spacing.sm,
  },
  title: { fontSize: fontSizes.title, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  message: { fontSize: fontSizes.body, color: colors.inkMuted, textAlign: 'center' },
  body: { gap: spacing.sm, marginTop: spacing.md },
});
