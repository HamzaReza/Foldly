import { memo, type ReactNode } from 'react';
import { I18nManager, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, lip, radii } from './tokens';

interface CardProps {
  children?: ReactNode;
  /** Folds the top-end corner over (hero cards, menu tiles) in this colour. */
  dogEar?: string;
  /** Colour behind the card, shown where the corner is folded away. */
  behind?: string;
  /** Face colour; white by default. */
  face?: string;
  /** Border and lip colour. */
  edge?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const EAR = 22;

/** The dog-ear: the folded corner flap over the cut-away corner, on the top-end edge. */
export function DogEar({ color, behind = colors.background }: { color: string; behind?: string }) {
  return (
    <View pointerEvents="none" style={styles.ear}>
      <View style={[styles.earTriangles, { borderTopColor: behind, borderStartColor: color }]} />
      <View style={[styles.earCrease, I18nManager.isRTL && styles.earCreaseRtl]} />
    </View>
  );
}

/** A white paper card: 1 dp border and a 4 dp lip in the border colour. */
function CardComponent({
  children,
  dogEar,
  behind,
  face = colors.surface,
  edge = colors.border,
  style,
  testID,
}: CardProps) {
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        { backgroundColor: face, borderColor: edge },
        dogEar !== undefined && styles.eared,
        style,
      ]}
    >
      {children}
      {dogEar !== undefined ? <DogEar color={dogEar} behind={behind} /> : null}
    </View>
  );
}

export const Card = memo(CardComponent);

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderBottomWidth: 1 + lip.md,
  },
  eared: { borderTopEndRadius: 0 },
  ear: { position: 'absolute', top: -1, end: -1, width: EAR, height: EAR },
  earTriangles: {
    width: 0,
    height: 0,
    borderTopWidth: EAR,
    borderStartWidth: EAR,
  },
  earCrease: {
    position: 'absolute',
    top: EAR / 2 - 0.75,
    start: -3,
    width: EAR * 1.41,
    height: 1.5,
    backgroundColor: 'rgba(31, 42, 74, 0.12)',
    transform: [{ rotate: '45deg' }],
  },
  earCreaseRtl: { transform: [{ rotate: '-45deg' }] },
});
