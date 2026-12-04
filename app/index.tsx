import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useGameStore } from '@/state/gameStore';
import { useProgressStore } from '@/state/progressStore';
import { Button } from '@/ui/Button';
import { CoinBadge } from '@/ui/CoinBadge';
import { revealApp } from '@/ui/splash';
import { colors, fontSizes, spacing } from '@/ui/tokens';

/** Only the launch goes straight into a level; a later Home (from Pause or a win) stays put. */
let launchHandled = false;

/**
 * Minimal Home for Phase 1 (the full Home arrives in Phase 2). Start of play goes straight into
 * the current level (spec §1, §11): a first launch opens level 1, and a launch with a level in
 * progress resumes it. Home stays underneath, reachable from Pause and the win overlay.
 */
export default function Home() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const level = useProgressStore((s) => s.level);
  const coins = useProgressStore((s) => s.coins);
  const tutorialDone = useProgressStore((s) => s.tutorialDone);
  const snapshot = useGameStore((s) => s.snapshot);
  const [startsInLevel] = useState(
    () => !launchHandled && (snapshot !== null || (!tutorialDone && level <= 1)),
  );
  // On a launch straight into a level, Home stays an empty sheet until the player comes back to
  // it, so it never shows behind the level fading in.
  const [contentShown, setContentShown] = useState(!startsInLevel);
  const focusCount = useRef(0);
  useFocusEffect(
    useCallback(() => {
      focusCount.current += 1;
      if (focusCount.current > 1) setContentShown(true);
    }, []),
  );

  useEffect(() => {
    if (launchHandled) return;
    launchHandled = true;
    if (startsInLevel) router.push('/play');
  }, [router, startsInLevel]);

  const resuming = snapshot !== null;
  const nextLevel = snapshot?.level ?? level;

  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.xl },
      ]}
      // When the launch goes straight into a level, the play screen hides the splash instead, so
      // Home never flashes first.
      onLayout={startsInLevel ? undefined : revealApp}
    >
      {contentShown ? (
        <>
          <View style={styles.top}>
            <CoinBadge coins={coins} />
          </View>
          <View style={styles.center}>
            <Text style={styles.title} accessibilityRole="header">
              {t('home.title')}
            </Text>
            <Text style={styles.tagline}>{t('home.tagline')}</Text>
          </View>
          <View style={styles.actions}>
            <Text style={styles.level}>{t('home.levelLabel', { level: nextLevel })}</Text>
            <Button
              label={resuming ? t('home.resume') : t('home.play')}
              onPress={() => router.push('/play')}
              testID="play"
            />
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingHorizontal: spacing.xl },
  top: { flexDirection: 'row', justifyContent: 'flex-end' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  title: { fontSize: fontSizes.display, fontWeight: '900', color: colors.ink, letterSpacing: 1 },
  tagline: { fontSize: fontSizes.body, color: colors.inkMuted },
  actions: { gap: spacing.md },
  level: { textAlign: 'center', fontSize: fontSizes.title, fontWeight: '700', color: colors.ink },
});
