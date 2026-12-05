import { useTranslation } from 'react-i18next';

import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';

interface CoinsDialogProps {
  item: 'hint' | 'extraPunch';
  price: number;
  coins: number;
  reducedMotion: boolean;
  onClose: () => void;
  /** Opens the Shop (spec §12.2: only the dialog inside the Shop itself drops this button). */
  onShop: () => void;
}

/** "Not enough coins" (spec §6): Shop (primary) or Close. */
export function CoinsDialog({
  item,
  price,
  coins,
  reducedMotion,
  onClose,
  onShop,
}: CoinsDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t('coins.title')}
      message={t('coins.body', {
        item: t(item === 'hint' ? 'coins.hint' : 'coins.extraPunch'),
        price,
        coins,
      })}
      onClose={onClose}
      reducedMotion={reducedMotion}
      icon="wallet"
      tone="sunshine"
      testID="coins-dialog"
    >
      <Button label={t('shop.title')} icon="cart" onPress={onShop} testID="coins-shop" />
      <Button label={t('common.close')} variant="secondary" onPress={onClose} />
    </Dialog>
  );
}
