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
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { albumChapterReward, chapterLevels, chapterSummary } from '@/game/chapters';
import { addHoleShape, HOLE_SHAPES, type HoleShapeId } from '@/render/holeShapes';
import { makeFillPaint, makeLinePaint } from '@/render/scene';
import type { PaperSkin } from '@/render/skins';
import { Card } from '@/ui/Card';
import { skinTone } from '@/ui/levels/levelGrid';
import { SkinSwatch } from '@/ui/levels/SkinSwatch';
import { ProgressBar } from '@/ui/ProgressBar';
import { Text } from '@/ui/Text';
import { colors, lip, radii, spacing, tones } from '@/ui/tokens';
import type { Stars } from '@shared/fold';

import { ALBUM_COLUMNS, albumGrid, fitSheet, STAR_ROW, type AlbumGrid } from './albumLayout';
import { useAlbumPatterns, type Pattern } from './useAlbumPatterns';

const GAP = spacing.sm;
const CARD_RADIUS = 8;
const SHEET_INSET = 8;
/** The little sheet's raised edge, drawn inside its rectangle. */
const CARD_LIP = 3;
/** Folded corner of a collected card. */
const CARD_EAR = 9;
/** Padding of the chapter card around its grid, plus its 1 dp border. */
export const ALBUM_CARD_INSET = spacing.md + 1;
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
  const cardLip = makeFillPaint(colors.secondaryLip);
  const missingFill = makeFillPaint(colors.surfaceMuted);
  const missingLip = makeFillPaint(colors.border);
  const ear = makeFillPaint(skin.back);
  const earCut = makeFillPaint(colors.surface);
  const paper = makeFillPaint(skin.front);
  const edge = makeLinePaint(skin.edge, 1);
  const grid1 = makeLinePaint(skin.crease, 0.5);
  const hole = makeFillPaint(HOLE_COLOR);
  levels.forEach((level, i) => {
    const card = grid.cards[i]!;
    // A small sheet of paper: its darker edge peeks out under the face.
    const edgeRect = Skia.RRectXY(
      Skia.XYWHRect(card.x, card.y + CARD_LIP, card.size, grid.cardHeight - CARD_LIP),
      CARD_RADIUS,
      CARD_RADIUS,
    );
    const rect = Skia.RRectXY(
      Skia.XYWHRect(card.x + 0.5, card.y + 0.5, card.size - 1, grid.cardHeight - CARD_LIP - 1),
      CARD_RADIUS,
      CARD_RADIUS,
    );
    const pattern = patterns.get(level);
    if (pattern === undefined) {
      // Silhouette: a blank, muted card (the level number is drawn above it in React Native).
      canvas.drawRRect(edgeRect, missingLip);
      canvas.drawRRect(rect, missingFill);
      return;
    }
    canvas.drawRRect(edgeRect, cardLip);
    canvas.drawRRect(rect, cardFill);
    canvas.drawRRect(rect, cardLine);
    // The top-right corner folded down, back side up.
    const right = card.x + card.size;
    const corner = Skia.PathBuilder.Make();
    corner.moveTo(right - CARD_EAR - 1, card.y);
    corner.lineTo(right, card.y);
    corner.lineTo(right, card.y + CARD_EAR + 1);
    corner.close();
    canvas.drawPath(corner.build(), earCut);
    const flap = Skia.PathBuilder.Make();
    flap.moveTo(right - CARD_EAR - 1, card.y + 0.5);
    flap.lineTo(right - 0.5, card.y + CARD_EAR + 1);
    flap.lineTo(right - CARD_EAR - 1, card.y + CARD_EAR + 1);
    flap.close();
    const flapPath = flap.build();
    canvas.drawPath(flapPath, ear);
    canvas.drawPath(flapPath, cardLine);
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

  const tone = tones[skinTone(summary.skin)];
  const done = summary.rewardGranted;

  return (
    <Card dogEar={tone.color} style={styles.section}>
      <View style={styles.header}>
        <View style={[styles.swatch, { backgroundColor: tone.tint }]}>
          <SkinSwatch skin={summary.skin} size={36} />
        </View>
        <View style={styles.headerText}>
          <Text variant="heading" accessibilityRole="header">
            {t('album.chapter', { chapter })}
          </Text>
          <View style={styles.progressRow}>
            <ProgressBar
              value={summary.cards / levels.length}
              tone={skinTone(summary.skin)}
              height={8}
              style={styles.bar}
            />
            <Text variant="caption" color={colors.inkMuted}>
              {t('album.cards', { count: summary.cards, total: levels.length })}
            </Text>
          </View>
        </View>
      </View>
      <View style={[styles.reward, done && styles.rewardDone]}>
        <Ionicons
          name={done ? 'checkmark-circle' : 'gift'}
          size={20}
          color={done ? colors.mintText : colors.coin}
        />
        <Text variant="caption" style={styles.rewardText}>
          {rewardText}
        </Text>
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
                      size={11}
                      color={best !== undefined && n <= best ? colors.star : colors.starEmpty}
                    />
                  ))}
                </View>
              ) : (
                <View style={styles.missing}>
                  <Ionicons name="help" size={18} color={colors.inkMuted} />
                  <Text variant="label" color={colors.inkMuted}>
                    {level}
                  </Text>
                </View>
              )}
            </View>
          );
        })}
      </View>
    </Card>
  );
}

export const AlbumChapter = memo(AlbumChapterComponent);

const styles = StyleSheet.create({
  section: { gap: spacing.md, padding: spacing.md, marginBottom: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  swatch: { padding: 6, borderRadius: radii.md },
  headerText: { flex: 1, gap: 2, paddingEnd: spacing.lg },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bar: { flex: 1 },
  // The chapter reward: a gold paper slip, mint once collected.
  reward: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.sunshineTint,
    borderWidth: 1,
    borderColor: colors.sunshine,
    borderBottomWidth: 1 + lip.sm,
    borderBottomColor: colors.sunshineLip,
  },
  rewardDone: {
    backgroundColor: colors.mintTint,
    borderColor: colors.mint,
    borderBottomColor: colors.mintLip,
  },
  rewardText: { flex: 1 },
  grid: { direction: 'ltr' },
  card: { position: 'absolute' },
  stars: {
    position: 'absolute',
    bottom: CARD_LIP + 2,
    left: 0,
    right: 0,
    height: STAR_ROW - 4,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 1,
  },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: CARD_LIP },
});
