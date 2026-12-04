import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { colors, fontSizes, radii, spacing } from '@/ui/tokens';

interface ResumeBannerProps {
  /** What is in progress, e.g. "Level 12 in progress". */
  text: string;
  accessibilityLabel: string;
  onPress: () => void;
  testID?: string;
}

/** Resume banner on Home (spec §12.1): a started game, one tap to continue it. */
function ResumeBannerComponent({ text, accessibilityLabel, onPress, testID }: ResumeBannerProps) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.banner, pressed && styles.pressed]}
    >
      <Ionicons name="play-circle" size={24} color={colors.accent} />
      <Text style={styles.text} numberOfLines={1}>
        {text}
      </Text>
      <View style={styles.action}>
        <Text style={styles.actionText}>{t('home.resume')}</Text>
      </View>
    </Pressable>
  );
}

export const ResumeBanner = memo(ResumeBannerComponent);

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  pressed: { opacity: 0.8 },
  text: { flex: 1, fontSize: fontSizes.body, fontWeight: '600', color: colors.ink, textAlign: 'start' },
  action: { paddingHorizontal: spacing.sm },
  actionText: { fontSize: fontSizes.body, fontWeight: '800', color: colors.accent },
});
