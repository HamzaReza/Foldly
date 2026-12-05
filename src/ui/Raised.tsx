import { type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { lip as LIP } from './tokens';

export interface RaisedProps extends Omit<PressableProps, 'style' | 'children'> {
  /** Face colour (the top of the paper). */
  face: string;
  /** Lip colour (the paper's edge under the face). */
  lip: string;
  radius: number;
  /** Lip height in dp. */
  depth?: number;
  /** Outer box: size, margins, flex. */
  style?: StyleProp<ViewStyle>;
  /** The face: padding and the layout of the content. */
  faceStyle?: StyleProp<ViewStyle>;
  /** Optional hairline around face and lip (white faces on a light background). */
  borderColor?: string;
  children?: ReactNode;
}

/**
 * A pressable sheet of paper: a face sitting on a darker lip. Pressing pushes the face down onto
 * the lip for as long as the finger is down: an instant step, so it reads the same with reduced
 * motion.
 */
export function Raised({
  face,
  lip,
  radius,
  depth = LIP.md,
  style,
  faceStyle,
  borderColor,
  children,
  disabled,
  ...props
}: RaisedProps) {
  const border = borderColor !== undefined ? { borderWidth: 1, borderColor } : null;
  return (
    <Pressable
      {...props}
      disabled={disabled}
      style={[{ paddingBottom: depth }, disabled && styles.disabled, style]}
    >
      {({ pressed }) => (
        <>
          <View
            pointerEvents="none"
            style={[styles.lip, { top: depth, backgroundColor: lip, borderRadius: radius }, border]}
          />
          <View
            style={[
              styles.face,
              { backgroundColor: face, borderRadius: radius },
              border,
              faceStyle,
              pressed && { transform: [{ translateY: depth }] },
            ]}
          >
            {children}
          </View>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lip: { position: 'absolute', start: 0, end: 0, bottom: 0 },
  face: { flexGrow: 1 },
  disabled: { opacity: 0.5 },
});
