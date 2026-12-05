import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, type ReactNode } from 'react';
import { I18nManager, Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/ui/Card';
import type { IconName } from '@/ui/IconButton';
import { IconTile } from '@/ui/IconTile';
import { Text } from '@/ui/Text';
import { colors, MIN_TOUCH, spacing, type ToneName } from '@/ui/tokens';

/** Size of a row's icon tile; notes under a row line up with its label. */
export const ROW_ICON = 36;
const ROW_GAP = spacing.md;

/** A titled paper card grouping related rows. */
export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text
        variant="caption"
        color={colors.inkMuted}
        accessibilityRole="header"
        style={styles.title}
      >
        {title}
      </Text>
      <Card style={styles.card}>{children}</Card>
    </View>
  );
}

/** Secondary text under a setting, lined up with the row label above it unless `flush`. */
export function SettingsNote({ children, flush = false }: { children: string; flush?: boolean }) {
  return (
    <Text variant="caption" color={colors.inkMuted} style={[styles.note, !flush && styles.indent]}>
      {children}
    </Text>
  );
}

interface NavRowProps {
  label: string;
  onPress: () => void;
  /** Icon tile at the start of the row. */
  icon?: IconName;
  tone?: ToneName;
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
  icon,
  tone = 'indigo',
  value,
  external = false,
  danger = false,
  disabled = false,
  accessibilityHint,
  testID,
}: NavRowProps) {
  const trailing: IconName = external ? 'open-outline' : 'chevron-forward';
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
      {icon !== undefined ? <IconTile icon={icon} tone={tone} size={ROW_ICON} /> : null}
      <Text variant="label" color={danger ? colors.dangerLip : colors.ink} style={styles.label}>
        {label}
      </Text>
      {value !== undefined ? (
        <Text color={colors.inkMuted} numberOfLines={1} style={styles.value}>
          {value}
        </Text>
      ) : null}
      <Ionicons
        name={trailing}
        size={18}
        color={danger ? colors.dangerLip : colors.inkMuted}
        // A chevron points towards the end edge, so it mirrors in RTL; the open icon does not.
        style={!external && I18nManager.isRTL ? styles.mirrored : undefined}
      />
    </Pressable>
  );
}

export const NavRow = memo(NavRowComponent);

/** A plain label/value line (version). */
export function InfoRow({
  label,
  value,
  icon,
  tone = 'indigo',
}: {
  label: string;
  value: string;
  icon?: IconName;
  tone?: ToneName;
}) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}, ${value}`}>
      {icon !== undefined ? <IconTile icon={icon} tone={tone} size={ROW_ICON} /> : null}
      <Text variant="label" style={styles.label}>
        {label}
      </Text>
      <Text color={colors.inkMuted} selectable style={styles.value}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  title: { textTransform: 'uppercase', letterSpacing: 1.2, paddingHorizontal: spacing.xs },
  card: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.xs },
  note: { marginTop: 2, marginBottom: spacing.xs },
  indent: { marginStart: ROW_ICON + ROW_GAP },
  row: {
    minHeight: MIN_TOUCH + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: ROW_GAP,
  },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.45 },
  label: { flex: 1 },
  value: { flexShrink: 1 },
  mirrored: { transform: [{ scaleX: -1 }] },
});
