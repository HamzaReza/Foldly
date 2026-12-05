import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import type { HoleShapeId } from '@/render/holeShapes';
import type { PaperSkin } from '@/render/skins';
import { CoinIcon } from '@/ui/CoinPill';
import { Raised } from '@/ui/Raised';
import { Text } from '@/ui/Text';
import { colors, lip, radii, spacing } from '@/ui/tokens';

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
const PAD = spacing.sm;

/** The status line: a gold coin price, a lock for Starter Pack / VIP, or a plain label. */
function StatusTag({ status, text }: { status: ThemeItemStatus; text: string }) {
  switch (status.kind) {
    case 'coins':
      return (
        <View style={[styles.tag, styles.priceTag]}>
          <CoinIcon size={18} />
          <Text variant="label" numberOfLines={1} style={styles.tagText}>
            {text}
          </Text>
        </View>
      );
    case 'starterPack':
    case 'vip':
      return (
        <View style={[styles.tag, styles.lockedTag]}>
          <Ionicons
            name={status.kind === 'vip' ? 'diamond' : 'lock-closed'}
            size={14}
            color={colors.sunshine}
          />
          <Text variant="label" color={colors.surface} numberOfLines={1} style={styles.tagText}>
            {text}
          </Text>
        </View>
      );
    case 'inUse':
      return (
        <View style={[styles.tag, styles.inUseTag]}>
          <Ionicons name="checkmark-circle" size={16} color={colors.mintText} />
          <Text variant="label" color={colors.mintText} numberOfLines={1} style={styles.tagText}>
            {text}
          </Text>
        </View>
      );
    case 'owned':
      return (
        <View style={styles.tag}>
          <Text variant="caption" color={colors.inkMuted} numberOfLines={1} style={styles.tagText}>
            {text}
          </Text>
        </View>
      );
  }
}

/** A paper skin or hole shape: a live preview on a raised sheet, its name and what it costs. */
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
  // Face padding plus the 1 dp border on each side.
  const previewWidth = width - PAD * 2 - 2;
  return (
    <Raised
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: inUse }}
      onPress={onPress}
      testID={testID}
      face={colors.surface}
      lip={inUse ? colors.accentLip : colors.secondaryLip}
      borderColor={inUse ? colors.accent : colors.secondaryLip}
      radius={radii.lg}
      depth={lip.md}
      style={{ width }}
      faceStyle={styles.face}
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
      <Text variant="heading" numberOfLines={1} style={styles.name}>
        {name}
      </Text>
      <StatusTag status={status} text={statusText} />
    </Raised>
  );
}

export const ThemeCard = memo(ThemeCardComponent);

const styles = StyleSheet.create({
  face: { padding: PAD, gap: spacing.xs },
  preview: { borderRadius: radii.md, overflow: 'hidden' },
  check: {
    position: 'absolute',
    top: spacing.xs,
    end: spacing.xs,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.accentLip,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { paddingHorizontal: spacing.xs, fontSize: 18, lineHeight: 24 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    minHeight: 30,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.pill,
  },
  tagText: { flexShrink: 1 },
  // Looks like a gold price button; the whole card is the button.
  priceTag: {
    paddingStart: 4,
    paddingEnd: spacing.md,
    backgroundColor: colors.sunshine,
    borderBottomWidth: lip.sm,
    borderBottomColor: colors.sunshineLip,
  },
  lockedTag: { paddingHorizontal: spacing.md, backgroundColor: colors.brand },
  inUseTag: { paddingHorizontal: spacing.sm, backgroundColor: colors.mintTint },
});
