import { useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  I18nManager,
  StyleSheet,
  useWindowDimensions,
  View,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { chapterOf, visibleChapterCount } from '@/game/chapters';
import {
  selectAlbum,
  selectAlbumRewards,
  selectCoins,
  selectLevel,
  selectStars,
  useProgressStore,
} from '@/state/progressStore';
import { CoinBadge } from '@/ui/CoinBadge';
import { ChapterPage } from '@/ui/levels/ChapterPage';
import { chapterPageIndex, offsetOfPage, pageFromOffset } from '@/ui/levels/levelGrid';
import { RoundButton } from '@/ui/RoundButton';
import { ScreenBackground } from '@/ui/ScreenBackground';
import { ScreenHeader } from '@/ui/settings/ScreenHeader';
import { useEffectiveReducedMotion } from '@/ui/settings/useEffectiveReducedMotion';
import { Text } from '@/ui/Text';
import { spacing } from '@/ui/tokens';

/**
 * Level select (spec §12.3): one page per chapter (the 10 base chapters plus any later one
 * reached), swiped sideways or stepped with the arrows. It opens on the chapter of the next level.
 * Tapping an unlocked level plays it; the play screen replaces this one, so leaving the level
 * returns to Home.
 */
export default function Levels() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const nextLevel = useProgressStore(selectLevel);
  const coins = useProgressStore(selectCoins);
  const stars = useProgressStore(selectStars);
  const album = useProgressStore(selectAlbum);
  const albumRewards = useProgressStore(selectAlbumRewards);
  const reducedMotion = useEffectiveReducedMotion();

  const count = visibleChapterCount(nextLevel);
  const chapters = useMemo(() => Array.from({ length: count }, (_, i) => i + 1), [count]);
  // The pager is a native-direction list: in RTL, chapter 1 is the rightmost page and the next
  // chapter comes in from the left. Android reports and takes PHYSICAL scroll offsets there (see
  // `pageFromOffset`), so all paging goes through those helpers and the native scroll view rather
  // than FlatList's index-based `scrollToIndex` / `initialScrollIndex`.
  const rtl = I18nManager.isRTL;
  const [initialPage] = useState(() => chapterPageIndex(chapterOf(nextLevel), count));
  const [page, setPage] = useState(initialPage);
  const [positioned, setPositioned] = useState(false);
  const list = useRef<FlatList<number>>(null);

  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);
  const play = useCallback((level: number) => router.replace(`/play?level=${level}`), [router]);

  const scrollToPage = (index: number, animated: boolean) => {
    list.current
      ?.getScrollResponder()
      ?.scrollTo({ x: offsetOfPage(index, width, count, rtl), y: 0, animated });
  };
  const goTo = (index: number) => {
    const next = Math.min(Math.max(index, 0), count - 1);
    setPage(next);
    scrollToPage(next, true);
  };
  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setPage(pageFromOffset(e.nativeEvent.contentOffset.x, width, count, rtl));
  };
  // The opening page goes through the same physical-offset path as the chevrons, once the content
  // has its full width (before that the offset would be clamped). The list stays hidden until then
  // so chapter 1 does not flash first.
  const onContentSizeChange = (contentWidth: number) => {
    if (positioned || contentWidth < count * width - 1) return;
    scrollToPage(initialPage, false);
    setPositioned(true);
  };

  const renderItem: ListRenderItem<number> = ({ item }) => (
    <ChapterPage
      chapter={item}
      width={width}
      nextLevel={nextLevel}
      stars={stars}
      album={album}
      albumRewards={albumRewards}
      reducedMotion={reducedMotion}
      onPlay={play}
    />
  );

  // Chevrons point to where they lead, which flips with the reading direction.
  const prevIcon = I18nManager.isRTL ? 'chevron-forward' : 'chevron-back';
  const nextIcon = I18nManager.isRTL ? 'chevron-back' : 'chevron-forward';

  return (
    <ScreenBackground style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <ScreenHeader
        title={t('levels.title')}
        backLabel={t('levels.back')}
        onBack={back}
        end={<CoinBadge coins={coins} />}
      />
      <View style={styles.pager}>
        <RoundButton
          icon={prevIcon}
          accessibilityLabel={t('levels.previousChapter')}
          onPress={() => goTo(page - 1)}
          disabled={page === 0}
          size={44}
          testID="chapter-prev"
        />
        <Text
          variant="heading"
          align="center"
          accessibilityLiveRegion="polite"
          style={styles.pagerText}
        >
          {t('levels.chapterOf', { chapter: page + 1, total: count })}
        </Text>
        <RoundButton
          icon={nextIcon}
          accessibilityLabel={t('levels.nextChapter')}
          onPress={() => goTo(page + 1)}
          disabled={page === count - 1}
          size={44}
          testID="chapter-next"
        />
      </View>
      <FlatList
        ref={list}
        data={chapters}
        keyExtractor={(c) => String(c)}
        renderItem={renderItem}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={positioned ? undefined : styles.hidden}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        onMomentumScrollEnd={onScrollEnd}
        onContentSizeChange={onContentSizeChange}
        initialNumToRender={1}
        windowSize={3}
        extraData={width}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  pager: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
  },
  hidden: { opacity: 0 },
  pagerText: { flex: 1 },
});
