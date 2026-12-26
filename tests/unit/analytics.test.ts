import { describe, expect, it, vi } from 'vitest';
import {
  createAnalytics,
  prepareOutgoingEvent,
  type AnalyticsClient,
} from '../../src/services/analytics';
import { markErrorHandled } from '../../src/utils/handledErrors';

function fakeClient() {
  return {
    capture: vi.fn(),
    identify: vi.fn(),
    reset: vi.fn(),
    opt_in_capturing: vi.fn(),
    opt_out_capturing: vi.fn(),
    captureException: vi.fn(),
    get_property: vi.fn(),
    get_distinct_id: vi.fn(() => ''),
  } satisfies AnalyticsClient;
}

function setup(
  overrides: {
    key?: string;
    isWebdriver?: boolean;
    errorsWithoutConsent?: boolean;
  } = {},
) {
  const client = fakeClient();
  let resolve!: (c: AnalyticsClient) => void;
  const load = vi.fn(() => new Promise<AnalyticsClient>((r) => (resolve = r)));
  const analytics = createAnalytics({
    storedUserId: () => null,
    key: 'key' in overrides ? overrides.key : 'phc_test',
    isWebdriver: overrides.isWebdriver ?? false,
    errorsWithoutConsent: overrides.errorsWithoutConsent,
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
      storedUserId: () => null,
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

describe('error capture', () => {
  it('production: loads nothing and drops errors before consent', () => {
    const { analytics, load } = setup();
    analytics.startErrorTracking();
    analytics.captureError(new Error('x'));
    expect(load).not.toHaveBeenCalled();
  });

  it('production: queues errors while loading after consent, then sends them', async () => {
    const { analytics, client, finishLoad } = setup();
    analytics.setConsent(true);
    const err = new Error('x');
    analytics.captureError(err);
    finishLoad();
    await flush();
    expect(client.captureException).toHaveBeenCalledWith(err, undefined);
  });

  it('dev: loads without consent and opts in for errors', async () => {
    const { analytics, client, load, finishLoad } = setup({
      errorsWithoutConsent: true,
    });
    analytics.startErrorTracking();
    expect(load).toHaveBeenCalledTimes(1);
    const err = new Error('x');
    analytics.captureError(err);
    finishLoad();
    await flush();
    expect(client.opt_in_capturing).toHaveBeenCalled();
    expect(client.captureException).toHaveBeenCalledWith(err, undefined);
    expect(client.identify).not.toHaveBeenCalled();
  });

  it('dev: analytics events still need consent', async () => {
    const { analytics, client, finishLoad } = setup({
      errorsWithoutConsent: true,
    });
    analytics.startErrorTracking();
    finishLoad();
    await flush();
    analytics.track('discover_viewed');
    expect(client.capture).not.toHaveBeenCalled();
    analytics.setConsent(true);
    analytics.track('discover_viewed');
    expect(client.capture).toHaveBeenCalledTimes(1);
  });

  it('dev: declining consent keeps error capture on', async () => {
    const { analytics, client, finishLoad } = setup({
      errorsWithoutConsent: true,
    });
    analytics.startErrorTracking();
    finishLoad();
    await flush();
    analytics.setConsent(true);
    analytics.setConsent(false);
    expect(client.opt_out_capturing).not.toHaveBeenCalled();
    analytics.captureError(new Error('y'));
    expect(client.captureException).toHaveBeenCalledTimes(1);
  });

  it('dev: sign-out reset keeps errors on and events off without consent', async () => {
    const { analytics, client, finishLoad } = setup({
      errorsWithoutConsent: true,
    });
    analytics.startErrorTracking();
    finishLoad();
    await flush();
    analytics.identify('u1');
    analytics.reset();
    expect(client.reset).toHaveBeenCalled();
    expect(client.opt_in_capturing).toHaveBeenLastCalledWith({
      captureEventName: false,
    });
    analytics.track('discover_viewed');
    expect(client.capture).not.toHaveBeenCalled();
    analytics.captureError(new Error('z'));
    expect(client.captureException).toHaveBeenCalledTimes(1);
  });

  it('skips an error that the app already recovered from (#764)', async () => {
    const { analytics, client, finishLoad } = setup();
    analytics.setConsent(true);
    finishLoad();
    await flush();
    const recovered = new TypeError('Importing a module script failed.');
    markErrorHandled(recovered);
    analytics.captureError(recovered);
    const other = new TypeError('Importing a module script failed.');
    analytics.captureError(other);
    expect(client.captureException.mock.calls).toEqual([[other, undefined]]);
  });

  it('does nothing without a key or under webdriver', () => {
    for (const o of [{ key: undefined }, { isWebdriver: true }]) {
      const { analytics, load } = setup({ ...o, errorsWithoutConsent: true });
      analytics.startErrorTracking();
      analytics.captureError(new Error('x'));
      expect(load).not.toHaveBeenCalled();
    }
  });
});

describe('prepareOutgoingEvent', () => {
  it('drops other events without consent', () => {
    expect(
      prepareOutgoingEvent({ event: 'discover_viewed', properties: {} }, false),
    ).toBeNull();
  });

  it('keeps other events with consent', () => {
    expect(
      prepareOutgoingEvent({ event: 'discover_viewed', properties: {} }, true),
    ).not.toBeNull();
  });

  it('tags every outgoing event, so a reset() cannot drop the environment', () => {
    const tags = { environment: 'production', release: 'abc123' };
    for (const event of ['discover_viewed', '$exception']) {
      const out = prepareOutgoingEvent(
        { event, properties: { environment: 'stale' } },
        true,
        tags,
      );
      expect(out?.properties).toMatchObject(tags);
    }
  });

  it('adds the display mode next to the environment', () => {
    const tags = { environment: 'dev', display_mode: 'standalone' as const };
    const out = prepareOutgoingEvent(
      { event: 'app_installed', properties: {} },
      true,
      tags,
    );
    expect(out?.properties).toMatchObject(tags);
    expect(
      prepareOutgoingEvent(
        { event: 'app_installed', properties: {} },
        false,
        tags,
      ),
    ).toBeNull();
  });

  it('scrubs and sanitizes an $exception without consent', () => {
    const out = prepareOutgoingEvent(
      {
        event: '$exception',
        properties: {
          $current_url: 'https://x.dev/cb?code=abc',
          contact_email: 'a@b.com',
          message: 'failed for a@b.com',
        },
      },
      false,
    );
    expect(out?.properties).toEqual({
      $current_url: 'https://x.dev/cb',
      message: 'failed for [redacted]',
    });
  });
});
