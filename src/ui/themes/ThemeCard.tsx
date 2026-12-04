import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { HoleShapeId } from '@/render/holeShapes';
import type { PaperSkin } from '@/render/skins';
import { colors, fontSizes, radii, spacing } from '@/ui/tokens';

import { ThemePreview } from './ThemePreview';

/** What the card offers: in use, owned (tap to use), or locked behind coins / Starter Pack / VIP. */
export type ThemeItemStatus =
  | { kind: 'inUse' }
  | { kind: 'owned' }
  | { kind: 'coins'; price: number }
  | { kind: 'starterPack' }
  | { kind: 'vip' };

interface ThemeCardProps {
  name: string;
  /** Short status text under the name (e.g. "In use", "Starter Pack"). */
  statusText: string;
  /** The full spoken description: name, kind and status. */
  accessibilityLabel: string;
  status: ThemeItemStatus;
  skin: PaperSkin;
  shape: HoleShapeId;
  width: number;
  onPress: () => void;
  testID?: string;
}

const PREVIEW_RATIO = 0.62;

function ThemeCardComponent({
  name,
  statusText,
  accessibilityLabel,
  status,
  skin,
  shape,
  width,
  onPress,
  testID,
}: ThemeCardProps) {
  const inUse = status.kind === 'inUse';
  const locked = status.kind !== 'inUse' && status.kind !== 'owned';
  const previewWidth = width - spacing.sm * 2;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: inUse }}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.card,
        { width },
        inUse && styles.inUse,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.preview}>
        <ThemePreview
          skin={skin}
          shape={shape}
          width={previewWidth}
          height={Math.round(previewWidth * PREVIEW_RATIO)}
        />
        {inUse ? (
          <View style={styles.check}>
            <Ionicons name="checkmark" size={16} color={colors.accentInk} />
          </View>
        ) : null}
      </View>
      <Text style={styles.name} numberOfLines={1}>
        {name}
      </Text>
      <View style={styles.status}>
        {status.kind === 'coins' ? (
          <View style={styles.coin} />
        ) : locked ? (
          <Ionicons name="lock-closed" size={13} color={colors.inkMuted} />
        ) : null}
        <Text
          style={[styles.statusText, inUse && styles.inUseText, locked && styles.lockedText]}
          numberOfLines={1}
        >
          {statusText}
        </Text>
      </View>
    </Pressable>
  );
}

export const ThemeCard = memo(ThemeCardComponent);

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 2,
    borderColor: colors.border,
    padding: spacing.sm - 2,
    paddingBottom: spacing.sm,
    gap: spacing.xs,
  },
  inUse: { borderColor: colors.accent },
  pressed: { opacity: 0.8 },
  preview: { borderRadius: radii.sm, overflow: 'hidden' },
  check: {
    position: 'absolute',
    top: spacing.xs,
    end: spacing.xs,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    fontSize: fontSizes.body,
    fontWeight: '700',
    color: colors.ink,
    paddingHorizontal: spacing.xs,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xs,
    minHeight: 20,
  },
  coin: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.coin },
  statusText: { flexShrink: 1, fontSize: fontSizes.small, color: colors.inkMuted },
  inUseText: { color: colors.ink, fontWeight: '700' },
  lockedText: { color: colors.ink, fontWeight: '700' },
});
