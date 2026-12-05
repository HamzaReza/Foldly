import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { resolveLanguage } from '@/i18n';
import { ensureAdsStarted, showAdPrivacyOptions, useAdPrivacyRequired } from '@/services/ads';
import { manageSubscriptionsUrl, restorePurchases, useIapStatus } from '@/services/iap';
import {
  openNotificationSettings,
  refreshPermission,
  setNotificationsEnabled,
  useNotificationPermission,
} from '@/services/notifications';
import { useAccountStore } from '@/state/accountStore';
import { useGameStore } from '@/state/gameStore';
import { selectLevel, useProgressStore } from '@/state/progressStore';
import type { QualitySetting, ReducedMotionSetting } from '@/state/settingsModel';
import {
  selectAutoQualityDowngraded,
  selectHighContrast,
  selectLanguage,
  selectNotifications,
  selectQuality,
  selectReducedMotion,
  selectSound,
  selectVibration,
  useSettingsStore,
} from '@/state/settingsStore';
import { useAccountActions } from '@/ui/account/useAccountActions';
import { ScreenBackground } from '@/ui/ScreenBackground';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { AccountSection } from '@/ui/settings/AccountSection';
import { DeleteAccountDialog } from '@/ui/settings/DeleteAccountDialog';
import { LanguageDialog } from '@/ui/settings/LanguageDialog';
import { nativeLanguageName } from '@/ui/settings/languages';
import { SETTINGS_LINKS, supportMailto } from '@/ui/settings/links';
import { ResetProgressDialog } from '@/ui/settings/ResetProgressDialog';
import { restoreMessageKey } from '@/ui/shop/shopModel';
import { ScreenHeader } from '@/ui/settings/ScreenHeader';
import { InfoRow, NavRow, SettingsNote, SettingsSection } from '@/ui/settings/SettingsSection';
import { useEffectiveReducedMotion } from '@/ui/settings/useEffectiveReducedMotion';
import { Toast } from '@/ui/Toast';
import { ToggleRow } from '@/ui/ToggleRow';
import { spacing } from '@/ui/tokens';
import { logger } from '@/utils/logger';
import { useToday } from '@/utils/useToday';

type SettingsDialog = 'none' | 'language' | 'reset1' | 'reset2' | 'delete1' | 'delete2';

const APP_VERSION = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '';
const APP_BUILD = Application.nativeBuildVersion ?? '';

/**
 * Settings (spec §12.8): sound, vibration, language, colour-blind aids, reduced motion,
 * performance, account (Google sign-in/out, delete account and data), purchases (Restore,
 * Manage subscription, Ad privacy options when consent requires them), legal links, support,
 * reset progress and the version, and notifications (spec §16) with a way to the app's Android
 * settings when Android blocks them.
 */
export default function SettingsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reducedMotion = useEffectiveReducedMotion();
  const sound = useSettingsStore(selectSound);
  const vibration = useSettingsStore(selectVibration);
  const highContrast = useSettingsStore(selectHighContrast);
  const motion = useSettingsStore(selectReducedMotion);
  const quality = useSettingsStore(selectQuality);
  const downgraded = useSettingsStore(selectAutoQualityDowngraded);
  const language = useSettingsStore(selectLanguage);
  const notifications = useSettingsStore(selectNotifications);
  const notificationPermission = useNotificationPermission();
  const settings = useSettingsStore.getState();
  const today = useToday();
  const accountEmail = useAccountStore((s) => s.user?.email ?? null);
  const iapStatus = useIapStatus();
  const adPrivacyRequired = useAdPrivacyRequired();
  const [restoring, setRestoring] = useState(false);
  const level = useProgressStore(selectLevel);
  // Consent runs once ads can start (level 5); only then does UMP say whether the Ad privacy
  // options row is required.
  useEffect(() => {
    ensureAdsStarted(level);
  }, [level]);

  const [dialog, setDialog] = useState<SettingsDialog>('none');
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const closeDialog = useCallback(() => setDialog('none'), []);
  const hideToast = useCallback(() => setToast(null), []);
  const showToast = useCallback(
    (text: string) => setToast((prev) => ({ id: (prev?.id ?? 0) + 1, text })),
    [],
  );

  const account = useAccountActions(showToast);
  const { deleteAccount } = account;
  const confirmDelete = useCallback(async () => {
    await deleteAccount();
    setDialog('none');
  }, [deleteAccount]);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  const systemName = nativeLanguageName(resolveLanguage('system')) ?? '';
  const languageLabel =
    language === 'system'
      ? t('settings.languageSystem', { language: systemName })
      : (nativeLanguageName(language) ?? language);

  const selectLanguageOption = useCallback((next: string) => {
    // The root layout switches i18next whenever the stored preference changes.
    useSettingsStore.getState().setLanguage(next);
    setDialog('none');
  }, []);

  const open = useCallback(
    (url: string) => {
      Linking.openURL(url).catch((error: unknown) => {
        logger.warn('Could not open link', error);
        showToast(t('settings.linkFailed'));
      });
    },
    [showToast, t],
  );

  const versionText =
    APP_BUILD.length > 0
      ? t('settings.versionBuild', { version: APP_VERSION, build: APP_BUILD })
      : APP_VERSION;

  const eraseProgress = useCallback(() => {
    useProgressStore.getState().resetProgress(Date.now());
    useGameStore.getState().clearSnapshot();
    setDialog('none');
    showToast(t('settings.resetDone'));
  }, [showToast, t]);

  const restore = useCallback(async () => {
    if (restoring) return;
    setRestoring(true);
    try {
      const result = await restorePurchases();
      showToast(t(restoreMessageKey(result)));
    } finally {
      setRestoring(false);
    }
  }, [restoring, showToast, t]);

  const openAdPrivacy = useCallback(() => {
    showAdPrivacyOptions().catch((error: unknown) => {
      logger.warn('Ad privacy options failed', error);
      showToast(t('settings.adPrivacyFailed'));
    });
  }, [showToast, t]);

  // The service re-reads the permission on every foreground; read it here too in case it has not
  // started yet.
  useEffect(() => {
    void refreshPermission();
  }, []);
  const toggleNotifications = useCallback((on: boolean) => {
    void setNotificationsEnabled(on).then((result) => {
      if (result === 'blocked') {
        openNotificationSettings().catch((error: unknown) =>
          logger.warn('Could not open Android settings', error),
        );
      }
    });
  }, []);
  const openAndroidSettings = useCallback(() => {
    openNotificationSettings().catch((error: unknown) => {
      logger.warn('Could not open Android settings', error);
      showToast(t('settings.linkFailed'));
    });
  }, [showToast, t]);

  const supportEmail = SETTINGS_LINKS.supportEmail;

  return (
    <ScreenBackground style={{ paddingTop: insets.top }}>
      <ScreenHeader title={t('settings.title')} backLabel={t('settings.back')} onBack={goBack} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
        testID="settings-scroll"
      >
        <SettingsSection title={t('settings.sectionGame')}>
          <ToggleRow
            icon="volume-high"
            tone="sky"
            label={t('settings.sound')}
            value={sound}
            onChange={settings.setSound}
          />
          <ToggleRow
            icon="phone-portrait"
            tone="violet"
            label={t('settings.vibration')}
            value={vibration}
            onChange={settings.setVibration}
          />
          <ToggleRow
            icon="notifications"
            tone="tangerine"
            label={t('notifications.settingsToggle')}
            value={notifications && notificationPermission.permission === 'granted'}
            onChange={toggleNotifications}
          />
          <SettingsNote>{t('notifications.settingsNote')}</SettingsNote>
          {notifications && notificationPermission.blocked ? (
            <>
              <SettingsNote>{t('notifications.settingsBlocked')}</SettingsNote>
              <NavRow
                icon="settings"
                tone="tangerine"
                label={t('notifications.settingsOpen')}
                external
                onPress={openAndroidSettings}
                testID="settings-notifications-open"
              />
            </>
          ) : null}
          <NavRow
            icon="language"
            tone="mint"
            label={t('settings.language')}
            value={languageLabel}
            onPress={() => setDialog('language')}
            testID="settings-language"
          />
        </SettingsSection>

        <SettingsSection title={t('settings.sectionAccessibility')}>
          <SettingsNote flush>{t('settings.shapeCues')}</SettingsNote>
          <ToggleRow
            icon="contrast"
            tone="indigo"
            label={t('settings.highContrast')}
            value={highContrast}
            onChange={settings.setHighContrast}
          />
          <SettingsNote>{t('settings.highContrastNote')}</SettingsNote>
          <SegmentedControl<ReducedMotionSetting>
            icon="sparkles"
            tone="pink"
            label={t('settings.reducedMotion')}
            value={motion}
            onChange={settings.setReducedMotion}
            options={[
              { value: 'system', label: t('settings.system') },
              { value: 'on', label: t('settings.on') },
              { value: 'off', label: t('settings.off') },
            ]}
          />
        </SettingsSection>

        <SettingsSection title={t('settings.sectionPerformance')}>
          <SegmentedControl<QualitySetting>
            icon="speedometer"
            tone="tangerine"
            label={t('settings.performance')}
            value={quality}
            onChange={settings.setQuality}
            options={[
              { value: 'auto', label: t('settings.auto') },
              { value: 'high', label: t('settings.high') },
              { value: 'low', label: t('settings.low') },
            ]}
          />
          <SettingsNote flush>
            {quality === 'auto' && downgraded
              ? t('settings.performanceAutoLow')
              : t('settings.performanceNote')}
          </SettingsNote>
        </SettingsSection>

        <AccountSection
          onSignIn={() => void account.signIn()}
          onSignOut={() => void account.signOut()}
          onDelete={() => setDialog('delete1')}
          signingOut={account.signingOut}
          today={today}
        />

        <SettingsSection title={t('settings.sectionPurchases')}>
          <NavRow
            icon="refresh"
            tone="mint"
            label={restoring ? t('shop.restoring') : t('shop.restore')}
            onPress={() => void restore()}
            disabled={restoring || iapStatus === 'disabled'}
            testID="settings-restore"
          />
          <SettingsNote>{t('shop.restoreNote')}</SettingsNote>
          <NavRow
            icon="card"
            tone="sky"
            label={t('shop.manage')}
            external
            onPress={() => open(manageSubscriptionsUrl())}
            testID="settings-manage-subscription"
          />
          {adPrivacyRequired ? (
            <NavRow
              icon="shield-checkmark"
              tone="violet"
              label={t('settings.adPrivacy')}
              onPress={openAdPrivacy}
              testID="settings-ad-privacy"
            />
          ) : null}
        </SettingsSection>

        <SettingsSection title={t('settings.sectionAbout')}>
          <NavRow
            icon="lock-closed"
            tone="indigo"
            label={t('settings.privacy')}
            external
            onPress={() => open(SETTINGS_LINKS.privacyUrl)}
            testID="settings-privacy"
          />
          <NavRow
            icon="document-text"
            tone="sky"
            label={t('settings.terms')}
            external
            onPress={() => open(SETTINGS_LINKS.termsUrl)}
            testID="settings-terms"
          />
          {supportEmail !== null ? (
            <NavRow
              icon="mail"
              tone="pink"
              label={t('settings.support')}
              external
              onPress={() =>
                open(
                  supportMailto(
                    supportEmail,
                    t('settings.supportSubject', { version: versionText }),
                  ),
                )
              }
              testID="settings-support"
            />
          ) : null}
          <InfoRow
            icon="information-circle"
            tone="violet"
            label={t('settings.version')}
            value={versionText}
          />
        </SettingsSection>

        <SettingsSection title={t('settings.sectionProgress')}>
          <NavRow
            icon="refresh-circle"
            tone="coral"
            label={t('settings.reset')}
            danger
            onPress={() => setDialog('reset1')}
            testID="settings-reset"
          />
        </SettingsSection>
      </ScrollView>

      {dialog === 'language' ? (
        <LanguageDialog
          value={language}
          systemName={systemName}
          reducedMotion={reducedMotion}
          onSelect={selectLanguageOption}
          onClose={closeDialog}
        />
      ) : null}
      {dialog === 'reset1' || dialog === 'reset2' ? (
        <ResetProgressDialog
          step={dialog === 'reset1' ? 1 : 2}
          reducedMotion={reducedMotion}
          onConfirm={dialog === 'reset1' ? () => setDialog('reset2') : eraseProgress}
          onCancel={closeDialog}
        />
      ) : null}
      {dialog === 'delete1' || dialog === 'delete2' ? (
        <DeleteAccountDialog
          step={dialog === 'delete1' ? 1 : 2}
          email={accountEmail}
          busy={account.deleting}
          reducedMotion={reducedMotion}
          onConfirm={dialog === 'delete1' ? () => setDialog('delete2') : () => void confirmDelete()}
          onCancel={closeDialog}
        />
      ) : null}
      {toast !== null ? (
        <Toast
          id={toast.id}
          text={toast.text}
          bottom={insets.bottom + spacing.xl}
          onDone={hideToast}
        />
      ) : null}
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.xl },
});
