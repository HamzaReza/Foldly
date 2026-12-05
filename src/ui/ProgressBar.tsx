import { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { radii, tones, type ToneName } from './tokens';

interface ProgressBarProps {
  /** 0..1 */
  value: number;
  tone?: ToneName;
  height?: number;
  /** Read out as "N percent" unless the parent already says it. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** A rounded bar: tinted track, coloured fill. */
function ProgressBarComponent({
  value,
  tone = 'coral',
  height = 10,
  accessibilityLabel,
  style,
}: ProgressBarProps) {
  const t = tones[tone];
  const v = Math.max(0, Math.min(1, value));
  return (
    <View
      accessible={accessibilityLabel !== undefined}
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
      style={[styles.track, { height, backgroundColor: t.tint }, style]}
    >
      <View
        style={[
          styles.fill,
          { width: `${v * 100}%`, backgroundColor: t.color, minWidth: v > 0 ? height : 0 },
        ]}
      />
    </View>
  );
}

export const ProgressBar = memo(ProgressBarComponent);

const styles = StyleSheet.create({
  track: { borderRadius: radii.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radii.pill },
});
