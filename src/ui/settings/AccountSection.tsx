import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAccountStore } from '@/state/accountStore';
import { formatMoment, syncLine } from '@/ui/account/accountView';
import { colors, fontSizes, MIN_TOUCH, spacing } from '@/ui/tokens';

import { NavRow, SettingsNote, SettingsSection } from './SettingsSection';

interface AccountSectionProps {
  onSignIn: () => void;
  onSignOut: () => void;
  /** Opens the first of the two delete confirmations. */
  onDelete: () => void;
  signingOut: boolean;
  /** Today's local date key: a sync today shows only its time ("14:05"). */
  today: string;
}

/**
 * Settings → Account (spec §12.8, §20.2). A guest gets "Sign in with Google" with what it is for;
 * a signed-in player sees the account, the last cloud sync, Sign out and "Delete account and
 * data". Either way the progress on this phone stays (Reset progress clears it). Without Firebase
 * config the section only says sign-in is unavailable, so the Account entry the privacy and
 * delete-account pages point to is always there (DECISIONS row 120).
 */
export function AccountSection({
  onSignIn,
  onSignOut,
  onDelete,
  signingOut,
  today,
}: AccountSectionProps) {
  const { t, i18n } = useTranslation();
  const status = useAccountStore((s) => s.status);
  const user = useAccountStore((s) => s.user);
  const syncState = useAccountStore((s) => s.syncState);
  const lastSyncAt = useAccountStore((s) => s.lastSyncAt);
  const language = i18n.language;

  const syncText = useMemo(() => {
    const line = syncLine(syncState, lastSyncAt);
    return line.key === 'account.lastSync'
      ? t(line.key, { time: formatMoment(line.at, today, language) })
      : t(line.key);
  }, [syncState, lastSyncAt, today, language, t]);

  if (status === 'disabled') {
    return (
      <SettingsSection title={t('settings.sectionAccount')}>
        <View style={styles.padded} testID="account-unavailable">
          <SettingsNote>{t('account.unavailable')}</SettingsNote>
        </View>
      </SettingsSection>
    );
  }

  if (status === 'guest' || status === 'signingIn') {
    const busy = status === 'signingIn';
    return (
      <SettingsSection title={t('settings.sectionAccount')}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={busy ? t('account.signingIn') : t('account.signInGoogle')}
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={onSignIn}
          testID="account-sign-in"
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <Ionicons name="logo-google" size={20} color={colors.ink} />
          <Text style={styles.rowLabel}>
            {busy ? t('account.signingIn') : t('account.signInGoogle')}
          </Text>
          {busy ? <ActivityIndicator color={colors.accent} /> : null}
        </Pressable>
        <SettingsNote>{t('account.benefit')}</SettingsNote>
        <SettingsNote>{t('settings.accountGuestNote')}</SettingsNote>
      </SettingsSection>
    );
  }

  const name = user?.displayName ?? null;
  const email = user?.email ?? null;
  return (
    <SettingsSection title={t('settings.sectionAccount')}>
      <View
        style={styles.identity}
        accessible
        accessibilityLabel={[t('settings.signedInAs'), name, email, syncText]
          .filter((part): part is string => part !== null && part.length > 0)
          .join(', ')}
        testID="account-identity"
      >
        <Ionicons name="person-circle-outline" size={36} color={colors.inkMuted} />
        <View style={styles.identityText}>
          <Text style={styles.name} numberOfLines={1}>
            {name ?? t('settings.googleAccount')}
          </Text>
          {email !== null ? (
            <Text style={styles.email} numberOfLines={1}>
              {email}
            </Text>
          ) : null}
          <Text style={[styles.sync, syncState === 'error' && styles.syncError]}>{syncText}</Text>
        </View>
      </View>
      <NavRow
        label={signingOut ? t('settings.signingOut') : t('settings.signOut')}
        onPress={signingOut ? noop : onSignOut}
        testID="account-sign-out"
      />
      <NavRow
        label={t('settings.deleteAccount')}
        danger
        onPress={signingOut ? noop : onDelete}
        testID="account-delete"
      />
      <SettingsNote>{t('settings.accountLocalNote')}</SettingsNote>
    </SettingsSection>
  );
}

const noop = () => undefined;

const styles = StyleSheet.create({
  padded: { paddingVertical: spacing.sm },
  row: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  pressed: { opacity: 0.6 },
  rowLabel: {
    flex: 1,
    fontSize: fontSizes.body,
    fontWeight: '600',
    color: colors.ink,
    textAlign: 'start',
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  identityText: { flex: 1, gap: 2 },
  name: { fontSize: fontSizes.body, fontWeight: '700', color: colors.ink, textAlign: 'start' },
  email: { fontSize: fontSizes.small, color: colors.inkMuted, textAlign: 'start' },
  sync: { fontSize: fontSizes.caption, color: colors.inkMuted, textAlign: 'start' },
  syncError: { color: colors.danger },
});
