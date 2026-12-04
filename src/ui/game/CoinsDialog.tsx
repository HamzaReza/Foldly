import { useTranslation } from 'react-i18next';

import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';

interface CoinsDialogProps {
  item: 'hint' | 'extraPunch';
  price: number;
  coins: number;
  reducedMotion: boolean;
  onClose: () => void;
}

/** "Not enough coins" (spec §6); the Shop arrives in Phase 4, so it offers Close only. */
export function CoinsDialog({ item, price, coins, reducedMotion, onClose }: CoinsDialogProps) {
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
      testID="coins-dialog"
    >
      <Button label={t('common.close')} variant="secondary" onPress={onClose} />
    </Dialog>
  );
}
