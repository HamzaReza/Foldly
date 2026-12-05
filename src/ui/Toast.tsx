import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Text } from './Text';
import { colors, lip, radii, spacing, zIndex } from './tokens';

interface ToastProps {
  /** Changes for every new toast, so the same text shown twice still restarts the timer. */
  id: number;
  text: string;
  bottom: number;
  onDone: () => void;
  durationMs?: number;
}

/** A short, non-blocking message above the toolbar; announced to screen readers. */
export function Toast({ id, text, bottom, onDone, durationMs = 2400 }: ToastProps) {
  useEffect(() => {
    const timer = setTimeout(onDone, durationMs);
    return () => clearTimeout(timer);
  }, [id, durationMs, onDone]);

  return (
    <Animated.View
      key={id}
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(150)}
      pointerEvents="none"
      style={[styles.toast, { bottom }]}
      accessibilityLiveRegion="polite"
    >
      <Text variant="label" color={colors.surface} align="center">
        {text}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '90%',
    zIndex: zIndex.toast,
    backgroundColor: colors.brand,
    borderRadius: radii.pill,
    borderBottomWidth: lip.md,
    borderBottomColor: colors.brandDeep,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
});
