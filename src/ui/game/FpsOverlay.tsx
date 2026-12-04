import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { useFrameRate } from '@/utils/perf';
import { zIndex } from '@/ui/tokens';

/** Development builds only (spec §10): UI-thread frame rate, refreshed twice a second. */
export function FpsOverlay({ top }: { top: number }) {
  const fps = useFrameRate(true);
  const [value, setValue] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setValue(Math.round(fps.get())), 500);
    return () => clearInterval(timer);
  }, [fps]);
  return (
    <Text pointerEvents="none" style={[styles.text, { top }]} accessible={false}>
      {`${value} fps`}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: {
    position: 'absolute',
    start: 4,
    fontSize: 10,
    color: 'rgba(0,0,0,0.55)',
    zIndex: zIndex.toast,
  },
});
