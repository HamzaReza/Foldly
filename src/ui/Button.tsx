import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import type { IconName } from './IconButton';
import { Raised } from './Raised';
import { Text } from './Text';
import { colors, lip, MIN_TOUCH, radii, spacing } from './tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'gold' | 'mint' | 'danger' | 'ghost';
export type ButtonSize = 'lg' | 'md' | 'sm';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Leading icon. */
  icon?: IconName;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

interface Look {
  face: string;
  lip: string;
  ink: string;
  border?: string;
}

const LOOKS: Record<ButtonVariant, Look> = {
  primary: { face: colors.accent, lip: colors.accentLip, ink: colors.accentInk },
  secondary: {
    face: colors.surface,
    lip: colors.secondaryLip,
    ink: colors.secondaryInk,
    border: colors.secondaryLip,
  },
  gold: { face: colors.sunshine, lip: colors.sunshineLip, ink: colors.ink },
  mint: { face: colors.mint, lip: colors.mintLip, ink: colors.ink },
  danger: { face: colors.danger, lip: colors.dangerLip, ink: colors.accentInk },
  ghost: { face: colors.surfaceMuted, lip: colors.border, ink: colors.secondaryInk },
};

const SIZES = {
  lg: { height: 64, depth: lip.lg, font: 26, icon: 28, pad: spacing.xl, radius: radii.lg },
  md: { height: 50, depth: lip.md, font: 19, icon: 22, pad: spacing.lg, radius: radii.md },
  sm: { height: MIN_TOUCH, depth: lip.sm, font: 19, icon: 18, pad: spacing.md, radius: radii.md },
} as const;

/**
 * The chunky game button: a coloured face on a darker lip that presses down. Labels on coloured
 * faces are ≥ 19 dp ExtraBold so they read as large text.
 */
function ButtonComponent({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  disabled = false,
  accessibilityLabel,
  style,
  testID,
}: ButtonProps) {
  const look = LOOKS[variant];
  const dims = SIZES[size];
  return (
    <Raised
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      face={look.face}
      lip={look.lip}
      borderColor={look.border}
      radius={dims.radius}
      depth={dims.depth}
      style={[{ minWidth: MIN_TOUCH }, style]}
      faceStyle={[styles.face, { minHeight: dims.height, paddingHorizontal: dims.pad }]}
    >
      {icon !== undefined ? <Ionicons name={icon} size={dims.icon} color={look.ink} /> : null}
      <Text
        variant="title"
        color={look.ink}
        align="center"
        style={[styles.label, { fontSize: dims.font, lineHeight: dims.font * 1.3 }]}
      >
        {label}
      </Text>
    </Raised>
  );
}

export const Button = memo(ButtonComponent);

const styles = StyleSheet.create({
  face: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  label: { flexShrink: 1 },
});
