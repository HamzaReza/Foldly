import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { IconName } from './IconButton';
import { Text } from './Text';
import { colors, radii, tones, type ToneName } from './tokens';

interface IconTileProps {
  icon: IconName;
  tone: ToneName;
  size?: number;
  /** Count shown in a coral pill on the top-end corner. */
  count?: string;
  /** Solid tile (white glyph) instead of the pale tint. */
  solid?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** A rounded square of tinted paper with a coloured glyph (menu tiles, rows, dialogs). */
function IconTileComponent({ icon, tone, size = 48, count, solid = false, style }: IconTileProps) {
  const t = tones[tone];
  return (
    <View
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.32),
          backgroundColor: solid ? t.color : t.tint,
          borderBottomColor: solid ? t.lip : 'rgba(31, 42, 74, 0.08)',
        },
        style,
      ]}
    >
      <Ionicons
        name={icon}
        size={Math.round(size * 0.54)}
        color={solid ? colors.surface : t.color}
      />
      {count !== undefined ? (
        <View style={styles.badge}>
          <Text variant="caption" color={colors.accentInk} style={styles.badgeText}>
            {count}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export const IconTile = memo(IconTileComponent);

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 3,
  },
  badge: {
    position: 'absolute',
    top: -6,
    end: -6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentLip,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  badgeText: { fontSize: 11, lineHeight: 14 },
});
