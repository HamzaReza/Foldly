import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { PlayMode } from '@/game/usePlaySession';
import type { Rect } from '@/render/layout';
import { colors, fontSizes, MIN_TOUCH, radii, spacing, zIndex } from '@/ui/tokens';

interface ToolbarProps {
  rect: Rect;
  mode: PlayMode;
  /** The mode the guide or hint needs next (drawn with an accent ring). */
  suggested: PlayMode | null;
  onChange: (mode: PlayMode) => void;
}

/** The two explicit modes (spec §10): Fold | Punch. */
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
      accessibilityRole="tablist"
    >
      {items.map((item) => {
        const active = item.value === mode;
        const hinted = suggested === item.value && !active;
        return (
          <Pressable
            key={item.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item.a11y}
            onPress={() => onChange(item.value)}
            testID={`mode-${item.value}`}
            style={[styles.item, active && styles.active, hinted && styles.hinted]}
          >
            <Ionicons name={item.icon} size={20} color={active ? colors.accentInk : colors.ink} />
            <Text style={[styles.text, active && styles.activeText]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export const Toolbar = memo(ToolbarComponent);

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: 4,
    zIndex: zIndex.hud,
  },
  item: {
    flex: 1,
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.border,
  },
  active: { backgroundColor: colors.accent, borderColor: colors.accent },
  hinted: { borderColor: colors.accent },
  text: { fontSize: fontSizes.body, fontWeight: '700', color: colors.ink },
  activeText: { color: colors.accentInk },
});
