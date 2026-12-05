import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MOCK_AD_SECONDS, type MockAdFormat } from '@/services/ads.mock';
import { Button } from '@/ui/Button';
import { colors, fontSizes, spacing } from '@/ui/tokens';
import { useBackHandler } from '@/utils/backStack';

interface MockAdOverlayProps {
  format: MockAdFormat;
  /** `earned` is true only for a rewarded ad closed after its countdown. */
  onClose: (earned: boolean) => void;
}

/**
 * The debug build's stand-in for a full-screen ad (spec §15): "TEST AD (mock)" with a 3 s
 * countdown. A rewarded mock pays only when closed after the countdown (closing early is a
 * dismissal, like skipping a real rewarded ad); an interstitial mock can close once it ends. Back
 * closes it, the same as its button.
 */
export function MockAdOverlay({ format, onClose }: MockAdOverlayProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [left, setLeft] = useState(MOCK_AD_SECONDS);
  const titleRef = useRef<ComponentRef<typeof Text>>(null);
  const done = left === 0;
  const rewarded = format === 'rewarded';
  const canClose = rewarded || done;

  useEffect(() => {
    const node = titleRef.current;
    if (node !== null) AccessibilityInfo.sendAccessibilityEvent(node, 'focus');
  }, []);

  useEffect(() => {
    if (done) return;
    const timer = setTimeout(() => setLeft((n) => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(timer);
  }, [done, left]);

  const close = () => {
    if (canClose) onClose(rewarded && done);
  };
  useBackHandler(true, close);

  const status = done
    ? rewarded
      ? t('ads.mockEarned')
      : t('ads.mockFinished')
    : t(rewarded ? 'ads.mockRewardIn' : 'ads.mockCloseIn', { count: left });

  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl },
      ]}
      accessibilityViewIsModal
      testID="mock-ad"
    >
      <Text ref={titleRef} accessibilityRole="header" style={styles.title}>
        {t('ads.mockTitle')}
      </Text>
      <Text style={styles.format}>{t(rewarded ? 'ads.mockRewarded' : 'ads.mockInterstitial')}</Text>
      <View style={styles.middle}>
        <Text style={styles.count} accessible={false} importantForAccessibility="no">
          {done ? '✓' : String(left)}
        </Text>
        <Text style={styles.status} accessibilityLiveRegion="polite">
          {status}
        </Text>
      </View>
      <Button
        label={rewarded && !done ? t('ads.mockCloseEarly') : t('ads.mockClose')}
        variant={done ? 'primary' : 'secondary'}
        disabled={!canClose}
        onPress={close}
        testID="mock-ad-close"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    // Above every in-screen overlay and toast: a full-screen ad covers the whole app.
    zIndex: 1000,
    elevation: 1000,
    backgroundColor: colors.ink,
    paddingHorizontal: spacing.xl,
    alignItems: 'stretch',
    gap: spacing.md,
  },
  title: {
    color: colors.surface,
    fontSize: fontSizes.heading,
    fontWeight: '800',
    textAlign: 'center',
  },
  format: { color: colors.border, fontSize: fontSizes.body, textAlign: 'center' },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  count: { color: colors.surface, fontSize: 96, fontWeight: '800' },
  status: { color: colors.surface, fontSize: fontSizes.body, textAlign: 'center' },
});
