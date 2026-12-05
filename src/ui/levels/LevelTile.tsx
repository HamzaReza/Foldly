import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Raised } from '@/ui/Raised';
import { Text } from '@/ui/Text';
import { colors, lip, radii } from '@/ui/tokens';

import type { TileState } from './levelGrid';

const PULSE_MS = 640;

interface LevelTileProps {
  tile: TileState;
  size: number;
  reducedMotion: boolean;
  onPlay: (level: number) => void;
}

/** The next level's tile breathes gently; it stands still with reduced motion. */
function Pulse({ active, children }: { active: boolean; children: ReactNode }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    if (!active) {
      cancelAnimation(scale);
      scale.set(1);
      return;
    }
    const ease = Easing.inOut(Easing.sin);
    scale.set(
      withRepeat(
        withSequence(
          withTiming(1.07, { duration: PULSE_MS, easing: ease }),
          withTiming(1, { duration: PULSE_MS, easing: ease }),
        ),
        -1,
      ),
    );
    return () => cancelAnimation(scale);
  }, [active, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

interface Look {
  face: string;
  lip: string;
  border?: string;
}

const LOOKS: Record<TileState['kind'], Look> = {
  solved: { face: colors.surface, lip: colors.secondaryLip, border: colors.secondaryLip },
  open: { face: colors.surface, lip: colors.secondaryLip, border: colors.secondaryLip },
  current: { face: colors.accent, lip: colors.accentLip },
  locked: { face: colors.surfaceMuted, lip: colors.border },
};

/**
 * One level on the level select, a raised paper square: white with its best stars once played,
 * coral (pulsing) for the next level, muted with a lock above it. Hard levels carry a trophy.
 */
function LevelTileComponent({ tile, size, reducedMotion, onPlay }: LevelTileProps) {
  const { t } = useTranslation();
  const { level, kind, stars, hard } = tile;
  const locked = kind === 'locked';
  const current = kind === 'current';
  const look = LOOKS[kind];

  const parts = [t('levels.tileLabel', { level })];
  if (kind === 'solved') parts.push(t('levels.tileStars', { count: stars }));
  if (kind === 'open') parts.push(t('levels.tileUnsolved'));
  if (current) parts.push(t('levels.tileCurrent'));
  if (locked) parts.push(t('levels.tileLocked'));
  if (hard) parts.push(t('levels.tileHard'));

  let trophyColor: string = colors.coin;
  if (locked) trophyColor = colors.inkMuted;
  else if (current) trophyColor = colors.accentInk;

  return (
    <Pulse active={current && !reducedMotion}>
      <Raised
        accessibilityRole="button"
        accessibilityLabel={parts.join(', ')}
        accessibilityState={{ disabled: locked }}
        disabled={locked}
        onPress={() => onPlay(level)}
        testID={`level-${level}`}
        face={look.face}
        lip={look.lip}
        borderColor={look.border}
        radius={radii.md}
        depth={lip.md}
        // A locked tile reads as muted paper, not as a faded button.
        style={[{ width: size, height: size }, locked && styles.opaque]}
        faceStyle={styles.face}
      >
        {hard ? (
          <View style={styles.trophy}>
            <Ionicons name="trophy" size={13} color={trophyColor} />
          </View>
        ) : null}
        {locked ? (
          <Ionicons name="lock-closed" size={20} color={colors.inkMuted} />
        ) : (
          <Text
            variant="number"
            align="center"
            color={current ? colors.accentInk : colors.ink}
            style={current ? styles.currentNumber : styles.number}
          >
            {level}
          </Text>
        )}
        {locked || current ? null : (
          <View style={styles.stars}>
            {[1, 2, 3].map((n) => (
              <Ionicons
                key={n}
                name={n <= stars ? 'star' : 'star-outline'}
                size={12}
                color={n <= stars ? colors.star : colors.starEmpty}
              />
            ))}
          </View>
        )}
      </Raised>
    </Pulse>
  );
}

export const LevelTile = memo(LevelTileComponent);

const styles = StyleSheet.create({
  opaque: { opacity: 1 },
  face: { alignItems: 'center', justifyContent: 'center' },
  trophy: { position: 'absolute', top: 4, end: 5 },
  number: { fontSize: 20, lineHeight: 26 },
  // White on coral only as large bold text.
  currentNumber: { fontSize: 24, lineHeight: 30 },
  stars: { flexDirection: 'row', gap: 1, marginTop: -2 },
});
