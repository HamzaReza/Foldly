import { createBackStack } from '../../src/utils/backStack';

describe('Android Back stack', () => {
  test('Back runs only the top-most handler; empty falls through', () => {
    const stack = createBackStack();
    const calls: string[] = [];
    expect(stack.handle()).toBe(false);
    const removePause = stack.push(() => calls.push('pause'));
    const removeDialog = stack.push(() => calls.push('dialog'));
    expect(stack.handle()).toBe(true);
    removeDialog();
    expect(stack.handle()).toBe(true);
    removePause();
    expect(stack.handle()).toBe(false);
    expect(calls).toEqual(['dialog', 'pause']);
  });

  test('removing a lower entry keeps the top one, and removal is idempotent', () => {
    const stack = createBackStack();
    const calls: string[] = [];
    const removeA = stack.push(() => calls.push('a'));
    stack.push(() => calls.push('b'));
    removeA();
    removeA();
    expect(stack.size()).toBe(1);
    stack.handle();
    expect(calls).toEqual(['b']);
  });
});
