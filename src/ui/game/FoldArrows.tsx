import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { Side } from '@shared/fold';
import { arrowButtons, ARROW_SIZE, decodeCrease, type PlayLayout } from '@/render/layout';
import { colors, lip, zIndex } from '@/ui/tokens';

interface FoldArrowsProps {
  layout: PlayLayout;
  /** Current stack size. */
  w: number;
  h: number;
  selected: number;
  /** The side a hint or the tutorial points at (accented). */
  suggestedSide: Side | null;
  onFold: (side: Side) => void;
}

const ICONS = {
  right: 'arrow-forward',
  left: 'arrow-back',
  down: 'arrow-down',
  up: 'arrow-up',
} as const;

/**
 * The two large fold buttons at the selected crease (spec §10), one per side, each on the side
 * that moves and pointing where it goes. Board directions stay physical (never mirrored for RTL).
 */
function FoldArrowsComponent({ layout, w, h, selected, suggestedSide, onFold }: FoldArrowsProps) {
  const { t } = useTranslation();
  const crease = decodeCrease(selected);
  if (crease === null || crease.k >= (crease.axis === 'v' ? w : h)) return null;
  return (
    <>
      {arrowButtons(layout, w, h, crease).map((button) => {
        const accent = suggestedSide === button.side;
        return (
          <Pressable
            key={button.side}
            accessibilityRole="button"
            accessibilityLabel={t(`fold.${button.direction}`)}
            onPress={() => onFold(button.side)}
            testID={`fold-${button.direction}`}
            style={({ pressed }) => [
              styles.button,
              { left: button.x, top: button.y },
              accent && styles.accent,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name={ICONS[button.direction]}
              size={28}
              color={accent ? colors.accentInk : colors.accentText}
            />
          </Pressable>
        );
      })}
    </>
  );
}

export const FoldArrows = memo(FoldArrowsComponent);

const styles = StyleSheet.create({
  button: {
    position: 'absolute',
    width: ARROW_SIZE,
    height: ARROW_SIZE,
    borderRadius: ARROW_SIZE / 2,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.accent,
    borderBottomWidth: lip.md,
    borderBottomColor: colors.accentLip,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: zIndex.hud,
    elevation: 3,
  },
  accent: { backgroundColor: colors.accent, borderColor: colors.accentLip },
  pressed: { opacity: 0.75 },
});
