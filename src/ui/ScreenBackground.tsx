import { memo, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View, type ViewProps } from 'react-native';

import { colors } from './tokens';

/** Spacing of the faint diagonal fold lines. */
const LINE_GAP = 150;

/**
 * The sky-blue paper desk every screen sits on: a soft lighter-to-deeper wash and a few faint
 * diagonal fold lines (about 5 % ink), drawn once behind the content.
 */
function ScreenBackgroundComponent({
  children,
  style,
  ...props
}: ViewProps & { children?: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const diag = Math.hypot(width, height);
  const count = Math.ceil((width + height) / LINE_GAP);
  return (
    <View {...props} style={[styles.root, style]}>
      <View
        pointerEvents="none"
        style={styles.layer}
        importantForAccessibility="no-hide-descendants"
      >
        {/* A deeper sheet folded across the lower part of the desk. */}
        <View
          style={[
            styles.lowerSheet,
            { width: diag * 1.5, height: diag, top: height * 0.55, start: -diag * 0.25 },
          ]}
        />
        {Array.from({ length: count }, (_, i) => (
          <View
            key={i}
            style={[
              styles.line,
              { width: diag * 1.5, top: i * LINE_GAP - width * 0.6, start: -diag * 0.25 },
            ]}
          />
        ))}
      </View>
      {children}
    </View>
  );
}

export const ScreenBackground = memo(ScreenBackgroundComponent);

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  layer: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, overflow: 'hidden' },
  lowerSheet: {
    position: 'absolute',
    backgroundColor: colors.backgroundDeep,
    opacity: 0.7,
    transform: [{ rotate: '-12deg' }],
  },
  line: {
    position: 'absolute',
    height: 1.5,
    backgroundColor: 'rgba(31, 42, 74, 0.05)',
    transform: [{ rotate: '-35deg' }],
  },
});
