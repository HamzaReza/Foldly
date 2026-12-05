import { setAnalyticsAdapter, track, type AnalyticsAdapter } from '../../src/services/analytics';

describe('analytics', () => {
  afterEach(() => setAnalyticsAdapter(null));

  it('passes events and params to the adapter (empty params for events without any)', () => {
    const adapter: AnalyticsAdapter = { track: jest.fn() };
    setAnalyticsAdapter(adapter);
    track('level_complete', { level: 12, stars: 3, actions: 7 });
    track('shop_opened');
    expect(adapter.track).toHaveBeenNthCalledWith(1, 'level_complete', {
      level: 12,
      stars: 3,
      actions: 7,
    });
    expect(adapter.track).toHaveBeenNthCalledWith(2, 'shop_opened', {});
  });

  it('does nothing without an adapter and never throws from a failing one', () => {
    setAnalyticsAdapter(null);
    expect(() => track('sign_in')).not.toThrow();
    setAnalyticsAdapter({
      track: () => {
        throw new Error('vendor down');
      },
    });
    expect(() => track('sign_out')).not.toThrow();
  });
});
