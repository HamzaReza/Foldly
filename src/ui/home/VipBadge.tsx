import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Badge } from '@/ui/Badge';

/** The VIP badge next to the Settings button (spec §13: a VIP perk). */
function VipBadgeComponent() {
  const { t } = useTranslation();
  return (
    <View accessible accessibilityLabel={t('home.vipBadgeA11y')} testID="vip-badge">
      <Badge label={t('home.vipBadge')} tone="indigo" icon="diamond" />
    </View>
  );
}

export const VipBadge = memo(VipBadgeComponent);
