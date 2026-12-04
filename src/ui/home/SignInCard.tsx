import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { IconButton } from '@/ui/IconButton';
import { colors, fontSizes, MIN_TOUCH, radii, spacing } from '@/ui/tokens';

interface SignInCardProps {
  /** A sign-in is running: the button shows a spinner and ignores taps. */
  busy: boolean;
  onSignIn: () => void;
  onDismiss: () => void;
}

/**
 * The prominent sign-in card on Home (spec §20.2): for guests from level 6, until they sign in
 * or close it. Closing it is remembered (`dismissSignInCard`); Settings keeps the sign-in row.
 */
function SignInCardComponent({ busy, onSignIn, onDismiss }: SignInCardProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.card} testID="sign-in-card">
      <View style={styles.header}>
        <View style={styles.icon}>
          <Ionicons name="cloud-upload-outline" size={22} color={colors.accent} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {t('account.cardTitle')}
        </Text>
        <IconButton
          icon="close"
          size={20}
          accessibilityLabel={t('account.cardDismiss')}
          onPress={onDismiss}
          disabled={busy}
          testID="sign-in-card-dismiss"
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={busy ? t('account.signingIn') : t('account.signInGoogle')}
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        onPress={onSignIn}
        testID="sign-in-card-button"
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        {busy ? (
          <ActivityIndicator color={colors.accentInk} />
        ) : (
          <Ionicons name="logo-google" size={18} color={colors.accentInk} />
        )}
        <Text style={styles.buttonText}>
          {busy ? t('account.signingIn') : t('account.signInGoogle')}
        </Text>
      </Pressable>
    </View>
  );
}

export const SignInCard = memo(SignInCardComponent);

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.accent,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(200, 80, 42, 0.14)',
  },
  title: {
    flex: 1,
    fontSize: fontSizes.body,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'start',
  },
  button: {
    minHeight: MIN_TOUCH + 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.accent,
  },
  pressed: { opacity: 0.8 },
  buttonText: { fontSize: fontSizes.body, fontWeight: '700', color: colors.accentInk },
});
