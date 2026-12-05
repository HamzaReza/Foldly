import { useEffect, useRef, useState } from 'react';

import { showRewarded, type RewardedPlacement } from '@/services/ads';
import { Button, type ButtonVariant } from '@/ui/Button';

interface RewardedAdButtonProps {
  placement: RewardedPlacement;
  label: string;
  accessibilityLabel: string;
  /** Runs only on the earned-reward event: grant the reward here (spec §15). */
  onEarned: () => void;
  /** No ad could show (none loaded, ads off or no consent): show the "No ad ready" toast. */
  onUnavailable: () => void;
  variant?: ButtonVariant;
  testID?: string;
}

/**
 * A "… ▶" button that plays a rewarded ad. Disabled while the ad is up; a dismissed ad (closed
 * before the reward) does nothing. The callbacks run even if the button unmounted meanwhile.
 */
export function RewardedAdButton({
  placement,
  label,
  accessibilityLabel,
  onEarned,
  onUnavailable,
  variant = 'secondary',
  testID,
}: RewardedAdButtonProps) {
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const press = () => {
    if (busy) return;
    setBusy(true);
    void showRewarded(placement).then((result) => {
      if (mounted.current) setBusy(false);
      if (result.ok) onEarned();
      else if (result.reason !== 'dismissed') onUnavailable();
    });
  };

  return (
    <Button
      label={label}
      accessibilityLabel={accessibilityLabel}
      variant={variant}
      disabled={busy}
      onPress={press}
      testID={testID}
    />
  );
}
