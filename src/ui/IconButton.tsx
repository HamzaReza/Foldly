import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { memo } from 'react';
import {
  I18nManager,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { Text } from './Text';
import { colors, MIN_TOUCH, radii } from './tokens';

export type IconName = ComponentProps<typeof Ionicons>['name'];

interface IconButtonProps {
  icon: IconName;
  accessibilityLabel: string;
  onPress: () => void;
  /** Text under the icon (action bar). */
  label?: string;
  /** Small badge (owned count or price). */
  badge?: string;
  /** The badge is a coin price: drawn as a light pill with a coin, unlike the accent count. */
  badgeIsPrice?: boolean;
  disabled?: boolean;
  /** Draws attention (tutorial or hint). */
  highlighted?: boolean;
  size?: number;
  /** The icon points along the reading direction (undo), so it mirrors in RTL; the label does not. */
  mirrorInRTL?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

function IconButtonComponent({
  icon,
  accessibilityLabel,
  onPress,
  label,
  badge,
  badgeIsPrice = false,
  disabled = false,
  highlighted = false,
  size = 24,
  mirrorInRTL = false,
  style,
  testID,
}: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        highlighted && styles.highlighted,
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <View>
        <Ionicons
          name={icon}
          size={size}
          color={highlighted ? colors.accentText : colors.secondaryInk}
          style={mirrorInRTL && I18nManager.isRTL ? styles.mirrored : undefined}
        />
        {badge !== undefined ? (
          <View style={[styles.badge, badgeIsPrice && styles.priceBadge]}>
            {badgeIsPrice ? <View style={styles.coin} /> : null}
            <Text
              variant="caption"
              color={badgeIsPrice ? colors.ink : colors.accentInk}
              style={styles.badgeText}
            >
              {badge}
            </Text>
          </View>
        ) : null}
      </View>
      {label !== undefined ? (
        <Text variant="caption" color={colors.ink} align="center" style={styles.label}>
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

export const IconButton = memo(IconButtonComponent);

const styles = StyleSheet.create({
  mirrored: { transform: [{ scaleX: -1 }] },
  base: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  highlighted: { backgroundColor: colors.accentTint },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
  label: { marginTop: 2 },
  badge: {
    position: 'absolute',
    top: -6,
    end: -14,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.accentLip,
    borderWidth: 1.5,
    borderColor: colors.surface,
    flexDirection: 'row',
    gap: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, lineHeight: 14 },
  priceBadge: {
    end: -20,
    backgroundColor: colors.surface,
    borderColor: colors.border,
  },
  coin: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.sunshine,
    borderWidth: 1,
    borderColor: colors.sunshineLip,
  },
});
