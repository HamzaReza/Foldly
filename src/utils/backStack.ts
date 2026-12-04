/**
 * Android Back stack (spec §10). Every visible dialog or sheet pushes its own handler, and the
 * play screen pushes "open Pause" underneath them, so Back only ever reaches the top-most entry.
 * One `hardwareBackPress` listener serves the whole stack; with an empty stack Back falls through
 * to navigation (or leaves the app).
 */
import { useEffect, useRef } from 'react';
import { BackHandler, type NativeEventSubscription } from 'react-native';

export type BackAction = () => void;

export interface BackStack {
  /** Adds a handler on top; the returned function removes exactly that entry. */
  push: (action: BackAction) => () => void;
  /** Runs the top-most handler. Returns false when the stack is empty. */
  handle: () => boolean;
  size: () => number;
}

export function createBackStack(): BackStack {
  const entries: { id: number; action: BackAction }[] = [];
  let nextId = 0;
  return {
    push: (action) => {
      const id = nextId++;
      entries.push({ id, action });
      return () => {
        const index = entries.findIndex((entry) => entry.id === id);
        if (index >= 0) entries.splice(index, 1);
      };
    },
    handle: () => {
      const top = entries[entries.length - 1];
      if (top === undefined) return false;
      top.action();
      return true;
    },
    size: () => entries.length,
  };
}

export const backStack = createBackStack();

let subscription: NativeEventSubscription | null = null;

const ensureListener = (): void => {
  if (subscription !== null) return;
  subscription = BackHandler.addEventListener('hardwareBackPress', backStack.handle);
};

/**
 * While `enabled`, Back runs `action` (the latest one passed) as long as nothing newer was pushed
 * on top. Mount order decides the stack order: a dialog opened over the screen pushes later.
 */
export function useBackHandler(enabled: boolean, action: BackAction): void {
  const actionRef = useRef(action);
  useEffect(() => {
    actionRef.current = action;
  }, [action]);
  useEffect(() => {
    if (!enabled) return;
    ensureListener();
    return backStack.push(() => actionRef.current());
  }, [enabled]);
}
