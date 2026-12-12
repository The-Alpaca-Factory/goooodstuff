import { describe, expect, it, vi } from 'vitest';
import {
  createAnalytics,
  type AnalyticsClient,
} from '../../src/services/analytics';

function fakeClient() {
  return {
    capture: vi.fn(),
    identify: vi.fn(),
    reset: vi.fn(),
    opt_in_capturing: vi.fn(),
    opt_out_capturing: vi.fn(),
  } satisfies AnalyticsClient;
}

function setup(overrides: { key?: string; isWebdriver?: boolean } = {}) {
  const client = fakeClient();
  let resolve!: (c: AnalyticsClient) => void;
  const load = vi.fn(() => new Promise<AnalyticsClient>((r) => (resolve = r)));
  const analytics = createAnalytics({
    key: 'key' in overrides ? overrides.key : 'phc_test',
    isWebdriver: overrides.isWebdriver ?? false,
    origin: 'https://x.dev',
    load,
  });
  return { analytics, client, load, finishLoad: () => resolve(client) };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('analytics no-op mode', () => {
  it('does nothing without a key', async () => {
    const { analytics, load } = setup({ key: undefined });
    analytics.setConsent(true);
    analytics.track('discover_viewed');
    analytics.identify('u1');
    expect(analytics.isEnabled()).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });

  it('does nothing for a blank key', () => {
    const { analytics, load } = setup({ key: '  ' });
    analytics.setConsent(true);
    expect(load).not.toHaveBeenCalled();
  });

  it('does not start when navigator.webdriver is true', () => {
    const { analytics, load } = setup({ isWebdriver: true });
    analytics.setConsent(true);
    analytics.track('discover_viewed');
    expect(analytics.isEnabled()).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });
});

describe('analytics consent', () => {
  it('loads nothing before consent and sends nothing', () => {
    const { analytics, load } = setup();
    analytics.track('discover_viewed');
    analytics.trackPageview('/discover');
    expect(load).not.toHaveBeenCalled();
  });

  it('loads after accept, then sends queued and later events', async () => {
    const { analytics, client, load, finishLoad } = setup();
    analytics.identify('user-uuid');
    analytics.setConsent(true);
    analytics.track('listing_opened', { listing_slug: 'pottery' });
    finishLoad();
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    expect(client.opt_in_capturing).toHaveBeenCalledWith({
      captureEventName: false,
    });
    expect(client.identify).toHaveBeenCalledWith('user-uuid');
    expect(client.capture).toHaveBeenCalledWith('listing_opened', {
      listing_slug: 'pottery',
    });
    analytics.trackPageview('/listings/pottery?x=1');
    expect(client.capture).toHaveBeenLastCalledWith('$pageview', {
      $current_url: 'https://x.dev/listings/pottery',
    });
  });

  it('opts out and resets at once when consent is withdrawn', async () => {
    const { analytics, client, finishLoad } = setup();
    analytics.setConsent(true);
    finishLoad();
    await flush();
    analytics.setConsent(false);
    expect(client.opt_out_capturing).toHaveBeenCalled();
    expect(client.reset).toHaveBeenCalled();
    client.capture.mockClear();
    analytics.track('slot_chosen');
    expect(client.capture).not.toHaveBeenCalled();
  });

  it('throws the load away when consent is withdrawn while it is loading', async () => {
    const { analytics, client, finishLoad } = setup();
    analytics.setConsent(true);
    analytics.track('discover_viewed');
    analytics.setConsent(false);
    finishLoad();
    await flush();
    expect(client.opt_in_capturing).not.toHaveBeenCalled();
    expect(client.capture).not.toHaveBeenCalled();
    analytics.track('slot_chosen');
    expect(client.capture).not.toHaveBeenCalled();
  });

  it('keeps working when PostHog fails to load', async () => {
    const analytics = createAnalytics({
      key: 'phc_test',
      isWebdriver: false,
      origin: 'https://x.dev',
      load: () => Promise.reject(new Error('blocked')),
    });
    analytics.setConsent(true);
    await flush();
    expect(() => analytics.track('discover_viewed')).not.toThrow();
  });

  it('resets the identity on sign-out', async () => {
    const { analytics, client, finishLoad } = setup();
    analytics.setConsent(true);
    finishLoad();
    await flush();
    analytics.identify('u1');
    expect(client.identify).toHaveBeenCalledWith('u1');
    analytics.reset();
    expect(client.reset).toHaveBeenCalled();
  });

  it('restores the opt-in after reset, so later events still send', async () => {
    const { analytics, client, finishLoad } = setup();
    analytics.setConsent(true);
    finishLoad();
    await flush();
    analytics.identify('u1');
    client.opt_in_capturing.mockClear();
    analytics.reset();
    expect(client.opt_in_capturing).toHaveBeenCalledWith({
      captureEventName: false,
    });
    analytics.track('discover_viewed');
    expect(client.capture).toHaveBeenCalledWith('discover_viewed', undefined);
  });

  it('skips reset when nobody was identified', async () => {
    const { analytics, client, finishLoad } = setup();
    analytics.setConsent(true);
    finishLoad();
    await flush();
    analytics.reset();
    expect(client.reset).not.toHaveBeenCalled();
  });

  it('does not restore the opt-in after reset when consent is withdrawn', async () => {
    const { analytics, client, finishLoad } = setup();
    analytics.setConsent(true);
    finishLoad();
    await flush();
    analytics.identify('u1');
    analytics.setConsent(false);
    client.opt_in_capturing.mockClear();
    analytics.reset();
    expect(client.opt_in_capturing).not.toHaveBeenCalled();
  });
});
