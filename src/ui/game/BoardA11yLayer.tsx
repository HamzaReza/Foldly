import { memo, useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { creaseLabel } from '@/game/a11y';
import type { PlayMode } from '@/game/usePlaySession';
import { cellsAt, type FoldState } from '@shared/fold';
import { encodeCrease, stackOrigin, type PlayLayout } from '@/render/layout';
import { zIndex } from '@/ui/tokens';

interface BoardA11yLayerProps {
  layout: PlayLayout;
  state: FoldState;
  mode: PlayMode;
  selected: number;
  onSelectCrease: (code: number) => void;
  onPunch: (x: number, y: number) => void;
}

/** True while TalkBack (or another screen reader) is on. */
function useScreenReader(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (active) setEnabled(on);
    });
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setEnabled);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return enabled;
}

/**
 * Screen-reader access to the canvas (spec §10, §18): only while a screen reader is on, invisible
 * elements over each crease (Fold mode) or each stack position (Punch mode) carry labels such as
 * "Vertical crease 2, between columns 2 and 3" and act like the matching tap.
 */
function BoardA11yLayerComponent({
  layout,
  state,
  mode,
  selected,
  onSelectCrease,
  onPunch,
}: BoardA11yLayerProps) {
  const { t } = useTranslation();
  const screenReader = useScreenReader();
  if (!screenReader) return null;
  const o = stackOrigin(layout, state.w, state.h);
  const c = layout.cell;
  const nodes = [];
  if (mode === 'fold') {
    for (let k = 1; k < state.w; k++) {
      const code = encodeCrease({ axis: 'v', k });
      const label = creaseLabel(t, 'v', k);
      nodes.push(
        <Pressable
          key={`v${k}`}
          accessibilityRole="button"
          accessibilityLabel={selected === code ? `${label}, ${t('a11y.selected')}` : label}
          onPress={() => onSelectCrease(code)}
          style={[
            styles.node,
            { left: o.x + k * c - c / 4, top: o.y, width: c / 2, height: state.h * c },
          ]}
        />,
      );
    }
    for (let k = 1; k < state.h; k++) {
      const code = encodeCrease({ axis: 'h', k });
      const label = creaseLabel(t, 'h', k);
      nodes.push(
        <Pressable
          key={`h${k}`}
          accessibilityRole="button"
          accessibilityLabel={selected === code ? `${label}, ${t('a11y.selected')}` : label}
          onPress={() => onSelectCrease(code)}
          style={[
            styles.node,
            { left: o.x, top: o.y + k * c - c / 4, width: state.w * c, height: c / 2 },
          ]}
        />,
      );
    }
  } else {
    for (let y = 0; y < state.h; y++) {
      for (let x = 0; x < state.w; x++) {
        const layers = cellsAt(state, x, y);
        const holed = layers.every((id) => state.holed[id] === 1);
        nodes.push(
          <Pressable
            key={`c${x}-${y}`}
            accessibilityRole="button"
            accessibilityLabel={
              holed
                ? t('a11y.cellHoled', { x: x + 1, y: y + 1 })
                : t('a11y.cell', { x: x + 1, y: y + 1, count: layers.length })
            }
            onPress={() => onPunch(x, y)}
            style={[styles.node, { left: o.x + x * c, top: o.y + y * c, width: c, height: c }]}
          />,
        );
      }
    }
  }
  return <>{nodes}</>;
}

export const BoardA11yLayer = memo(BoardA11yLayerComponent);

const styles = StyleSheet.create({
  node: { position: 'absolute', zIndex: zIndex.hud },
});
