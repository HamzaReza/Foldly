import { memo, useCallback, useState } from 'react';
import { StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { PaperSkin } from '@/render/skins';
import { Badge } from '@/ui/Badge';
import { FoldingLogo } from '@/ui/home/FoldingLogo';
import { spacing } from '@/ui/tokens';

/** The logo grows on tall screens, never past this. */
const MAX_SCALE = 1.4;
/** Below this stage height (dp) the tagline goes, so the scene and wordmark stay big. */
const TAGLINE_MIN_STAGE = 290;
/** Between the logo and the Level chip. */
const GAP = spacing.sm;

interface Size {
  w: number;
  h: number;
}

interface HomeHeroProps {
  skin: PaperSkin;
  reducedMotion: boolean;
  level: number;
}

const sizeOf = (e: LayoutChangeEvent): Size => ({
  w: e.nativeEvent.layout.width,
  h: e.nativeEvent.layout.height,
});

const sameSize = (a: Size | null, b: Size) => a !== null && a.w === b.w && a.h === b.h;

/**
 * Home's hero: the folding logo scaled to whatever height Home has left over (so Home fits one
 * screen without scrolling, from small phones up), with the Level chip right under it. The logo
 * is laid out at its natural size and scaled as a whole, so nothing clips; it stays hidden until
 * measured.
 */
function HomeHeroComponent({ skin, reducedMotion, level }: HomeHeroProps) {
  const { t } = useTranslation();
  // The confetti may run to the screen edges, past the page margins.
  const { width: windowWidth } = useWindowDimensions();
  const [stage, setStage] = useState<Size | null>(null);
  const [logo, setLogo] = useState<Size | null>(null);
  const [chip, setChip] = useState<Size | null>(null);

  const onStage = useCallback((e: LayoutChangeEvent) => {
    const next = sizeOf(e);
    setStage((prev) => (sameSize(prev, next) ? prev : next));
  }, []);
  const onLogo = useCallback((e: LayoutChangeEvent) => {
    const next = sizeOf(e);
    setLogo((prev) => (sameSize(prev, next) ? prev : next));
  }, []);
  const onChip = useCallback((e: LayoutChangeEvent) => {
    const next = sizeOf(e);
    setChip((prev) => (sameSize(prev, next) ? prev : next));
  }, []);

  // The stage's size comes from the free space alone, never from the logo, so this cannot loop.
  const showTagline = stage === null || stage.h >= TAGLINE_MIN_STAGE;
  const scale =
    stage !== null && logo !== null && chip !== null && logo.w > 0 && logo.h > 0
      ? Math.max(0, Math.min(MAX_SCALE, windowWidth / logo.w, (stage.h - chip.h - GAP) / logo.h))
      : null;

  return (
    <View style={styles.stage} onLayout={onStage}>
      {/* Takes the scaled size, so the Level chip sits right under the logo. */}
      <View
        style={[
          styles.box,
          scale === null || logo === null
            ? styles.hidden
            : { width: logo.w * scale, height: logo.h * scale },
        ]}
      >
        <View
          onLayout={onLogo}
          style={[styles.logo, scale === null ? null : { transform: [{ scale }] }]}
        >
          <FoldingLogo skin={skin} reducedMotion={reducedMotion} showTagline={showTagline} />
        </View>
      </View>
      <View onLayout={onChip}>
        <Badge label={t('home.levelLabel', { level })} tone="indigo" icon="flag" large />
      </View>
    </View>
  );
}

export const HomeHero = memo(HomeHeroComponent);

const styles = StyleSheet.create({
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: GAP },
  box: { alignItems: 'center', justifyContent: 'center' },
  logo: { flexShrink: 0 },
  hidden: { opacity: 0 },
});
