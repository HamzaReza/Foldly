import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { IconName } from './IconButton';
import { IconTile } from './IconTile';
import { Text } from './Text';
import { colors, lip, MIN_TOUCH, radii, spacing, type ToneName } from './tokens';

interface Option<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  /** Optional icon tile before the label (Settings rows). */
  icon?: IconName;
  tone?: ToneName;
}

function SegmentedControlComponent<T extends string>({
  label,
  value,
  options,
  onChange,
  icon,
  tone = 'indigo',
}: SegmentedControlProps<T>) {
  return (
    <View style={styles.wrap}>
      {icon !== undefined ? (
        <View style={styles.heading}>
          <IconTile icon={icon} tone={tone} size={36} />
          <Text variant="label" style={styles.headingText}>
            {label}
          </Text>
        </View>
      ) : (
        <Text variant="label">{label}</Text>
      )}
      <View style={styles.track} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((option) => {
          const active = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={`${label}: ${option.label}`}
              onPress={() => onChange(option.value)}
              style={[styles.segment, active && styles.active]}
            >
              <Text
                variant="label"
                align="center"
                color={active ? colors.accentInk : colors.inkMuted}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export const SegmentedControl = memo(SegmentedControlComponent) as typeof SegmentedControlComponent;

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: MIN_TOUCH },
  headingText: { flex: 1 },
  track: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    minHeight: MIN_TOUCH,
    borderRadius: radii.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  active: {
    backgroundColor: colors.brand,
    borderBottomWidth: lip.sm,
    borderBottomColor: colors.brandDeep,
  },
});
