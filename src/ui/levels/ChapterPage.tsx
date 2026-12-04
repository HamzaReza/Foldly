import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { chapterLevels, chapterSummary } from '@/game/chapters';
import { colors, fontSizes, radii, spacing } from '@/ui/tokens';
import type { Stars } from '@shared/fold';

import { GRID_COLUMNS, tileSize, tileState } from './levelGrid';
import { LevelTile } from './LevelTile';
import { SkinSwatch } from './SkinSwatch';

const PAD = spacing.lg;
const GAP = spacing.sm;

interface ChapterPageProps {
  chapter: number;
  width: number;
  nextLevel: number;
  stars: Readonly<Record<number, Stars>>;
  album: Readonly<Record<number, true>>;
  albumRewards: readonly number[];
  onPlay: (level: number) => void;
}

/** One chapter of the level select: header (skin preview, stars) and its 30 level tiles. */
function ChapterPageComponent({
  chapter,
  width,
  nextLevel,
  stars,
  album,
  albumRewards,
  onPlay,
}: ChapterPageProps) {
  const { t } = useTranslation();
  const summary = useMemo(
    () => chapterSummary(chapter, { level: nextLevel, stars, album, albumRewards }),
    [chapter, nextLevel, stars, album, albumRewards],
  );
  const tiles = useMemo(
    () => chapterLevels(chapter).map((n) => tileState(n, nextLevel, stars)),
    [chapter, nextLevel, stars],
  );
  const size = tileSize(width, GRID_COLUMNS, PAD, GAP);
  const skinName = t(`themes.skins.${summary.skin}`);

  return (
    <ScrollView style={{ width }} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <SkinSwatch skin={summary.skin} size={48} />
        <View style={styles.headerText}>
          <Text style={styles.title} accessibilityRole="header">
            {t('levels.chapter', { chapter })}
          </Text>
          <Text style={styles.sub}>
            {t('levels.range', { first: summary.firstLevel, last: summary.lastLevel })}
          </Text>
          <Text style={styles.sub}>{t('levels.paper', { skin: skinName })}</Text>
        </View>
        <View
          style={styles.starTotal}
          accessible
          accessibilityLabel={t('levels.starsLabel', {
            count: summary.stars,
            max: summary.maxStars,
          })}
        >
          <Ionicons name="star" size={16} color={colors.star} />
          <Text style={styles.starText}>
            {t('levels.stars', { stars: summary.stars, max: summary.maxStars })}
          </Text>
        </View>
      </View>
      {!summary.open ? (
        <View style={styles.lockedNote}>
          <Ionicons name="lock-closed" size={16} color={colors.inkMuted} />
          <Text style={styles.lockedText}>{t('levels.locked', { level: summary.firstLevel })}</Text>
        </View>
      ) : null}
      <View style={styles.grid}>
        {tiles.map((tile) => (
          <LevelTile key={tile.level} tile={tile} size={size} onPlay={onPlay} />
        ))}
      </View>
    </ScrollView>
  );
}

export const ChapterPage = memo(ChapterPageComponent);

const styles = StyleSheet.create({
  content: { paddingHorizontal: PAD, paddingBottom: spacing.xl, gap: spacing.md },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  headerText: { flex: 1, gap: 2 },
  title: { fontSize: fontSizes.title, fontWeight: '800', color: colors.ink, textAlign: 'start' },
  sub: { fontSize: fontSizes.small, color: colors.inkMuted, textAlign: 'start' },
  starTotal: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  starText: { fontSize: fontSizes.small, fontWeight: '700', color: colors.ink },
  lockedNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  lockedText: { fontSize: fontSizes.small, color: colors.inkMuted },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
});
