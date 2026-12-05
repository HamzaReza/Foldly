import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, type ListRenderItem } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { visibleChapterCount } from '@/game/chapters';
import { useBoardTheme } from '@/render/useBoardTheme';
import {
  selectAlbum,
  selectAlbumRewards,
  selectCoins,
  selectLevel,
  selectOwnedSkins,
  selectStars,
  useProgressStore,
} from '@/state/progressStore';
import { ALBUM_CARD_INSET, AlbumChapter } from '@/ui/album/AlbumChapter';
import { CoinBadge } from '@/ui/CoinBadge';
import { ScreenBackground } from '@/ui/ScreenBackground';
import { ScreenHeader } from '@/ui/settings/ScreenHeader';
import { spacing } from '@/ui/tokens';

const PAD = spacing.lg;

/**
 * Pattern Album (spec §8, §12.5): one section per chapter (the 10 base chapters plus any later one
 * reached), each a grid of its levels' pattern cards in the player's skin and hole shape.
 */
export default function Album() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { skin, shape } = useBoardTheme();
  const nextLevel = useProgressStore(selectLevel);
  const coins = useProgressStore(selectCoins);
  const stars = useProgressStore(selectStars);
  const album = useProgressStore(selectAlbum);
  const albumRewards = useProgressStore(selectAlbumRewards);
  const ownedSkins = useProgressStore(selectOwnedSkins);

  const count = visibleChapterCount(nextLevel);
  const chapters = useMemo(() => Array.from({ length: count }, (_, i) => i + 1), [count]);
  // Each chapter is a card; its pattern grid fills the card inside the card's own padding.
  const gridWidth = width - 2 * PAD - 2 * ALBUM_CARD_INSET;

  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  const renderItem: ListRenderItem<number> = ({ item }) => (
    <AlbumChapter
      chapter={item}
      width={gridWidth}
      nextLevel={nextLevel}
      stars={stars}
      album={album}
      albumRewards={albumRewards}
      ownedSkins={ownedSkins}
      skin={skin}
      shape={shape}
    />
  );

  return (
    <ScreenBackground style={{ paddingTop: insets.top }}>
      <ScreenHeader
        title={t('album.title')}
        backLabel={t('album.back')}
        onBack={back}
        end={<CoinBadge coins={coins} />}
      />
      <FlatList
        data={chapters}
        keyExtractor={(c) => String(c)}
        renderItem={renderItem}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
        initialNumToRender={2}
        windowSize={5}
        testID="album-list"
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: PAD, paddingTop: spacing.sm },
});
