import { useTranslation } from 'react-i18next';

import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';

interface UnlockDialogProps {
  name: string;
  price: number;
  coins: number;
  reducedMotion: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirms a coin unlock ("Unlock Kraft?" → "Unlock for 300"). */
export function UnlockDialog({
  name,
  price,
  coins,
  reducedMotion,
  onConfirm,
  onCancel,
}: UnlockDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t('themes.unlockTitle', { name })}
      message={t('themes.unlockBody', { count: price, left: coins - price })}
      onClose={onCancel}
      reducedMotion={reducedMotion}
      icon="lock-open"
      tone="sunshine"
      testID="unlock-dialog"
    >
      <Button
        label={t('themes.unlockConfirm', { price })}
        variant="gold"
        accessibilityLabel={t('themes.unlockConfirmA11y', { count: price })}
        onPress={onConfirm}
        testID="unlock-confirm"
      />
      <Button label={t('themes.unlockCancel')} variant="secondary" onPress={onCancel} />
    </Dialog>
  );
}

interface NotEnoughCoinsDialogProps {
  name: string;
  price: number;
  coins: number;
  reducedMotion: boolean;
  onClose: () => void;
}

/** "Not enough coins" inside Themes: Close only, no Shop button (spec §12.2). */
export function NotEnoughCoinsDialog({
  name,
  price,
  coins,
  reducedMotion,
  onClose,
}: NotEnoughCoinsDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t('themes.notEnoughTitle')}
      message={t('themes.notEnoughBody', { name, count: price, coins })}
      onClose={onClose}
      reducedMotion={reducedMotion}
      icon="wallet"
      tone="tangerine"
      testID="not-enough-coins-dialog"
    >
      <Button label={t('common.close')} variant="secondary" onPress={onClose} />
    </Dialog>
  );
}

interface NotForSaleDialogProps {
  name: string;
  source: 'starterPack' | 'vip';
  reducedMotion: boolean;
  onClose: () => void;
}

/** Aurora (Starter Pack) and Gold (VIP) are not sold for coins; the store arrives later. */
export function NotForSaleDialog({ name, source, reducedMotion, onClose }: NotForSaleDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={name}
      message={t(source === 'vip' ? 'themes.vipBody' : 'themes.starterPackBody', { name })}
      onClose={onClose}
      reducedMotion={reducedMotion}
      icon={source === 'vip' ? 'diamond' : 'gift'}
      tone={source === 'vip' ? 'indigo' : 'coral'}
      testID="not-for-sale-dialog"
    >
      <Button label={t('common.close')} variant="secondary" onPress={onClose} />
    </Dialog>
  );
}
