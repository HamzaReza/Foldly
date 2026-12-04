import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Canvas,
  createPicture,
  FillType,
  Picture,
  Skia,
  type SkCanvas,
} from '@shopify/react-native-skia';
import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { albumChapterReward, chapterLevels, chapterSummary } from '@/game/chapters';
import { addHoleShape, HOLE_SHAPES, type HoleShapeId } from '@/render/holeShapes';
import { makeFillPaint, makeLinePaint } from '@/render/scene';
import type { PaperSkin } from '@/render/skins';
import { SkinSwatch } from '@/ui/levels/SkinSwatch';
import { colors, fontSizes, radii, spacing } from '@/ui/tokens';
import type { Stars } from '@shared/fold';

import { ALBUM_COLUMNS, albumGrid, fitSheet, STAR_ROW, type AlbumGrid } from './albumLayout';
import { useAlbumPatterns, type Pattern } from './useAlbumPatterns';

const GAP = spacing.sm;
const CARD_RADIUS = 8;
const SHEET_INSET = 8;
/** Holes in the album read like the minimap's target holes. */
const HOLE_COLOR = '#3A3227';

interface AlbumChapterProps {
  chapter: number;
  /** Width of the card grid. */
  width: number;
  nextLevel: number;
  stars: Readonly<Record<number, Stars>>;
  album: Readonly<Record<number, true>>;
  albumRewards: readonly number[];
  ownedSkins: readonly string[];
  skin: PaperSkin;
  shape: HoleShapeId;
}

function drawCards(
  canvas: SkCanvas,
  grid: AlbumGrid,
  levels: readonly number[],
  patterns: ReadonlyMap<number, Pattern>,
  skin: PaperSkin,
  shape: HoleShapeId,
): void {
  const cardFill = makeFillPaint(colors.surface);
  const cardLine = makeLinePaint(colors.border, 1);
  const missingFill = makeFillPaint(colors.surfaceMuted);
  const paper = makeFillPaint(skin.front);
  const edge = makeLinePaint(skin.edge, 1);
  const grid1 = makeLinePaint(skin.crease, 0.5);
  const hole = makeFillPaint(HOLE_COLOR);
  levels.forEach((level, i) => {
    const card = grid.cards[i]!;
    const rect = Skia.RRectXY(
      Skia.XYWHRect(card.x + 0.5, card.y + 0.5, card.size - 1, grid.cardHeight - 1),
      CARD_RADIUS,
      CARD_RADIUS,
    );
    const pattern = patterns.get(level);
    if (pattern === undefined) {
      // Silhouette: a blank, muted card (the level number is drawn above it in React Native).
      canvas.drawRRect(rect, missingFill);
      canvas.drawRRect(rect, cardLine);
      return;
    }
    canvas.drawRRect(rect, cardFill);
    canvas.drawRRect(rect, cardLine);
    const fit = fitSheet(pattern.w, pattern.h, card.size, SHEET_INSET);
    const ox = card.x + fit.x;
    const oy = card.y + fit.y;
    const sheet = Skia.XYWHRect(ox, oy, fit.cell * pattern.w, fit.cell * pattern.h);
    canvas.drawRect(sheet, paper);
    for (let k = 1; k < pattern.w; k++) {
      canvas.drawLine(ox + k * fit.cell, oy, ox + k * fit.cell, oy + fit.cell * pattern.h, grid1);
    }
    for (let k = 1; k < pattern.h; k++) {
      canvas.drawLine(ox, oy + k * fit.cell, ox + fit.cell * pattern.w, oy + k * fit.cell, grid1);
    }
    canvas.drawRect(sheet, edge);
    const r = Math.max(1.5, HOLE_SHAPES[shape].radius * fit.cell * 1.25);
    const b = Skia.PathBuilder.Make();
    for (let c = 0; c < pattern.w * pattern.h; c++) {
      if (pattern.target[c] !== 1) continue;
      const cx = ox + ((c % pattern.w) + 0.5) * fit.cell;
      const cy = oy + (Math.floor(c / pattern.w) + 0.5) * fit.cell;
      addHoleShape(b, shape, cx, cy, r, r);
    }
    b.setFillType(FillType.Winding);
    canvas.drawPath(b.build(), hole);
  });
}

/**
 * One chapter of the Pattern Album (spec §8, §12.5): a header with the chapter skin, cards
 * collected and the chapter reward (pending or collected), then a card per level showing its
 * unfolded hole pattern in the player's hole shape with its stars. Missing cards are silhouettes.
 * All cards of a chapter are one Skia picture; the stars and labels are React Native views on top.
 */
function AlbumChapterComponent({
  chapter,
  width,
  nextLevel,
  stars,
  album,
  albumRewards,
  ownedSkins,
  skin,
  shape,
}: AlbumChapterProps) {
  const { t } = useTranslation();
  const summary = useMemo(
    () => chapterSummary(chapter, { level: nextLevel, stars, album, albumRewards }),
    [chapter, nextLevel, stars, album, albumRewards],
  );
  const levels = useMemo(() => chapterLevels(chapter), [chapter]);
  const collected = useMemo(() => levels.filter((n) => album[n] === true), [levels, album]);
  const patterns = useAlbumPatterns(collected);
  const grid = useMemo(() => albumGrid(width, levels.length, ALBUM_COLUMNS, GAP), [width, levels]);
  const picture = useMemo(
    () => createPicture((canvas) => drawCards(canvas, grid, levels, patterns, skin, shape)),
    [grid, levels, patterns, skin, shape],
  );

  const reward = useMemo(() => albumChapterReward(chapter, ownedSkins), [chapter, ownedSkins]);
  const skinName = t(`themes.skins.${summary.skin}`);
  let rewardText: string;
  if (summary.rewardGranted) rewardText = t('album.rewardDone');
  else if (reward.skin !== null) {
    rewardText = t('album.rewardPending', { count: reward.coins, skin: skinName });
  } else rewardText = t('album.rewardPendingCoins', { count: reward.coins });

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <SkinSwatch skin={summary.skin} size={40} />
        <View style={styles.headerText}>
          <Text style={styles.title} accessibilityRole="header">
            {t('album.chapter', { chapter })}
          </Text>
          <Text style={styles.sub}>
            {t('album.cards', { count: summary.cards, total: levels.length })}
          </Text>
        </View>
      </View>
      <View style={[styles.reward, summary.rewardGranted && styles.rewardDone]}>
        <Ionicons
          name={summary.rewardGranted ? 'checkmark-circle' : 'gift-outline'}
          size={18}
          color={summary.rewardGranted ? colors.accent : colors.inkMuted}
        />
        <Text style={styles.rewardText}>{rewardText}</Text>
      </View>
      {/* The cards are drawn on the canvas at physical x, so their overlays stay left-to-right. */}
      <View style={[styles.grid, { width: grid.width, height: grid.height }]}>
        <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
          <Picture picture={picture} />
        </Canvas>
        {levels.map((level, i) => {
          const card = grid.cards[i]!;
          const best = stars[level];
          const has = album[level] === true;
          const label = has
            ? `${t('album.cardLabel', { level })}, ${t('album.cardStars', { count: best ?? 0 })}`
            : `${t('album.cardLabel', { level })}, ${t('album.cardMissing')}`;
          return (
            <View
              key={level}
              accessible
              accessibilityLabel={label}
              style={[
                styles.card,
                { left: card.x, top: card.y, width: card.size, height: grid.cardHeight },
              ]}
            >
              {has ? (
                <View style={styles.stars}>
                  {[1, 2, 3].map((n) => (
                    <Ionicons
                      key={n}
                      name={best !== undefined && n <= best ? 'star' : 'star-outline'}
                      size={10}
                      color={best !== undefined && n <= best ? colors.star : colors.starEmpty}
                    />
                  ))}
                </View>
              ) : (
                <View style={styles.missing}>
                  <Ionicons name="help" size={18} color={colors.starEmpty} />
                  <Text style={styles.missingText}>{level}</Text>
                </View>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

export const AlbumChapter = memo(AlbumChapterComponent);

const styles = StyleSheet.create({
  section: { gap: spacing.sm, paddingBottom: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headerText: { flex: 1, gap: 2 },
  title: { fontSize: fontSizes.title, fontWeight: '800', color: colors.ink, textAlign: 'start' },
  sub: { fontSize: fontSizes.small, color: colors.inkMuted, textAlign: 'start' },
  reward: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
  },
  rewardDone: { borderWidth: 1, borderColor: colors.accent },
  rewardText: { flex: 1, fontSize: fontSizes.small, color: colors.ink, textAlign: 'start' },
  grid: { direction: 'ltr' },
  card: { position: 'absolute' },
  stars: {
    position: 'absolute',
    bottom: 4,
    left: 0,
    right: 0,
    height: STAR_ROW - 4,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 1,
  },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  missingText: { fontSize: fontSizes.small, fontWeight: '700', color: colors.inkMuted },
});
