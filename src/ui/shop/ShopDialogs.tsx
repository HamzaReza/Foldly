import { useTranslation } from 'react-i18next';

import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';

interface BundleConfirmDialogProps {
  /** "3 hints" / "3 Extra Punches". */
  item: string;
  price: number;
  coins: number;
  reducedMotion: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirms a power-up bundle for coins ("Buy 3 hints?" → "Pay 60 coins"). */
export function BundleConfirmDialog({
  item,
  price,
  coins,
  reducedMotion,
  onConfirm,
  onCancel,
}: BundleConfirmDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t('shop.bundleConfirmTitle', { item })}
      message={t('shop.bundleConfirmBody', { count: price, left: coins - price })}
      onClose={onCancel}
      reducedMotion={reducedMotion}
      icon="bag-handle"
      tone="sunshine"
      testID="bundle-confirm-dialog"
    >
      <Button
        label={t('shop.bundlePay', { count: price })}
        variant="gold"
        onPress={onConfirm}
        testID="bundle-confirm"
      />
      <Button label={t('shop.notNow')} variant="secondary" onPress={onCancel} />
    </Dialog>
  );
}

interface ShopNotEnoughCoinsDialogProps {
  item: string;
  price: number;
  coins: number;
  reducedMotion: boolean;
  onClose: () => void;
}

/** "Not enough coins" inside the Shop: Close only, no "Shop" button (spec §8, §12.2). */
export function ShopNotEnoughCoinsDialog({
  item,
  price,
  coins,
  reducedMotion,
  onClose,
}: ShopNotEnoughCoinsDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t('shop.notEnoughTitle')}
      message={t('shop.notEnoughBody', { item, count: price, coins })}
      onClose={onClose}
      reducedMotion={reducedMotion}
      icon="wallet"
      tone="tangerine"
      testID="shop-not-enough-dialog"
    >
      <Button label={t('common.close')} variant="secondary" onPress={onClose} />
    </Dialog>
  );
}

interface SignInPromptDialogProps {
  busy: boolean;
  reducedMotion: boolean;
  onSignIn: () => void;
  onLater: () => void;
}

/**
 * After a guest buys a consumable (spec §14): coins bought as a guest are lost if the app is
 * deleted before signing in, and Restore purchases can't bring them back.
 */
export function SignInPromptDialog({
  busy,
  reducedMotion,
  onSignIn,
  onLater,
}: SignInPromptDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t('shop.signInTitle')}
      message={t('shop.signInBody')}
      onClose={busy ? undefined : onLater}
      onBack={busy ? () => undefined : onLater}
      reducedMotion={reducedMotion}
      icon="cloud-upload"
      tone="sky"
      testID="shop-sign-in-dialog"
    >
      <Button
        label={busy ? t('account.signingIn') : t('account.signInGoogle')}
        disabled={busy}
        onPress={onSignIn}
        testID="shop-sign-in"
      />
      <Button
        label={t('shop.signInLater')}
        variant="secondary"
        disabled={busy}
        onPress={onLater}
        testID="shop-sign-in-later"
      />
    </Dialog>
  );
}
