import { memo } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import type { IconName } from './IconButton';
import { IconTile } from './IconTile';
import { Text } from './Text';
import { colors, MIN_TOUCH, spacing, type ToneName } from './tokens';

interface ToggleRowProps {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  /** Optional icon tile at the start (Settings rows). */
  icon?: IconName;
  tone?: ToneName;
}

function ToggleRowComponent({ label, value, onChange, icon, tone = 'indigo' }: ToggleRowProps) {
  return (
    <View style={styles.row}>
      {icon !== undefined ? <IconTile icon={icon} tone={tone} size={36} /> : null}
      <Text variant="label" style={styles.label}>
        {label}
      </Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.mint, false: colors.border }}
        thumbColor={colors.surface}
      />
    </View>
  );
}

export const ToggleRow = memo(ToggleRowComponent);

const styles = StyleSheet.create({
  row: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  label: { flex: 1 },
});
