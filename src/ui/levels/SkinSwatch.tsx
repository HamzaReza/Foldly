import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { SKINS, type SkinId } from '@/render/skins';

interface SkinSwatchProps {
  skin: SkinId;
  size: number;
}

/**
 * A small sheet in a skin's colours with its top corner folded down, so the back side shows next
 * to the front: the chapter skin preview on the level select and in the album.
 */
function SkinSwatchComponent({ skin, size }: SkinSwatchProps) {
  const s = SKINS[skin];
  const c = Math.round(size * 0.45);
  return (
    <View
      style={[styles.sheet, { width: size, height: size, backgroundColor: s.front, borderColor: s.edge }]}
      importantForAccessibility="no-hide-descendants"
    >
      {/* Where the corner was: the desk shows through. */}
      <View
        style={[
          styles.triangle,
          { borderTopWidth: c, borderLeftWidth: c, borderTopColor: s.background[0] },
        ]}
      />
      {/* The folded corner, back side up. */}
      <View
        style={[
          styles.triangle,
          { borderBottomWidth: c, borderRightWidth: c, borderBottomColor: s.back },
        ]}
      />
    </View>
  );
}

export const SkinSwatch = memo(SkinSwatchComponent);

const styles = StyleSheet.create({
  // A picture of paper, not UI chrome: physical corners, never mirrored.
  sheet: { borderWidth: 1, borderRadius: 3, overflow: 'hidden', direction: 'ltr' },
  triangle: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 0,
    height: 0,
    borderColor: 'transparent',
  },
});
