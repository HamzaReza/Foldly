import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { PlayMode } from '@/game/usePlaySession';
import type { Rect } from '@/render/layout';
import { Text } from '@/ui/Text';
import { colors, lip, radii, spacing, zIndex } from '@/ui/tokens';

interface ToolbarProps {
  rect: Rect;
  mode: PlayMode;
  /** The mode the guide or hint needs next (drawn with an accent ring). */
  suggested: PlayMode | null;
  onChange: (mode: PlayMode) => void;
}

/** Track padding around the segments; the hit slop gives it back so each tab stays ≥ 44 dp. */
const INSET = 4;

/** The two explicit modes (spec §10): Fold | Punch, as a chunky paper toggle. */
function ToolbarComponent({ rect, mode, suggested, onChange }: ToolbarProps) {
  const { t } = useTranslation();
  const items: {
    value: PlayMode;
    label: string;
    a11y: string;
    icon: 'git-compare-outline' | 'radio-button-on';
  }[] = [
    {
      value: 'fold',
      label: t('toolbar.fold'),
      a11y: t('toolbar.foldA11y'),
      icon: 'git-compare-outline',
    },
    {
      value: 'punch',
      label: t('toolbar.punch'),
      a11y: t('toolbar.punchA11y'),
      icon: 'radio-button-on',
    },
  ];
  return (
    <View
      style={[styles.bar, { top: rect.y, left: rect.x, width: rect.width, height: rect.height }]}
    >
      <View style={styles.track} accessibilityRole="tablist">
        {items.map((item) => {
          const active = item.value === mode;
          const hinted = suggested === item.value && !active;
          const ink = active ? colors.accentInk : hinted ? colors.accentText : colors.secondaryInk;
          return (
            <Pressable
              key={item.value}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.a11y}
              onPress={() => onChange(item.value)}
              hitSlop={INSET}
              testID={`mode-${item.value}`}
              style={[styles.item, active && styles.active, hinted && styles.hinted]}
            >
              <Ionicons name={item.icon} size={20} color={ink} />
              <Text variant="title" color={ink} numberOfLines={1} style={styles.text}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export const Toolbar = memo(ToolbarComponent);

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    paddingHorizontal: spacing.lg,
    zIndex: zIndex.hud,
  },
  track: {
    flex: 1,
    flexDirection: 'row',
    gap: INSET,
    padding: INSET,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomWidth: 1 + lip.sm,
  },
  item: {
    flex: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  active: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
    borderBottomColor: colors.accentLip,
    borderBottomWidth: lip.md,
  },
  hinted: { backgroundColor: colors.surface, borderColor: colors.accent, borderStyle: 'dashed' },
  text: { fontSize: 18, lineHeight: 22 },
});
