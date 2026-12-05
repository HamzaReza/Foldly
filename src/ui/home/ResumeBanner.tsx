import { memo } from 'react';
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { IconTile } from '@/ui/IconTile';
import { Raised } from '@/ui/Raised';
import { Text } from '@/ui/Text';
import { colors, lip, MIN_TOUCH, radii, spacing } from '@/ui/tokens';

interface ResumeBannerProps {
  /** What is in progress, e.g. "Level 12 in progress". */
  text: string;
  accessibilityLabel: string;
  onPress: () => void;
  testID?: string;
}

/**
 * Resume chip under Home's Play button (spec §12.1): a started game, one tap to continue it.
 * Slim, so Home still fits one screen.
 */
function ResumeBannerComponent({ text, accessibilityLabel, onPress, testID }: ResumeBannerProps) {
  const { t } = useTranslation();
  return (
    <Raised
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      testID={testID}
      face={colors.accentTint}
      lip={colors.accent}
      borderColor={colors.accent}
      radius={radii.pill}
      depth={lip.sm}
      faceStyle={styles.face}
    >
      <IconTile icon="play" tone="coral" size={28} solid />
      <Text variant="label" numberOfLines={1} style={styles.text}>
        {text}
      </Text>
      <Text variant="label" color={colors.accentText} style={styles.action}>
        {t('home.resume')}
      </Text>
    </Raised>
  );
}

export const ResumeBanner = memo(ResumeBannerComponent);

const styles = StyleSheet.create({
  face: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: MIN_TOUCH,
    paddingStart: spacing.sm,
    paddingEnd: spacing.md,
  },
  text: { flex: 1 },
  action: { fontSize: 16 },
});
