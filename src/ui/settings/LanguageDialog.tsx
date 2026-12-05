import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { resolveLanguage } from '@/i18n';
import { needsDirectionChange } from '@/i18n/layoutDirection';
import type { LanguagePreference } from '@/state/settingsModel';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Text } from '@/ui/Text';
import { colors, MIN_TOUCH, radii, spacing } from '@/ui/tokens';

import { APP_LANGUAGES } from './languages';

interface LanguageDialogProps {
  value: LanguagePreference;
  /** The language "System" currently resolves to, shown next to it. */
  systemName: string;
  reducedMotion: boolean;
  onSelect: (language: LanguagePreference) => void;
  onClose: () => void;
}

/**
 * Language picker (spec §12.8, §18): System plus the 13 app languages in their own names. A choice
 * that flips the layout direction (to or from Arabic) says the app restarts.
 */
export function LanguageDialog({
  value,
  systemName,
  reducedMotion,
  onSelect,
  onClose,
}: LanguageDialogProps) {
  const { t } = useTranslation();
  const options = [
    { tag: 'system', label: t('settings.languageSystem', { language: systemName }) },
    ...APP_LANGUAGES.map((language) => ({ tag: language.tag, label: language.nativeName })),
  ].map((option) => ({
    ...option,
    restarts: needsDirectionChange(resolveLanguage(option.tag)),
  }));
  const restartNote = t('settings.languageRestarts');
  return (
    <Dialog
      title={t('settings.languageTitle')}
      onClose={onClose}
      reducedMotion={reducedMotion}
      icon="language"
      tone="mint"
      testID="language-dialog"
    >
      <ScrollView
        style={styles.list}
        accessibilityRole="radiogroup"
        accessibilityLabel={t('settings.languageTitle')}
      >
        {options.map((option) => {
          const selected = option.tag === value;
          return (
            <Pressable
              key={option.tag}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={
                option.restarts ? `${option.label}, ${restartNote}` : option.label
              }
              onPress={() => onSelect(option.tag)}
              testID={`language-${option.tag}`}
              style={({ pressed }) => [
                styles.option,
                selected && styles.selected,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.text}>
                <Text
                  variant={selected ? 'label' : 'body'}
                  color={selected ? colors.secondaryInk : colors.ink}
                >
                  {option.label}
                </Text>
                {option.restarts ? (
                  <Text variant="caption" color={colors.inkMuted}>
                    {restartNote}
                  </Text>
                ) : null}
              </View>
              {selected ? (
                <Ionicons name="checkmark-circle" size={22} color={colors.brand} />
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
      <Button label={t('common.close')} variant="secondary" onPress={onClose} />
    </Dialog>
  );
}

const styles = StyleSheet.create({
  list: { maxHeight: 360 },
  option: {
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
  },
  selected: { backgroundColor: colors.brandTint },
  pressed: { opacity: 0.7 },
  text: { flex: 1, paddingVertical: spacing.xs },
});
