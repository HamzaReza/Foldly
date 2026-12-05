import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, type ReactNode } from 'react';
import { I18nManager, Pressable, StyleSheet, Text, View } from 'react-native';

import type { IconName } from '@/ui/IconButton';
import { colors, fontSizes, MIN_TOUCH, radii, spacing } from '@/ui/tokens';

/** A titled card grouping related settings. */
export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

/** Secondary text under a setting. */
export function SettingsNote({ children }: { children: string }) {
  return <Text style={styles.note}>{children}</Text>;
}

interface NavRowProps {
  label: string;
  onPress: () => void;
  /** Current value shown before the chevron (e.g. the language). */
  value?: string;
  /** External links get an "open" icon instead of a chevron. */
  external?: boolean;
  danger?: boolean;
  /** Greyed out and ignores taps (e.g. while a restore runs). */
  disabled?: boolean;
  accessibilityHint?: string;
  testID?: string;
}

function NavRowComponent({
  label,
  onPress,
  value,
  external = false,
  danger = false,
  disabled = false,
  accessibilityHint,
  testID,
}: NavRowProps) {
  const icon: IconName = external ? 'open-outline' : 'chevron-forward';
  return (
    <Pressable
      accessibilityRole={external ? 'link' : 'button'}
      accessibilityLabel={value !== undefined ? `${label}, ${value}` : label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Text style={[styles.rowLabel, danger && styles.danger]}>{label}</Text>
      {value !== undefined ? (
        <Text style={styles.value} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      <Ionicons
        name={icon}
        size={18}
        color={danger ? colors.danger : colors.inkMuted}
        // A chevron points towards the end edge, so it mirrors in RTL; the open icon does not.
        style={!external && I18nManager.isRTL ? styles.mirrored : undefined}
      />
    </Pressable>
  );
}

export const NavRow = memo(NavRowComponent);

/** A plain label/value line (version). */
export function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}, ${value}`}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.value} selectable>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  sectionTitle: {
    fontSize: fontSizes.small,
    fontWeight: '700',
    color: colors.inkMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: spacing.xs,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  note: { fontSize: fontSizes.small, color: colors.inkMuted, lineHeight: 20 },
  row: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.45 },
  rowLabel: { flex: 1, fontSize: fontSizes.body, fontWeight: '600', color: colors.ink },
  danger: { color: colors.danger },
  value: { flexShrink: 1, fontSize: fontSizes.body, color: colors.inkMuted },
  mirrored: { transform: [{ scaleX: -1 }] },
});
