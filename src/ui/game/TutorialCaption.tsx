import { memo } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeIn } from 'react-native-reanimated';

import type { TutorialCaption as CaptionKey } from '@/game/tutorial';
import { colors, fontSizes, radii, spacing, zIndex } from '@/ui/tokens';

interface TutorialCaptionProps {
  caption: CaptionKey;
  bottom: number;
}

/** The one short caption of a guided level (spec §11); the animated guide is in the canvas. */
function TutorialCaptionComponent({ caption, bottom }: TutorialCaptionProps) {
  const { t } = useTranslation();
  return (
    <Animated.View
      key={caption}
      entering={FadeIn.duration(200)}
      pointerEvents="none"
      style={[styles.wrap, { bottom }]}
      accessibilityLiveRegion="polite"
    >
      <Text style={styles.text}>{t(caption)}</Text>
    </Animated.View>
  );
}

export const TutorialCaption = memo(TutorialCaptionComponent);

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '88%',
    backgroundColor: colors.surface,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    zIndex: zIndex.caption,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  text: { fontSize: fontSizes.small, fontWeight: '700', color: colors.ink, textAlign: 'center' },
});
