import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { chapterLevels, chapterSummary, LEVELS_PER_CHAPTER } from '@/game/chapters';
import { formatNumber } from '@/i18n/numbers';
import { Card } from '@/ui/Card';
import { ProgressBar } from '@/ui/ProgressBar';
import { Text } from '@/ui/Text';
import { colors, lip, radii, spacing, tones } from '@/ui/tokens';
import type { Stars } from '@shared/fold';

import { GRID_COLUMNS, skinTone, tileSize, tileState } from './levelGrid';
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
  reducedMotion: boolean;
  onPlay: (level: number) => void;
}

/**
 * One chapter of the level select: a header card in the chapter's paper colour (skin preview,
 * stars, solved levels out of 30) and its 30 level tiles.
 */
function ChapterPageComponent({
  chapter,
  width,
  nextLevel,
  stars,
  album,
  albumRewards,
  reducedMotion,
  onPlay,
}: ChapterPageProps) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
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
  const tone = skinTone(summary.skin);

  return (
    <ScrollView style={{ width }} contentContainerStyle={styles.content}>
      <Card
        face={tones[tone].tint}
        edge={tones[tone].color}
        dogEar={tones[tone].color}
        style={styles.header}
      >
        <View style={styles.headerRow}>
          <View style={styles.swatch}>
            <SkinSwatch skin={summary.skin} size={44} />
          </View>
          <View style={styles.headerText}>
            <Text variant="title" accessibilityRole="header" style={styles.title}>
              {t('levels.chapter', { chapter })}
            </Text>
            <Text variant="caption" color={colors.inkMuted}>
              {t('levels.range', { first: summary.firstLevel, last: summary.lastLevel })}
            </Text>
            <Text variant="caption" color={colors.inkMuted}>
              {t('levels.paper', { skin: skinName })}
            </Text>
          </View>
          <View
            style={styles.starTotal}
            accessible
            accessibilityLabel={t('levels.starsLabel', {
              count: summary.stars,
              max: summary.maxStars,
            })}
          >
            <Ionicons name="star" size={18} color={colors.star} />
            <Text variant="number" style={styles.starText}>
              {t('levels.stars', { stars: summary.stars, max: summary.maxStars })}
            </Text>
          </View>
        </View>
        <View style={styles.progressRow}>
          <ProgressBar
            value={summary.solved / LEVELS_PER_CHAPTER}
            tone={tone}
            height={12}
            style={styles.bar}
          />
          <Text variant="number" style={styles.progressText}>
            {`${formatNumber(summary.solved, lng)}/${formatNumber(LEVELS_PER_CHAPTER, lng)}`}
          </Text>
        </View>
      </Card>
      {!summary.open ? (
        <View style={styles.lockedNote}>
          <Ionicons name="lock-closed" size={16} color={colors.inkMuted} />
          <Text variant="caption" color={colors.inkMuted}>
            {t('levels.locked', { level: summary.firstLevel })}
          </Text>
        </View>
      ) : null}
      <View style={styles.grid}>
        {tiles.map((tile) => (
          <LevelTile
            key={tile.level}
            tile={tile}
            size={size}
            reducedMotion={reducedMotion}
            onPlay={onPlay}
          />
        ))}
      </View>
    </ScrollView>
  );
}

export const ChapterPage = memo(ChapterPageComponent);

const styles = StyleSheet.create({
  content: { paddingHorizontal: PAD, paddingBottom: spacing.xl, gap: spacing.md },
  header: { padding: spacing.md, gap: spacing.md },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  swatch: {
    padding: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderBottomWidth: lip.sm,
    borderBottomColor: 'rgba(31, 42, 74, 0.08)',
  },
  headerText: { flex: 1 },
  title: { fontSize: 24, lineHeight: 30 },
  starTotal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 34,
    paddingHorizontal: spacing.md,
    marginEnd: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
  starText: { fontSize: 16, lineHeight: 22 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  bar: { flex: 1, backgroundColor: colors.surface },
  progressText: { minWidth: 44 },
  lockedNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
});
