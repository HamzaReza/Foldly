import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { colors, fontSizes, radii } from '@/ui/tokens';

import type { TileState } from './levelGrid';

interface LevelTileProps {
  tile: TileState;
  size: number;
  onPlay: (level: number) => void;
}

/** One level on the level select: number, best stars, a lock when locked, a trophy when hard. */
function LevelTileComponent({ tile, size, onPlay }: LevelTileProps) {
  const { t } = useTranslation();
  const { level, kind, stars, hard } = tile;
  const locked = kind === 'locked';

  const parts = [t('levels.tileLabel', { level })];
  if (kind === 'solved') parts.push(t('levels.tileStars', { count: stars }));
  if (kind === 'open') parts.push(t('levels.tileUnsolved'));
  if (kind === 'current') parts.push(t('levels.tileCurrent'));
  if (locked) parts.push(t('levels.tileLocked'));
  if (hard) parts.push(t('levels.tileHard'));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={parts.join(', ')}
      accessibilityState={{ disabled: locked }}
      disabled={locked}
      onPress={() => onPlay(level)}
      testID={`level-${level}`}
      style={({ pressed }) => [
        styles.tile,
        { width: size, height: size },
        kind === 'current' && styles.current,
        locked && styles.locked,
        pressed && styles.pressed,
      ]}
    >
      {hard ? (
        <View style={styles.trophy}>
          <Ionicons name="trophy" size={12} color={locked ? colors.inkMuted : colors.coin} />
        </View>
      ) : null}
      {locked ? (
        <Ionicons name="lock-closed" size={18} color={colors.inkMuted} />
      ) : (
        <Text style={[styles.number, kind === 'current' && styles.currentNumber]}>{level}</Text>
      )}
      {locked ? null : (
        <View style={styles.stars}>
          {[1, 2, 3].map((n) => (
            <Ionicons
              key={n}
              name={n <= stars ? 'star' : 'star-outline'}
              size={10}
              color={n <= stars ? colors.star : colors.starEmpty}
            />
          ))}
        </View>
      )}
    </Pressable>
  );
}

export const LevelTile = memo(LevelTileComponent);

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  current: { borderWidth: 2, borderColor: colors.accent },
  locked: { backgroundColor: colors.surfaceMuted },
  pressed: { opacity: 0.75 },
  trophy: { position: 'absolute', top: 4, end: 4 },
  number: { fontSize: fontSizes.body, fontWeight: '800', color: colors.ink },
  currentNumber: { color: colors.accent },
  stars: { flexDirection: 'row', gap: 1 },
});
