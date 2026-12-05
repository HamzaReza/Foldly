import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { useAccountStore } from '@/state/accountStore';
import { formatMoment, syncLine } from '@/ui/account/accountView';
import { IconTile } from '@/ui/IconTile';
import { Text } from '@/ui/Text';
import { colors, MIN_TOUCH, spacing } from '@/ui/tokens';

import { NavRow, ROW_ICON, SettingsNote, SettingsSection } from './SettingsSection';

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
          <SettingsNote flush>{t('account.unavailable')}</SettingsNote>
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
          <IconTile icon="logo-google" tone="sky" size={ROW_ICON} />
          <Text variant="label" style={styles.rowLabel}>
            {busy ? t('account.signingIn') : t('account.signInGoogle')}
          </Text>
          {busy ? <ActivityIndicator color={colors.brand} /> : null}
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
        <IconTile icon="person" tone="violet" size={48} solid />
        <View style={styles.identityText}>
          <Text variant="heading" numberOfLines={1}>
            {name ?? t('settings.googleAccount')}
          </Text>
          {email !== null ? (
            <Text variant="caption" color={colors.inkMuted} numberOfLines={1}>
              {email}
            </Text>
          ) : null}
          <Text
            variant="caption"
            color={syncState === 'error' ? colors.dangerLip : colors.inkMuted}
          >
            {syncText}
          </Text>
        </View>
      </View>
      <NavRow
        icon="log-out"
        tone="indigo"
        label={signingOut ? t('settings.signingOut') : t('settings.signOut')}
        onPress={signingOut ? noop : onSignOut}
        testID="account-sign-out"
      />
      <NavRow
        icon="trash"
        tone="coral"
        label={t('settings.deleteAccount')}
        danger
        onPress={signingOut ? noop : onDelete}
        testID="account-delete"
      />
      <SettingsNote flush>{t('settings.accountLocalNote')}</SettingsNote>
    </SettingsSection>
  );
}

const noop = () => undefined;

const styles = StyleSheet.create({
  padded: { paddingVertical: spacing.sm },
  row: { minHeight: MIN_TOUCH + 4, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  pressed: { opacity: 0.6 },
  rowLabel: { flex: 1 },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  identityText: { flex: 1 },
});
