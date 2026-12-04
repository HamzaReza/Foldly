import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { memo } from 'react';
import {
  I18nManager,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { colors, fontSizes, MIN_TOUCH, radii } from './tokens';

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
          color={highlighted ? colors.accent : colors.ink}
          style={mirrorInRTL && I18nManager.isRTL ? styles.mirrored : undefined}
        />
        {badge !== undefined ? (
          <View style={[styles.badge, badgeIsPrice && styles.priceBadge]}>
            {badgeIsPrice ? <View style={styles.coin} /> : null}
            <Text style={[styles.badgeText, badgeIsPrice && styles.priceText]}>{badge}</Text>
          </View>
        ) : null}
      </View>
      {label !== undefined ? <Text style={styles.label}>{label}</Text> : null}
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
  highlighted: { backgroundColor: 'rgba(200, 80, 42, 0.14)' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
  label: { marginTop: 2, fontSize: fontSizes.caption, fontWeight: '600', color: colors.ink },
  badge: {
    position: 'absolute',
    top: -6,
    end: -14,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
    flexDirection: 'row',
    gap: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.accentInk, fontSize: 11, fontWeight: '700' },
  priceBadge: {
    end: -20,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  priceText: { color: colors.ink },
  coin: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.coin },
});
