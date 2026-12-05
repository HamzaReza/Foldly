import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, type ReactNode } from 'react';
import { I18nManager, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { IconName } from './IconButton';
import { Raised } from './Raised';
import { colors, lip } from './tokens';

interface RoundButtonProps {
  icon: IconName;
  accessibilityLabel: string;
  onPress: () => void;
  size?: number;
  /** The icon points along the reading direction (Back), so it mirrors in RTL. */
  mirrorInRTL?: boolean;
  /** Drawn over the top-end edge (e.g. a VIP mark). */
  corner?: ReactNode;
  /** Greyed out and ignores taps (e.g. a pager at its last page). */
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A round white paper button on a pale-blue lip (Back, Settings, Pause). */
function RoundButtonComponent({
  icon,
  accessibilityLabel,
  onPress,
  size = 46,
  mirrorInRTL = false,
  corner,
  disabled = false,
  style,
  testID,
}: RoundButtonProps) {
  return (
    <Raised
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={disabled ? { disabled } : undefined}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      testID={testID}
      face={colors.surface}
      lip={colors.secondaryLip}
      borderColor={colors.secondaryLip}
      radius={size / 2}
      depth={lip.md}
      style={[{ width: size, height: size + lip.md }, style]}
      faceStyle={[styles.face, { height: size }]}
    >
      <Ionicons
        name={icon}
        size={Math.round(size * 0.5)}
        color={colors.secondaryInk}
        style={mirrorInRTL && I18nManager.isRTL ? styles.mirrored : undefined}
      />
      {corner !== undefined ? <View style={styles.corner}>{corner}</View> : null}
    </Raised>
  );
}

export const RoundButton = memo(RoundButtonComponent);

const styles = StyleSheet.create({
  face: { alignItems: 'center', justifyContent: 'center' },
  mirrored: { transform: [{ scaleX: -1 }] },
  corner: { position: 'absolute', top: -8, end: -10 },
});
