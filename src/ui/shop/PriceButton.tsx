import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, type ReactNode } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  View,
  type AccessibilityRole,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { CoinIcon } from '@/ui/CoinPill';
import { Raised } from '@/ui/Raised';
import { Text } from '@/ui/Text';
import { colors, lip, MIN_TOUCH, radii, spacing } from '@/ui/tokens';

/** primary: real money; gold: a coin price; mint: a free reward (ad); owned: already bought. */
export type PriceLook = 'primary' | 'gold' | 'mint' | 'owned';

const LOOKS: Record<PriceLook, { face: string; lip: string; ink: string; border?: string }> = {
  primary: { face: colors.accent, lip: colors.accentLip, ink: colors.accentInk },
  gold: { face: colors.sunshine, lip: colors.sunshineLip, ink: colors.ink },
  mint: { face: colors.mint, lip: colors.mintLip, ink: colors.ink },
  owned: {
    face: colors.surfaceMuted,
    lip: colors.border,
    ink: colors.inkMuted,
    border: colors.border,
  },
};

interface PriceButtonProps {
  look: PriceLook;
  label: string;
  /** A second, larger line under the label (VIP plan price). */
  detail?: string;
  /** Spinner instead of the label. */
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityRole?: AccessibilityRole;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  /** Taller face (VIP plans). */
  tall?: boolean;
}

/**
 * The Shop's raised price button: coral for money, gold with a coin for coin prices, mint for a
 * free reward. Labels on coloured faces are ≥ 17 dp ExtraBold so white on coral stays AA.
 */
function PriceButtonComponent({
  look,
  label,
  detail,
  busy = false,
  disabled = false,
  onPress,
  accessibilityLabel,
  accessibilityRole = 'button',
  testID,
  style,
  tall = false,
}: PriceButtonProps) {
  const l = LOOKS[look];
  const owned = look === 'owned';
  let content: ReactNode;
  if (busy) content = <ActivityIndicator size="small" color={l.ink} />;
  else {
    content = (
      <>
        <View style={styles.line}>
          {look === 'gold' ? <CoinIcon size={20} /> : null}
          {owned ? <Ionicons name="checkmark" size={18} color={l.ink} /> : null}
          <Text
            variant="title"
            color={l.ink}
            align="center"
            numberOfLines={detail !== undefined ? 2 : 1}
            style={styles.label}
          >
            {label}
          </Text>
        </View>
        {detail !== undefined ? (
          <Text variant="title" color={l.ink} align="center" style={styles.detail}>
            {detail}
          </Text>
        ) : null}
      </>
    );
  }
  return (
    <Raised
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      face={l.face}
      lip={l.lip}
      borderColor={l.border}
      radius={radii.md}
      depth={lip.md}
      // Owned reads as settled, not as a faded button.
      style={[styles.box, owned && styles.opaque, style]}
      faceStyle={[styles.face, tall && styles.tall]}
    >
      {content}
    </Raised>
  );
}

export const PriceButton = memo(PriceButtonComponent);

const styles = StyleSheet.create({
  box: { minWidth: 96 },
  opaque: { opacity: 1 },
  face: {
    minHeight: MIN_TOUCH + 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  tall: { minHeight: 68, paddingVertical: spacing.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { flexShrink: 1, fontSize: 17, lineHeight: 22 },
  detail: { fontSize: 19, lineHeight: 25 },
});
