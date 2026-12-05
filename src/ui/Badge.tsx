import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { IconName } from './IconButton';
import { Text } from './Text';
import { colors, radii, spacing } from './tokens';

export type BadgeTone = 'indigo' | 'coral' | 'gold' | 'mint' | 'muted';

const LOOKS: Record<BadgeTone, { bg: string; ink: string; icon: string }> = {
  indigo: { bg: colors.brand, ink: colors.surface, icon: colors.sunshine },
  coral: { bg: colors.accentLip, ink: colors.accentInk, icon: colors.accentInk },
  gold: { bg: colors.sunshineTint, ink: colors.ink, icon: colors.coin },
  mint: { bg: colors.mintTint, ink: colors.mintText, icon: colors.mintText },
  muted: { bg: colors.surfaceMuted, ink: colors.inkMuted, icon: colors.inkMuted },
};

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  icon?: IconName;
  /** Bigger chip (Home's level chip). */
  large?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** A small pill label (level chip, VIP, "new", status). */
function BadgeComponent({ label, tone = 'indigo', icon, large = false, style }: BadgeProps) {
  const look = LOOKS[tone];
  return (
    <View style={[styles.badge, large && styles.large, { backgroundColor: look.bg }, style]}>
      {icon !== undefined ? (
        <Ionicons name={icon} size={large ? 16 : 12} color={look.icon} />
      ) : null}
      <Text
        variant={large ? 'heading' : 'label'}
        color={look.ink}
        style={large ? styles.largeText : styles.text}
      >
        {label}
      </Text>
    </View>
  );
}

export const Badge = memo(BadgeComponent);

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: spacing.xs,
    minHeight: 26,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
  },
  large: { minHeight: 36, paddingHorizontal: spacing.lg, gap: 6 },
  text: { fontSize: 13, lineHeight: 18, letterSpacing: 0.4 },
  largeText: { fontSize: 18, lineHeight: 24 },
});
