import { memo } from 'react';
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeIn } from 'react-native-reanimated';

import type { TutorialCaption as CaptionKey } from '@/game/tutorial';
import { Text } from '@/ui/Text';
import { colors, lip, radii, spacing, zIndex } from '@/ui/tokens';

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
      <Text variant="label" color={colors.secondaryInk} align="center">
        {t(caption)}
      </Text>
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
    borderWidth: 1,
    borderColor: colors.secondaryLip,
    borderBottomWidth: 1 + lip.sm,
  },
});
